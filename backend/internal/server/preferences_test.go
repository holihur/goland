package server_test

import (
	"net/http"
	"testing"
)

func TestUserPreferences(t *testing.T) {
	f := newExtraFixture(t)
	resp := f.member.do(http.MethodGet, "/api/preferences", nil, false)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("get: %d %s", resp.StatusCode, readBody(resp))
	}
	var empty struct {
		Data map[string]any `json:"data"`
	}
	decode(t, resp, &empty)
	if len(empty.Data) != 0 {
		t.Fatalf("initial preferences: %#v", empty.Data)
	}
	resp = f.member.do(http.MethodPut, "/api/preferences", map[string]any{
		"data": map[string]any{
			"fileAssociations": map[string]any{".foo": "image"},
			"keybindings":      map[string]any{"save": "Mod+Shift+S"},
			"hiddenFiles":      []any{"*.log", "node_modules"},
		},
	}, true)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("put: %d %s", resp.StatusCode, readBody(resp))
	}
	resp = f.member.do(http.MethodGet, "/api/preferences", nil, false)
	var prefs struct {
		Data map[string]any `json:"data"`
	}
	decode(t, resp, &prefs)
	if prefs.Data["keybindings"] == nil || prefs.Data["fileAssociations"] == nil || prefs.Data["hiddenFiles"] == nil {
		t.Fatalf("preferences: %#v", prefs.Data)
	}
	resp = f.member.do(http.MethodPut, "/api/preferences", map[string]any{
		"data": map[string]any{"unknown": true},
	}, true)
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown key: %d", resp.StatusCode)
	}
	readBody(resp)
}
