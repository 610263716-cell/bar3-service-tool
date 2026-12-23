// Mobile BLE backend for Android APK (Capacitor @capacitor-community/bluetooth-le)
// with graceful fallback to Web Bluetooth in Chrome/Edge.
// Implements the same backend interface as Wails v2 so frontend/dist/app.js stays unified.
(function (root) {
  'use strict';

  const APP_VERSION = '0.1.0';
  const GITHUB_REPO = '610263716-cell/bar3-service-tool';
  const GITCODE_REPO = '';
  const SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb';
  const CHAR_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb';
  const BAR3_MFG_ID_DEC = '513'; // 0x0201
  const BAR3_MFG_HEX_PREFIX = '000053af136a0101';

  function normalizeVer(v) {
    return String(v || '').trim().replace(/^v/i, '');
  }

  function compareVersions(a, b) {
    const pa = normalizeVer(a).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
    const pb = normalizeVer(b).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da !== db) return da > db ? 1 : -1;
    }
    return 0;
  }

  function pickApkAssetUrl(assets) {
    if (!Array.isArray(assets)) return '';
    const androidApk = assets.find((a) => a && /android.*\.apk$/i.test(String(a.name || '')) && a.browser_download_url);
    if (androidApk) return androidApk.browser_download_url;
    const anyApk = assets.find((a) => a && /\.apk$/i.test(String(a.name || '')) && a.browser_download_url);
    return anyApk ? anyApk.browser_download_url : '';
  }

  function openExternalUrl(url) {
    if (!url) return;
    if (hasCapacitorBle() && typeof document !== 'undefined') {
      // Capacitor BridgeWebViewClient intercepts external https:// navigation and launches Intent.ACTION_VIEW
      // while keeping the WebView on the local app origin.
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { try { a.remove(); } catch (_) {} }, 200);
      return;
    }
    if (typeof window !== 'undefined' && window.open) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async function fetchJsonWithTimeout(url, headers, timeoutMs) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 8000) : null;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: headers || {},
        signal: ctrl ? ctrl.signal : undefined
      });
      return res;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function hasCapacitorBle() {
    return !!(root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform()
      && root.Capacitor.Plugins && root.Capacitor.Plugins.BluetoothLe);
  }

  function hasWebBle() {
    return !!(typeof navigator !== 'undefined' && navigator.bluetooth);
  }

  function asciiToHexSpaces(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      out.push((str.charCodeAt(i) & 0xff).toString(16).padStart(2, '0'));
    }
    return out.join(' ');
  }

  function hexToAscii(hexStr) {
    const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '');
    let out = '';
    for (let i = 0; i + 1 < clean.length; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
    return out;
  }

  function hexCleanLower(hexStr) {
    return String(hexStr || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  }

  function matchesBar3Mfg(mfgObj) {
    if (!mfgObj || typeof mfgObj !== 'object') return false;
    const raw = mfgObj[BAR3_MFG_ID_DEC] || mfgObj['0x0201'] || mfgObj['0201'];
    if (!raw) return false;
    return hexCleanLower(raw).startsWith(BAR3_MFG_HEX_PREFIX);
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function createMobileBackend(onProgress, onDisconnect) {
    const core = root.BAR3Core;
    let initialized = false;
    let connected = false;
    let currentDeviceId = '';
    let currentLabel = '';
    let lastSnap = null;
    let notifyListener = null;
    let discListener = null;
    let webDevice = null;
    let webChar = null;
    let pendingResolver = null;
    let lastUpdStatus = {
      currentVersion: APP_VERSION,
      repoConfigured: Boolean(GITHUB_REPO || GITCODE_REPO),
      state: 'idle',
      source: '',
      latestVersion: '',
      releaseUrl: GITHUB_REPO ? `https://github.com/${GITHUB_REPO}/releases` : '',
      downloadUrl: '',
      releaseNotes: '',
      message: ''
    };
    const extractor = core.createFrameExtractor();

    async function ensureCapInit() {
      const ble = root.Capacitor.Plugins.BluetoothLe;
      if (!initialized) {
        await ble.initialize({ androidNeverForLocation: true });
        initialized = true;
      }
      try {
        const en = await ble.isEnabled();
        if (en && en.value === false) {
          await ble.requestEnable();
        }
      } catch (_) {}
      return ble;
    }

    function handleIncomingAscii(text) {
      const frame = extractor.feed(text);
      if (frame && pendingResolver) {
        const resolve = pendingResolver;
        pendingResolver = null;
        resolve(frame);
      }
    }

    async function sendCommand(cmd, timeoutMs) {
      if (!connected) throw new Error('Device is not connected');
      extractor.reset();
      const timeout = timeoutMs || 2500;

      const waitPromise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (pendingResolver === onFrame) {
            pendingResolver = null;
            reject(new Error(`Timeout waiting reply for ${cmd}`));
          }
        }, timeout);
        function onFrame(frame) {
          clearTimeout(timer);
          resolve(frame);
        }
        pendingResolver = onFrame;
      });

      if (hasCapacitorBle()) {
        const ble = root.Capacitor.Plugins.BluetoothLe;
        // Write in <= 20-byte chunks for guaranteed default ATT_MTU=23 compatibility
        for (let off = 0; off < cmd.length; off += 20) {
          const slice = cmd.slice(off, off + 20);
          await ble.writeWithoutResponse({
            deviceId: currentDeviceId,
            service: SERVICE_UUID,
            characteristic: CHAR_UUID,
            value: asciiToHexSpaces(slice)
          });
          if (off + 20 < cmd.length) await sleep(15);
        }
      } else if (webChar) {
        const enc = new TextEncoder();
        for (let off = 0; off < cmd.length; off += 20) {
          const bytes = enc.encode(cmd.slice(off, off + 20));
          if (webChar.writeValueWithoutResponse) {
            await webChar.writeValueWithoutResponse(bytes);
          } else {
            await webChar.writeValue(bytes);
          }
        }
      } else {
        pendingResolver = null;
        throw new Error('No active BLE characteristic');
      }

      return waitPromise;
    }

    return {
      isMobileMode: true,
      async getAppInfo() {
        return {
          version: APP_VERSION,
          bleAvailable: hasCapacitorBle() || hasWebBle(),
          hidAvailable: false,
          serialAvailable: false,
          win7Mode: false,
          mobileMode: true,
          platform: hasCapacitorBle() ? 'android' : 'web'
        };
      },

      async listDevices(channel) {
        if (channel !== 'ble') return [];
        if (hasCapacitorBle()) {
          const ble = await ensureCapInit();
          const found = new Map();
          const scanListener = await ble.addListener('onScanResult', (res) => {
            if (!res || !res.device || !res.device.deviceId) return;
            const id = res.device.deviceId;
            const name = (res.localName || res.device.name || '').trim();
            const isBar3Name = name.toUpperCase().startsWith('BAR3');
            const isBar3Mfg = matchesBar3Mfg(res.manufacturerData);
            if (!isBar3Name && !isBar3Mfg) return;

            const prev = found.get(id);
            const bestName = name || (prev && prev.name) || `BAR3 (${id.slice(-8)})`;
            const rssi = typeof res.rssi === 'number' ? res.rssi : (prev ? prev.rssi : -99);
            found.set(id, {
              id,
              name: bestName,
              channel: 'ble',
              rssi,
              details: `RSSI ${rssi} dBm`
            });
          });

          try {
            await ble.requestLEScan({ scanMode: 2, allowDuplicates: true });
            await sleep(4200);
          } finally {
            try { await ble.stopLEScan(); } catch (_) {}
            try { await scanListener.remove(); } catch (_) {}
          }

          return Array.from(found.values()).sort((a, b) => (b.rssi || -99) - (a.rssi || -99));
        }

        if (hasWebBle()) {
          const dev = await navigator.bluetooth.requestDevice({
            filters: [{ namePrefix: 'BAR3' }],
            optionalServices: [SERVICE_UUID]
          });
          webDevice = dev;
          return [{
            id: dev.id,
            name: dev.name || 'BAR3 Device',
            channel: 'ble',
            details: 'Web Bluetooth'
          }];
        }

        throw new Error('Bluetooth LE is not available on this device/browser.');
      },

      async connect(channel, id, name) {
        await this.disconnect();
        if (hasCapacitorBle()) {
          const ble = await ensureCapInit();
          const discKey = `disconnected|${id}`;
          discListener = await ble.addListener(discKey, () => {
            connected = false;
            currentDeviceId = '';
            currentLabel = '';
            if (typeof onDisconnect === 'function') onDisconnect();
          });

          await ble.connect({ deviceId: id, timeout: 12000 });
          try {
            await ble.requestConnectionPriority({ deviceId: id, connectionPriority: 1 });
          } catch (_) {}

          const ntfKey = `notification|${id}|${SERVICE_UUID}|${CHAR_UUID}`;
          notifyListener = await ble.addListener(ntfKey, (evt) => {
            if (evt && evt.value) {
              handleIncomingAscii(hexToAscii(evt.value));
            }
          });
          await ble.startNotifications({
            deviceId: id,
            service: SERVICE_UUID,
            characteristic: CHAR_UUID
          });

          connected = true;
          currentDeviceId = id;
          currentLabel = name || id;
          return { connected: true, channel: 'ble', deviceLabel: currentLabel };
        }

        if (hasWebBle() && webDevice) {
          const server = await webDevice.gatt.connect();
          const service = await server.getPrimaryService(SERVICE_UUID);
          webChar = await service.getCharacteristic(CHAR_UUID);
          await webChar.startNotifications();
          webChar.addEventListener('characteristicvaluechanged', (ev) => {
            const dv = ev.target.value;
            const text = new TextDecoder().decode(dv);
            handleIncomingAscii(text);
          });
          webDevice.addEventListener('gattserverdisconnected', () => {
            connected = false;
            if (typeof onDisconnect === 'function') onDisconnect();
          });
          connected = true;
          currentDeviceId = webDevice.id;
          currentLabel = webDevice.name || 'BAR3';
          return { connected: true, channel: 'ble', deviceLabel: currentLabel };
        }

        throw new Error('Please scan and select a BAR3 device first.');
      },

      async disconnect() {
        pendingResolver = null;
        if (hasCapacitorBle() && currentDeviceId) {
          const ble = root.Capacitor.Plugins.BluetoothLe;
          const id = currentDeviceId;
          try { await ble.stopNotifications({ deviceId: id, service: SERVICE_UUID, characteristic: CHAR_UUID }); } catch (_) {}
          try { if (notifyListener) await notifyListener.remove(); } catch (_) {}
          try { if (discListener) await discListener.remove(); } catch (_) {}
          try { await ble.disconnect({ deviceId: id }); } catch (_) {}
        } else if (webDevice && webDevice.gatt && webDevice.gatt.connected) {
          try { webDevice.gatt.disconnect(); } catch (_) {}
        }
        notifyListener = null;
        discListener = null;
        webChar = null;
        connected = false;
        currentDeviceId = '';
        currentLabel = '';
      },

      async readAll() {
        if (!connected) throw new Error('Device is not connected');
        const snap = core.newEmptySnapshot('ble', currentLabel);
        const steps = core.READ_STEPS;
        let okCount = 0;

        for (let i = 0; i < steps.length; i++) {
          const st = steps[i];
          if (typeof onProgress === 'function') {
            onProgress({ step: i + 1, total: steps.length, stage: st.stage });
          }
          const timeout = (st.cmd === '>STA<' || st.cmd === '>EASS<') ? 3200 : 2200;
          try {
            const reply = await sendCommand(st.cmd, timeout);
            okCount++;
            st.parse(reply, snap);
          } catch (err) {
            snap.warnings.push(`${st.cmd}: ${err.message || err}`);
          }
        }
        if (okCount === 0) {
          throw new Error('BAR3 did not respond to any diagnostic command');
        }
        lastSnap = snap;
        return snap;
      },

      async activatePasscode(rawCode) {
        if (!connected) {
          return {
            ok: false, status: 'error',
            messageEn: 'Device is not connected.',
            messageZh: '设备未连接，请先连接 BAR3。'
          };
        }
        const cleaned = String(rawCode || '').replace(/\D/g, '');
        if (cleaned.length !== 12 && cleaned !== '8888') {
          return {
            ok: false, status: 'invalid',
            messageEn: 'Passcode must be a 12-digit numeric code (or demo code 8888 when locked).',
            messageZh: '请输入 12 位数字解锁/充值码（或锁机状态下输入 4 位演示码 8888）。'
          };
        }
        try {
          const reply = await sendCommand(`>WKLQ:${cleaned}<`, 2800);
          return core.parseActivateReply(reply);
        } catch (err) {
          return {
            ok: false, status: 'error',
            messageEn: `Failed to send passcode: ${err.message || err}`,
            messageZh: `发送密码失败：${err.message || err}`
          };
        }
      },

      async buildReportText(lang) {
        return core.buildReportText(lastSnap, lang);
      },

      async exportReportFile(lang) {
        const text = core.buildReportText(lastSnap, lang);
        if (!text) throw new Error('No diagnostic data to export');

        // On Android APK: invoke native Android Share Sheet (direct 1-tap share to WhatsApp!)
        if (root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.Share) {
          await root.Capacitor.Plugins.Share.share({
            title: `BAR3 Report ${(lastSnap && lastSnap.ppid) || ''}`.trim(),
            text,
            dialogTitle: 'Share BAR3 Diagnostic Report'
          });
          return 'Shared';
        }

        // Browser fallback: trigger file download
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `BAR3_${(lastSnap && lastSnap.ppid) || 'UNIT'}.txt`;
        a.click();
        URL.revokeObjectURL(a.href);
        return a.download;
      },

      async getUpdaterStatus() {
        return { ...lastUpdStatus };
      },

      async checkForUpdate() {
        const sources = [];
        if (GITHUB_REPO) {
          sources.push({
            name: 'github',
            apiUrl: `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
            fallbackPage: `https://github.com/${GITHUB_REPO}/releases`
          });
        }
        if (GITCODE_REPO) {
          sources.push({
            name: 'gitcode',
            apiUrl: `https://api.gitcode.com/api/v5/repos/${GITCODE_REPO}/releases/latest`,
            fallbackPage: `https://gitcode.com/${GITCODE_REPO}/releases`
          });
        }
        if (!sources.length) {
          lastUpdStatus = {
            ...lastUpdStatus,
            repoConfigured: false,
            state: 'idle',
            message: ''
          };
          return { ...lastUpdStatus };
        }

        let sawNoReleaseYet = false;
        let sawFallbackPage = sources[0].fallbackPage;

        for (const src of sources) {
          try {
            const res = await fetchJsonWithTimeout(src.apiUrl, {
              Accept: 'application/vnd.github+json'
            }, 8000);
            if (res.status === 404) {
              sawNoReleaseYet = true;
              sawFallbackPage = src.fallbackPage;
              continue;
            }
            if (!res.ok) continue;
            const data = await res.json();
            const remoteVer = normalizeVer(data.tag_name || data.name || '');
            if (!remoteVer) continue;
            const releaseUrl = data.html_url || src.fallbackPage;
            const apkUrl = pickApkAssetUrl(data.assets) || releaseUrl;
            const notes = String(data.body || '').trim();
            const isNewer = compareVersions(remoteVer, APP_VERSION) > 0;
            lastUpdStatus = {
              currentVersion: APP_VERSION,
              repoConfigured: true,
              state: isNewer ? 'available' : 'up-to-date',
              source: src.name,
              latestVersion: remoteVer,
              releaseUrl,
              downloadUrl: apkUrl,
              releaseNotes: notes,
              message: ''
            };
            return { ...lastUpdStatus };
          } catch (_) {
            // Try next source or fall through to offline state
          }
        }

        if (sawNoReleaseYet) {
          lastUpdStatus = {
            currentVersion: APP_VERSION,
            repoConfigured: true,
            state: 'up-to-date',
            source: sources[0].name,
            latestVersion: APP_VERSION,
            releaseUrl: sawFallbackPage,
            downloadUrl: sawFallbackPage,
            releaseNotes: '',
            message: ''
          };
          return { ...lastUpdStatus };
        }

        lastUpdStatus = {
          ...lastUpdStatus,
          repoConfigured: true,
          state: 'offline',
          message: ''
        };
        return { ...lastUpdStatus };
      },

      async installUpdate() {
        const target = lastUpdStatus.downloadUrl || lastUpdStatus.releaseUrl
          || (GITHUB_REPO ? `https://github.com/${GITHUB_REPO}/releases` : '');
        if (!target) {
          throw new Error('Release URL is not configured.');
        }
        openExternalUrl(target);
        return {
          ...lastUpdStatus,
          message: 'Opened browser to download the latest APK.'
        };
      },

      async openReleasePage() {
        const target = lastUpdStatus.releaseUrl
          || (GITHUB_REPO ? `https://github.com/${GITHUB_REPO}/releases` : '');
        if (target) openExternalUrl(target);
      }
    };
  }

  root.BAR3Mobile = {
    isNativeAndroid: hasCapacitorBle,
    isWebBleSupported: hasWebBle,
    createBackend: createMobileBackend,
    compareVersions,
    pickApkAssetUrl
  };
})(typeof window !== 'undefined' ? window : globalThis);
