package isolation

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// CgroupManager applies optional cgroup v2 limits to workspace processes.
// Limits are opt-in through GOLAND_CGROUP_ROOT / GOLAND_WORKSPACE_* so hosts
// without cgroup v2 or container delegation keep working unchanged.
type CgroupManager struct {
	root        string
	memoryBytes int64
	pidsMax     int64
	cpuQuota    int64 // microseconds per 100ms
}

func newCgroupManager(cfg cgroupConfig) (*CgroupManager, error) {
	if cfg.root == "" {
		return nil, nil
	}
	stat, err := os.Stat("/sys/fs/cgroup/cgroup.controllers")
	if err != nil {
		return nil, fmt.Errorf("cgroup v2 is not available: %w", err)
	}
	if !stat.Mode().IsRegular() {
		return nil, fmt.Errorf("unexpected cgroup.controllers type")
	}
	m := &CgroupManager{
		root:        filepath.Clean(cfg.root),
		memoryBytes: cfg.memoryMB * 1024 * 1024,
		pidsMax:     cfg.pids,
		cpuQuota:    cfg.cpuPercent * 1000,
	}
	if err := os.MkdirAll(m.root, 0o755); err != nil {
		return nil, fmt.Errorf("create cgroup root: %w", err)
	}
	// Enable the controllers we need for child cgroups. A host may already have
	// enabled them; an already-enabled controller is accepted by the kernel.
	if err := writeCgroup(filepath.Join(m.root, "cgroup.subtree_control"), "+memory +pids +cpu"); err != nil {
		return nil, fmt.Errorf("enable cgroup controllers: %w", err)
	}
	return m, nil
}

func (m *CgroupManager) workspacePath(workspaceID string) string {
	return filepath.Join(m.root, "workspace-"+workspaceID)
}

func (m *CgroupManager) ensure(workspaceID string) error {
	if m == nil {
		return nil
	}
	dir := m.workspacePath(workspaceID)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("create workspace cgroup: %w", err)
	}
	if m.memoryBytes > 0 {
		if err := writeCgroup(filepath.Join(dir, "memory.max"), strconv.FormatInt(m.memoryBytes, 10)); err != nil {
			return fmt.Errorf("set memory limit: %w", err)
		}
	}
	if m.pidsMax > 0 {
		if err := writeCgroup(filepath.Join(dir, "pids.max"), strconv.FormatInt(m.pidsMax, 10)); err != nil {
			return fmt.Errorf("set pids limit: %w", err)
		}
	}
	if m.cpuQuota > 0 {
		if err := writeCgroup(filepath.Join(dir, "cpu.max"), fmt.Sprintf("%d 100000", m.cpuQuota)); err != nil {
			return fmt.Errorf("set cpu limit: %w", err)
		}
	}
	return nil
}

func (m *CgroupManager) track(workspaceID string, pid int) error {
	if m == nil || pid <= 0 {
		return nil
	}
	return writeCgroup(filepath.Join(m.workspacePath(workspaceID), "cgroup.procs"), strconv.Itoa(pid))
}

func (m *CgroupManager) remove(workspaceID string) error {
	if m == nil {
		return nil
	}
	dir := m.workspacePath(workspaceID)
	if err := os.Remove(dir); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("remove workspace cgroup: %w", err)
	}
	return nil
}

// cgroupConfig is intentionally private; config.Config is converted by the
// isolation manager so the wire format stays in one place.
type cgroupConfig struct {
	root       string
	memoryMB   int64
	pids       int64
	cpuPercent int64
}

func writeCgroup(path, value string) error {
	return os.WriteFile(path, []byte(strings.TrimSpace(value)+"\n"), 0o644)
}
