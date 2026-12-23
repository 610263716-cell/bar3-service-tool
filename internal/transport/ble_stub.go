//go:build !windows || win7

package transport

import (
	"context"
	"errors"
	"time"
)

// BLEAvailable reports false on Win7 / non-Windows builds without WinRT BLE support.
func BLEAvailable() bool {
	return false
}

// ScanBLE returns an informative error on platforms without native BLE support.
func ScanBLE(ctx context.Context, duration time.Duration) ([]DeviceInfo, error) {
	return nil, errors.New("Bluetooth LE requires Windows 10/11; please use Serial COM on Windows 7")
}

// ConnectBLE is unavailable in Win7 / non-Windows builds.
func ConnectBLE(ctx context.Context, addrStr, displayName string) (Transport, error) {
	return nil, errors.New("Bluetooth LE requires Windows 10/11; please use Serial COM on Windows 7")
}
