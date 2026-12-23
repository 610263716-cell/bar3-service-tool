package bar3

import (
	"fmt"
	"strconv"
	"strings"
)

// Snapshot holds the complete parsed distributor diagnostic readout of a BAR3 unit.
type Snapshot struct {
	Timestamp     string   `json:"timestamp"`
	Channel       string   `json:"channel"`
	DeviceLabel   string   `json:"deviceLabel"`
	Warnings      []string `json:"warnings,omitempty"`

	// Identity
	FirmwareVer   string `json:"firmwareVer"`
	HardwareVer   string `json:"hardwareVer"`
	PPID          string `json:"ppid"`
	OPID          string `json:"opid"`
	UN            string `json:"un"`

	// PAYG
	PaygState     string `json:"paygState"`     // "PAYG" | "FREE"
	OutputState   string `json:"outputState"`   // "ENABLED" | "DISABLED"
	RemainingText string `json:"remainingText"` // e.g. "0006D23H59M" or "FREE"
	LastTopupDays string `json:"lastTopupDays"` // e.g. "0007D"
	TotalDays     int    `json:"totalDays"`     // >TDP<
	BootCount     int    `json:"bootCount"`     // >POT<
	LastValidCode string `json:"lastValidCode"` // >LVC<

	// Battery & Gauge
	SOCPct        int    `json:"socPct"`
	SOHPct        int    `json:"sohPct"`
	BattState     int    `json:"battState"`     // 0=LVC, 1=Low, 2=Normal, 3=Full
	LampLimit     int    `json:"lampLimit"`     // 0..3
	RemCapMah     int    `json:"remCapMah"`
	FullCapMah    int    `json:"fullCapMah"`
	CycleCount    int    `json:"cycleCount"`    // >LCS<
	CycleTenths   int    `json:"cycleTenths"`   // >EASS< CYC (0.1 cycles)

	// Real-time Electrical (>STA<)
	VbatRawMv     int `json:"vbatRawMv"`     // BC
	VbatCompMv    int `json:"vbatCompMv"`    // BV
	PvMv          int `json:"pvMv"`          // PV (18V solar)
	TypeCMv       int `json:"typeCMv"`       // UCV
	UsbAMv        int `json:"usbAMv"`        // UAV
	TotalDisMa    int `json:"totalDisMa"`    // DC
	AuxLampMa     int `json:"auxLampMa"`     // DCPled
	Tv12VMa       int `json:"tv12VMa"`       // DCPtv
	BatDisMa      int `json:"batDisMa"`      // BDC
	PdDisMa       int `json:"pdDisMa"`       // PDC
	BatChgMa      int `json:"batChgMa"`      // BCC
	InChgMa       int `json:"inChgMa"`       // PCC
	UsbAMa        int `json:"usbAMa"`        // UAC

	// Power & Cumulative Energy (>ENERGY< & >EASS<)
	Pin01W        int `json:"pin01W"`
	Pout01W       int `json:"pout01W"`
	Pusb01W       int `json:"pusb01W"`
	PvChg01Wh     int `json:"pvChg01Wh"`
	AcChg01Wh     int `json:"acChg01Wh"`
	LampDis01Wh   int `json:"lampDis01Wh"`
	UsbDis01Wh    int `json:"usbDis01Wh"`
	RunMin        int `json:"runMin"`
	DisMin        int `json:"disMin"`
	ChgMin        int `json:"chgMin"`

	// Blackbox Summary (>HIST< & >HIST:L<)
	LvcCount      int         `json:"lvcCount"`
	DerateCount   int         `json:"derateCount"`
	LampMinNight  int         `json:"lampMinNight"`
	LampMinMid    int         `json:"lampMinMid"`
	LampMinHigh   int         `json:"lampMinHigh"`
	RecentEvents  []HLogEvent `json:"recentEvents"`

	// Faults
	FaultMaskHex  string      `json:"faultMaskHex"`
	FaultMask     uint16      `json:"faultMask"`
	ActiveFaults  []FaultItem `json:"activeFaults"`
	HistoryCodes  []int       `json:"historyCodes"`
	HistoryFaults []FaultItem `json:"historyFaults"`
}

func stripFrame(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "<")
	s = strings.TrimSuffix(s, ">")
	return s
}

func parseKVMap(body string) map[string]string {
	out := map[string]string{}
	for _, part := range strings.Split(body, ",") {
		idx := strings.IndexByte(part, ':')
		if idx <= 0 {
			continue
		}
		k := strings.TrimSpace(part[:idx])
		v := strings.TrimSpace(part[idx+1:])
		out[k] = v
	}
	return out
}

func parseIntLoose(s string) int {
	s = strings.TrimSpace(s)
	s = strings.TrimSuffix(s, "%")
	s = strings.TrimSuffix(s, "D")
	n, _ := strconv.Atoi(s)
	return n
}

func ParseVer(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "VER:") {
		s.FirmwareVer = strings.TrimSpace(strings.TrimPrefix(body, "VER:"))
	}
}

func ParseHVer(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "HVER:") {
		s.HardwareVer = strings.TrimSpace(strings.TrimPrefix(body, "HVER:"))
	}
}

func ParsePPID(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "PPID:") {
		s.PPID = strings.TrimSpace(strings.TrimPrefix(body, "PPID:"))
	}
}

func ParseOPID(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "OPID:") {
		s.OPID = strings.TrimSpace(strings.TrimPrefix(body, "OPID:"))
	}
}

func ParseUN(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "UN:") {
		s.UN = strings.TrimSpace(strings.TrimPrefix(body, "UN:"))
	}
}

func ParsePS(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "RE:") {
		s.PaygState = strings.TrimSpace(strings.TrimPrefix(body, "RE:"))
	}
}

func ParseOCS(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "OCS:") {
		s.OutputState = strings.TrimSpace(strings.TrimPrefix(body, "OCS:"))
	}
}

func ParseRPD(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.EqualFold(body, "RE:FREE") {
		s.RemainingText = "FREE"
		s.LastTopupDays = "FREE"
		return
	}
	kv := parseKVMap(body)
	if v, ok := kv["RE"]; ok {
		s.LastTopupDays = v
	}
	if v, ok := kv["RPD"]; ok {
		s.RemainingText = v
	}
}

func ParseTDP(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "TDP:") {
		s.TotalDays = parseIntLoose(strings.TrimPrefix(body, "TDP:"))
	}
}

func ParsePOT(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "POT:") {
		s.BootCount = parseIntLoose(strings.TrimPrefix(body, "POT:"))
	}
}

func ParseLVC(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "LVC:") {
		s.LastValidCode = strings.TrimSpace(strings.TrimPrefix(body, "LVC:"))
	}
}

func ParseLCS(raw string, s *Snapshot) {
	body := stripFrame(raw)
	if strings.HasPrefix(body, "LCS:") {
		s.CycleCount = parseIntLoose(strings.TrimPrefix(body, "LCS:"))
	}
}

func ParseSOC(raw string, s *Snapshot) {
	// <SOC: 12%,CC:15000,RC:01932>
	body := stripFrame(raw)
	kv := parseKVMap(body)
	if v, ok := kv["SOC"]; ok {
		s.SOCPct = parseIntLoose(v)
	}
	if v, ok := kv["CC"]; ok {
		s.FullCapMah = parseIntLoose(v)
	}
	if v, ok := kv["RC"]; ok {
		s.RemCapMah = parseIntLoose(v)
	}
}

func ParseSOX(raw string, s *Snapshot) {
	// <SOX:B2,L3,S012,H100,R01932/15000,C0000,D0018,V12636>
	body := stripFrame(raw)
	if !strings.HasPrefix(body, "SOX:") {
		return
	}
	parts := strings.Split(strings.TrimPrefix(body, "SOX:"), ",")
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if len(p) < 2 {
			continue
		}
		switch p[0] {
		case 'B':
			s.BattState = parseIntLoose(p[1:])
		case 'L':
			s.LampLimit = parseIntLoose(p[1:])
		case 'S':
			s.SOCPct = parseIntLoose(p[1:])
		case 'H':
			s.SOHPct = parseIntLoose(p[1:])
		case 'R':
			if slash := strings.IndexByte(p[1:], '/'); slash > 0 {
				s.RemCapMah = parseIntLoose(p[1 : 1+slash])
				s.FullCapMah = parseIntLoose(p[2+slash:])
			}
		case 'V':
			if s.VbatRawMv == 0 {
				s.VbatRawMv = parseIntLoose(p[1:])
			}
		}
	}
}

func ParseSTA(raw string, s *Snapshot) {
	// <STA:BC:12624,BV:12645,PV:00000,UCV:04056,UAV:05168,DC:00339,DCPled:0387,DCPtv:0327,BDC:00000,PDC:00000,BCC:00000,PCC:00000,UAC:00381>
	body := stripFrame(raw)
	if !strings.HasPrefix(body, "STA:") {
		return
	}
	kv := parseKVMap(strings.TrimPrefix(body, "STA:"))
	s.VbatRawMv = parseIntLoose(kv["BC"])
	s.VbatCompMv = parseIntLoose(kv["BV"])
	s.PvMv = parseIntLoose(kv["PV"])
	s.TypeCMv = parseIntLoose(kv["UCV"])
	s.UsbAMv = parseIntLoose(kv["UAV"])
	s.TotalDisMa = parseIntLoose(kv["DC"])
	s.AuxLampMa = parseIntLoose(kv["DCPled"])
	s.Tv12VMa = parseIntLoose(kv["DCPtv"])
	s.BatDisMa = parseIntLoose(kv["BDC"])
	s.PdDisMa = parseIntLoose(kv["PDC"])
	s.BatChgMa = parseIntLoose(kv["BCC"])
	s.InChgMa = parseIntLoose(kv["PCC"])
	s.UsbAMa = parseIntLoose(kv["UAC"])
}

func ParseEnergy(raw string, s *Snapshot) {
	// <ENE:SOC:085,SOH:100,PIN:0000,POUT:0000,PUSB:0000,EIN:00000000,EOUT:00000000,LT:000000>
	body := stripFrame(raw)
	body = strings.TrimPrefix(body, "ENE:")
	body = strings.TrimPrefix(body, "ENERGY:")
	kv := parseKVMap(body)
	if v, ok := kv["PIN"]; ok {
		s.Pin01W = parseIntLoose(v)
	}
	if v, ok := kv["POUT"]; ok {
		s.Pout01W = parseIntLoose(v)
	}
	if v, ok := kv["PUSB"]; ok {
		s.Pusb01W = parseIntLoose(v)
	}
}

func ParseEASS(raw string, s *Snapshot) {
	// <EASS:PV:00000000,AC:00000000,EL:00000001,EU:00000000,CYC:00000,RT:001236,DT:000010,CT:000000,RST:9999,FLT:0000>
	body := stripFrame(raw)
	if !strings.HasPrefix(body, "EASS:") {
		return
	}
	kv := parseKVMap(strings.TrimPrefix(body, "EASS:"))
	s.PvChg01Wh = parseIntLoose(kv["PV"])
	s.AcChg01Wh = parseIntLoose(kv["AC"])
	s.LampDis01Wh = parseIntLoose(kv["EL"])
	s.UsbDis01Wh = parseIntLoose(kv["EU"])
	s.CycleTenths = parseIntLoose(kv["CYC"])
	s.RunMin = parseIntLoose(kv["RT"])
	s.DisMin = parseIntLoose(kv["DT"])
	s.ChgMin = parseIntLoose(kv["CT"])
	if fltHex, ok := kv["FLT"]; ok {
		s.FaultMaskHex = strings.ToUpper(strings.TrimSpace(fltHex))
		if v, err := strconv.ParseUint(s.FaultMaskHex, 16, 16); err == nil {
			s.FaultMask = uint16(v)
			s.ActiveFaults = DecodeFaultMask(s.FaultMask)
		}
	}
}

func ParseSSC(raw string, s *Snapshot) {
	// <SSC:NUM-10,08,08,08,08,00,00,00,00,00,00>
	body := stripFrame(raw)
	if !strings.HasPrefix(body, "SSC:") {
		return
	}
	parts := strings.Split(strings.TrimPrefix(body, "SSC:"), ",")
	s.HistoryCodes = nil
	s.HistoryFaults = nil
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" || strings.HasPrefix(strings.ToUpper(p), "NUM-") {
			continue
		}
		code, err := strconv.Atoi(p)
		if err != nil || code == 0 {
			continue
		}
		s.HistoryCodes = append(s.HistoryCodes, code)
		s.HistoryFaults = append(s.HistoryFaults, DecodeSSCCode(code))
	}
}

func ParseHist(raw string, s *Snapshot) {
	// <HIST:BT0001,LV0000,DR0000,CH0000,L0000/0000/0000,N05>
	body := stripFrame(raw)
	if !strings.HasPrefix(body, "HIST:") {
		return
	}
	for _, p := range strings.Split(strings.TrimPrefix(body, "HIST:"), ",") {
		p = strings.TrimSpace(p)
		switch {
		case strings.HasPrefix(p, "LV"):
			s.LvcCount = parseIntLoose(p[2:])
		case strings.HasPrefix(p, "DR"):
			s.DerateCount = parseIntLoose(p[2:])
		case strings.HasPrefix(p, "L"):
			segs := strings.Split(p[1:], "/")
			if len(segs) == 3 {
				s.LampMinNight = parseIntLoose(segs[0])
				s.LampMinMid = parseIntLoose(segs[1])
				s.LampMinHigh = parseIntLoose(segs[2])
			}
		}
	}
}

func ParseHLog(raw string, s *Snapshot) {
	// <HLOG:01/02@1263,06/01@1320>
	body := stripFrame(raw)
	if !strings.HasPrefix(body, "HLOG:") {
		return
	}
	content := strings.TrimSpace(strings.TrimPrefix(body, "HLOG:"))
	s.RecentEvents = nil
	if content == "" {
		return
	}
	for _, entry := range strings.Split(content, ",") {
		entry = strings.TrimSpace(entry)
		slash := strings.IndexByte(entry, '/')
		at := strings.IndexByte(entry, '@')
		if slash <= 0 || at <= slash+1 {
			continue
		}
		evtCode, err := strconv.ParseUint(entry[:slash], 16, 8)
		if err != nil {
			continue
		}
		arg := parseIntLoose(entry[slash+1 : at])
		v10 := parseIntLoose(entry[at+1:])
		en, zh := decodeHLogEventName(int(evtCode))
		s.RecentEvents = append(s.RecentEvents, HLogEvent{
			EventHex: fmt.Sprintf("%02X", evtCode),
			Arg:      arg,
			VbatV:    float64(v10) / 100.0,
			TitleEN:  en,
			TitleZH:  zh,
		})
	}
}
