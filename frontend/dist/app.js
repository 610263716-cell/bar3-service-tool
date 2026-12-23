(() => {
  'use strict';

  // ---- Unified Backend Bridge (Wails v2 Desktop | Capacitor Android APK | Win7 HTTP) ----
  const isWails = () => !!(window.go && window.go.main && window.go.main.App);
  const isNativeMobile = () => !!(window.BAR3Mobile && window.BAR3Mobile.isNativeAndroid());
  let mobileBackendInstance = null;

  async function httpJson(url, opts) {
    const res = await fetch(url, opts);
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt.trim() || `HTTP ${res.status}`);
    }
    return res.json();
  }

  function getActiveMobile() {
    if (!mobileBackendInstance && window.BAR3Mobile) {
      mobileBackendInstance = window.BAR3Mobile.createBackend(
        (p) => handleDiagProgress(p),
        () => {
          state.connected = false;
          state.deviceLabel = '';
          updateConnUI();
          showToast(state.lang === 'zh' ? 'BAR3 蓝牙连接已断开' : 'BAR3 Bluetooth disconnected');
        }
      );
    }
    return mobileBackendInstance;
  }

  const backend = {
    async getAppInfo() {
      if (isWails()) return window.go.main.App.GetAppInfo();
      if (isNativeMobile()) return getActiveMobile().getAppInfo();
      try {
        return await httpJson('/api/info');
      } catch (_) {
        if (window.BAR3Mobile) return getActiveMobile().getAppInfo();
        throw new Error('No backend available');
      }
    },
    async listDevices(channel) {
      if (isWails()) return window.go.main.App.ListDevices(channel);
      if (mobileBackendInstance) return mobileBackendInstance.listDevices(channel);
      return httpJson(`/api/devices?channel=${encodeURIComponent(channel)}`);
    },
    async connect(channel, id, name) {
      if (isWails()) return window.go.main.App.Connect(channel, id, name);
      if (mobileBackendInstance) return mobileBackendInstance.connect(channel, id, name);
      return httpJson('/api/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, id, name })
      });
    },
    async disconnect() {
      if (isWails()) return window.go.main.App.Disconnect();
      if (mobileBackendInstance) return mobileBackendInstance.disconnect();
      return httpJson('/api/disconnect', { method: 'POST' });
    },
    async readAll() {
      if (isWails()) return window.go.main.App.ReadAll();
      if (mobileBackendInstance) return mobileBackendInstance.readAll();
      return httpJson('/api/read-all', { method: 'POST' });
    },
    async activatePasscode(code) {
      if (isWails()) return window.go.main.App.ActivatePasscode(code);
      if (mobileBackendInstance) return mobileBackendInstance.activatePasscode(code);
      return httpJson('/api/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code })
      });
    },
    async buildReportText(lang) {
      if (isWails()) return window.go.main.App.BuildReportText(lang);
      if (mobileBackendInstance) return mobileBackendInstance.buildReportText(lang);
      const r = await httpJson(`/api/report?lang=${encodeURIComponent(lang)}`);
      return r.text || '';
    },
    async exportReportFile(lang) {
      if (isWails()) return window.go.main.App.ExportReportFile(lang);
      if (mobileBackendInstance) return mobileBackendInstance.exportReportFile(lang);
      const txt = await this.buildReportText(lang);
      if (!txt) throw new Error('No report data');
      const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `BAR3_${(state.snap && state.snap.ppid) || 'UNIT'}.txt`;
      a.click();
      URL.revokeObjectURL(a.href);
      return a.download;
    },
    async getUpdaterStatus() {
      if (isWails()) return window.go.main.App.GetUpdaterStatus();
      if (mobileBackendInstance) return mobileBackendInstance.getUpdaterStatus();
      return httpJson('/api/updater/status');
    },
    async checkForUpdate() {
      if (isWails()) return window.go.main.App.CheckForUpdate();
      if (mobileBackendInstance) return mobileBackendInstance.checkForUpdate();
      return httpJson('/api/updater/check', { method: 'POST' });
    },
    async installUpdate() {
      if (isWails()) return window.go.main.App.InstallUpdate();
      if (mobileBackendInstance) return mobileBackendInstance.installUpdate();
      throw new Error('Auto-install requires the standard desktop build; please open the release page to download.');
    },
    async openReleasePage() {
      if (isWails()) return window.go.main.App.OpenReleasePage();
      if (mobileBackendInstance) return mobileBackendInstance.openReleasePage();
      return httpJson('/api/updater/open', { method: 'POST' });
    }
  };

  // ---- Bilingual i18n Dictionary (Default EN, one-click ZH) ----
  const I18N = {
    en: {
      subtitle: 'Distributor Diagnostics & PAYG Activation',
      disconnected: 'Disconnected',
      connected: 'Connected',
      chBle: 'Bluetooth LE',
      chSerial: 'Serial COM',
      chHid: 'USB HID',
      clickScan: 'Click Scan / Refresh to find BAR3...',
      noDevices: 'No BAR3 devices found',
      scan: 'Scan',
      scanning: 'Scanning...',
      refresh: 'Refresh',
      connect: 'Connect',
      disconnect: 'Disconnect',
      connecting: 'Connecting...',
      readAll: 'Read ALL',
      reading: 'Reading...',
      kpiBattery: 'Battery & Health',
      kpiPayg: 'PAYG & Output',
      kpiPower: 'Live Power',
      kpiAlarms: 'System Health',
      notRead: 'Not Read',
      allClear: 'ALL CLEAR',
      activeAlarmFmt: (n) => `${n} Active Alarm${n > 1 ? 's' : ''}`,
      histCountFmt: (n) => `History: ${n} record${n === 1 ? '' : 's'}`,
      waitingDevice: 'Connect & click Read ALL',
      secIdentity: 'Device Identity & PAYG',
      lblHwVer: 'Hardware Version',
      lblBootCnt: 'Boot / Reset Count',
      lblLvc: 'Last Valid Code (LVC)',
      lblCycles: 'Battery Cycles',
      lblRuntime: 'Runtime (Run / Dis / Chg)',
      secActivate: 'PAYG Passcode Activation',
      activateHint: 'Enter 12-digit unlock/top-up code (or 8888 when locked).',
      activate: 'Activate',
      secTelemetry: 'Electrical Telemetry & Energy',
      tVbat: 'Battery (Raw / Comp)',
      tPv: 'Solar / 18V Input',
      tTypeC: 'Type-C (PD) Port',
      tUsbA: 'USB-A 5V Port',
      tAuxTv: 'Aux Lamp / TV 12V',
      tTotalI: 'Total Dis / Bat Chg',
      energyTitle: 'Cumulative Energy',
      eSolar: 'Solar PV In',
      eAc: 'Type-C AC In',
      eLamp: 'Lighting Out',
      eUsb: 'USB Out',
      lampRuntimeTitle: 'Lamp Runtime',
      unitMin: 'min',
      gearNight: 'Night',
      gearMid: 'Mid',
      gearHigh: 'High',
      secFaults: 'Fault Diagnosis Center',
      tabActive: 'Active Alarms',
      tabHistory: 'History (SSC)',
      tabEvents: 'Event Log',
      emptyRead: 'Connect a BAR3 unit and click Read ALL to inspect live alarms.',
      noActiveAlarms: 'No active alarms — all protection circuits normal.',
      emptyHist: 'No historical fault records stored.',
      emptyEvents: 'No blackbox events recorded.',
      bleTip: 'Tip: Touch any key (or hold DEL 3s for bLE) to open the 60s BLE window.',
      serialTip: 'Serial 115200 8N1 (single-wire echo automatically filtered).',
      copyWhatsapp: 'Copy for WhatsApp',
      exportTxt: 'Export Report (.txt)',
      shareReport: 'Share Report',
      copied: 'Copied to clipboard!',
      exported: 'Report exported:',
      sharedToast: 'Share sheet opened',
      healthy: 'Healthy',
      aging: 'Aging',
      replace: 'Replace Soon',
      charging: 'CHARGING',
      discharging: 'DISCHARGING',
      standby: 'STANDBY',
      battStates: ['LVC Cutoff', 'Low (Night Only)', 'Normal', 'Full'],
      outOn: 'OUT: ON',
      outOff: 'OUT: OFF',
      totalDaysFmt: (d) => `${d}d total`,
      lastReadFmt: (t, ch) => `Last Read: ${t} (${ch.toUpperCase()})`,
      checkUpdate: 'Check Update',
      updAvailableBtn: (v) => `Update v${v}`,
      updTitle: 'Software Update',
      updCurrent: 'Current Version',
      updLatest: 'Latest Version',
      updSource: 'Update Source',
      updNotes: 'Release Notes',
      updOpenPage: 'Release Page',
      updCheckNow: 'Check Now',
      updChecking: 'Checking...',
      updInstall: 'Download & Restart',
      updInstallMobile: 'Download APK',
      updInstalling: 'Downloading...',
      updMobileOpening: 'Opening browser to download APK...',
      updNotConfigured: 'Release repository is not configured yet. Once GitHub / GitCode repo is set, dual-source auto-update will work automatically.',
      updIdleHint: 'Click "Check Now" to check for updates from GitHub / GitCode.',
      updUpToDate: 'You are already running the latest version.',
      updOffline: 'Offline or update server unreachable. You can continue using the tool offline.',
      updReadyFmt: (v) => `New version v${v} is ready to download and install.`,
      updReadyMobileFmt: (v) => `New version v${v} is available. Tap "Download APK" to download and install over the current app.`,
      stages: {
        identity: 'Reading device info...',
        payg: 'Reading PAYG status...',
        telemetry: 'Reading battery & power...',
        faults: 'Checking faults & logs...'
      }
    },
    zh: {
      subtitle: '非洲代理商诊断与 PAYG 激活工具',
      disconnected: '未连接',
      connected: '已连接',
      chBle: '蓝牙 BLE',
      chSerial: '串口 COM',
      chHid: '免驱 HID',
      clickScan: '点击“扫描/刷新”查找 BAR3 设备...',
      noDevices: '未发现 BAR3 设备',
      scan: '扫描',
      scanning: '扫描中...',
      refresh: '刷新',
      connect: '连接',
      disconnect: '断开',
      connecting: '连接中...',
      readAll: '一键读取',
      reading: '读取中...',
      kpiBattery: '电池与健康度',
      kpiPayg: 'PAYG 授权状态',
      kpiPower: '实时充放电功率',
      kpiAlarms: '整机诊断状态',
      notRead: '尚未读取',
      allClear: '一切正常',
      activeAlarmFmt: (n) => `${n} 项当前报警`,
      histCountFmt: (n) => `历史记录：${n} 条`,
      waitingDevice: '连接设备后点击“一键读取”',
      secIdentity: '设备身份与 PAYG 信息',
      lblHwVer: '硬件版本',
      lblBootCnt: '累计开机/复位次数',
      lblLvc: '最近有效密码 (LVC)',
      lblCycles: '电池循环次数',
      lblRuntime: '累计时长 (运行/放电/充电)',
      secActivate: 'PAYG 密码激活 / 充值',
      activateHint: '输入 12 位解锁/充值码（锁机时可输演示码 8888）。',
      activate: '立即激活',
      secTelemetry: '实时电参数与累计能量',
      tVbat: '电池电压（实测 / 补偿）',
      tPv: '18V / 太阳能输入',
      tTypeC: 'Type-C (PD) 端口',
      tUsbA: 'USB-A 5V 端口',
      tAuxTv: '副灯口 / TV 12V 电流',
      tTotalI: '总放电 / 电池充电电流',
      energyTitle: '累计充放电能量',
      eSolar: '太阳能充入',
      eAc: 'Type-C 充入',
      eLamp: '照明放出',
      eUsb: 'USB 放出',
      lampRuntimeTitle: '主灯累计时长',
      unitMin: '分钟',
      gearNight: '夜灯',
      gearMid: '普亮',
      gearHigh: '高亮',
      secFaults: '故障诊断中心',
      tabActive: '当前报警',
      tabHistory: '历史故障 (SSC)',
      tabEvents: '黑匣子事件',
      emptyRead: '请连接 BAR3 后点击“一键读取”查看实时报警。',
      noActiveAlarms: '当前无活动报警 — 各项保护状态正常。',
      emptyHist: '暂无历史故障记录。',
      emptyEvents: '暂无黑匣子事件记录。',
      bleTip: '提示：触碰 BAR3 任意键（或长按删除键 3 秒显示 bLE）即可开启 60 秒蓝牙广播。',
      serialTip: '串口 115200 8N1（已自动过滤单线串口本地回显）。',
      copyWhatsapp: '复制报修摘要 (WhatsApp)',
      exportTxt: '导出报告 (.txt)',
      shareReport: '分享报告',
      copied: '已复制到剪贴板！',
      exported: '报告已导出：',
      sharedToast: '已调起系统分享',
      healthy: '健康良好',
      aging: '轻度老化',
      replace: '建议更换',
      charging: '充电中',
      discharging: '放电中',
      standby: '待机中',
      battStates: ['欠压保护', '低电限夜灯', '正常', '满电'],
      outOn: '输出: 开启',
      outOff: '输出: 关闭',
      totalDaysFmt: (d) => `累计 ${d} 天`,
      lastReadFmt: (t, ch) => `最近读取：${t}（${ch.toUpperCase()}）`,
      checkUpdate: '检查更新',
      updAvailableBtn: (v) => `更新 v${v}`,
      updTitle: '检查软件更新',
      updCurrent: '当前版本',
      updLatest: '最新版本',
      updSource: '更新源',
      updNotes: '更新说明',
      updOpenPage: '打开发布页',
      updCheckNow: '立即检查',
      updChecking: '正在检查...',
      updInstall: '下载并重启更新',
      updInstallMobile: '下载最新安装包',
      updInstalling: '正在下载...',
      updMobileOpening: '正在拉起浏览器下载最新 APK，下载完成后点击通知栏安装即可。',
      updNotConfigured: '暂未配置发布仓库地址。后续填入 GitCode / GitHub 仓库后，将自动启用国内外双源在线更新与 SHA256 校验。',
      updIdleHint: '点击“立即检查”检测 GitCode / GitHub 最新版本。',
      updUpToDate: '当前已是最新版本，无需更新。',
      updOffline: '当前处于离线状态或更新源暂不可达，不影响正常离线诊断使用。',
      updReadyFmt: (v) => `发现新版本 v${v}，支持一键下载校验并自动重启更新。`,
      updReadyMobileFmt: (v) => `发现新版本 v${v}，点击“下载最新安装包”将拉起浏览器下载 APK 并覆盖安装。`,
      stages: {
        identity: '正在读取设备信息...',
        payg: '正在读取 PAYG 授权...',
        telemetry: '正在读取电池与电参数...',
        faults: '正在检查故障与日志...'
      }
    }
  };

  const state = {
    lang: 'en',
    channel: 'ble',
    devices: [],
    connected: false,
    deviceLabel: '',
    snap: null,
    activeTab: 'active',
    busy: false,
    mobileMode: false,
    updStatus: null,
    updBusy: false,
    promptedVersion: ''
  };

  const $ = (id) => document.getElementById(id);
  const t = (key) => I18N[state.lang][key];

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function applyLanguage(lang) {
    state.lang = lang;
    $('langEnBtn').classList.toggle('active', lang === 'en');
    $('langZhBtn').classList.toggle('active', lang === 'zh');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (I18N[lang][k] && typeof I18N[lang][k] === 'string') {
        el.textContent = I18N[lang][k];
      }
    });
    updateChannelControls();
    updateExportButtonLabel();
    updateConnUI();
    if (state.snap) renderSnapshot(state.snap);
    if (state.updStatus) {
      handleUpdaterStatus(state.updStatus);
      renderUpdaterModal(state.updStatus);
    }
  }

  function updateExportButtonLabel() {
    const lbl = $('exportReportBtn') && $('exportReportBtn').querySelector('span[data-i18n]');
    if (lbl) {
      lbl.textContent = state.mobileMode ? t('shareReport') : t('exportTxt');
    }
  }

  function updateChannelControls() {
    $('scanBtnLabel').textContent = state.channel === 'ble' ? t('scan') : t('refresh');
    $('bleTipText').textContent = state.channel === 'ble' ? t('bleTip') : t('serialTip');
  }

  function updateConnUI() {
    const ind = $('connIndicator');
    const cbtn = $('connectBtn');
    if (state.connected) {
      ind.classList.add('connected');
      $('connStatusText').textContent = `${t('connected')} · ${state.deviceLabel}`;
      cbtn.textContent = t('disconnect');
      cbtn.className = 'btn btn-danger-outline';
    } else {
      ind.classList.remove('connected');
      $('connStatusText').textContent = t('disconnected');
      cbtn.textContent = t('connect');
      cbtn.className = 'btn btn-outline-primary';
    }
    $('readAllBtn').disabled = !state.connected || state.busy;
    $('activateBtn').disabled = !state.connected || state.busy;
    $('copyReportBtn').disabled = !state.snap;
    $('exportReportBtn').disabled = !state.snap;
  }

  function renderDeviceOptions() {
    const sel = $('deviceSelect');
    sel.innerHTML = '';
    if (!state.devices.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = t('noDevices');
      sel.appendChild(opt);
      return;
    }
    state.devices.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.details ? `${d.name}  (${d.details})` : d.name;
      sel.appendChild(opt);
    });
  }

  async function scanDevices() {
    if (state.busy) return;
    state.busy = true;
    $('scanSpinner').classList.remove('hidden');
    $('scanBtn').disabled = true;
    $('scanBtnLabel').textContent = state.channel === 'ble' ? t('scanning') : t('refresh');
    try {
      const list = await backend.listDevices(state.channel);
      state.devices = Array.isArray(list) ? list : [];
      renderDeviceOptions();
      if (state.devices.length > 0) {
        showToast(state.lang === 'zh'
          ? `发现 ${state.devices.length} 个设备`
          : `Found ${state.devices.length} device(s)`);
      } else {
        showToast(t('noDevices'));
      }
    } catch (err) {
      showToast(String(err.message || err));
    } finally {
      state.busy = false;
      $('scanSpinner').classList.add('hidden');
      $('scanBtn').disabled = false;
      updateChannelControls();
      updateConnUI();
    }
  }

  async function toggleConnect() {
    if (state.busy) return;
    if (state.connected) {
      try {
        await backend.disconnect();
      } catch (_) {}
      state.connected = false;
      state.deviceLabel = '';
      updateConnUI();
      return;
    }

    const id = $('deviceSelect').value;
    if (!id) {
      showToast(t('clickScan'));
      return;
    }
    const dev = state.devices.find((d) => d.id === id);
    state.busy = true;
    $('connectBtn').disabled = true;
    $('connectBtn').textContent = t('connecting');
    try {
      const res = await backend.connect(state.channel, id, dev ? dev.name : id);
      state.connected = !!res.connected;
      state.deviceLabel = res.deviceLabel || (dev ? dev.name : id);
      updateConnUI();
      showToast(`${t('connected')}: ${state.deviceLabel}`);
      // Auto-trigger Read ALL right after connecting for zero-friction UX
      await runReadAll();
    } catch (err) {
      state.connected = false;
      state.deviceLabel = '';
      showToast(String(err.message || err));
    } finally {
      state.busy = false;
      $('connectBtn').disabled = false;
      updateConnUI();
    }
  }

  async function runReadAll() {
    if (!state.connected) return;
    state.busy = true;
    updateConnUI();
    $('progressWrap').classList.remove('hidden');
    $('progressBar').style.width = '8%';
    $('progressText').textContent = t('reading');
    $('readAllLabel').textContent = t('reading');
    try {
      const snap = await backend.readAll();
      state.snap = snap;
      renderSnapshot(snap);
      $('progressBar').style.width = '100%';
    } catch (err) {
      showToast(String(err.message || err));
    } finally {
      state.busy = false;
      $('readAllLabel').textContent = t('readAll');
      setTimeout(() => $('progressWrap').classList.add('hidden'), 450);
      updateConnUI();
    }
  }

  async function runActivate() {
    const code = $('passcodeInput').value.trim();
    const fb = $('activateFeedback');
    fb.className = 'feedback-banner hidden';
    if (!state.connected) return;
    state.busy = true;
    updateConnUI();
    try {
      const res = await backend.activatePasscode(code);
      const msg = state.lang === 'zh' ? res.messageZh : res.messageEn;
      fb.textContent = msg;
      fb.className = `feedback-banner ${res.ok ? 'ok' : (res.status === 'duplicate' ? 'warn' : 'err')}`;
      if (res.ok) {
        $('passcodeInput').value = '';
        updateDigitCounter();
        // Refresh full snapshot so PAYG status updates immediately
        const snap = await backend.readAll();
        state.snap = snap;
        renderSnapshot(snap);
      }
    } catch (err) {
      fb.textContent = String(err.message || err);
      fb.className = 'feedback-banner err';
    } finally {
      state.busy = false;
      updateConnUI();
    }
  }

  function renderSnapshot(s) {
    const zh = state.lang === 'zh';

    // KPI 1: Battery & Health
    $('kpiSoc').textContent = `${s.socPct}%`;
    $('kpiVbat').textContent = `${(s.vbatRawMv / 1000).toFixed(2)} V`;
    $('kpiCap').textContent = `${s.remCapMah}/${s.fullCapMah} mAh`;
    $('kpiSoh').textContent = `SOH ${s.sohPct}%`;
    const fill = $('battBarFill');
    fill.style.width = `${Math.max(0, Math.min(100, s.socPct))}%`;
    fill.style.background = s.socPct < 15 ? 'var(--red)' : (s.socPct < 35 ? 'var(--amber)' : 'var(--emerald)');

    const sohB = $('sohBadge');
    if (s.sohPct >= 85) {
      sohB.className = 'badge badge-green'; sohB.textContent = t('healthy');
    } else if (s.sohPct >= 70) {
      sohB.className = 'badge badge-amber'; sohB.textContent = t('aging');
    } else {
      sohB.className = 'badge badge-red'; sohB.textContent = t('replace');
    }

    // KPI 2: PAYG
    const pBadge = $('paygModeBadge');
    pBadge.textContent = s.paygState || '--';
    pBadge.className = `badge ${s.paygState === 'FREE' ? 'badge-green' : 'badge-blue'}`;
    $('kpiRemaining').textContent = s.remainingText || '--';
    const oBadge = $('outputStateBadge');
    if (s.outputState === 'ENABLED') {
      oBadge.textContent = t('outOn');
      oBadge.className = 'badge badge-green';
    } else if (s.outputState) {
      oBadge.textContent = t('outOff');
      oBadge.className = 'badge badge-red';
    } else {
      oBadge.textContent = '--';
      oBadge.className = 'badge badge-neutral';
    }
    $('kpiTotalDays').textContent = I18N[state.lang].totalDaysFmt(s.totalDays);

    // KPI 3: Live Power Flow (fallback to Vbat*I when >ENERGY< instant power is 0)
    const pfBadge = $('powerFlowBadge');
    const chgW = s.pin01W > 0 ? (s.pin01W / 10) : ((s.vbatRawMv * s.batChgMa) / 1e6);
    const disW = s.pout01W > 0 ? (s.pout01W / 10) : ((s.vbatRawMv * s.totalDisMa) / 1e6);
    if (s.batChgMa > 30 || s.pin01W > 0) {
      pfBadge.className = 'badge badge-green'; pfBadge.textContent = t('charging');
      $('kpiLivePower').textContent = `+${chgW.toFixed(1)} W`;
    } else if (s.totalDisMa > 30 || s.pout01W > 0) {
      pfBadge.className = 'badge badge-blue'; pfBadge.textContent = t('discharging');
      $('kpiLivePower').textContent = disW >= 0.05 ? `-${disW.toFixed(1)} W` : '0.0 W';
    } else {
      pfBadge.className = 'badge badge-neutral'; pfBadge.textContent = t('standby');
      $('kpiLivePower').textContent = '0.0 W';
    }
    $('kpiPvMini').textContent = `PV ${(s.pvMv / 1000).toFixed(1)}V`;
    $('kpiTypeCMini').textContent = `C ${(s.typeCMv / 1000).toFixed(1)}V`;
    $('kpiUsbAMini').textContent = `A ${(s.usbAMv / 1000).toFixed(1)}V`;

    // KPI 4: System Health & Alarms
    const activeFaults = s.activeFaults || [];
    const histFaults = s.historyFaults || [];
    const alarmCard = $('alarmKpiCard');
    $('fltHexBadge').textContent = `FLT ${s.faultMaskHex || '0000'}`;
    alarmCard.classList.remove('state-ok', 'state-warn', 'state-alarm');
    if (activeFaults.length === 0) {
      alarmCard.classList.add('state-ok');
      $('kpiAlarmHeadline').textContent = t('allClear');
      $('fltHexBadge').className = 'badge badge-green mono';
    } else {
      const hasErr = activeFaults.some((f) => f.severity === 'error');
      alarmCard.classList.add(hasErr ? 'state-alarm' : 'state-warn');
      $('kpiAlarmHeadline').textContent = I18N[state.lang].activeAlarmFmt(activeFaults.length);
      $('fltHexBadge').className = `badge ${hasErr ? 'badge-red' : 'badge-amber'} mono`;
    }
    $('kpiHistSummary').textContent = I18N[state.lang].histCountFmt(histFaults.length);

    // Identity
    $('fwVerTag').textContent = `FW V${s.firmwareVer || '--'}`;
    $('valPPID').textContent = s.ppid || '--';
    $('valOPID').textContent = s.opid || '--';
    $('valUN').textContent = s.un || '--';
    $('valHVER').textContent = s.hardwareVer || '--';
    $('valPOT').textContent = String(s.bootCount);
    $('valLVC').textContent = s.lastValidCode || '--';
    $('valCycles').textContent = `${s.cycleCount} (${(s.cycleTenths / 10).toFixed(1)})`;
    $('valRuntime').textContent = `${(s.runMin / 60).toFixed(1)}/${(s.disMin / 60).toFixed(1)}/${(s.chgMin / 60).toFixed(1)} h`;

    // Telemetry
    const bNames = I18N[state.lang].battStates;
    $('battStateTag').textContent = bNames[s.battState] || `B${s.battState}`;
    $('battStateTag').className = `badge ${s.battState === 0 ? 'badge-red' : (s.battState === 1 ? 'badge-amber' : 'badge-green')}`;
    $('tVbatVal').textContent = `${(s.vbatRawMv / 1000).toFixed(2)} / ${(s.vbatCompMv / 1000).toFixed(2)} V`;
    $('tPvVal').textContent = `${(s.pvMv / 1000).toFixed(2)} V (${s.inChgMa} mA)`;
    $('tTypeCVal').textContent = `${(s.typeCMv / 1000).toFixed(2)} V (${s.pdDisMa} mA)`;
    $('tUsbAVal').textContent = `${(s.usbAMv / 1000).toFixed(2)} V (${s.usbAMa} mA)`;
    $('tAuxTvVal').textContent = `${s.auxLampMa} / ${s.tv12VMa} mA`;
    $('tTotalIVal').textContent = `${s.totalDisMa} / ${s.batChgMa} mA`;

    $('ePvWh').textContent = `${(s.pvChg01Wh / 10).toFixed(1)} Wh`;
    $('eAcWh').textContent = `${(s.acChg01Wh / 10).toFixed(1)} Wh`;
    $('eLampWh').textContent = `${(s.lampDis01Wh / 10).toFixed(1)} Wh`;
    $('eUsbWh').textContent = `${(s.usbDis01Wh / 10).toFixed(1)} Wh`;
    $('lampMinNight').textContent = String(s.lampMinNight);
    $('lampMinMid').textContent = String(s.lampMinMid);
    $('lampMinHigh').textContent = String(s.lampMinHigh);

    // Fault Diagnosis Tabs
    $('tabActiveCount').textContent = String(activeFaults.length);
    $('tabHistoryCount').textContent = String(histFaults.length);
    const events = s.recentEvents || [];
    $('tabEventsCount').textContent = String(events.length);

    renderFaultList($('faultTabActive'), activeFaults, t('noActiveAlarms'), true);
    renderFaultList($('faultTabHistory'), histFaults, t('emptyHist'), false);
    renderEventsList($('faultTabEvents'), events);

    $('lastReadLabel').textContent = I18N[state.lang].lastReadFmt(s.timestamp, s.channel);
    $('copyReportBtn').disabled = false;
    $('exportReportBtn').disabled = false;
  }

  function renderFaultList(container, items, emptyText, isOkEmpty) {
    container.innerHTML = '';
    if (!items || !items.length) {
      const div = document.createElement('div');
      div.className = `empty-state ${isOkEmpty ? 'ok' : ''}`;
      div.textContent = emptyText;
      container.appendChild(div);
      return;
    }
    const zh = state.lang === 'zh';
    items.forEach((f) => {
      const card = document.createElement('div');
      card.className = `fault-item sev-${f.severity || 'info'}`;
      card.innerHTML = `
        <div class="fault-top">
          <span class="fault-code mono">${escapeHtml(f.code)}</span>
          <span class="fault-title">${escapeHtml(zh ? f.titleZh : f.titleEn)}</span>
        </div>
        <div class="fault-advice">${escapeHtml(zh ? f.adviceZh : f.adviceEn)}</div>
      `;
      container.appendChild(card);
    });
  }

  function renderEventsList(container, events) {
    container.innerHTML = '';
    if (!events || !events.length) {
      const div = document.createElement('div');
      div.className = 'empty-state';
      div.textContent = t('emptyEvents');
      container.appendChild(div);
      return;
    }
    const zh = state.lang === 'zh';
    events.slice().reverse().forEach((ev) => {
      const card = document.createElement('div');
      card.className = 'fault-item sev-info';
      card.innerHTML = `
        <div class="fault-top">
          <span class="fault-code mono">0x${escapeHtml(ev.eventHex)}</span>
          <span class="fault-title">${escapeHtml(zh ? ev.titleZh : ev.titleEn)}</span>
          <span class="badge badge-neutral mono" style="margin-left:auto">${ev.vbatV.toFixed(2)} V · arg=${ev.arg}</span>
        </div>
      `;
      container.appendChild(card);
    });
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function updateDigitCounter() {
    const digits = ($('passcodeInput').value || '').replace(/\D/g, '');
    $('digitCountBadge').textContent = `${digits.length} / 12`;
    $('digitCountBadge').className = `badge mono ${(digits.length === 12 || digits === '8888') ? 'badge-green' : 'badge-neutral'}`;
  }

  function handleUpdaterStatus(st) {
    if (!st) return;
    state.updStatus = st;
    const btn = $('updateTriggerBtn');
    const dot = $('updateDot');
    const icon = $('updateIcon');
    const txt = $('updateBtnText');
    if (st.state === 'available' && st.latestVersion) {
      btn.classList.add('has-update');
      dot.classList.remove('hidden');
      icon.classList.add('hidden');
      txt.textContent = I18N[state.lang].updAvailableBtn(st.latestVersion);
    } else {
      btn.classList.remove('has-update');
      dot.classList.add('hidden');
      icon.classList.remove('hidden');
      txt.textContent = t('checkUpdate');
    }
    if (!$('updateModal').classList.contains('hidden')) {
      renderUpdaterModal(st);
    }
  }

  function renderUpdaterModal(st) {
    const s = st || { currentVersion: '0.1.0', repoConfigured: false, state: 'idle' };
    $('updCurrentVer').textContent = `v${s.currentVersion || '0.1.0'}`;
    $('updLatestVer').textContent = s.latestVersion ? `v${s.latestVersion}` : '--';
    $('updSourceVal').textContent = s.source
      ? (s.source === 'github' ? 'GitHub' : (s.source === 'gitcode' ? 'GitCode' : s.source))
      : 'GitHub / GitCode';

    const box = $('updStatusBox');
    const spin = $('updStatusSpinner');
    const text = $('updStatusText');
    const progWrap = $('updProgressWrap');
    const notesWrap = $('updNotesWrap');
    const openBtn = $('updOpenPageBtn');
    const installBtn = $('updInstallBtn');
    const checkBtn = $('updCheckBtn');

    box.className = 'upd-status-box';
    spin.classList.add('hidden');
    progWrap.classList.add('hidden');
    installBtn.classList.add('hidden');
    openBtn.classList.toggle('hidden', !s.releaseUrl);

    if (!s.repoConfigured && (s.state === 'idle' || s.state === 'error' || !s.state)) {
      box.classList.add('info');
      text.textContent = t('updNotConfigured');
    } else if (s.state === 'checking') {
      box.classList.add('info');
      spin.classList.remove('hidden');
      text.textContent = t('updChecking');
    } else if (s.state === 'downloading') {
      box.classList.add('info');
      spin.classList.remove('hidden');
      text.textContent = s.message || t('updInstalling');
      progWrap.classList.remove('hidden');
      const pct = Math.max(0, Math.min(100, s.progressPct || 0));
      $('updProgressBar').style.width = `${pct}%`;
      $('updProgressPct').textContent = `${pct}%`;
    } else if (s.state === 'available') {
      box.classList.add('ok');
      text.textContent = state.mobileMode
        ? I18N[state.lang].updReadyMobileFmt(s.latestVersion)
        : I18N[state.lang].updReadyFmt(s.latestVersion);
      installBtn.textContent = state.mobileMode ? t('updInstallMobile') : t('updInstall');
      installBtn.classList.remove('hidden');
    } else if (s.state === 'up-to-date') {
      box.classList.add('ok');
      text.textContent = s.message || t('updUpToDate');
    } else if (s.state === 'offline') {
      box.classList.add('warn');
      text.textContent = t('updOffline');
    } else if (s.state === 'error') {
      box.classList.add('err');
      text.textContent = s.message || 'Update check failed.';
    } else {
      text.textContent = t('updIdleHint');
    }

    if (s.releaseNotes && s.releaseNotes.trim()) {
      notesWrap.classList.remove('hidden');
      $('updNotesText').textContent = s.releaseNotes.trim();
    } else {
      notesWrap.classList.add('hidden');
    }

    checkBtn.disabled = state.updBusy;
    installBtn.disabled = state.updBusy;
  }

  async function openUpdateModal() {
    $('updateModal').classList.remove('hidden');
    try {
      const st = await backend.getUpdaterStatus();
      handleUpdaterStatus(st);
      renderUpdaterModal(st);
    } catch (_) {
      renderUpdaterModal(state.updStatus);
    }
  }

  function closeUpdateModal() {
    if (state.updBusy) return;
    $('updateModal').classList.add('hidden');
  }

  async function runCheckUpdate() {
    if (state.updBusy) return;
    state.updBusy = true;
    renderUpdaterModal({ ...(state.updStatus || {}), repoConfigured: state.updStatus ? state.updStatus.repoConfigured : true, state: 'checking' });
    try {
      const st = await backend.checkForUpdate();
      handleUpdaterStatus(st);
      renderUpdaterModal(st);
    } catch (err) {
      renderUpdaterModal({ ...(state.updStatus || {}), repoConfigured: true, state: 'error', message: String(err.message || err) });
    } finally {
      state.updBusy = false;
      renderUpdaterModal(state.updStatus);
    }
  }

  async function runInstallUpdate() {
    if (state.updBusy) return;
    if (state.mobileMode) {
      try {
        await backend.installUpdate();
        showToast(t('updMobileOpening'));
      } catch (err) {
        renderUpdaterModal({ ...(state.updStatus || {}), state: 'error', message: String(err.message || err) });
      }
      return;
    }
    state.updBusy = true;
    renderUpdaterModal({ ...(state.updStatus || {}), state: 'downloading', progressPct: 5 });
    const poll = setInterval(async () => {
      try {
        const st = await backend.getUpdaterStatus();
        if (st) renderUpdaterModal(st);
      } catch (_) {}
    }, 300);
    try {
      const st = await backend.installUpdate();
      handleUpdaterStatus(st);
      renderUpdaterModal(st);
      if (st && st.message) showToast(st.message);
    } catch (err) {
      renderUpdaterModal({ ...(state.updStatus || {}), state: 'error', message: String(err.message || err) });
    } finally {
      clearInterval(poll);
      state.updBusy = false;
      renderUpdaterModal(state.updStatus);
    }
  }

  // ---- Wire Events ----
  $('langEnBtn').addEventListener('click', () => applyLanguage('en'));
  $('langZhBtn').addEventListener('click', () => applyLanguage('zh'));

  document.querySelectorAll('#channelSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled || state.connected) return;
      document.querySelectorAll('#channelSeg .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.channel = btn.getAttribute('data-channel');
      state.devices = [];
      renderDeviceOptions();
      updateChannelControls();
      if (state.channel === 'serial') {
        scanDevices();
      }
    });
  });

  $('scanBtn').addEventListener('click', scanDevices);
  $('connectBtn').addEventListener('click', toggleConnect);
  $('readAllBtn').addEventListener('click', runReadAll);
  $('activateBtn').addEventListener('click', runActivate);
  $('passcodeInput').addEventListener('input', updateDigitCounter);
  $('passcodeInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !$('activateBtn').disabled) runActivate();
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab');
      state.activeTab = target;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('faultTabActive').classList.toggle('hidden', target !== 'active');
      $('faultTabHistory').classList.toggle('hidden', target !== 'history');
      $('faultTabEvents').classList.toggle('hidden', target !== 'events');
    });
  });

  document.querySelectorAll('.icon-copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const val = $(btn.getAttribute('data-copy-target')).textContent.trim();
      if (!val || val === '--') return;
      try {
        await navigator.clipboard.writeText(val);
        showToast(`${t('copied')} (${val})`);
      } catch (_) {}
    });
  });

  $('copyReportBtn').addEventListener('click', async () => {
    if (!state.snap) return;
    try {
      const txt = await backend.buildReportText(state.lang);
      await navigator.clipboard.writeText(txt);
      showToast(t('copied'));
    } catch (err) {
      showToast(String(err.message || err));
    }
  });

  $('exportReportBtn').addEventListener('click', async () => {
    if (!state.snap) return;
    try {
      const saved = await backend.exportReportFile(state.lang);
      if (saved) {
        showToast(state.mobileMode ? t('sharedToast') : `${t('exported')} ${saved}`);
      }
    } catch (err) {
      showToast(String(err.message || err));
    }
  });

  $('updateTriggerBtn').addEventListener('click', openUpdateModal);
  $('appVersionBadge').addEventListener('click', openUpdateModal);
  $('closeUpdateModalBtn').addEventListener('click', closeUpdateModal);
  $('updateModal').addEventListener('click', (e) => {
    if (e.target === $('updateModal')) closeUpdateModal();
  });
  $('updCheckBtn').addEventListener('click', runCheckUpdate);
  $('updInstallBtn').addEventListener('click', runInstallUpdate);
  $('updOpenPageBtn').addEventListener('click', async () => {
    try {
      await backend.openReleasePage();
    } catch (err) {
      showToast(String(err.message || err));
    }
  });

  function handleDiagProgress(p) {
    if (!p || !p.total) return;
    const pct = Math.round((p.step / p.total) * 100);
    const stages = I18N[state.lang].stages || {};
    const stageLabel = stages[p.stage] || t('reading');
    $('progressBar').style.width = `${pct}%`;
    $('progressText').textContent = `${stageLabel} ${pct}%`;
  }

  // Wails runtime live progress & updater events
  if (window.runtime && window.runtime.EventsOn) {
    window.runtime.EventsOn('diag:progress', handleDiagProgress);
    window.runtime.EventsOn('updater:status', handleUpdaterStatus);
  }

  // ---- Init ----
  async function init() {
    applyLanguage('en');
    try {
      const info = await backend.getAppInfo();
      $('appVersionBadge').textContent = `v${info.version || '0.1.0'}`;
      if (info.win7Mode) $('win7Badge').classList.remove('hidden');
      if (info.mobileMode) {
        state.mobileMode = true;
        document.body.classList.add('mobile-app');
        state.channel = 'ble';
        updateChannelControls();
        updateExportButtonLabel();
      } else if (!info.bleAvailable) {
        $('chBleBtn').disabled = true;
        $('chBleBtn').classList.remove('active');
        $('chSerialBtn').classList.add('active');
        state.channel = 'serial';
        updateChannelControls();
        await scanDevices();
      }
      if (info.hidAvailable) {
        $('chHidBtn').disabled = false;
      }
      const upd = await backend.getUpdaterStatus();
      handleUpdaterStatus(upd);

      // Silent background check on mobile startup; auto-popup modal only when a newer release exists
      if (info.mobileMode) {
        setTimeout(async () => {
          try {
            const latest = await backend.checkForUpdate();
            handleUpdaterStatus(latest);
            if (latest && latest.state === 'available' && latest.latestVersion
              && state.promptedVersion !== latest.latestVersion) {
              state.promptedVersion = latest.latestVersion;
              renderUpdaterModal(latest);
              $('updateModal').classList.remove('hidden');
            }
          } catch (_) {}
        }, 1500);
      }
    } catch (err) {
      console.error('Init error:', err);
    }
  }

  init();
})();
