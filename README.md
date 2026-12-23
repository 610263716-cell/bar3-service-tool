# BAR3 Service Tool

Commercial-grade **BAR3 Distributor Diagnostics & PAYG Activation Tool** — sharing one unified HTML/CSS/JS frontend across **Windows 10/11 (`.exe`)**, **Windows 7 Serial Edition (`.exe`)**, and **Android Offline BLE App (`.apk`)**.

## Platforms & Transports

- **Windows 10/11 (`BAR3-Service-Tool.exe`)**: Wails v2 single-file desktop app — Bluetooth LE (`0xFFE0/0xFFE1`) + Serial COM (`115200 8N1`) + reserved CH9326 USB HID slot + GitHub/GitCode dual-source OTA auto-updater (`gitcode-updater v0.2.0`).
- **Windows 7 (`BAR3-Service-Tool-Win7.exe`)**: WebView2-free Serial COM edition (`go build -tags win7 ./cmd/win7`, compile with Go 1.20 for Win7).
- **Android Offline APK (`BAR3-Service-Tool-android.apk`)**: Capacitor 6 native Android app (`mobile/`) — 100% offline Bluetooth LE (`@capacitor-community/bluetooth-le`, Android 5.1–15), native 1-tap Share to WhatsApp, portrait responsive UI.

## Local Build & Test

### 1. JS Protocol & Fault Dictionary Tests
```bash
node --test mobile/bar3_core.test.js
```

### 2. Windows Desktop Builds
```bash
go test -v ./...
wails build -clean
go build -tags win7 -ldflags "-s -w" -o build/bin/BAR3-Service-Tool-Win7.exe ./cmd/win7
```

### 3. Sync Web Assets to Android Project
```bash
cd mobile
npm ci
npx cap sync android
```

## Cloud APK Build & Release Signing (No Android Studio Needed!)

Push this repository to GitHub and `.github/workflows/build-release.yml` will automatically build both **Android `.apk`** and **Windows `.exe`**:

1. **Quick Test Build (Zero Setup)**: Push to `main` (or click **Actions -> Run workflow**). Download `bar3-service-tool-android-apk` artifact and install on any Android phone immediately.
2. **Production Signing (Recommended before shipping to distributors)**:
   Generate one release keystore locally (keep a safe backup and NEVER commit it):
   ```powershell
   keytool -genkeypair -v -keystore bar3-release.keystore -alias bar3 -keyalg RSA -keysize 2048 -validity 10000
   ```
   Convert to Base64 and add 4 GitHub Repository Secrets:
   - `BAR3_KEYSTORE_BASE64` (`[Convert]::ToBase64String([IO.File]::ReadAllBytes("bar3-release.keystore"))`)
   - `BAR3_KEYSTORE_PASSWORD`
   - `BAR3_KEY_ALIAS` (`bar3`)
   - `BAR3_KEY_PASSWORD`
3. **Publish Multi-Platform Release**: Push a tag like `git tag v0.1.0 && git push origin v0.1.0` to automatically attach Windows `.exe` + Android `.apk` to GitHub Releases.
