'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../frontend/dist/bar3_core.js');

test('BAR3Core parses live BAR3 replies accurately', () => {
  const snap = core.newEmptySnapshot('ble', 'BAR3 239633831');
  const replies = {
    '>VER<': '<VER:00.47>',
    '>HVER<': '<HVER:A01.00>',
    '>PPID<': '<PPID:239633831>',
    '>OPID<': '<OPID:OP_BAR3_01>',
    '>UN<': '<UN:PE01261222181446>',
    '>POT<': '<POT:10000>',
    '>PS<': '<RE:FREE>',
    '>OCS<': '<OCS: ENABLED>',
    '>RPD<': '<RE:FREE>',
    '>TDP<': '<TDP:3030>',
    '>LVC<': '<LVC:225847218365>',
    '>LCS<': '<LCS:0>',
    '>SOX<': '<SOX:B2,L3,S012,H100,R01928/15000,C0000,D0018,V12636>',
    '>STA<': '<STA:BC:12624,BV:12645,PV:00000,UCV:04056,UAV:05168,DC:00339,DCPled:0387,DCPtv:0327,BDC:00000,PDC:00000,BCC:00000,PCC:00000,UAC:00381>',
    '>ENERGY<': '<ENE:SOC:012,SOH:100,PIN:0000,POUT:0042,PUSB:0020,EIN:00000000,EOUT:00000001,LT:000016>',
    '>EASS<': '<EASS:PV:00000000,AC:00000000,EL:00000001,EU:00000000,CYC:00000,RT:001416,DT:000018,CT:000000,RST:9999,FLT:0048>',
    '>SSC<': '<SSC:NUM-10,54,05,08,00,00,00,00,00,00,00>',
    '>HIST<': '<HIST:BT0001,LV0000,DR0000,CH0000,L0012/0000/0004,N02>',
    '>HIST:L<': '<HLOG:01/02@1263,06/01@1320>'
  };

  for (const step of core.READ_STEPS) {
    assert.ok(replies[step.cmd], `missing test fixture for ${step.cmd}`);
    step.parse(replies[step.cmd], snap);
  }

  assert.equal(snap.firmwareVer, '00.47');
  assert.equal(snap.ppid, '239633831');
  assert.equal(snap.outputState, 'ENABLED');
  assert.equal(snap.socPct, 12);
  assert.equal(snap.remCapMah, 1928);
  assert.equal(snap.fullCapMah, 15000);
  assert.equal(snap.vbatRawMv, 12624);
  assert.equal(snap.usbAMa, 381);
  assert.equal(snap.pout01W, 42);
  assert.equal(snap.faultMaskHex, '0048');
  assert.equal(snap.activeFaults.length, 2); // 0x0008 (PAYG) + 0x0040 (PV_OVP)
  assert.equal(snap.historyFaults.length, 3); // 54, 05, 08
  assert.equal(snap.lampMinNight, 12);
  assert.equal(snap.lampMinHigh, 4);
  assert.equal(snap.recentEvents.length, 2);

  const reportEn = core.buildReportText(snap, 'en');
  assert.match(reportEn, /PPID: 239633831/);
  assert.match(reportEn, /0040/);
  const reportZh = core.buildReportText(snap, 'zh');
  assert.match(reportZh, /BAR3 售后诊断报告/);
});

test('BAR3Core FrameExtractor reassembles 20-byte BLE notify chunks', () => {
  const ex = core.createFrameExtractor();
  const full = '<STA:BC:12624,BV:12645,PV:00000,UCV:04056,UAV:05168,DC:00339>';
  let result = null;
  for (let i = 0; i < full.length; i += 20) {
    result = ex.feed(full.slice(i, i + 20));
    if (i + 20 < full.length) assert.equal(result, null);
  }
  assert.equal(result, full);
});

test('BAR3Core parseActivateReply handles all PAYG replies', () => {
  assert.equal(core.parseActivateReply('<RE:FREE>').ok, true);
  assert.equal(core.parseActivateReply('<RE:OK>').status, 'demo_ok');
  assert.equal(core.parseActivateReply('<RE:DUPLICATE>').status, 'duplicate');
  assert.equal(core.parseActivateReply('<RE:FAIL>').ok, false);
  assert.equal(core.parseActivateReply('<RE:0007D,RPD:0006D23H59M>').ok, true);
});

test('BAR3Mobile version comparator and APK asset matcher', () => {
  require('../frontend/dist/mobile_ble.js');
  const mob = globalThis.BAR3Mobile;
  assert.ok(mob, 'BAR3Mobile should register on globalThis');
  assert.equal(mob.compareVersions('v0.2.0', '0.1.0'), 1);
  assert.equal(mob.compareVersions('0.1.0', 'v0.1.0'), 0);
  assert.equal(mob.compareVersions('0.1.0', '0.1.1'), -1);
  assert.equal(mob.compareVersions('1.0.0', '0.9.9'), 1);

  const apkUrl = mob.pickApkAssetUrl([
    { name: 'BAR3-Service-Tool.exe', browser_download_url: 'https://example.com/app.exe' },
    { name: 'BAR3-Service-Tool-android.apk', browser_download_url: 'https://example.com/app.apk' }
  ]);
  assert.equal(apkUrl, 'https://example.com/app.apk');
});
