package isolation

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestCgroupManagerDisabled(t *testing.T) {
	m, err := newCgroupManager(cgroupConfig{})
	if err != nil || m != nil {
		t.Fatalf("disabled cgroup manager = %#v, %v", m, err)
	}
}

func TestCgroupManagerAppliesWorkspaceLimits(t *testing.T) {
	if os.Geteuid() != 0 {
		t.Skip("cgroup test requires root")
	}
	if _, err := os.Stat("/sys/fs/cgroup/cgroup.controllers"); err != nil {
		t.Skip("cgroup v2 unavailable")
	}
	root := filepath.Join("/sys/fs/cgroup", fmt.Sprintf("goland-isolation-test-%d", os.Getpid()))
	t.Cleanup(func() { _ = os.RemoveAll(root) })
	m, err := newCgroupManager(cgroupConfig{root: root, memoryMB: 32, pids: 64, cpuPercent: 50})
	if err != nil {
		t.Skipf("cgroup delegation unavailable: %v", err)
	}
	if err := m.ensure("workspace-id"); err != nil {
		t.Fatal(err)
	}
	dir := m.workspacePath("workspace-id")
	read := func(name string) string {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	if got := read("memory.max"); got != strconv.FormatInt(32*1024*1024, 10)+"\n" {
		t.Fatalf("memory.max = %q", got)
	}
	if got := read("pids.max"); got != "64\n" {
		t.Fatalf("pids.max = %q", got)
	}
	if got := read("cpu.max"); got != "50000 100000\n" {
		t.Fatalf("cpu.max = %q", got)
	}
	cmd := exec.Command("sleep", "30")
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
	})
	if err := m.track("workspace-id", cmd.Process.Pid); err != nil {
		t.Fatal(err)
	}
	procs, err := os.ReadFile(filepath.Join(dir, "cgroup.procs"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(procs), strconv.Itoa(cmd.Process.Pid)) {
		t.Fatalf("tracked pid not in cgroup.procs: %q", procs)
	}
	_ = cmd.Process.Kill()
	_ = cmd.Wait()
	if err := m.remove("workspace-id"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("workspace cgroup still exists: %v", err)
	}
}
