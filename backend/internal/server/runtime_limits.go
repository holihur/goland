package server

import (
	"strings"
	"sync"
)

const (
	MaxTerminalsPerWorkspace = 8
	MaxLSPPerWorkspace       = 4
	MaxTasksPerWorkspace     = 4
	MaxDebugPerWorkspace     = 4
	MaxBrowsersPerWorkspace  = 2
)

// runtimeLimiter bounds long-lived workspace processes. Plugin hosts have
// their own limits in plugins.HostManager; these counters cover terminal, LSP,
// task, debug and browser sessions that are owned directly by the API.
type runtimeLimiter struct {
	mu     sync.Mutex
	counts map[string]int
}

func newRuntimeLimiter() *runtimeLimiter {
	return &runtimeLimiter{counts: make(map[string]int)}
}

func (l *runtimeLimiter) acquire(key string, limit int) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if limit > 0 && l.counts[key] >= limit {
		return false
	}
	l.counts[key]++
	return true
}

func (l *runtimeLimiter) release(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.counts[key] <= 1 {
		delete(l.counts, key)
		return
	}
	l.counts[key]--
}

func (l *runtimeLimiter) total(prefix string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	total := 0
	for key, count := range l.counts {
		if strings.HasPrefix(key, prefix) {
			total += count
		}
	}
	return total
}

func (l *runtimeLimiter) count(key string) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.counts[key]
}
