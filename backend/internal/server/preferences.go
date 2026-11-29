package server

import (
	"net/http"

	"goland/internal/auth"
)

var allowedPreferenceKeys = map[string]bool{
	"keybindings":      true,
	"menus":            true,
	"fileAssociations": true,
	"editorSettings":   true,
	"pdfBookmarks":     true,
	"hiddenFiles":      true,
}

func (s *Server) getPreferences(w http.ResponseWriter, r *http.Request) {
	if sessionRequired(w, r) {
		return
	}
	user := auth.UserFrom(r.Context())
	prefs, err := s.store.GetUserPreferences(r.Context(), user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "could not load preferences")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": prefs.Data})
}

func (s *Server) updatePreferences(w http.ResponseWriter, r *http.Request) {
	if sessionRequired(w, r) {
		return
	}
	var body struct {
		Data map[string]any `json:"data"`
	}
	if !decodeJSON(w, r, &body, 512<<10) {
		return
	}
	if len(body.Data) == 0 {
		writeError(w, http.StatusBadRequest, "invalid_data", "data is required")
		return
	}
	for key := range body.Data {
		if !allowedPreferenceKeys[key] {
			writeError(w, http.StatusBadRequest, "invalid_key", "unknown preference key")
			return
		}
	}
	user := auth.UserFrom(r.Context())
	if err := s.store.SaveUserPreferences(r.Context(), user.ID, body.Data); err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "could not save preferences")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}
