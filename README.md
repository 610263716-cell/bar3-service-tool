# BAR3 Service Tool

Commercial-grade desktop diagnostic & PAYG activation tool for BAR3 distributors and service centers.

## Architecture

- **Main Edition (Windows 10 / 11)**: Wails v2 single-file `.exe` (native WebView2) supporting **Bluetooth LE (`0xFFE0/0xFFE1`)** + **Serial COM (115200 8N1 single-wire UART)** + reserved **USB HID (CH9326)** slot + dual-source auto-updater (`gitcode-updater v0.2.0`: GitCode domestic / GitHub overseas fallback + offline silent mode).
- **Windows 7 Compatible Edition (`cmd/win7`)**: Shares 100% of `internal/bar3`, `internal/transport` (Serial COM + HID slot), and `frontend/dist` without requiring Edge WebView2 runtime.

## Build Commands

```powershell
# Run unit tests (transport frame reassembler + BAR3 live reply parser & fault dictionary)
go test -v ./...

# Build Windows 10/11 main single-file .exe (Wails v2)
wails build -clean

# Build Windows 7 compatible edition (compile with Go 1.20 for Win7 runtime support)
go build -tags win7 -o build/bin/BAR3-Service-Tool-Win7.exe ./cmd/win7
```
