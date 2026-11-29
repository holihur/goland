package plugins

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"
)

// HostManager owns at most one host process per workspace/plugin pair.
const (
	MaxHostsPerWorkspace = 16
	MaxHostsTotal        = 128
	DefaultIdleTimeout   = 30 * time.Minute
)

type hostFailure struct {
	message  string
	until    time.Time
	attempts int
}

type HostManager struct {
	mu          sync.Mutex
	hosts       map[string]*Host
	failures    map[string]hostFailure
	log         *slog.Logger
	IdleTimeout time.Duration
	sweepCancel context.CancelFunc
}

// NewHostManager creates an empty manager.
func NewHostManager(log *slog.Logger) *HostManager {
	if log == nil {
		log = slog.Default()
	}
	return &HostManager{
		hosts: make(map[string]*Host), failures: make(map[string]hostFailure), log: log,
		IdleTimeout: DefaultIdleTimeout,
	}
}

func hostKey(workspaceID, pluginID string) string {
	return workspaceID + "\x00" + pluginID
}

// StartSweeper periodically evicts idle hosts. It is started by the API server
// so a host does not stay alive forever just because no new Ensure call happens.
func (m *HostManager) StartSweeper(ctx context.Context) {
	m.mu.Lock()
	if m.sweepCancel != nil {
		m.mu.Unlock()
		return
	}
	sweepCtx, cancel := context.WithCancel(ctx)
	m.sweepCancel = cancel
	timeout := m.IdleTimeout
	m.mu.Unlock()
	interval := timeout / 2
	if interval < 10*time.Millisecond {
		interval = 10 * time.Millisecond
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-sweepCtx.Done():
				return
			case now := <-ticker.C:
				for _, host := range m.sweepIdle(now) {
					host.Stop()
				}
			}
		}
	}()
}

// Ensure returns a running host, starting one if needed. Crashed hosts are
// replaced on the next request.
func (m *HostManager) Ensure(ctx context.Context, spec HostSpec) (*Host, error) {
	// Reclaim hosts that have been idle for a while before enforcing global
	// and per-workspace limits. Stopping is done outside the manager lock.
	for _, host := range m.sweepIdle(time.Now()) {
		host.Stop()
	}
	key := hostKey(spec.WorkspaceID, spec.PluginID)
	m.mu.Lock()
	existing := m.hosts[key]
	if existing != nil && existing.Healthy() {
		m.mu.Unlock()
		return existing, nil
	}
	if existing != nil {
		delete(m.hosts, key)
	}
	if failure, ok := m.failures[key]; ok && time.Now().Before(failure.until) {
		m.mu.Unlock()
		return nil, fmt.Errorf("plugin restart backoff: %s", failure.message)
	}
	if existing == nil && m.countWorkspaceLocked(spec.WorkspaceID) >= MaxHostsPerWorkspace {
		m.mu.Unlock()
		return nil, fmt.Errorf("too many plugin hosts for this workspace (max %d)", MaxHostsPerWorkspace)
	}
	if existing == nil && len(m.hosts) >= MaxHostsTotal {
		m.mu.Unlock()
		return nil, fmt.Errorf("too many plugin hosts (max %d)", MaxHostsTotal)
	}
	m.mu.Unlock()

	if existing != nil {
		existing.Stop()
	}
	host, err := StartHost(ctx, spec)
	if err != nil {
		m.recordFailure(key, err)
		return nil, err
	}
	m.mu.Lock()
	delete(m.failures, key)
	if current := m.hosts[key]; current != nil && current.Healthy() {
		// Another request won the race; keep the existing host.
		m.mu.Unlock()
		host.Stop()
		return current, nil
	}
	m.hosts[key] = host
	m.mu.Unlock()
	m.log.Info("plugin host started", "workspace", spec.WorkspaceID, "plugin", spec.PluginID)
	return host, nil
}

// sweepIdle removes healthy hosts whose last RPC is older than IdleTimeout.
func (m *HostManager) sweepIdle(now time.Time) []*Host {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.IdleTimeout <= 0 {
		return nil
	}
	var removed []*Host
	for key, host := range m.hosts {
		if !host.Healthy() {
			continue
		}
		last := host.LastUsed()
		if now.Sub(last) < m.IdleTimeout {
			continue
		}
		delete(m.hosts, key)
		delete(m.failures, key)
		removed = append(removed, host)
	}
	return removed
}

func (m *HostManager) Count() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.hosts)
}

func (m *HostManager) countWorkspaceLocked(workspaceID string) int {
	prefix := workspaceID + "\x00"
	count := 0
	for key := range m.hosts {
		if strings.HasPrefix(key, prefix) {
			count++
		}
	}
	return count
}

func (m *HostManager) recordFailure(key string, err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	attempts := m.failures[key].attempts + 1
	delay := time.Second
	for i := 1; i < attempts && delay < 30*time.Second; i++ {
		delay *= 2
	}
	if delay > 30*time.Second {
		delay = 30 * time.Second
	}
	m.failures[key] = hostFailure{message: err.Error(), until: time.Now().Add(delay), attempts: attempts}
	m.log.Warn("plugin host failed", "key", key, "error", err, "retry_in", delay.String())
}

// Failure returns the last start failure for a workspace/plugin pair.
func (m *HostManager) Failure(workspaceID, pluginID string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	if failure, ok := m.failures[hostKey(workspaceID, pluginID)]; ok {
		return failure.message
	}
	return ""
}

// Get returns a running host if one exists.
func (m *HostManager) Get(workspaceID, pluginID string) (*Host, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	host := m.hosts[hostKey(workspaceID, pluginID)]
	if host == nil {
		return nil, false
	}
	return host, host.Healthy()
}

// Stop stops one host.
func (m *HostManager) Stop(workspaceID, pluginID string) {
	key := hostKey(workspaceID, pluginID)
	m.mu.Lock()
	host := m.hosts[key]
	delete(m.hosts, key)
	delete(m.failures, key)
	m.mu.Unlock()
	if host != nil {
		host.Stop()
		m.log.Info("plugin host stopped", "workspace", workspaceID, "plugin", pluginID)
	}
}

// StopWorkspace stops every host belonging to a workspace.
func (m *HostManager) StopWorkspace(workspaceID string) {
	m.mu.Lock()
	var hosts []*Host
	for key, host := range m.hosts {
		if strings.HasPrefix(key, workspaceID+"\x00") {
			hosts = append(hosts, host)
			delete(m.hosts, key)
			delete(m.failures, key)
		}
	}
	for key := range m.failures {
		if strings.HasPrefix(key, workspaceID+"\x00") {
			delete(m.failures, key)
		}
	}
	m.mu.Unlock()
	for _, host := range hosts {
		host.Stop()
	}
}

// StopPlugin stops every host for a plugin across workspaces.
func (m *HostManager) StopPlugin(pluginID string) {
	suffix := "\x00" + pluginID
	m.mu.Lock()
	var keys []string
	for key := range m.hosts {
		if strings.HasSuffix(key, suffix) {
			keys = append(keys, key)
		}
	}
	hosts := make([]*Host, 0, len(keys))
	for _, key := range keys {
		hosts = append(hosts, m.hosts[key])
		delete(m.hosts, key)
		delete(m.failures, key)
	}
	for key := range m.failures {
		if strings.HasSuffix(key, suffix) {
			delete(m.failures, key)
		}
	}
	m.mu.Unlock()
	for _, host := range hosts {
		host.Stop()
	}
}

// StopAll stops every host, used during shutdown.
func (m *HostManager) StopAll() {
	m.mu.Lock()
	if m.sweepCancel != nil {
		m.sweepCancel()
		m.sweepCancel = nil
	}
	hosts := make([]*Host, 0, len(m.hosts))
	for key, host := range m.hosts {
		hosts = append(hosts, host)
		delete(m.hosts, key)
	}
	m.failures = make(map[string]hostFailure)
	m.mu.Unlock()
	for _, host := range hosts {
		host.Stop()
	}
}
