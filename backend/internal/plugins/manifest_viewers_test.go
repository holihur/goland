package plugins

import (
	"os"
	"path/filepath"
	"testing"
)

func viewerManifest() *Manifest {
	return &Manifest{
		APIVersion: APIVersion, ID: "image-viewer", Name: "Image Viewer", Version: "1.0.0",
		Contributes: Contributions{Viewers: []Viewer{{
			ID: "image-viewer.viewer", Title: "Image viewer", Entry: "web/app.js", Kind: ViewerImage,
			Extensions: []string{".png", ".jpg"},
		}}},
	}
}

func TestViewerManifestAndUIPluginWithoutExecutable(t *testing.T) {
	m := viewerManifest()
	if err := Validate(m); err != nil {
		t.Fatalf("UI-only viewer manifest rejected: %v", err)
	}
	m.Executable = "bin/viewer"
	if err := Validate(m); err != nil {
		t.Fatalf("viewer with executable rejected: %v", err)
	}
	m.Contributes.Commands = []Command{{ID: "image-viewer.open", Title: "Open"}}
	m.Executable = ""
	if err := Validate(m); err == nil {
		t.Fatal("command plugin without executable accepted")
	}
}

func TestViewerValidation(t *testing.T) {
	cases := map[string]func(*Manifest){
		"bad kind":      func(m *Manifest) { m.Contributes.Viewers[0].Kind = "video" },
		"bad entry":     func(m *Manifest) { m.Contributes.Viewers[0].Entry = "web/app.html" },
		"bad extension": func(m *Manifest) { m.Contributes.Viewers[0].Extensions = []string{"PNG"} },
		"duplicate ext": func(m *Manifest) { m.Contributes.Viewers[0].Extensions = []string{".png", ".png"} },
		"duplicate viewer": func(m *Manifest) {
			m.Contributes.Viewers = append(m.Contributes.Viewers, m.Contributes.Viewers[0])
		},
		"missing title": func(m *Manifest) { m.Contributes.Viewers[0].Title = "" },
	}
	for name, mutate := range cases {
		m := viewerManifest()
		mutate(m)
		if err := Validate(m); err == nil {
			t.Fatalf("%s: expected error", name)
		}
	}
}

func TestViewerPackageValidation(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "web"), 0o755); err != nil {
		t.Fatal(err)
	}
	m := viewerManifest()
	if err := ValidatePackage(m, dir); err == nil {
		t.Fatal("missing viewer entry accepted")
	}
	if err := os.WriteFile(filepath.Join(dir, "web", "app.js"), []byte("export default class extends HTMLElement {}\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := ValidatePackage(m, dir); err != nil {
		t.Fatalf("valid viewer package rejected: %v", err)
	}
}
