// Shared pure-JS BAR3 protocol parser, bilingual fault dictionary, and report formatter.
// Used on Android (Capacitor BLE) and Web Bluetooth, maintaining 100% parity with internal/bar3/*.go.
(function (root) {
  'use strict';

  const FLT_DICT = [
    {
      bit: 0x0001, code: '0001', severity: 'warning',
      titleEn: 'Low-Voltage Cutoff (LVC)', titleZh: '电池欠压保护（LVC）',
      adviceEn: 'Battery deeply discharged. Charge via 18V solar panel or Type-C PD until voltage recovers.',
      adviceZh: '电池已触发欠压锁存，请接入 18V 太阳能板或 Type-C 充电器补电恢复。'
    },
    {
      bit: 0x0002, code: '0002', severity: 'warning',
      titleEn: 'Low-Battery Port Cut (<=20%)', titleZh: '20% 低电端口保护（TV/USB 关断）',
      adviceEn: 'TV 12V & USB ports paused to reserve lamp power. Recharge battery above 25%.',
      adviceZh: '电量低于 20%，已自动关断 TV 与 USB 口以保照明，请及时充电。'
    },
    {
      bit: 0x0004, code: '0004', severity: 'warning',
      titleEn: 'Critical Battery (<=10% Night-Light Only)', titleZh: '10% 极低电（主灯限夜灯）',
      adviceEn: 'Main lamp restricted to night-light gear. Recharge battery soon.',
      adviceZh: '电量极低，主灯仅允许夜灯档，请尽快充电。'
    },
    {
      bit: 0x0008, code: '0008', severity: 'warning',
      titleEn: 'PAYG Credit Expired (Locked)', titleZh: 'PAYG 欠费锁定',
      adviceEn: 'Enter a valid 12-digit top-up/unlock passcode via Activate or keypad.',
      adviceZh: '设备剩余可用时间已耗尽，请通过下方“激活”输入有效 12 位充值/解锁码。'
    },
    {
      bit: 0x0010, code: '0010', severity: 'info',
      titleEn: 'High-Gear 1h Thermal/Power Derating', titleZh: '高亮 1 小时自动降功率中',
      adviceEn: 'Normal thermal/runtime protection after continuous high-brightness operation.',
      adviceZh: '高亮连续点亮满 1 小时后的正常降功率保护，非硬件故障。'
    },
    {
      bit: 0x0020, code: '0020', severity: 'error',
      titleEn: 'Power IC Communication / Sampling Fault', titleZh: '充放电芯片通信/采样异常',
      adviceEn: 'MCU cannot read battery/charger IC (SW6301). Inspect mainboard I2C / battery pack connection.',
      adviceZh: '主控无法读取充放电芯片或电池电压，请检查主板 I2C 通路及电池排线。'
    },
    {
      bit: 0x0040, code: '0040', severity: 'error',
      titleEn: 'Solar / 18V Input Over-Voltage (>25.5V)', titleZh: '18V/太阳能充电口输入过压（>25.5V）',
      adviceEn: 'Charging blocked for safety. Check if an incompatible high-voltage solar panel or adapter is connected.',
      adviceZh: '充电口电压超过 25.5V 已被拦截保护，请检查是否误接高压太阳能板（如 36V 板）或非标适配器。'
    },
    {
      bit: 0x0080, code: '0080', severity: 'error',
      titleEn: 'Charger Protection Tripped (OVP/OTP/Timeout)', titleZh: '充放电芯片充电保护异常',
      adviceEn: 'Charger IC triggered OVP, over/under-temperature, or timeout. Unplug charger, cool down, and verify input.',
      adviceZh: '充电芯片触发输入过压、高低温保护或超时，请拔掉充电器待温度恢复后复测。'
    },
    {
      bit: 0x0100, code: '0100', severity: 'error',
      titleEn: 'Type-C / Discharge Protection (OCP/SCP/OTP)', titleZh: '充放电芯片放电保护异常',
      adviceEn: 'Discharge path detected short-circuit, overload, VBUS/CC/DPDM OVP, or over-temp. Disconnect external load.',
      adviceZh: 'Type-C/主功率级触发过载、短路、过压或过温保护，请拔掉外部负载检查线缆是否短路。'
    },
    {
      bit: 0x0200, code: '0200', severity: 'error',
      titleEn: 'USB-A Output Under-Voltage / Overload (<4.3V)', titleZh: 'USB-A 输出欠压/过载（<4.3V）',
      adviceEn: 'USB-A 5V rail sagged below 4.3V. Unplug faulty phone cable or overloaded USB device.',
      adviceZh: 'USB-A 输出电压被拉低至 4.3V 以下，请拔掉外部手机线或排查负载短路/过载。'
    },
    {
      bit: 0x0400, code: '0400', severity: 'error',
      titleEn: 'Battery Over-Charge Protection', titleZh: '电池过充保护',
      adviceEn: 'Battery voltage exceeded safe limit during charging. Stop charging and inspect battery pack & charger.',
      adviceZh: '充电过程中电池电压超出安全上限，请断开充电并检查电池包保护板及充电电路。'
    },
    {
      bit: 0x0800, code: '0800', severity: 'error',
      titleEn: 'Main Lamp Auto-Calibration Fault', titleZh: '主灯自动校准/自学习异常',
      adviceEn: 'Lamp driver calibration failed. Inspect internal LED board or re-run factory calibration.',
      adviceZh: '主灯功率自学习未通过，请检查内部灯板回路是否开路/接触不良，或在满电无外载时重新校准。'
    }
  ];

  const SSC_DICT = {
    1: { code: '01', severity: 'warning', titleEn: 'Low Battery -> Night-Light Demotion', titleZh: '电池低电降为夜灯档', adviceEn: 'Normal protection when battery drops below 10%.', adviceZh: '电量低于 10% 时的正常降档保护。' },
    2: { code: '02', severity: 'info', titleEn: 'Reserved (Mid-Lamp Demotion)', titleZh: '预留（原普亮降档）', adviceEn: 'Legacy reserved code.', adviceZh: '兼容保留编号。' },
    3: { code: '03', severity: 'warning', titleEn: 'Battery Under-Voltage Cutoff (LVC)', titleZh: '电池欠压保护（LVC）', adviceEn: 'Battery discharged to cutoff threshold. Recharge unit.', adviceZh: '电池放至欠压门限，请及时充电。' },
    4: { code: '04', severity: 'error', titleEn: 'Battery Over-Voltage (>=14.8V)', titleZh: '电池过压（≥14.8V）', adviceEn: 'Static battery voltage too high. Check battery pack BMS.', adviceZh: '电池电压超过 14.8V，请检查电池包与保护板。' },
    5: { code: '05', severity: 'error', titleEn: 'USB-A Output Under-Voltage / Overload (<4.3V)', titleZh: 'USB-A 输出欠压/过载（<4.3V）', adviceEn: 'USB-A load pulled 5V rail below 4.3V for >=3s. Check external cable/device.', adviceZh: 'USB-A 带载电压持续低于 4.3V，请排查外接负载短路或过流。' },
    6: { code: '06', severity: 'warning', titleEn: '20% Low-Battery Port Protection', titleZh: '20% 低电端口保护关断', adviceEn: 'TV/USB ports auto-disabled at <=20% SOC.', adviceZh: '电量降至 20% 以下时自动关断外设端口。' },
    7: { code: '07', severity: 'info', titleEn: 'USB Current Low (Reserved)', titleZh: 'USB 电流过低（预留）', adviceEn: 'Legacy reserved code.', adviceZh: '兼容保留编号。' },
    8: { code: '08', severity: 'info', titleEn: 'Normal Power-On Reset', titleZh: '正常上电开机', adviceEn: 'Informational boot record (normal).', adviceZh: '正常上电启动记录（非故障）。' },
    9: { code: '09', severity: 'warning', titleEn: 'Brown-Out Reset (Reserved)', titleZh: '欠压复位（预留）', adviceEn: 'Legacy reserved code.', adviceZh: '兼容保留编号。' },
    10: { code: '10', severity: 'error', titleEn: 'Watchdog Reset (Abnormal Reboot)', titleZh: '看门狗异常复位', adviceEn: 'Firmware recovered from a hang/brownout. Check if recurring.', adviceZh: '系统曾触发看门狗保护重启，若频繁出现请检查电源或升级固件。' },
    11: { code: '11', severity: 'info', titleEn: 'External / Pin Reset', titleZh: '外部复位', adviceEn: 'Reset triggered via external reset pin or programmer.', adviceZh: '外部复位脚或烧录器触发的复位。' },
    12: { code: '12', severity: 'info', titleEn: 'Debug Reset (Reserved)', titleZh: '调试复位（预留）', adviceEn: 'Legacy reserved code.', adviceZh: '兼容保留编号。' },
    13: { code: '13', severity: 'error', titleEn: 'Main Lamp Auto-Calibration Fault', titleZh: '主灯自动校准异常', adviceEn: 'Lamp current out of range or unstable during calibration. Check LED driver/board.', adviceZh: '主灯校准电流超限或波动过大，请检查灯板及灯驱电路。' },
    14: { code: '14', severity: 'info', titleEn: 'Calibration Fault 2 (Reserved)', titleZh: '自学习异常 2（预留）', adviceEn: 'Legacy reserved code.', adviceZh: '兼容保留编号。' },
    51: { code: '51', severity: 'error', titleEn: 'Battery Over-Charge Protection', titleZh: '电池过充保护', adviceEn: 'Over-voltage occurred while charging. Inspect charger & battery pack.', adviceZh: '充电态电池过压保护触发，请检查充电器与电池包。' },
    52: { code: '52', severity: 'error', titleEn: 'Power IC Communication / Sampling Fault', titleZh: '充放电芯片通信/采样异常', adviceEn: 'Failed to communicate with SW6301 / battery voltage sensor.', adviceZh: '无法读取充放电芯片或电池采样，请检查主板通信通路。' },
    53: { code: '53', severity: 'warning', titleEn: 'Battery SOH / Capacity Low (<80%)', titleZh: '电池健康度/容量偏低（<80%）', adviceEn: 'Battery aging detected. Consider battery replacement if runtime is degraded.', adviceZh: '电池健康度低于 80%，若续航明显下降建议更换电池包。' },
    54: { code: '54', severity: 'error', titleEn: 'Solar / 18V Input Over-Voltage (>25.5V)', titleZh: '太阳能/18V 输入过压（>25.5V）', adviceEn: 'Incompatible high-voltage solar panel or adapter detected (>25.5V).', adviceZh: '检测到超过 25.5V 的高压输入，请确认客户未使用 36V 太阳能板或错误适配器。' },
    55: { code: '55', severity: 'error', titleEn: 'Charger Protection (OVP / OTP / Timeout)', titleZh: '充电保护异常（过压/过温/超时）', adviceEn: 'Charger IC halted charging due to OVP, over/under-temp, or timeout.', adviceZh: '充电芯片因过压、高低温或超时中止充电，请排查环境温度与充电器。' },
    56: { code: '56', severity: 'error', titleEn: 'Discharge Protection (OCP / SCP / OTP / OVP)', titleZh: '放电保护异常（过载/短路/过温/过压）', adviceEn: 'Type-C/power stage halted due to short-circuit, overload, or over-temp.', adviceZh: 'Type-C/主功率级因过载、短路、过温或过压保护关断，请检查外部负载。' }
  };

  const HLOG_NAMES = {
    0x01: ['System Boot', '系统开机'],
    0x02: ['Battery State Change', '电池电量档位变化'],
    0x03: ['Lamp Limit Change', '主灯限档变化'],
    0x04: ['High-Lamp 1h Derate', '高亮 1 小时降功率'],
    0x05: ['Low-Voltage Cutoff (LVC)', '触发电池欠压保护'],
    0x06: ['Charging Started', '开始充电'],
    0x07: ['Charging Stopped', '停止充电'],
    0x08: ['Full Charge Anchored', '满充校准锚定'],
    0x09: ['PAYG Output State Change', 'PAYG 授权状态变化']
  };

  function stripFrame(raw) {
    let s = String(raw || '').trim();
    if (s.startsWith('<')) s = s.slice(1);
    if (s.endsWith('>')) s = s.slice(0, -1);
    return s;
  }

  function parseKV(body) {
    const out = {};
    for (const part of String(body || '').split(',')) {
      const idx = part.indexOf(':');
      if (idx <= 0) continue;
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
    return out;
  }

  function parseIntLoose(s) {
    const cleaned = String(s || '').trim().replace(/[%D]$/g, '');
    const n = parseInt(cleaned, 10);
    return Number.isFinite(n) ? n : 0;
  }

  function decodeFaultMask(mask) {
    const out = [];
    for (const d of FLT_DICT) {
      if ((mask & d.bit) !== 0) {
        out.push({
          code: d.code,
          severity: d.severity,
          titleEn: d.titleEn,
          titleZh: d.titleZh,
          adviceEn: d.adviceEn,
          adviceZh: d.adviceZh
        });
      }
    }
    return out;
  }

  function decodeSSCCode(code) {
    if (SSC_DICT[code]) return Object.assign({}, SSC_DICT[code]);
    const padded = String(code).padStart(2, '0');
    return {
      code: padded,
      severity: 'info',
      titleEn: `Unknown Status Code (${padded})`,
      titleZh: `未知状态代码（${padded}）`,
      adviceEn: 'Contact engineering with exported diagnostic report.',
      adviceZh: '请导出诊断报告发给研发确认。'
    };
  }

  function newEmptySnapshot(channel, deviceLabel) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ts = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    return {
      timestamp: ts,
      channel: channel || 'ble',
      deviceLabel: deviceLabel || '',
      warnings: [],
      firmwareVer: '',
      hardwareVer: '',
      ppid: '',
      opid: '',
      un: '',
      paygState: '',
      outputState: '',
      remainingText: '',
      lastTopupDays: '',
      totalDays: 0,
      bootCount: 0,
      lastValidCode: '',
      socPct: 0,
      sohPct: 0,
      battState: 0,
      lampLimit: 0,
      remCapMah: 0,
      fullCapMah: 0,
      cycleCount: 0,
      cycleTenths: 0,
      vbatRawMv: 0,
      vbatCompMv: 0,
      pvMv: 0,
      typeCMv: 0,
      usbAMv: 0,
      totalDisMa: 0,
      auxLampMa: 0,
      tv12VMa: 0,
      batDisMa: 0,
      pdDisMa: 0,
      batChgMa: 0,
      inChgMa: 0,
      usbAMa: 0,
      pin01W: 0,
      pout01W: 0,
      pusb01W: 0,
      pvChg01Wh: 0,
      acChg01Wh: 0,
      lampDis01Wh: 0,
      usbDis01Wh: 0,
      runMin: 0,
      disMin: 0,
      chgMin: 0,
      lvcCount: 0,
      derateCount: 0,
      lampMinNight: 0,
      lampMinMid: 0,
      lampMinHigh: 0,
      recentEvents: [],
      faultMaskHex: '0000',
      faultMask: 0,
      activeFaults: [],
      historyCodes: [],
      historyFaults: []
    };
  }

  const READ_STEPS = [
    { cmd: '>VER<', stage: 'identity', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('VER:')) s.firmwareVer = b.slice(4).trim(); } },
    { cmd: '>HVER<', stage: 'identity', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('HVER:')) s.hardwareVer = b.slice(5).trim(); } },
    { cmd: '>PPID<', stage: 'identity', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('PPID:')) s.ppid = b.slice(5).trim(); } },
    { cmd: '>OPID<', stage: 'identity', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('OPID:')) s.opid = b.slice(5).trim(); } },
    { cmd: '>UN<', stage: 'identity', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('UN:')) s.un = b.slice(3).trim(); } },
    { cmd: '>POT<', stage: 'identity', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('POT:')) s.bootCount = parseIntLoose(b.slice(4)); } },
    { cmd: '>PS<', stage: 'payg', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('RE:')) s.paygState = b.slice(3).trim(); } },
    { cmd: '>OCS<', stage: 'payg', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('OCS:')) s.outputState = b.slice(4).trim(); } },
    {
      cmd: '>RPD<', stage: 'payg', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (b.toUpperCase() === 'RE:FREE') { s.remainingText = 'FREE'; s.lastTopupDays = 'FREE'; return; }
        const kv = parseKV(b);
        if (kv.RE) s.lastTopupDays = kv.RE;
        if (kv.RPD) s.remainingText = kv.RPD;
      }
    },
    { cmd: '>TDP<', stage: 'payg', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('TDP:')) s.totalDays = parseIntLoose(b.slice(4)); } },
    { cmd: '>LVC<', stage: 'payg', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('LVC:')) s.lastValidCode = b.slice(4).trim(); } },
    { cmd: '>LCS<', stage: 'payg', parse: (raw, s) => { const b = stripFrame(raw); if (b.startsWith('LCS:')) s.cycleCount = parseIntLoose(b.slice(4)); } },
    {
      cmd: '>SOX<', stage: 'telemetry', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (!b.startsWith('SOX:')) return;
        for (const p0 of b.slice(4).split(',')) {
          const p = p0.trim();
          if (p.length < 2) continue;
          const ch = p[0];
          const val = p.slice(1);
          if (ch === 'B') s.battState = parseIntLoose(val);
          else if (ch === 'L') s.lampLimit = parseIntLoose(val);
          else if (ch === 'S') s.socPct = parseIntLoose(val);
          else if (ch === 'H') s.sohPct = parseIntLoose(val);
          else if (ch === 'R') {
            const parts = val.split('/');
            if (parts.length === 2) {
              s.remCapMah = parseIntLoose(parts[0]);
              s.fullCapMah = parseIntLoose(parts[1]);
            }
          } else if (ch === 'V' && s.vbatRawMv === 0) {
            s.vbatRawMv = parseIntLoose(val);
          }
        }
      }
    },
    {
      cmd: '>STA<', stage: 'telemetry', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (!b.startsWith('STA:')) return;
        const kv = parseKV(b.slice(4));
        s.vbatRawMv = parseIntLoose(kv.BC);
        s.vbatCompMv = parseIntLoose(kv.BV);
        s.pvMv = parseIntLoose(kv.PV);
        s.typeCMv = parseIntLoose(kv.UCV);
        s.usbAMv = parseIntLoose(kv.UAV);
        s.totalDisMa = parseIntLoose(kv.DC);
        s.auxLampMa = parseIntLoose(kv.DCPled);
        s.tv12VMa = parseIntLoose(kv.DCPtv);
        s.batDisMa = parseIntLoose(kv.BDC);
        s.pdDisMa = parseIntLoose(kv.PDC);
        s.batChgMa = parseIntLoose(kv.BCC);
        s.inChgMa = parseIntLoose(kv.PCC);
        s.usbAMa = parseIntLoose(kv.UAC);
      }
    },
    {
      cmd: '>ENERGY<', stage: 'telemetry', parse: (raw, s) => {
        let b = stripFrame(raw);
        if (b.startsWith('ENE:')) b = b.slice(4);
        else if (b.startsWith('ENERGY:')) b = b.slice(7);
        const kv = parseKV(b);
        if (kv.PIN !== undefined) s.pin01W = parseIntLoose(kv.PIN);
        if (kv.POUT !== undefined) s.pout01W = parseIntLoose(kv.POUT);
        if (kv.PUSB !== undefined) s.pusb01W = parseIntLoose(kv.PUSB);
      }
    },
    {
      cmd: '>EASS<', stage: 'faults', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (!b.startsWith('EASS:')) return;
        const kv = parseKV(b.slice(5));
        s.pvChg01Wh = parseIntLoose(kv.PV);
        s.acChg01Wh = parseIntLoose(kv.AC);
        s.lampDis01Wh = parseIntLoose(kv.EL);
        s.usbDis01Wh = parseIntLoose(kv.EU);
        s.cycleTenths = parseIntLoose(kv.CYC);
        s.runMin = parseIntLoose(kv.RT);
        s.disMin = parseIntLoose(kv.DT);
        s.chgMin = parseIntLoose(kv.CT);
        if (kv.FLT !== undefined) {
          s.faultMaskHex = kv.FLT.trim().toUpperCase();
          const m = parseInt(s.faultMaskHex, 16);
          if (Number.isFinite(m)) {
            s.faultMask = m & 0xFFFF;
            s.activeFaults = decodeFaultMask(s.faultMask);
          }
        }
      }
    },
    {
      cmd: '>SSC<', stage: 'faults', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (!b.startsWith('SSC:')) return;
        s.historyCodes = [];
        s.historyFaults = [];
        for (const p0 of b.slice(4).split(',')) {
          const p = p0.trim();
          if (!p || p.toUpperCase().startsWith('NUM-')) continue;
          const code = parseInt(p, 10);
          if (!Number.isFinite(code) || code === 0) continue;
          s.historyCodes.push(code);
          s.historyFaults.push(decodeSSCCode(code));
        }
      }
    },
    {
      cmd: '>HIST<', stage: 'faults', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (!b.startsWith('HIST:')) return;
        for (const p0 of b.slice(5).split(',')) {
          const p = p0.trim();
          if (p.startsWith('LV')) s.lvcCount = parseIntLoose(p.slice(2));
          else if (p.startsWith('DR')) s.derateCount = parseIntLoose(p.slice(2));
          else if (p.startsWith('L')) {
            const segs = p.slice(1).split('/');
            if (segs.length === 3) {
              s.lampMinNight = parseIntLoose(segs[0]);
              s.lampMinMid = parseIntLoose(segs[1]);
              s.lampMinHigh = parseIntLoose(segs[2]);
            }
          }
        }
      }
    },
    {
      cmd: '>HIST:L<', stage: 'faults', parse: (raw, s) => {
        const b = stripFrame(raw);
        if (!b.startsWith('HLOG:')) return;
        const content = b.slice(5).trim();
        s.recentEvents = [];
        if (!content) return;
        for (const entry0 of content.split(',')) {
          const entry = entry0.trim();
          const slash = entry.indexOf('/');
          const at = entry.indexOf('@');
          if (slash <= 0 || at <= slash + 1) continue;
          const evtCode = parseInt(entry.slice(0, slash), 16);
          if (!Number.isFinite(evtCode)) continue;
          const arg = parseIntLoose(entry.slice(slash + 1, at));
          const v10 = parseIntLoose(entry.slice(at + 1));
          const names = HLOG_NAMES[evtCode] || [
            `Event 0x${evtCode.toString(16).toUpperCase().padStart(2, '0')}`,
            `事件 0x${evtCode.toString(16).toUpperCase().padStart(2, '0')}`
          ];
          s.recentEvents.push({
            eventHex: evtCode.toString(16).toUpperCase().padStart(2, '0'),
            arg,
            vbatV: v10 / 100.0,
            titleEn: names[0],
            titleZh: names[1]
          });
        }
      }
    }
  ];

  function parseActivateReply(reply) {
    const body = stripFrame(reply);
    const upper = body.toUpperCase();
    if (upper === 'RE:FREE') {
      return {
        ok: true, status: 'free', rawReply: reply,
        messageEn: 'Device permanently unlocked (FREE mode).',
        messageZh: '设备已永久解锁（自由模式 FREE）。'
      };
    }
    if (upper === 'RE:OK') {
      return {
        ok: true, status: 'demo_ok', rawReply: reply,
        messageEn: 'Demo code accepted (temporary unlock active).',
        messageZh: '演示码已生效（临时解锁成功）。'
      };
    }
    if (upper === 'RE:DUPLICATE') {
      return {
        ok: false, status: 'duplicate', rawReply: reply,
        messageEn: 'Passcode already used (duplicate).',
        messageZh: '该密码已使用过（重复密码）。'
      };
    }
    if (upper === 'RE:FAIL') {
      return {
        ok: false, status: 'invalid', rawReply: reply,
        messageEn: 'Invalid passcode or wrong device/state.',
        messageZh: '密码无效、与本机不匹配，或当前状态不支持演示码。'
      };
    }
    if (upper.includes('RPD:')) {
      return {
        ok: true, status: 'activated', rawReply: reply,
        messageEn: `Passcode accepted (${body}).`,
        messageZh: `充值/解锁成功（${body}）。`
      };
    }
    return {
      ok: false, status: 'error', rawReply: reply,
      messageEn: `Unexpected reply: ${reply}`,
      messageZh: `设备返回未知应答：${reply}`
    };
  }

  function buildReportText(s, lang) {
    if (!s) return '';
    const dash = (v) => (v && String(v).trim() ? String(v).trim() : '--');
    const zh = String(lang || '').toLowerCase().startsWith('zh');
    const lines = [];
    if (zh) {
      lines.push('=== BAR3 售后诊断报告 ===');
      lines.push(`时间: ${s.timestamp} | 通道: ${String(s.channel || 'BLE').toUpperCase()} (${s.deviceLabel})`);
      lines.push(`PPID: ${dash(s.ppid)} | OPID: ${dash(s.opid)} | UN: ${dash(s.un)}`);
      lines.push(`固件版本: V${dash(s.firmwareVer)} | 硬件版本: ${dash(s.hardwareVer)} | 开机次数: ${s.bootCount}`);
      lines.push(`PAYG状态: ${dash(s.paygState)} | 输出授权: ${dash(s.outputState)} | 剩余时间: ${dash(s.remainingText)} | 累计充值天数: ${s.totalDays}`);
      lines.push(`最近有效码(LVC): ${dash(s.lastValidCode)}`);
      lines.push(`电池状态: SOC ${s.socPct}% | SOH ${s.sohPct}% | 电压 ${(s.vbatRawMv / 1000).toFixed(2)}V (补偿 ${(s.vbatCompMv / 1000).toFixed(2)}V) | 容量 ${s.remCapMah}/${s.fullCapMah} mAh | 循环 ${s.cycleCount} 次`);
      lines.push(`实时端口: PV ${(s.pvMv / 1000).toFixed(2)}V | Type-C ${(s.typeCMv / 1000).toFixed(2)}V | USB-A ${(s.usbAMv / 1000).toFixed(2)}V (${s.usbAMa}mA) | 总放电 ${s.totalDisMa}mA | 充电 ${s.batChgMa}mA`);
      lines.push(`累计能量: 光伏 ${(s.pvChg01Wh / 10).toFixed(1)}Wh | 市电 ${(s.acChg01Wh / 10).toFixed(1)}Wh | 照明 ${(s.lampDis01Wh / 10).toFixed(1)}Wh | USB ${(s.usbDis01Wh / 10).toFixed(1)}Wh | 运行 ${s.runMin}分钟`);
      if (!s.activeFaults || !s.activeFaults.length) {
        lines.push(`当前报警(FLT=${s.faultMaskHex}): 无异常`);
      } else {
        lines.push(`当前报警(FLT=${s.faultMaskHex}):`);
        for (const f of s.activeFaults) lines.push(`  - [${f.code}] ${f.titleZh} (${f.adviceZh})`);
      }
      if (!s.historyFaults || !s.historyFaults.length) {
        lines.push('历史故障(SSC): 无记录');
      } else {
        lines.push('历史故障(SSC):');
        for (const f of s.historyFaults) lines.push(`  - [${f.code}] ${f.titleZh}`);
      }
    } else {
      lines.push('=== BAR3 SERVICE DIAGNOSTIC REPORT ===');
      lines.push(`Time: ${s.timestamp} | Link: ${String(s.channel || 'BLE').toUpperCase()} (${s.deviceLabel})`);
      lines.push(`PPID: ${dash(s.ppid)} | OPID: ${dash(s.opid)} | UN: ${dash(s.un)}`);
      lines.push(`FW: V${dash(s.firmwareVer)} | HW: ${dash(s.hardwareVer)} | Boots: ${s.bootCount}`);
      lines.push(`PAYG: ${dash(s.paygState)} | Output: ${dash(s.outputState)} | Remaining: ${dash(s.remainingText)} | Total Days: ${s.totalDays}`);
      lines.push(`Last Valid Code (LVC): ${dash(s.lastValidCode)}`);
      lines.push(`Battery: SOC ${s.socPct}% | SOH ${s.sohPct}% | VBAT ${(s.vbatRawMv / 1000).toFixed(2)}V (comp ${(s.vbatCompMv / 1000).toFixed(2)}V) | ${s.remCapMah}/${s.fullCapMah} mAh | Cycles: ${s.cycleCount}`);
      lines.push(`Live Ports: PV ${(s.pvMv / 1000).toFixed(2)}V | Type-C ${(s.typeCMv / 1000).toFixed(2)}V | USB-A ${(s.usbAMv / 1000).toFixed(2)}V (${s.usbAMa}mA) | Dis ${s.totalDisMa}mA | Chg ${s.batChgMa}mA`);
      lines.push(`Energy: Solar ${(s.pvChg01Wh / 10).toFixed(1)}Wh | AC ${(s.acChg01Wh / 10).toFixed(1)}Wh | Lamp ${(s.lampDis01Wh / 10).toFixed(1)}Wh | USB ${(s.usbDis01Wh / 10).toFixed(1)}Wh | Runtime: ${s.runMin} min`);
      if (!s.activeFaults || !s.activeFaults.length) {
        lines.push(`Active Alarms (FLT=${s.faultMaskHex}): NONE (All Clear)`);
      } else {
        lines.push(`Active Alarms (FLT=${s.faultMaskHex}):`);
        for (const f of s.activeFaults) lines.push(`  - [${f.code}] ${f.titleEn} -> ${f.adviceEn}`);
      }
      if (!s.historyFaults || !s.historyFaults.length) {
        lines.push('Fault History (SSC): None');
      } else {
        lines.push('Fault History (SSC):');
        for (const f of s.historyFaults) lines.push(`  - [${f.code}] ${f.titleEn}`);
      }
    }
    return lines.join('\n') + '\n';
  }

  // Frame extractor for BLE Notify chunks (<...>), stripping echoed >CMD< if any.
  function createFrameExtractor() {
    let buf = '';
    return {
      reset() { buf = ''; },
      feed(chunkStr) {
        buf += chunkStr;
        if (buf.length > 2048) buf = buf.slice(-1024);
        const start = buf.indexOf('<');
        if (start < 0) return null;
        if (start > 0) buf = buf.slice(start);
        const end = buf.indexOf('>');
        if (end < 0) return null;
        const frame = buf.slice(0, end + 1);
        buf = buf.slice(end + 1);
        return frame;
      }
    };
  }

  const api = {
    READ_STEPS,
    decodeFaultMask,
    decodeSSCCode,
    newEmptySnapshot,
    parseActivateReply,
    buildReportText,
    createFrameExtractor
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.BAR3Core = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
