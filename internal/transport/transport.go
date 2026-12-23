package transport

import (
	"bytes"
	"context"
	"strings"
	"time"
)

const (
	ChannelBLE    = "ble"
	ChannelSerial = "serial"
	ChannelHID    = "hid"
)

// DeviceInfo describes a selectable BAR3 communication endpoint across BLE, Serial COM, or USB HID.
type DeviceInfo struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Addr       string `json:"addr"`
	Channel    string `json:"channel"`
	RSSI       int    `json:"rssi,omitempty"`
	BatteryPct int    `json:"batteryPct"` // -1 when unknown
	Details    string `json:"details,omitempty"`
}

// Transport is the unified pluggable link interface shared by BLE, COM Serial, and future USB HID cables.
type Transport interface {
	Channel() string
	DeviceLabel() string
	Connected() bool
	SendCommand(ctx context.Context, cmd string, timeout time.Duration) (string, error)
	Close() error
}

// FrameExtractor reassembles `<...>` frames from fragmented BLE notifications or half-duplex single-wire UART streams,
// automatically ignoring echoed `>CMD<` bytes transmitted by the host.
type FrameExtractor struct {
	buf bytes.Buffer
}

// Reset clears any buffered partial bytes.
func (f *FrameExtractor) Reset() {
	f.buf.Reset()
}

// Partial returns currently buffered undecoded bytes (useful for diagnostics on timeout).
func (f *FrameExtractor) Partial() string {
	return f.buf.String()
}

// Push appends incoming bytes and extracts all complete `<...>` reply frames (ignoring `>...<` echo segments).
func (f *FrameExtractor) Push(chunk []byte) []string {
	if len(chunk) > 0 {
		f.buf.Write(chunk)
	}
	var frames []string
	data := f.buf.Bytes()
	for {
		// Find the next '<' that starts a reply frame (skip any host echo `>CMD<` where '>' precedes '<').
		start := findReplyStart(data)
		if start < 0 {
			// Keep at most the trailing slice if it might be a partial echo/frame, otherwise clear noise.
			if len(data) > 512 {
				f.buf.Reset()
			}
			break
		}
		endRel := bytes.IndexByte(data[start+1:], '>')
		if endRel < 0 {
			if start > 0 {
				rem := append([]byte(nil), data[start:]...)
				f.buf.Reset()
				f.buf.Write(rem)
			}
			break
		}
		end := start + 1 + endRel
		frame := string(data[start : end+1])
		rest := append([]byte(nil), data[end+1:]...)
		f.buf.Reset()
		f.buf.Write(rest)
		data = f.buf.Bytes()
		if len(frame) >= 3 {
			frames = append(frames, frame)
		}
	}
	return frames
}

// findReplyStart finds the index of '<' that opens a device reply `<...>`, skipping single-wire
// host echoes like `>VER<` where '>' opens and '<' closes.
func findReplyStart(data []byte) int {
	i := 0
	for i < len(data) {
		switch data[i] {
		case '>':
			// Host command echo `>CMD<`: skip up to and including its closing '<'
			closeIdx := bytes.IndexByte(data[i+1:], '<')
			if closeIdx < 0 {
				return -1
			}
			i = i + 1 + closeIdx + 1
		case '<':
			return i
		default:
			i++
		}
	}
	return -1
}

// NormalizeCommand ensures a BAR3 CLI command is wrapped in `>...<`.
func NormalizeCommand(cmd string) string {
	c := strings.TrimSpace(cmd)
	if !strings.HasPrefix(c, ">") {
		c = ">" + c
	}
	if !strings.HasSuffix(c, "<") {
		c = c + "<"
	}
	return c
}
