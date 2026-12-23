package bar3

import (
	"strings"
	"testing"
)

func TestParsersWithLiveBAR3Replies(t *testing.T) {
	var s Snapshot
	ParseVer("<VER:00.46>", &s)
	ParseHVer("<HVER:A01.00>", &s)
	ParsePPID("<PPID:239633831           >", &s)
	ParsePS("<RE:PAYG>", &s)
	ParseOCS("<OCS: ENABLED>", &s)
	ParseRPD("<RE:0007D,RPD: 0006D23H59M>", &s)
	ParseTDP("<TDP:0058>", &s)
	ParsePOT("<POT:00012>", &s)
	ParseLVC("<LVC:123456789012>", &s)
	ParseLCS("<LCS:00055>", &s)
	ParseSOX("<SOX:B2,L3,S012,H100,R01932/15000,C0000,D0018,V12636>", &s)
	ParseSTA("<STA:BC:12624,BV:12645,PV:18200,UCV:04056,UAV:05168,DC:00339,DCPled:0387,DCPtv:0327,BDC:00000,PDC:00000,BCC:01250,PCC:00900,UAC:00381>", &s)
	ParseEnergy("<ENE:SOC:012,SOH:100,PIN:0162,POUT:0045,PUSB:0019,EIN:00001234,EOUT:00000567,LT:000088>", &s)
	ParseEASS("<EASS:PV:00001034,AC:00000200,EL:00000854,EU:00000120,CYC:00055,RT:001236,DT:000010,CT:000020,RST:0012,FLT:0240>", &s)
	ParseSSC("<SSC:NUM-10,54,05,08,00,00,00,00,00,00,00>", &s)
	ParseHist("<HIST:BT0012,LV0002,DR0001,CH0020,L0010/0020/0030,N02>", &s)
	ParseHLog("<HLOG:01/02@1263,06/01@1320>", &s)

	if s.FirmwareVer != "00.46" || s.PPID != "239633831" || s.OutputState != "ENABLED" {
		t.Fatalf("basic identity mismatch: %+v", s)
	}
	if s.RemainingText != "0006D23H59M" || s.SOCPct != 12 || s.SOHPct != 100 || s.RemCapMah != 1932 || s.FullCapMah != 15000 {
		t.Fatalf("payg/sox mismatch: %+v", s)
	}
	if s.VbatRawMv != 12624 || s.PvMv != 18200 || s.BatChgMa != 1250 || s.UsbAMa != 381 {
		t.Fatalf("sta mismatch: %+v", s)
	}
	if s.FaultMask != 0x0240 || len(s.ActiveFaults) != 2 {
		t.Fatalf("expected 2 active faults (PV_OVP 0040 + USB_V_LOW 0200), got mask=%04X faults=%+v", s.FaultMask, s.ActiveFaults)
	}
	if len(s.HistoryFaults) != 3 || s.HistoryFaults[0].Code != "54" || s.HistoryFaults[1].Code != "05" {
		t.Fatalf("unexpected SSC history faults: %+v", s.HistoryFaults)
	}
	if len(s.RecentEvents) != 2 || s.RecentEvents[0].VbatV != 12.63 {
		t.Fatalf("unexpected HLOG events: %+v", s.RecentEvents)
	}

	reportEN := BuildReportText(&s, "en")
	if !strings.Contains(reportEN, "239633831") || !strings.Contains(reportEN, "Solar / 18V Input Over-Voltage") {
		t.Fatalf("unexpected EN report:\n%s", reportEN)
	}
	reportZH := BuildReportText(&s, "zh")
	if !strings.Contains(reportZH, "18V/太阳能充电口输入过压") {
		t.Fatalf("unexpected ZH report:\n%s", reportZH)
	}
}
