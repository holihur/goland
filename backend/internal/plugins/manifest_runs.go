package plugins

import (
	"fmt"
	"strings"
)

const MaxRuns = 50

// RunTarget is a plugin-registered run configuration. Command must reference a
// command from the same plugin; Inputs are passed through as command inputs.
type RunTarget struct {
	ID          string         `json:"id"`
	Label       string         `json:"label"`
	Description string         `json:"description,omitempty"`
	Command     string         `json:"command"`
	Inputs      map[string]any `json:"inputs,omitempty"`
	Group       string         `json:"group,omitempty"`
}

func validateRuns(m *Manifest) error {
	runs := m.Contributes.Runs
	if len(runs) > MaxRuns {
		return fmt.Errorf("too many run targets (max %d)", MaxRuns)
	}
	commands := make(map[string]bool, len(m.Contributes.Commands))
	for _, command := range m.Contributes.Commands {
		commands[command.ID] = true
	}
	seen := make(map[string]bool, len(runs))
	for i := range runs {
		run := &runs[i]
		if err := validateContributionID(m.ID, run.ID, "run"); err != nil {
			return err
		}
		if seen[run.ID] {
			return fmt.Errorf("duplicate run id %q", run.ID)
		}
		if strings.TrimSpace(run.Label) == "" || len(run.Label) > 120 {
			return fmt.Errorf("run %q label is required", run.ID)
		}
		if !commands[run.Command] {
			return fmt.Errorf("run %q references unknown command %q", run.ID, run.Command)
		}
		if len(run.Group) > 60 || len(run.Description) > 240 {
			return fmt.Errorf("run %q metadata is too long", run.ID)
		}
		seen[run.ID] = true
	}
	return nil
}
