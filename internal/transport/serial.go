package transport

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"go.bug.st/serial"
)

const bar3BaudRate = 115200

// ListSerialPorts returns available COM serial ports on the system.
func ListSerialPorts() ([]DeviceInfo, error) {
	ports, err := serial.GetPortsList()
	if err != nil {
		return nil, fmt.Errorf("failed to list serial ports: %w", err)
	}
	sort.Strings(ports)
	out := make([]DeviceInfo, 0, len(ports))
	for _, p := range ports {
		out = append(out, DeviceInfo{
			ID:         p,
			Name:       p,
			Addr:       p,
			Channel:    ChannelSerial,
			BatteryPct: -1,
			Details:    "115200 8N1 (Single-Wire UART)",
		})
	}
	return out, nil
}

// SerialTransport implements Transport over BAR3's J7 single-wire half-duplex UART (115200 8N1).
type SerialTransport struct {
	mu        sync.Mutex
	cmdMu     sync.Mutex
	port      serial.Port
	portName  string
	connected bool
}

// ConnectSerial opens the specified COM port at 115200 8N1.
func ConnectSerial(portName string) (*SerialTransport, error) {
	name := strings.TrimSpace(portName)
	if name == "" {
		return nil, errors.New("serial port name is empty")
	}
	p, err := serial.Open(name, &serial.Mode{
		BaudRate: bar3BaudRate,
		DataBits: 8,
		Parity:   serial.NoParity,
		StopBits: serial.OneStopBit,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to open %s: %w", name, err)
	}
	_ = p.SetReadTimeout(120 * time.Millisecond)
	_ = p.ResetInputBuffer()
	_ = p.ResetOutputBuffer()

	return &SerialTransport{
		port:      p,
		portName:  name,
		connected: true,
	}, nil
}

func (s *SerialTransport) Channel() string { return ChannelSerial }

func (s *SerialTransport) DeviceLabel() string {
	return "Serial " + s.portName
}

func (s *SerialTransport) Connected() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.connected
}

func (s *SerialTransport) SendCommand(ctx context.Context, cmd string, timeout time.Duration) (string, error) {
	s.cmdMu.Lock()
	defer s.cmdMu.Unlock()

	if !s.Connected() {
		return "", errors.New("serial port not connected")
	}
	if timeout <= 0 {
		timeout = 1800 * time.Millisecond
	}

	_ = s.port.ResetInputBuffer()

	wire := NormalizeCommand(cmd)
	if _, err := s.port.Write([]byte(wire)); err != nil {
		return "", fmt.Errorf("serial write %s failed: %w", wire, err)
	}

	var extractor FrameExtractor
	buf := make([]byte, 256)
	deadline := time.Now().Add(timeout)

	for time.Now().Before(deadline) {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		n, err := s.port.Read(buf)
		if err != nil {
			return "", fmt.Errorf("serial read %s failed: %w", wire, err)
		}
		if n > 0 {
			frames := extractor.Push(buf[:n])
			if len(frames) > 0 {
				return frames[0], nil
			}
		}
	}
	if p := extractor.Partial(); p != "" {
		return "", fmt.Errorf("serial command %s timed out (partial: %q)", wire, p)
	}
	return "", fmt.Errorf("serial command %s timed out", wire)
}

func (s *SerialTransport) Close() error {
	s.mu.Lock()
	if !s.connected {
		s.mu.Unlock()
		return nil
	}
	s.connected = false
	p := s.port
	s.mu.Unlock()
	if p != nil {
		return p.Close()
	}
	return nil
}
