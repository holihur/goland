package server

import "testing"

func TestRuntimeProcesses(t *testing.T) {
	p := newRuntimeProcesses()
	stopped := 0
	removeA := p.add("ws1", func() { stopped++ })
	removeB := p.add("ws1", func() { stopped++ })
	p.add("ws2", func() { stopped++ })
	if got := p.count(); got != 3 {
		t.Fatalf("count = %d, want 3", got)
	}
	removeA()
	removeB()
	if got := p.count(); got != 1 {
		t.Fatalf("count after remove = %d, want 1", got)
	}
	p.stopWorkspace("ws1")
	if stopped != 0 {
		t.Fatalf("stopped removed entries: %d", stopped)
	}
	p.stopWorkspace("ws2")
	if stopped != 1 {
		t.Fatalf("stopped = %d, want 1", stopped)
	}
	if p.count() != 0 {
		t.Fatalf("registry not empty: %d", p.count())
	}
}
