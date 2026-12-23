package bar3

import (
	"context"
	"fmt"
	"strings"
	"time"

	"bar3-service-tool/internal/transport"
)

// ActivateResult holds the user-facing result of sending >WKLQ:<code><.
type ActivateResult struct {
	OK        bool   `json:"ok"`
	Status    string `json:"status"` // "activated" | "free" | "demo_ok" | "duplicate" | "invalid" | "error"
	RawReply  string `json:"rawReply"`
	MessageEN string `json:"messageEn"`
	MessageZH string `json:"messageZh"`
}

type readStep struct {
	cmd   string
	stage string
	parse func(string, *Snapshot)
}

var distributorReadSteps = []readStep{
	{cmd: ">VER<", stage: "identity", parse: ParseVer},
	{cmd: ">HVER<", stage: "identity", parse: ParseHVer},
	{cmd: ">PPID<", stage: "identity", parse: ParsePPID},
	{cmd: ">OPID<", stage: "identity", parse: ParseOPID},
	{cmd: ">UN<", stage: "identity", parse: ParseUN},
	{cmd: ">POT<", stage: "identity", parse: ParsePOT},
	{cmd: ">PS<", stage: "payg", parse: ParsePS},
	{cmd: ">OCS<", stage: "payg", parse: ParseOCS},
	{cmd: ">RPD<", stage: "payg", parse: ParseRPD},
	{cmd: ">TDP<", stage: "payg", parse: ParseTDP},
	{cmd: ">LVC<", stage: "payg", parse: ParseLVC},
	{cmd: ">LCS<", stage: "payg", parse: ParseLCS},
	{cmd: ">SOX<", stage: "telemetry", parse: ParseSOX},
	{cmd: ">STA<", stage: "telemetry", parse: ParseSTA},
	{cmd: ">ENERGY<", stage: "telemetry", parse: ParseEnergy},
	{cmd: ">EASS<", stage: "faults", parse: ParseEASS},
	{cmd: ">SSC<", stage: "faults", parse: ParseSSC},
	{cmd: ">HIST<", stage: "faults", parse: ParseHist},
	{cmd: ">HIST:L<", stage: "faults", parse: ParseHLog},
}

// ReadAll executes all read-only distributor diagnostic commands over the active Transport.
// Optional onProgress receives (currentStep, totalSteps, stageKey).
func ReadAll(ctx context.Context, tr transport.Transport, onProgress func(int, int, string)) (*Snapshot, error) {
	if tr == nil || !tr.Connected() {
		return nil, fmt.Errorf("device is not connected")
	}
	snap := &Snapshot{
		Timestamp:     time.Now().Format("2006-01-02 15:04:05"),
		Channel:       tr.Channel(),
		DeviceLabel:   tr.DeviceLabel(),
		FaultMaskHex:  "0000",
		ActiveFaults:  []FaultItem{},
		HistoryFaults: []FaultItem{},
		RecentEvents:  []HLogEvent{},
	}

	total := len(distributorReadSteps)
	successCount := 0
	for i, step := range distributorReadSteps {
		if onProgress != nil {
			onProgress(i+1, total, step.stage)
		}
		timeout := 2200 * time.Millisecond
		if step.cmd == ">STA<" || step.cmd == ">EASS<" {
			timeout = 3200 * time.Millisecond
		}
		reply, err := tr.SendCommand(ctx, step.cmd, timeout)
		if err != nil {
			snap.Warnings = append(snap.Warnings, fmt.Sprintf("%s: %v", step.cmd, err))
			continue
		}
		successCount++
		step.parse(reply, snap)
	}
	if successCount == 0 {
		return nil, fmt.Errorf("device did not respond to any diagnostic command")
	}
	return snap, nil
}

// ActivatePasscode validates and submits a 12-digit PAYG passcode (or demo code 8888) via >WKLQ:<.
func ActivatePasscode(ctx context.Context, tr transport.Transport, rawCode string) ActivateResult {
	if tr == nil || !tr.Connected() {
		return ActivateResult{
			Status:    "error",
			MessageEN: "Device is not connected.",
			MessageZH: "设备未连接，请先连接 BAR3。",
		}
	}
	// Strip spaces/dashes/asterisks/hashes so pasted codes like "*007 492 480 661#" or "1234 5678 9012" work cleanly
	cleaned := cleanDigits(rawCode)
	if len(cleaned) != 12 && cleaned != "8888" {
		return ActivateResult{
			Status:    "invalid",
			MessageEN: "Passcode must be a 12-digit numeric code (or demo code 8888 when locked).",
			MessageZH: "请输入 12 位数字解锁/充值码（或锁机状态下输入 4 位演示码 8888）。",
		}
	}

	reply, err := tr.SendCommand(ctx, ">WKLQ:"+cleaned+"<", 2500*time.Millisecond)
	if err != nil {
		return ActivateResult{
			Status:    "error",
			MessageEN: fmt.Sprintf("Failed to send passcode: %v", err),
			MessageZH: fmt.Sprintf("发送密码失败：%v", err),
		}
	}

	body := stripFrame(reply)
	switch {
	case strings.EqualFold(body, "RE:FREE"):
		return ActivateResult{
			OK:        true,
			Status:    "free",
			RawReply:  reply,
			MessageEN: "Device permanently unlocked (FREE mode).",
			MessageZH: "设备已永久解锁（自由模式 FREE）。",
		}
	case strings.EqualFold(body, "RE:OK"):
		return ActivateResult{
			OK:        true,
			Status:    "demo_ok",
			RawReply:  reply,
			MessageEN: "Demo code accepted (temporary unlock active).",
			MessageZH: "演示码已生效（临时解锁成功）。",
		}
	case strings.EqualFold(body, "RE:DUPLICATE"):
		return ActivateResult{
			OK:        false,
			Status:    "duplicate",
			RawReply:  reply,
			MessageEN: "Passcode already used (duplicate).",
			MessageZH: "该密码已使用过（重复密码）。",
		}
	case strings.EqualFold(body, "RE:FAIL"):
		return ActivateResult{
			OK:        false,
			Status:    "invalid",
			RawReply:  reply,
			MessageEN: "Invalid passcode or wrong device/state.",
			MessageZH: "密码无效、与本机不匹配，或当前状态不支持演示码。",
		}
	case strings.Contains(strings.ToUpper(body), "RPD:"):
		return ActivateResult{
			OK:        true,
			Status:    "activated",
			RawReply:  reply,
			MessageEN: fmt.Sprintf("Passcode accepted (%s).", body),
			MessageZH: fmt.Sprintf("充值/解锁成功（%s）。", body),
		}
	default:
		return ActivateResult{
			OK:        false,
			Status:    "error",
			RawReply:  reply,
			MessageEN: fmt.Sprintf("Unexpected reply: %s", reply),
			MessageZH: fmt.Sprintf("设备返回未知应答：%s", reply),
		}
	}
}

func cleanDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// BuildReportText formats a crisp plain-text diagnostic summary ready for WhatsApp / email support.
func BuildReportText(s *Snapshot, lang string) string {
	if s == nil {
		return ""
	}
	zh := strings.HasPrefix(strings.ToLower(strings.TrimSpace(lang)), "zh")
	var b strings.Builder
	if zh {
		b.WriteString("=== BAR3 售后诊断报告 ===\n")
		fmt.Fprintf(&b, "时间: %s | 通道: %s (%s)\n", s.Timestamp, strings.ToUpper(s.Channel), s.DeviceLabel)
		fmt.Fprintf(&b, "PPID: %s | OPID: %s | UN: %s\n", fallbackDash(s.PPID), fallbackDash(s.OPID), fallbackDash(s.UN))
		fmt.Fprintf(&b, "固件版本: V%s | 硬件版本: %s | 开机次数: %d\n", fallbackDash(s.FirmwareVer), fallbackDash(s.HardwareVer), s.BootCount)
		fmt.Fprintf(&b, "PAYG状态: %s | 输出授权: %s | 剩余时间: %s | 累计充值天数: %d\n",
			fallbackDash(s.PaygState), fallbackDash(s.OutputState), fallbackDash(s.RemainingText), s.TotalDays)
		fmt.Fprintf(&b, "最近有效码(LVC): %s\n", fallbackDash(s.LastValidCode))
		fmt.Fprintf(&b, "电池状态: SOC %d%% | SOH %d%% | 电压 %.2fV (补偿 %.2fV) | 容量 %d/%d mAh | 循环 %d 次\n",
			s.SOCPct, s.SOHPct, float64(s.VbatRawMv)/1000.0, float64(s.VbatCompMv)/1000.0, s.RemCapMah, s.FullCapMah, s.CycleCount)
		fmt.Fprintf(&b, "实时端口: PV %.2fV | Type-C %.2fV | USB-A %.2fV (%dmA) | 总放电 %dmA | 充电 %dmA\n",
			float64(s.PvMv)/1000.0, float64(s.TypeCMv)/1000.0, float64(s.UsbAMv)/1000.0, s.UsbAMa, s.TotalDisMa, s.BatChgMa)
		fmt.Fprintf(&b, "累计能量: 光伏 %.1fWh | 市电 %.1fWh | 照明 %.1fWh | USB %.1fWh | 运行 %d分钟\n",
			float64(s.PvChg01Wh)/10.0, float64(s.AcChg01Wh)/10.0, float64(s.LampDis01Wh)/10.0, float64(s.UsbDis01Wh)/10.0, s.RunMin)
		fmt.Fprintf(&b, "当前报警(FLT=%s): ", s.FaultMaskHex)
		if len(s.ActiveFaults) == 0 {
			b.WriteString("无异常\n")
		} else {
			b.WriteString("\n")
			for _, f := range s.ActiveFaults {
				fmt.Fprintf(&b, "  - [%s] %s (%s)\n", f.Code, f.TitleZH, f.AdviceZH)
			}
		}
		b.WriteString("历史故障(SSC): ")
		if len(s.HistoryFaults) == 0 {
			b.WriteString("无记录\n")
		} else {
			b.WriteString("\n")
			for _, f := range s.HistoryFaults {
				fmt.Fprintf(&b, "  - [%s] %s\n", f.Code, f.TitleZH)
			}
		}
	} else {
		b.WriteString("=== BAR3 SERVICE DIAGNOSTIC REPORT ===\n")
		fmt.Fprintf(&b, "Time: %s | Link: %s (%s)\n", s.Timestamp, strings.ToUpper(s.Channel), s.DeviceLabel)
		fmt.Fprintf(&b, "PPID: %s | OPID: %s | UN: %s\n", fallbackDash(s.PPID), fallbackDash(s.OPID), fallbackDash(s.UN))
		fmt.Fprintf(&b, "FW: V%s | HW: %s | Boots: %d\n", fallbackDash(s.FirmwareVer), fallbackDash(s.HardwareVer), s.BootCount)
		fmt.Fprintf(&b, "PAYG: %s | Output: %s | Remaining: %s | Total Days: %d\n",
			fallbackDash(s.PaygState), fallbackDash(s.OutputState), fallbackDash(s.RemainingText), s.TotalDays)
		fmt.Fprintf(&b, "Last Valid Code (LVC): %s\n", fallbackDash(s.LastValidCode))
		fmt.Fprintf(&b, "Battery: SOC %d%% | SOH %d%% | VBAT %.2fV (comp %.2fV) | %d/%d mAh | Cycles: %d\n",
			s.SOCPct, s.SOHPct, float64(s.VbatRawMv)/1000.0, float64(s.VbatCompMv)/1000.0, s.RemCapMah, s.FullCapMah, s.CycleCount)
		fmt.Fprintf(&b, "Live Ports: PV %.2fV | Type-C %.2fV | USB-A %.2fV (%dmA) | Dis %dmA | Chg %dmA\n",
			float64(s.PvMv)/1000.0, float64(s.TypeCMv)/1000.0, float64(s.UsbAMv)/1000.0, s.UsbAMa, s.TotalDisMa, s.BatChgMa)
		fmt.Fprintf(&b, "Energy: Solar %.1fWh | AC %.1fWh | Lamp %.1fWh | USB %.1fWh | Runtime: %d min\n",
			float64(s.PvChg01Wh)/10.0, float64(s.AcChg01Wh)/10.0, float64(s.LampDis01Wh)/10.0, float64(s.UsbDis01Wh)/10.0, s.RunMin)
		fmt.Fprintf(&b, "Active Alarms (FLT=%s): ", s.FaultMaskHex)
		if len(s.ActiveFaults) == 0 {
			b.WriteString("NONE (All Clear)\n")
		} else {
			b.WriteString("\n")
			for _, f := range s.ActiveFaults {
				fmt.Fprintf(&b, "  - [%s] %s -> %s\n", f.Code, f.TitleEN, f.AdviceEN)
			}
		}
		b.WriteString("Fault History (SSC): ")
		if len(s.HistoryFaults) == 0 {
			b.WriteString("None\n")
		} else {
			b.WriteString("\n")
			for _, f := range s.HistoryFaults {
				fmt.Fprintf(&b, "  - [%s] %s\n", f.Code, f.TitleEN)
			}
		}
	}
	return b.String()
}

func fallbackDash(v string) string {
	if strings.TrimSpace(v) == "" {
		return "--"
	}
	return strings.TrimSpace(v)
}
