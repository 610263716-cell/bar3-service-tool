package transport

import (
	"context"
	"errors"
)

// HIDAvailable reports whether the driver-free USB HID bridge (e.g. CH9326) driver is enabled.
// Reserved slot: plug in CH9326 VID/PID implementation here once the cable hardware is finalized.
func HIDAvailable() bool {
	return false
}

// ListHIDDevices returns connected driver-free USB HID maintenance cables (reserved for CH9326).
func ListHIDDevices() ([]DeviceInfo, error) {
	return []DeviceInfo{}, nil
}

// ConnectHID opens a driver-free USB HID maintenance cable (reserved for CH9326).
func ConnectHID(ctx context.Context, deviceID string) (Transport, error) {
	return nil, errors.New("USB HID cable adapter (CH9326) is reserved for the upcoming cable release")
}
