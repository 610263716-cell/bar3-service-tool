package main

import (
	"context"
	"fmt"
	"os"
	"sync"
	"time"

	"bar3-service-tool/internal/bar3"
	"bar3-service-tool/internal/transport"
	"bar3-service-tool/internal/update"

	"github.com/610263716-cell/gitcode-updater/updater"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// AppInfo exposes static capabilities and version metadata to the frontend.
type AppInfo struct {
	Version      string `json:"version"`
	BLEAvailable bool   `json:"bleAvailable"`
	HIDAvailable bool   `json:"hidAvailable"`
	Win7Mode     bool   `json:"win7Mode"`
}

// ConnectionStatus describes the live transport state.
type ConnectionStatus struct {
	Connected   bool   `json:"connected"`
	Channel     string `json:"channel"`
	DeviceLabel string `json:"deviceLabel"`
}

// App is the Wails v2 bound service controller.
type App struct {
	ctx      context.Context
	mu       sync.Mutex
	tr       transport.Transport
	lastSnap *bar3.Snapshot
	upd      *updater.Service
}

func NewApp() *App {
	return &App{
		upd: update.NewService(nil),
	}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	go func() {
		time.Sleep(1500 * time.Millisecond)
		st := update.CheckSilent(ctx, a.upd)
		if a.ctx != nil {
			wailsRuntime.EventsEmit(a.ctx, "updater:status", st)
		}
	}()
}

func (a *App) shutdown(ctx context.Context) {
	_ = a.Disconnect()
}

func (a *App) GetAppInfo() AppInfo {
	return AppInfo{
		Version:      update.AppVersion,
		BLEAvailable: transport.BLEAvailable(),
		HIDAvailable: transport.HIDAvailable(),
		Win7Mode:     false,
	}
}

func (a *App) GetConnectionStatus() ConnectionStatus {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.tr == nil || !a.tr.Connected() {
		return ConnectionStatus{Connected: false}
	}
	return ConnectionStatus{
		Connected:   true,
		Channel:     a.tr.Channel(),
		DeviceLabel: a.tr.DeviceLabel(),
	}
}

func (a *App) ListDevices(channel string) ([]transport.DeviceInfo, error) {
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	switch channel {
	case transport.ChannelBLE:
		return transport.ScanBLE(ctx, 5*time.Second)
	case transport.ChannelSerial:
		return transport.ListSerialPorts()
	case transport.ChannelHID:
		return transport.ListHIDDevices()
	default:
		return nil, fmt.Errorf("unsupported channel: %s", channel)
	}
}

func (a *App) Connect(channel, id, displayName string) (ConnectionStatus, error) {
	_ = a.Disconnect()

	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}

	var (
		tr  transport.Transport
		err error
	)
	switch channel {
	case transport.ChannelBLE:
		tr, err = transport.ConnectBLE(ctx, id, displayName)
	case transport.ChannelSerial:
		tr, err = transport.ConnectSerial(id)
	case transport.ChannelHID:
		tr, err = transport.ConnectHID(ctx, id)
	default:
		return ConnectionStatus{}, fmt.Errorf("unsupported channel: %s", channel)
	}
	if err != nil {
		return ConnectionStatus{}, err
	}

	a.mu.Lock()
	a.tr = tr
	a.mu.Unlock()

	return ConnectionStatus{
		Connected:   true,
		Channel:     tr.Channel(),
		DeviceLabel: tr.DeviceLabel(),
	}, nil
}

func (a *App) Disconnect() error {
	a.mu.Lock()
	tr := a.tr
	a.tr = nil
	a.mu.Unlock()
	if tr != nil {
		return tr.Close()
	}
	return nil
}

func (a *App) ReadAll() (*bar3.Snapshot, error) {
	a.mu.Lock()
	tr := a.tr
	a.mu.Unlock()

	if tr == nil || !tr.Connected() {
		return nil, fmt.Errorf("not connected to any BAR3 device")
	}

	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}

	snap, err := bar3.ReadAll(ctx, tr, func(step, total int, stage string) {
		if a.ctx != nil {
			wailsRuntime.EventsEmit(a.ctx, "diag:progress", map[string]interface{}{
				"step":  step,
				"total": total,
				"stage": stage,
			})
		}
	})
	if err != nil {
		return nil, err
	}

	a.mu.Lock()
	a.lastSnap = snap
	a.mu.Unlock()
	return snap, nil
}

func (a *App) ActivatePasscode(code string) bar3.ActivateResult {
	a.mu.Lock()
	tr := a.tr
	a.mu.Unlock()

	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return bar3.ActivatePasscode(ctx, tr, code)
}

func (a *App) BuildReportText(lang string) string {
	a.mu.Lock()
	snap := a.lastSnap
	a.mu.Unlock()
	return bar3.BuildReportText(snap, lang)
}

func (a *App) ExportReportFile(lang string) (string, error) {
	a.mu.Lock()
	snap := a.lastSnap
	a.mu.Unlock()
	if snap == nil {
		return "", fmt.Errorf("no diagnostic data to export; run Read ALL first")
	}
	defaultName := fmt.Sprintf("BAR3_%s_%s.txt", safeFilename(snap.PPID), time.Now().Format("20060102_150405"))
	path, err := wailsRuntime.SaveFileDialog(a.ctx, wailsRuntime.SaveDialogOptions{
		Title:           "Export BAR3 Diagnostic Report",
		DefaultFilename: defaultName,
		Filters: []wailsRuntime.FileFilter{
			{DisplayName: "Text Report (*.txt)", Pattern: "*.txt"},
		},
	})
	if err != nil {
		return "", err
	}
	if path == "" {
		return "", nil // user cancelled
	}
	content := bar3.BuildReportText(snap, lang)
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		return "", err
	}
	return path, nil
}

func (a *App) GetUpdaterStatus() updater.Status {
	return a.upd.GetStatus()
}

func (a *App) CheckForUpdate() updater.Status {
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return a.upd.CheckForUpdate(ctx)
}

func (a *App) InstallUpdate() updater.Status {
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return a.upd.InstallAndRelaunch(ctx)
}

func (a *App) OpenReleasePage() error {
	return a.upd.OpenReleasePage()
}

func safeFilename(s string) string {
	if s == "" {
		return "UNIT"
	}
	out := make([]byte, 0, len(s))
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '-' || c == '_' {
			out = append(out, c)
		}
	}
	if len(out) == 0 {
		return "UNIT"
	}
	return string(out)
}
