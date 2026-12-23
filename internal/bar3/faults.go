package bar3

import "fmt"

// FaultItem represents either a real-time active alarm bit (FLT) or a historical status/fault code (SSC).
type FaultItem struct {
	Code     string `json:"code"`     // e.g. "0040" (FLT hex bit) or "54" (SSC decimal code)
	Severity string `json:"severity"` // "error" | "warning" | "info"
	TitleEN  string `json:"titleEn"`
	TitleZH  string `json:"titleZh"`
	AdviceEN string `json:"adviceEn"`
	AdviceZH string `json:"adviceZh"`
}

// HLogEvent represents one decoded blackbox event from >HIST:L<.
type HLogEvent struct {
	EventHex string  `json:"eventHex"`
	Arg      int     `json:"arg"`
	VbatV    float64 `json:"vbatV"`
	TitleEN  string  `json:"titleEn"`
	TitleZH  string  `json:"titleZh"`
}

type fltDef struct {
	bit      uint16
	code     string
	severity string
	titleEN  string
	titleZH  string
	adviceEN string
	adviceZH string
}

var fltDictionary = []fltDef{
	{
		bit: 0x0001, code: "0001", severity: "warning",
		titleEN: "Low-Voltage Cutoff (LVC)", titleZH: "电池欠压保护（LVC）",
		adviceEN: "Battery deeply discharged. Charge via 18V solar panel or Type-C PD until voltage recovers.",
		adviceZH: "电池已触发欠压锁存，请接入 18V 太阳能板或 Type-C 充电器补电恢复。",
	},
	{
		bit: 0x0002, code: "0002", severity: "warning",
		titleEN: "Low-Battery Port Cut (<=20%)", titleZH: "20% 低电端口保护（TV/USB 关断）",
		adviceEN: "TV 12V & USB ports paused to reserve lamp power. Recharge battery above 25%.",
		adviceZH: "电量低于 20%，已自动关断 TV 与 USB 口以保照明，请及时充电。",
	},
	{
		bit: 0x0004, code: "0004", severity: "warning",
		titleEN: "Critical Battery (<=10% Night-Light Only)", titleZH: "10% 极低电（主灯限夜灯）",
		adviceEN: "Main lamp restricted to night-light gear. Recharge battery soon.",
		adviceZH: "电量极低，主灯仅允许夜灯档，请尽快充电。",
	},
	{
		bit: 0x0008, code: "0008", severity: "warning",
		titleEN: "PAYG Credit Expired (Locked)", titleZH: "PAYG 欠费锁定",
		adviceEN: "Enter a valid 12-digit top-up/unlock passcode via Activate or keypad.",
		adviceZH: "设备剩余可用时间已耗尽，请通过下方“激活”输入有效 12 位充值/解锁码。",
	},
	{
		bit: 0x0010, code: "0010", severity: "info",
		titleEN: "High-Gear 1h Thermal/Power Derating", titleZH: "高亮 1 小时自动降功率中",
		adviceEN: "Normal thermal/runtime protection after continuous high-brightness operation.",
		adviceZH: "高亮连续点亮满 1 小时后的正常降功率保护，非硬件故障。",
	},
	{
		bit: 0x0020, code: "0020", severity: "error",
		titleEN: "Power IC Communication / Sampling Fault", titleZH: "充放电芯片通信/采样异常",
		adviceEN: "MCU cannot read battery/charger IC (SW6301). Inspect mainboard I2C / battery pack connection.",
		adviceZH: "主控无法读取充放电芯片或电池电压，请检查主板 I2C 通路及电池排线。",
	},
	{
		bit: 0x0040, code: "0040", severity: "error",
		titleEN: "Solar / 18V Input Over-Voltage (>25.5V)", titleZH: "18V/太阳能充电口输入过压（>25.5V）",
		adviceEN: "Charging blocked for safety. Check if an incompatible high-voltage solar panel or adapter is connected.",
		adviceZH: "充电口电压超过 25.5V 已被拦截保护，请检查是否误接高压太阳能板（如 36V 板）或非标适配器。",
	},
	{
		bit: 0x0080, code: "0080", severity: "error",
		titleEN: "Charger Protection Tripped (OVP/OTP/Timeout)", titleZH: "充放电芯片充电保护异常",
		adviceEN: "Charger IC triggered OVP, over/under-temperature, or timeout. Unplug charger, cool down, and verify input.",
		adviceZH: "充电芯片触发输入过压、高低温保护或超时，请拔掉充电器待温度恢复后复测。",
	},
	{
		bit: 0x0100, code: "0100", severity: "error",
		titleEN: "Type-C / Discharge Protection (OCP/SCP/OTP)", titleZH: "充放电芯片放电保护异常",
		adviceEN: "Discharge path detected short-circuit, overload, VBUS/CC/DPDM OVP, or over-temp. Disconnect external load.",
		adviceZH: "Type-C/主功率级触发过载、短路、过压或过温保护，请拔掉外部负载检查线缆是否短路。",
	},
	{
		bit: 0x0200, code: "0200", severity: "error",
		titleEN: "USB-A Output Under-Voltage / Overload (<4.3V)", titleZH: "USB-A 输出欠压/过载（<4.3V）",
		adviceEN: "USB-A 5V rail sagged below 4.3V. Unplug faulty phone cable or overloaded USB device.",
		adviceZH: "USB-A 输出电压被拉低至 4.3V 以下，请拔掉外部手机线或排查负载短路/过载。",
	},
	{
		bit: 0x0400, code: "0400", severity: "error",
		titleEN: "Battery Over-Charge Protection", titleZH: "电池过充保护",
		adviceEN: "Battery voltage exceeded safe limit during charging. Stop charging and inspect battery pack & charger.",
		adviceZH: "充电过程中电池电压超出安全上限，请断开充电并检查电池包保护板及充电电路。",
	},
	{
		bit: 0x0800, code: "0800", severity: "error",
		titleEN: "Main Lamp Auto-Calibration Fault", titleZH: "主灯自动校准/自学习异常",
		adviceEN: "Lamp driver calibration failed. Inspect internal LED board or re-run factory calibration.",
		adviceZH: "主灯功率自学习未通过，请检查内部灯板回路是否开路/接触不良，或在满电无外载时重新校准。",
	},
}

// DecodeFaultMask translates the 16-bit >EASS< FLT bitmask into active FaultItems.
func DecodeFaultMask(mask uint16) []FaultItem {
	var out []FaultItem
	for _, d := range fltDictionary {
		if (mask & d.bit) != 0 {
			out = append(out, FaultItem{
				Code:     d.code,
				Severity: d.severity,
				TitleEN:  d.titleEN,
				TitleZH:  d.titleZH,
				AdviceEN: d.adviceEN,
				AdviceZH: d.adviceZH,
			})
		}
	}
	return out
}

var sscDictionary = map[int]FaultItem{
	1: {
		Code: "01", Severity: "warning",
		TitleEN: "Low Battery -> Night-Light Demotion", TitleZH: "电池低电降为夜灯档",
		AdviceEN: "Normal protection when battery drops below 10%.", AdviceZH: "电量低于 10% 时的正常降档保护。",
	},
	2: {
		Code: "02", Severity: "info",
		TitleEN: "Reserved (Mid-Lamp Demotion)", TitleZH: "预留（原普亮降档）",
		AdviceEN: "Legacy reserved code.", AdviceZH: "兼容保留编号。",
	},
	3: {
		Code: "03", Severity: "warning",
		TitleEN: "Battery Under-Voltage Cutoff (LVC)", TitleZH: "电池欠压保护（LVC）",
		AdviceEN: "Battery discharged to cutoff threshold. Recharge unit.", AdviceZH: "电池放至欠压门限，请及时充电。",
	},
	4: {
		Code: "04", Severity: "error",
		TitleEN: "Battery Over-Voltage (>=14.8V)", TitleZH: "电池过压（≥14.8V）",
		AdviceEN: "Static battery voltage too high. Check battery pack BMS.", AdviceZH: "电池电压超过 14.8V，请检查电池包与保护板。",
	},
	5: {
		Code: "05", Severity: "error",
		TitleEN: "USB-A Output Under-Voltage / Overload (<4.3V)", TitleZH: "USB-A 输出欠压/过载（<4.3V）",
		AdviceEN: "USB-A load pulled 5V rail below 4.3V for >=3s. Check external cable/device.", AdviceZH: "USB-A 带载电压持续低于 4.3V，请排查外接负载短路或过流。",
	},
	6: {
		Code: "06", Severity: "warning",
		TitleEN: "20% Low-Battery Port Protection", TitleZH: "20% 低电端口保护关断",
		AdviceEN: "TV/USB ports auto-disabled at <=20% SOC.", AdviceZH: "电量降至 20% 以下时自动关断外设端口。",
	},
	7: {
		Code: "07", Severity: "info",
		TitleEN: "USB Current Low (Reserved)", TitleZH: "USB 电流过低（预留）",
		AdviceEN: "Legacy reserved code.", AdviceZH: "兼容保留编号。",
	},
	8: {
		Code: "08", Severity: "info",
		TitleEN: "Normal Power-On Reset", TitleZH: "正常上电开机",
		AdviceEN: "Informational boot record (normal).", AdviceZH: "正常上电启动记录（非故障）。",
	},
	9: {
		Code: "09", Severity: "warning",
		TitleEN: "Brown-Out Reset (Reserved)", TitleZH: "欠压复位（预留）",
		AdviceEN: "Legacy reserved code.", AdviceZH: "兼容保留编号。",
	},
	10: {
		Code: "10", Severity: "error",
		TitleEN: "Watchdog Reset (Abnormal Reboot)", TitleZH: "看门狗异常复位",
		AdviceEN: "Firmware recovered from a hang/brownout. Check if recurring.", AdviceZH: "系统曾触发看门狗保护重启，若频繁出现请检查电源或升级固件。",
	},
	11: {
		Code: "11", Severity: "info",
		TitleEN: "External / Pin Reset", TitleZH: "外部复位",
		AdviceEN: "Reset triggered via external reset pin or programmer.", AdviceZH: "外部复位脚或烧录器触发的复位。",
	},
	12: {
		Code: "12", Severity: "info",
		TitleEN: "Debug Reset (Reserved)", TitleZH: "调试复位（预留）",
		AdviceEN: "Legacy reserved code.", AdviceZH: "兼容保留编号。",
	},
	13: {
		Code: "13", Severity: "error",
		TitleEN: "Main Lamp Auto-Calibration Fault", TitleZH: "主灯自动校准异常",
		AdviceEN: "Lamp current out of range or unstable during calibration. Check LED driver/board.", AdviceZH: "主灯校准电流超限或波动过大，请检查灯板及灯驱电路。",
	},
	14: {
		Code: "14", Severity: "info",
		TitleEN: "Calibration Fault 2 (Reserved)", TitleZH: "自学习异常 2（预留）",
		AdviceEN: "Legacy reserved code.", AdviceZH: "兼容保留编号。",
	},
	51: {
		Code: "51", Severity: "error",
		TitleEN: "Battery Over-Charge Protection", TitleZH: "电池过充保护",
		AdviceEN: "Over-voltage occurred while charging. Inspect charger & battery pack.", AdviceZH: "充电态电池过压保护触发，请检查充电器与电池包。",
	},
	52: {
		Code: "52", Severity: "error",
		TitleEN: "Power IC Communication / Sampling Fault", TitleZH: "充放电芯片通信/采样异常",
		AdviceEN: "Failed to communicate with SW6301 / battery voltage sensor.", AdviceZH: "无法读取充放电芯片或电池采样，请检查主板通信通路。",
	},
	53: {
		Code: "53", Severity: "warning",
		TitleEN: "Battery SOH / Capacity Low (<80%)", TitleZH: "电池健康度/容量偏低（<80%）",
		AdviceEN: "Battery aging detected. Consider battery replacement if runtime is degraded.", AdviceZH: "电池健康度低于 80%，若续航明显下降建议更换电池包。",
	},
	54: {
		Code: "54", Severity: "error",
		TitleEN: "Solar / 18V Input Over-Voltage (>25.5V)", TitleZH: "太阳能/18V 输入过压（>25.5V）",
		AdviceEN: "Incompatible high-voltage solar panel or adapter detected (>25.5V).", AdviceZH: "检测到超过 25.5V 的高压输入，请确认客户未使用 36V 太阳能板或错误适配器。",
	},
	55: {
		Code: "55", Severity: "error",
		TitleEN: "Charger Protection (OVP / OTP / Timeout)", TitleZH: "充电保护异常（过压/过温/超时）",
		AdviceEN: "Charger IC halted charging due to OVP, over/under-temp, or timeout.", AdviceZH: "充电芯片因过压、高低温或超时中止充电，请排查环境温度与充电器。",
	},
	56: {
		Code: "56", Severity: "error",
		TitleEN: "Discharge Protection (OCP / SCP / OTP / OVP)", TitleZH: "放电保护异常（过载/短路/过温/过压）",
		AdviceEN: "Type-C/power stage halted due to short-circuit, overload, or over-temp.", AdviceZH: "Type-C/主功率级因过载、短路、过温或过压保护关断，请检查外部负载。",
	},
}

// DecodeSSCCode translates a single numeric SSC code (1..99) into a FaultItem.
func DecodeSSCCode(code int) FaultItem {
	if item, ok := sscDictionary[code]; ok {
		return item
	}
	return FaultItem{
		Code:     fmt.Sprintf("%02d", code),
		Severity: "info",
		TitleEN:  fmt.Sprintf("Unknown Status Code (%02d)", code),
		TitleZH:  fmt.Sprintf("未知状态代码（%02d）", code),
		AdviceEN: "Contact engineering with exported diagnostic report.",
		AdviceZH: "请导出诊断报告发给研发确认。",
	}
}

func decodeHLogEventName(evt int) (string, string) {
	switch evt {
	case 0x01:
		return "System Boot", "系统开机"
	case 0x02:
		return "Battery State Change", "电池电量档位变化"
	case 0x03:
		return "Lamp Limit Change", "主灯限档变化"
	case 0x04:
		return "High-Lamp 1h Derate", "高亮 1 小时降功率"
	case 0x05:
		return "Low-Voltage Cutoff (LVC)", "触发电池欠压保护"
	case 0x06:
		return "Charging Started", "开始充电"
	case 0x07:
		return "Charging Stopped", "停止充电"
	case 0x08:
		return "Full Charge Anchored", "满充校准锚定"
	case 0x09:
		return "PAYG Output State Change", "PAYG 授权状态变化"
	default:
		return fmt.Sprintf("Event 0x%02X", evt), fmt.Sprintf("事件 0x%02X", evt)
	}
}
