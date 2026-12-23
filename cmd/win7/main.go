package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os/exec"
	"runtime"
	"sync"
	"time"

	"bar3-service-tool/frontend"
	"bar3-service-tool/internal/bar3"
	"bar3-service-tool/internal/transport"
	"bar3-service-tool/internal/update"

	"github.com/610263716-cell/gitcode-updater/updater"
)

// Win7-compatible launcher: shares 100% of internal/bar3, internal/transport (Serial COM / HID),
// and embedded frontend/dist without requiring Edge WebView2 runtime.
// Build for Windows 7 using Go 1.20 with: `go build -tags win7 -o BAR3-Service-Tool-Win7.exe ./cmd/win7`
type serverState struct {
	mu       sync.Mutex
	tr       transport.Transport
	lastSnap *bar3.Snapshot
	upd      *updater.Service
}

func main() {
	updater.HandleVerifySelf(update.AppVersion, func() error {
		_, err := fs.Stat(frontend.Assets, "dist/index.html")
		return err
	})
	updater.CleanupOldExecutable()

	st := &serverState{upd: update.NewService(nil)}
	go func() {
		time.Sleep(1200 * time.Millisecond)
		_ = update.CheckSilent(context.Background(), st.upd)
	}()

	distFS, err := fs.Sub(frontend.Assets, "dist")
	if err != nil {
		log.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(distFS)))
	mux.HandleFunc("/api/info", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]interface{}{
			"version":      update.AppVersion,
			"bleAvailable": transport.BLEAvailable(),
			"hidAvailable": transport.HIDAvailable(),
			"win7Mode":     true,
		})
	})
	mux.HandleFunc("/api/status", func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		defer st.mu.Unlock()
		if st.tr == nil || !st.tr.Connected() {
			writeJSON(w, map[string]interface{}{"connected": false})
			return
		}
		writeJSON(w, map[string]interface{}{
			"connected":   true,
			"channel":     st.tr.Channel(),
			"deviceLabel": st.tr.DeviceLabel(),
		})
	})
	mux.HandleFunc("/api/devices", func(w http.ResponseWriter, r *http.Request) {
		ch := r.URL.Query().Get("channel")
		var (
			devs []transport.DeviceInfo
			err  error
		)
		switch ch {
		case transport.ChannelBLE:
			devs, err = transport.ScanBLE(r.Context(), 5*time.Second)
		case transport.ChannelSerial:
			devs, err = transport.ListSerialPorts()
		case transport.ChannelHID:
			devs, err = transport.ListHIDDevices()
		default:
			err = fmt.Errorf("unsupported channel: %s", ch)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, devs)
	})
	mux.HandleFunc("/api/connect", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Channel string `json:"channel"`
			ID      string `json:"id"`
			Name    string `json:"name"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		st.mu.Lock()
		if st.tr != nil {
			_ = st.tr.Close()
			st.tr = nil
		}
		st.mu.Unlock()

		var (
			tr  transport.Transport
			err error
		)
		switch req.Channel {
		case transport.ChannelBLE:
			tr, err = transport.ConnectBLE(r.Context(), req.ID, req.Name)
		case transport.ChannelSerial:
			tr, err = transport.ConnectSerial(req.ID)
		case transport.ChannelHID:
			tr, err = transport.ConnectHID(r.Context(), req.ID)
		default:
			err = fmt.Errorf("unsupported channel: %s", req.Channel)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		st.mu.Lock()
		st.tr = tr
		st.mu.Unlock()
		writeJSON(w, map[string]interface{}{
			"connected":   true,
			"channel":     tr.Channel(),
			"deviceLabel": tr.DeviceLabel(),
		})
	})
	mux.HandleFunc("/api/disconnect", func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		if st.tr != nil {
			_ = st.tr.Close()
			st.tr = nil
		}
		st.mu.Unlock()
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("/api/read-all", func(w http.ResponseWriter, r *http.Request) {
		st.mu.Lock()
		tr := st.tr
		st.mu.Unlock()
		snap, err := bar3.ReadAll(r.Context(), tr, nil)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		st.mu.Lock()
		st.lastSnap = snap
		st.mu.Unlock()
		writeJSON(w, snap)
	})
	mux.HandleFunc("/api/activate", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Code string `json:"code"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		st.mu.Lock()
		tr := st.tr
		st.mu.Unlock()
		writeJSON(w, bar3.ActivatePasscode(r.Context(), tr, req.Code))
	})
	mux.HandleFunc("/api/report", func(w http.ResponseWriter, r *http.Request) {
		lang := r.URL.Query().Get("lang")
		st.mu.Lock()
		snap := st.lastSnap
		st.mu.Unlock()
		writeJSON(w, map[string]string{"text": bar3.BuildReportText(snap, lang)})
	})
	mux.HandleFunc("/api/updater/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, st.upd.GetStatus())
	})
	mux.HandleFunc("/api/updater/check", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, st.upd.CheckForUpdate(r.Context()))
	})
	mux.HandleFunc("/api/updater/open", func(w http.ResponseWriter, r *http.Request) {
		if err := st.upd.OpenReleasePage(); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	url := "http://" + ln.Addr().String()
	log.Printf("BAR3 Service Tool (Win7 Compatible Mode) listening on %s", url)
	go func() {
		time.Sleep(250 * time.Millisecond)
		if runtime.GOOS == "windows" {
			_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		}
	}()
	log.Fatal(http.Serve(ln, mux))
}

func writeJSON(w http.ResponseWriter, v interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(v)
}
