//go:build windows && !win7

package transport

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"tinygo.org/x/bluetooth"
)

var (
	svcFFE0UUID  = bluetooth.New16BitUUID(0xFFE0)
	charFFE1UUID = bluetooth.New16BitUUID(0xFFE1)
	battSvcUUID  = bluetooth.New16BitUUID(0x180F)
	bar3MfgData  = []byte{0x00, 0x00, 0x53, 0xAF, 0x13, 0x6A, 0x01, 0x01}

	bleInitOnce sync.Once
	bleInitErr  error
	bleScanMu   sync.Mutex
)

func ensureBLEAdapter() (*bluetooth.Adapter, error) {
	adapter := bluetooth.DefaultAdapter
	bleInitOnce.Do(func() {
		bleInitErr = adapter.Enable()
	})
	if bleInitErr != nil {
		return nil, fmt.Errorf("Bluetooth LE adapter unavailable: %w", bleInitErr)
	}
	return adapter, nil
}

// BLEAvailable reports whether this build/platform supports native BLE GATT.
func BLEAvailable() bool {
	return true
}

func isBar3Adv(res bluetooth.ScanResult) bool {
	name := strings.TrimSpace(res.LocalName())
	if strings.HasPrefix(strings.ToUpper(name), "BAR3") {
		return true
	}
	for _, m := range res.ManufacturerData() {
		if m.CompanyID == 0x0201 && bytes.Equal(m.Data, bar3MfgData) {
			return true
		}
	}
	return false
}

func extractAdvBatteryPct(res bluetooth.ScanResult) int {
	for _, sd := range res.ServiceData() {
		if sd.UUID == battSvcUUID && len(sd.Data) >= 1 && sd.Data[0] <= 100 {
			return int(sd.Data[0])
		}
	}
	return -1
}

// ScanBLE scans for nearby BAR3 devices (matching both ScanRsp LocalName "BAR3*" and AdvData
// manufacturer fingerprint 0x0201/000053AF136A0101 so passive WinRT scans never miss a unit).
func ScanBLE(ctx context.Context, duration time.Duration) ([]DeviceInfo, error) {
	adapter, err := ensureBLEAdapter()
	if err != nil {
		return nil, err
	}
	if duration <= 0 {
		duration = 5 * time.Second
	}

	bleScanMu.Lock()
	defer bleScanMu.Unlock()

	var (
		mu   sync.Mutex
		seen = map[string]DeviceInfo{}
	)

	stopTimer := time.AfterFunc(duration, func() {
		_ = adapter.StopScan()
	})
	defer stopTimer.Stop()

	go func() {
		<-ctx.Done()
		_ = adapter.StopScan()
	}()

	err = adapter.Scan(func(a *bluetooth.Adapter, res bluetooth.ScanResult) {
		if !isBar3Adv(res) {
			return
		}
		addr := res.Address.String()
		name := strings.TrimSpace(res.LocalName())
		batt := extractAdvBatteryPct(res)

		mu.Lock()
		prev, exists := seen[addr]
		if !exists {
			if name == "" {
				name = "BAR3 (" + addr + ")"
			}
			prev = DeviceInfo{
				ID:         addr,
				Name:       name,
				Addr:       addr,
				Channel:    ChannelBLE,
				RSSI:       int(res.RSSI),
				BatteryPct: batt,
			}
		} else {
			prev.RSSI = int(res.RSSI)
			if name != "" && strings.HasPrefix(strings.ToUpper(name), "BAR3") {
				prev.Name = name
			}
			if batt >= 0 {
				prev.BatteryPct = batt
			}
		}
		if prev.BatteryPct >= 0 {
			prev.Details = fmt.Sprintf("RSSI %d dBm · %d%%", prev.RSSI, prev.BatteryPct)
		} else {
			prev.Details = fmt.Sprintf("RSSI %d dBm", prev.RSSI)
		}
		seen[addr] = prev
		mu.Unlock()
	})
	if err != nil && ctx.Err() == nil {
		return nil, fmt.Errorf("BLE scan failed: %w", err)
	}

	out := make([]DeviceInfo, 0, len(seen))
	for _, d := range seen {
		out = append(out, d)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].RSSI > out[j].RSSI
	})
	return out, nil
}

// BLETransport implements Transport over BAR3's 0xFFE0/0xFFE1 GATT CLI channel.
type BLETransport struct {
	mu        sync.Mutex
	cmdMu     sync.Mutex
	dev       bluetooth.Device
	ffe1      bluetooth.DeviceCharacteristic
	addr      string
	label     string
	connected bool

	rxMu      sync.Mutex
	extractor FrameExtractor
	frameCh   chan string
}

// ConnectBLE connects to a BAR3 device by MAC address, enables 0xFFE1 notifications, and waits for BAR3's grace period.
func ConnectBLE(ctx context.Context, addrStr, displayName string) (*BLETransport, error) {
	adapter, err := ensureBLEAdapter()
	if err != nil {
		return nil, err
	}
	mac, err := bluetooth.ParseMAC(strings.TrimSpace(addrStr))
	if err != nil {
		return nil, fmt.Errorf("invalid BLE MAC address %q: %w", addrStr, err)
	}
	addr := bluetooth.Address{MACAddress: bluetooth.MACAddress{MAC: mac}}

	dev, err := adapter.Connect(addr, bluetooth.ConnectionParams{})
	if err != nil {
		return nil, fmt.Errorf("failed to connect BLE device %s: %w", addrStr, err)
	}

	// Wait BAR3 SERVICE_BLE_CONN_GRACE_MS before hammering GATT
	select {
	case <-ctx.Done():
		_ = dev.Disconnect()
		return nil, ctx.Err()
	case <-time.After(750 * time.Millisecond):
	}

	svcs, err := dev.DiscoverServices([]bluetooth.UUID{svcFFE0UUID})
	if err != nil || len(svcs) == 0 {
		_ = dev.Disconnect()
		return nil, fmt.Errorf("BAR3 CLI service 0xFFE0 not found: %v", err)
	}
	chars, err := svcs[0].DiscoverCharacteristics([]bluetooth.UUID{charFFE1UUID})
	if err != nil || len(chars) == 0 {
		_ = dev.Disconnect()
		return nil, fmt.Errorf("BAR3 CLI characteristic 0xFFE1 not found: %v", err)
	}

	if strings.TrimSpace(displayName) == "" {
		displayName = "BAR3 " + addrStr
	}

	t := &BLETransport{
		dev:       dev,
		ffe1:      chars[0],
		addr:      addrStr,
		label:     displayName,
		connected: true,
		frameCh:   make(chan string, 16),
	}

	if err := t.ffe1.EnableNotifications(func(buf []byte) {
		t.rxMu.Lock()
		frames := t.extractor.Push(buf)
		t.rxMu.Unlock()
		for _, f := range frames {
			select {
			case t.frameCh <- f:
			default:
			}
		}
	}); err != nil {
		_ = dev.Disconnect()
		return nil, fmt.Errorf("failed to enable 0xFFE1 notifications: %w", err)
	}

	return t, nil
}

func (t *BLETransport) Channel() string { return ChannelBLE }

func (t *BLETransport) DeviceLabel() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.label
}

func (t *BLETransport) Connected() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.connected
}

func (t *BLETransport) SendCommand(ctx context.Context, cmd string, timeout time.Duration) (string, error) {
	t.cmdMu.Lock()
	defer t.cmdMu.Unlock()

	if !t.Connected() {
		return "", errors.New("BLE device not connected")
	}
	if timeout <= 0 {
		timeout = 2500 * time.Millisecond
	}

	// Drain any stale frames before transmitting
	for len(t.frameCh) > 0 {
		<-t.frameCh
	}
	t.rxMu.Lock()
	t.extractor.Reset()
	t.rxMu.Unlock()

	wire := NormalizeCommand(cmd)
	if _, err := t.ffe1.WriteWithoutResponse([]byte(wire)); err != nil {
		return "", fmt.Errorf("BLE write %s failed: %w", wire, err)
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()

	select {
	case frame := <-t.frameCh:
		time.Sleep(60 * time.Millisecond)
		return frame, nil
	case <-timer.C:
		t.rxMu.Lock()
		partial := t.extractor.Partial()
		t.rxMu.Unlock()
		if partial != "" {
			return "", fmt.Errorf("BLE command %s timed out (partial: %q)", wire, partial)
		}
		return "", fmt.Errorf("BLE command %s timed out", wire)
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

func (t *BLETransport) Close() error {
	t.mu.Lock()
	if !t.connected {
		t.mu.Unlock()
		return nil
	}
	t.connected = false
	t.mu.Unlock()
	return t.dev.Disconnect()
}
