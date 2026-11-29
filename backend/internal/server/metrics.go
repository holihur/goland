package server

import (
	"fmt"
	"net/http"
	"runtime"
	"syscall"
)

// metrics exposes a small Prometheus text endpoint for self-hosted operators.
// It is admin-only (session or admin PAT) so tenant metadata is not public.
func (s *Server) metrics(w http.ResponseWriter, r *http.Request) {
	debugCount, browserCount := s.debugAndBrowserCounts()
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = fmt.Fprintf(w, "goland_up 1\n")
	_, _ = fmt.Fprintf(w, "goland_isolation{mode=%q} 1\n", s.cfg.Isolation)
	_, _ = fmt.Fprintf(w, "goland_workspace_network{mode=%q} 1\n", s.cfg.WorkspaceNetwork)
	_, _ = fmt.Fprintf(w, "goland_plugin_hosts %d\n", s.pluginHosts.Count())
	_, _ = fmt.Fprintf(w, "goland_workspace_processes %d\n", s.processes.count())
	_, _ = fmt.Fprintf(w, "goland_terminals %d\n", s.runtime.total("terminal:"))
	_, _ = fmt.Fprintf(w, "goland_language_servers %d\n", s.runtime.total("lsp:"))
	_, _ = fmt.Fprintf(w, "goland_tasks %d\n", s.runtime.total("task:"))
	_, _ = fmt.Fprintf(w, "goland_debug_sessions %d\n", debugCount)
	_, _ = fmt.Fprintf(w, "goland_browser_sessions %d\n", browserCount)
	_, _ = fmt.Fprintf(w, "goland_goroutines %d\n", runtime.NumGoroutine())
	disk := diskUsage(s.cfg.DataDir)
	_, _ = fmt.Fprintf(w, "goland_disk_total_bytes %d\n", disk["total"])
	_, _ = fmt.Fprintf(w, "goland_disk_free_bytes %d\n", disk["free"])
}

func diskUsage(path string) map[string]uint64 {
	var stat syscall.Statfs_t
	if err := syscall.Statfs(path, &stat); err != nil {
		return map[string]uint64{"total": 0, "free": 0}
	}
	return map[string]uint64{
		"total": uint64(stat.Blocks) * uint64(stat.Bsize),
		"free":  uint64(stat.Bavail) * uint64(stat.Bsize),
	}
}

func (s *Server) debugAndBrowserCounts() (int, int) {
	s.debugMu.Lock()
	defer s.debugMu.Unlock()
	debugCount := len(s.debugSess)
	browserCount := len(s.browsers)
	return debugCount, browserCount
}
