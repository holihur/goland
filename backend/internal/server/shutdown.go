package server

import (
	"context"
	"os"
	"syscall"
	"time"
)

// Shutdown releases the runtime resources owned by the API: plugin hosts,
// plugin-provided language/debug servers, debug adapters and browser sessions.
// It is safe to call more than once.
func (s *Server) Shutdown(ctx context.Context) {
	s.stopAllPluginWorkers()
	s.pluginHosts.StopAll()
	s.processes.stopAll()
	s.stopAllDebugSessions()
	s.stopAllBrowserSessions(ctx)
}

func (s *Server) debugCapacity(workspaceID string) bool {
	limit := s.cfg.MaxDebugPerWorkspace
	if limit <= 0 {
		return true
	}
	s.debugMu.Lock()
	defer s.debugMu.Unlock()
	count := 0
	for _, sess := range s.debugSess {
		if sess.workspace == workspaceID {
			count++
		}
	}
	return count < limit
}

func (s *Server) browserCapacity(workspaceID string) bool {
	limit := s.cfg.MaxBrowsersPerWorkspace
	if limit <= 0 {
		return true
	}
	s.debugMu.Lock()
	defer s.debugMu.Unlock()
	count := 0
	for _, sess := range s.browsers {
		if sess.workspace == workspaceID {
			count++
		}
	}
	return count < limit
}

func (s *Server) stopAllPluginWorkers() {
	s.pluginMu.Lock()
	var stops []func()
	for key, workers := range s.pluginWorkers {
		for _, stop := range workers {
			stops = append(stops, stop)
		}
		delete(s.pluginWorkers, key)
	}
	s.pluginMu.Unlock()
	for _, stop := range stops {
		stop()
	}
}

func (s *Server) stopAllDebugSessions() {
	s.debugMu.Lock()
	sessions := make([]*debugSession, 0, len(s.debugSess))
	for id, sess := range s.debugSess {
		if sess.timer != nil {
			sess.timer.Stop()
			sess.timer = nil
		}
		delete(s.debugSess, id)
		sessions = append(sessions, sess)
	}
	s.debugMu.Unlock()
	for _, sess := range sessions {
		stopDebugSession(sess)
	}
}

func (s *Server) stopWorkspaceDebugSessions(workspaceID string) {
	s.debugMu.Lock()
	var sessions []*debugSession
	for id, sess := range s.debugSess {
		if sess.workspace != workspaceID {
			continue
		}
		if sess.timer != nil {
			sess.timer.Stop()
			sess.timer = nil
		}
		delete(s.debugSess, id)
		sessions = append(sessions, sess)
	}
	s.debugMu.Unlock()
	for _, sess := range sessions {
		stopDebugSession(sess)
	}
}

func stopDebugSession(sess *debugSession) {
	if sess == nil || sess.cmd == nil || sess.cmd.Process == nil {
		return
	}
	_ = syscall.Kill(-sess.cmd.Process.Pid, syscall.SIGKILL)
	_ = sess.cmd.Wait()
}

func (s *Server) stopAllBrowserSessions(parent context.Context) {
	s.stopBrowserSessions(parent, "")
}

func (s *Server) stopWorkspaceBrowserSessions(ctx context.Context, workspaceID string) {
	s.stopBrowserSessions(ctx, workspaceID)
}

func (s *Server) stopBrowserSessions(parent context.Context, workspaceID string) {
	s.debugMu.Lock()
	sessions := make([]*browserSession, 0, len(s.browsers))
	for id, sess := range s.browsers {
		if workspaceID != "" && sess.workspace != workspaceID {
			continue
		}
		delete(s.browsers, id)
		sessions = append(sessions, sess)
	}
	s.debugMu.Unlock()
	for _, sess := range sessions {
		if sess.cmd != nil && sess.cmd.Process != nil {
			_ = syscall.Kill(-sess.cmd.Process.Pid, syscall.SIGKILL)
		}
		select {
		case <-sess.exit:
		case <-time.After(3 * time.Second):
			s.log.Warn("browser process did not exit", "id", sess.id, "workspace", sess.workspace)
		case <-parent.Done():
			s.log.Warn("browser cleanup interrupted", "id", sess.id, "workspace", sess.workspace)
			return
		}
		if sess.dir != "" {
			_ = os.RemoveAll(sess.dir)
		}
		if sess.tmp != "" {
			_ = os.RemoveAll(sess.tmp)
		}
	}
}
