package transport

import "testing"

func TestFrameExtractorStripsSingleWireEchoAndReassembles(t *testing.T) {
	var fx FrameExtractor
	// Simulate single-wire half-duplex echo followed by fragmented BLE/UART reply
	if got := fx.Push([]byte(">STA<")); len(got) != 0 {
		t.Fatalf("expected echo to be ignored, got %v", got)
	}
	if got := fx.Push([]byte("<STA:BC:12624,BV:12645")); len(got) != 0 {
		t.Fatalf("expected partial reply to wait, got %v", got)
	}
	got := fx.Push([]byte(",PV:00000>"))
	if len(got) != 1 || got[0] != "<STA:BC:12624,BV:12645,PV:00000>" {
		t.Fatalf("unexpected reassembled reply: %v", got)
	}
}

func TestFrameExtractorHandlesEchoAndReplyInSingleRead(t *testing.T) {
	var fx FrameExtractor
	got := fx.Push([]byte(">VER<<VER:00.46>"))
	if len(got) != 1 || got[0] != "<VER:00.46>" {
		t.Fatalf("unexpected frames: %v", got)
	}
}
