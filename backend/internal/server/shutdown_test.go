package server

import (
	"context"
	"testing"

	"goland/internal/plugins"
)

func TestServerShutdownStopsRuntimeWorkers(t *testing.T) {
	stopped := 0
	s := &Server{
		pluginHosts: plugins.NewHostManager(nil),
		processes:   newRuntimeProcesses(),
		pluginWorkers: map[string]map[string]func(){
			"ws\x00demo": {"worker-1": func() { stopped++ }},
		},
	}
	s.Shutdown(context.Background())
	if stopped != 1 {
		t.Fatalf("worker stop calls = %d, want 1", stopped)
	}
	if len(s.pluginWorkers) != 0 {
		t.Fatalf("plugin workers not cleared: %#v", s.pluginWorkers)
	}
	// Shutdown is used from both signal handling and tests; make it idempotent.
	s.Shutdown(context.Background())
	if stopped != 1 {
		t.Fatalf("second shutdown repeated worker stop: %d", stopped)
	}
}
