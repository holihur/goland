package server

import "testing"

func TestRuntimeLimiter(t *testing.T) {
	l := newRuntimeLimiter()
	if !l.acquire("terminal:ws", 2) || !l.acquire("terminal:ws", 2) {
		t.Fatal("expected first two acquisitions to succeed")
	}
	if l.acquire("terminal:ws", 2) {
		t.Fatal("limit was not enforced")
	}
	l.release("terminal:ws")
	if !l.acquire("terminal:ws", 2) {
		t.Fatal("released slot was not reusable")
	}
	l.release("terminal:ws")
	l.release("terminal:ws")
	if got := l.count("terminal:ws"); got != 0 {
		t.Fatalf("count = %d, want 0", got)
	}
	l.release("missing")
}
