package server

import (
	"strconv"
	"sync"
)

// runtimeProcesses tracks long-lived workspace child processes that are owned
// by a WebSocket handler (terminals, LSP servers and task runners). It gives
// workspace deletion and server shutdown a way to stop them without relying on
// the browser closing the socket first.
type runtimeProcesses struct {
	mu   sync.Mutex
	next int
	byWS map[string]map[string]func()
}

func newRuntimeProcesses() *runtimeProcesses {
	return &runtimeProcesses{byWS: make(map[string]map[string]func())}
}

func (p *runtimeProcesses) add(workspaceID string, stop func()) func() {
	p.mu.Lock()
	p.next++
	id := strconv.Itoa(p.next)
	if p.byWS[workspaceID] == nil {
		p.byWS[workspaceID] = make(map[string]func())
	}
	p.byWS[workspaceID][id] = stop
	p.mu.Unlock()
	return func() {
		p.mu.Lock()
		delete(p.byWS[workspaceID], id)
		if len(p.byWS[workspaceID]) == 0 {
			delete(p.byWS, workspaceID)
		}
		p.mu.Unlock()
	}
}

func (p *runtimeProcesses) stopWorkspace(workspaceID string) {
	p.mu.Lock()
	stops := make([]func(), 0, len(p.byWS[workspaceID]))
	for _, stop := range p.byWS[workspaceID] {
		stops = append(stops, stop)
	}
	delete(p.byWS, workspaceID)
	p.mu.Unlock()
	for _, stop := range stops {
		stop()
	}
}

func (p *runtimeProcesses) stopAll() {
	p.mu.Lock()
	var stops []func()
	for workspaceID, procs := range p.byWS {
		for _, stop := range procs {
			stops = append(stops, stop)
		}
		delete(p.byWS, workspaceID)
	}
	p.mu.Unlock()
	for _, stop := range stops {
		stop()
	}
}

func (p *runtimeProcesses) count() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	total := 0
	for _, procs := range p.byWS {
		total += len(procs)
	}
	return total
}
