package plugins

import (
	"fmt"
	"strings"
)

// SourceControl is an optional plugin-provided source control panel.
type SourceControl struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Icon        string `json:"icon,omitempty"`
	Entry       string `json:"entry"`
	Description string `json:"description,omitempty"`
}

func validateSourceControl(m *Manifest) error {
	sc := m.Contributes.SourceControl
	if sc == nil {
		return nil
	}
	if err := validateContributionID(m.ID, sc.ID, "source control"); err != nil {
		return err
	}
	if strings.TrimSpace(sc.Title) == "" || len(sc.Title) > 120 {
		return fmt.Errorf("source control %q title is required", sc.ID)
	}
	if err := validateRelativePath(sc.Entry); err != nil {
		return fmt.Errorf("source control %q entry: %w", sc.ID, err)
	}
	lower := strings.ToLower(sc.Entry)
	if !strings.HasSuffix(lower, ".js") && !strings.HasSuffix(lower, ".mjs") {
		return fmt.Errorf("source control %q entry must be a .js or .mjs module", sc.ID)
	}
	return nil
}
