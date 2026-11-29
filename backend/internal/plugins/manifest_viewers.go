package plugins

import (
	"errors"
	"fmt"
	"strings"
)

const MaxViewers = 20

const (
	ViewerImage = "image"
	ViewerPDF   = "pdf"
	ViewerHex   = "hex"
)

// Viewer is a plugin-provided file viewer/editor frontend. Kind lets the host
// route file associations to a concrete plugin implementation.
type Viewer struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Icon        string   `json:"icon,omitempty"`
	Entry       string   `json:"entry"`
	Description string   `json:"description,omitempty"`
	Kind        string   `json:"kind"`
	Extensions  []string `json:"extensions,omitempty"`
}

func manifestNeedsHost(m *Manifest) bool {
	c := &m.Contributes
	if len(c.Commands) > 0 {
		return true
	}
	return c.Hooks.OnOpen != nil || c.Hooks.OnSave != nil || c.Hooks.PreCommit != nil || c.Hooks.PostPull != nil
}

func validateViewers(m *Manifest) error {
	viewers := m.Contributes.Viewers
	if len(viewers) > MaxViewers {
		return fmt.Errorf("too many viewers (max %d)", MaxViewers)
	}
	seen := make(map[string]bool, len(viewers))
	for i := range viewers {
		viewer := &viewers[i]
		if err := validateContributionID(m.ID, viewer.ID, "viewer"); err != nil {
			return err
		}
		if seen[viewer.ID] {
			return fmt.Errorf("duplicate viewer id %q", viewer.ID)
		}
		if strings.TrimSpace(viewer.Title) == "" || len(viewer.Title) > 120 {
			return fmt.Errorf("viewer %q title is required", viewer.ID)
		}
		if err := validateRelativePath(viewer.Entry); err != nil {
			return fmt.Errorf("viewer %q entry: %w", viewer.ID, err)
		}
		lower := strings.ToLower(viewer.Entry)
		if !strings.HasSuffix(lower, ".js") && !strings.HasSuffix(lower, ".mjs") {
			return fmt.Errorf("viewer %q entry must be a .js or .mjs module", viewer.ID)
		}
		switch viewer.Kind {
		case ViewerImage, ViewerPDF, ViewerHex:
		default:
			return fmt.Errorf("viewer %q kind must be image, pdf or hex", viewer.ID)
		}
		extensions := make(map[string]bool, len(viewer.Extensions))
		for _, ext := range viewer.Extensions {
			if !strings.HasPrefix(ext, ".") || len(ext) < 2 || len(ext) > 20 || strings.ToLower(ext) != ext {
				return fmt.Errorf("viewer %q extension %q must be a lowercase suffix such as .png", viewer.ID, ext)
			}
			if extensions[ext] {
				return fmt.Errorf("viewer %q has duplicate extension %q", viewer.ID, ext)
			}
			extensions[ext] = true
		}
		seen[viewer.ID] = true
	}
	return nil
}

func validatePluginExecutable(m *Manifest) error {
	if m.Executable == "" {
		if manifestNeedsHost(m) {
			return errors.New("executable is required for plugins with commands, hooks, languages or debuggers")
		}
		return nil
	}
	if err := validateRelativePath(m.Executable); err != nil {
		return fmt.Errorf("executable: %w", err)
	}
	return nil
}
