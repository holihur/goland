package server

import (
	"io"
	"net/http"
	"strconv"

	"goland/internal/files"
)

func (s *Server) readBinaryFile(w http.ResponseWriter, r *http.Request) {
	ws, ok := s.workspaceFor(w, r)
	if !ok {
		return
	}
	rel := cleanQueryPath(r)
	if rel == "" {
		writeError(w, http.StatusBadRequest, "invalid_path", "path is required")
		return
	}
	content, data, err := s.files.ReadBinary(ws, rel)
	if err != nil {
		mapFileError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "inline")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-File-ETag", content.ETag)
	w.Header().Set("X-File-Size", strconv.FormatInt(content.Size, 10))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) writeBinaryFile(w http.ResponseWriter, r *http.Request) {
	ws, ok := s.workspaceFor(w, r)
	if !ok {
		return
	}
	rel := cleanQueryPath(r)
	if rel == "" {
		writeError(w, http.StatusBadRequest, "invalid_path", "path is required")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, files.MaxBinarySize+1)
	data, err := io.ReadAll(r.Body)
	if err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "too_large", "binary file is too large")
		return
	}
	content, err := s.files.WriteBinary(ws, rel, data, r.Header.Get("X-File-ETag"))
	if err != nil {
		mapFileError(w, err)
		return
	}
	s.audit(r, "file.write.binary", ws.ID.Hex(), rel)
	writeJSON(w, http.StatusOK, map[string]any{"path": content.Path, "size": content.Size, "etag": content.ETag})
}
