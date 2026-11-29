// Command mise is a Goland plugin for mise tasks, tools and environments.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

type request struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      *int64          `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type initializeParams struct {
	WorkspaceID string         `json:"workspaceId"`
	RootPath    string         `json:"rootPath"`
	Config      map[string]any `json:"config"`
}

type commandParams struct {
	RequestID string         `json:"requestId"`
	CommandID string         `json:"commandId"`
	Args      []string       `json:"args"`
	Inputs    map[string]any `json:"inputs"`
	Path      string         `json:"path"`
}

type plugin struct {
	mu      sync.Mutex
	encoder *json.Encoder
	binary  string
	timeout time.Duration
	root    string
}

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64<<10), 4<<20)
	p := &plugin{encoder: json.NewEncoder(os.Stdout), binary: "mise", timeout: 55 * time.Second}
	for scanner.Scan() {
		var req request
		if err := json.Unmarshal(scanner.Bytes(), &req); err != nil {
			continue
		}
		switch req.Method {
		case "initialize":
			var params initializeParams
			_ = json.Unmarshal(req.Params, &params)
			p.root = params.RootPath
			p.applyConfig(params.Config)
			p.reply(req.ID, map[string]any{"name": "mise", "version": "1.0.0"})
			p.updateStatus()
		case "health":
			p.reply(req.ID, map[string]any{"status": "ok"})
		case "shutdown":
			return
		case "command/execute":
			var params commandParams
			_ = json.Unmarshal(req.Params, &params)
			p.reply(req.ID, map[string]any{"output": p.run(params)})
		}
	}
}

func (p *plugin) applyConfig(config map[string]any) {
	if value, ok := config["mise.settings.binary"].(string); ok && strings.TrimSpace(value) != "" {
		p.binary = strings.TrimSpace(value)
	}
	if value, ok := config["mise.settings.timeout"].(float64); ok && value >= 5 && value <= 55 {
		p.timeout = time.Duration(value) * time.Second
	}
}

func (p *plugin) updateStatus() {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	out, err := p.exec(ctx, "--version")
	text, tooltip := "mise ready", firstLine(out)
	if err != nil {
		text = "mise unavailable"
		if tooltip == "" {
			tooltip = "mise binary not found"
		}
	}
	p.notify("ui/status", map[string]any{"id": "mise.status", "text": text, "tooltip": tooltip})
}

func (p *plugin) run(params commandParams) string {
	action := stringInput(params.Inputs, "action")
	switch params.CommandID {
	case "mise.version":
		action = "version"
	case "mise.tasks":
		action = "tasks"
	case "mise.tools":
		action = "tools"
	case "mise.outdated":
		action = "outdated"
	case "mise.install":
		action = "install"
	case "mise.run.task":
		action = "run"
	case "mise.run":
		if action == "" {
			action = "tasks"
		}
	default:
		return "unknown command " + params.CommandID
	}
	ctx, cancel := context.WithTimeout(context.Background(), p.timeout)
	defer cancel()
	var (
		out string
		err error
	)
	switch action {
	case "version":
		out, err = p.exec(ctx, "--version")
	case "tasks":
		out, err = p.exec(ctx, "tasks", "ls")
	case "tools":
		out, err = p.exec(ctx, "ls")
	case "outdated":
		out, err = p.exec(ctx, "outdated")
	case "install":
		out, err = p.exec(ctx, "install")
	case "run":
		task := stringInput(params.Inputs, "task")
		if task == "" {
			return "task is required"
		}
		if strings.HasPrefix(task, "-") {
			return "invalid task name"
		}
		args := splitArgs(stringInput(params.Inputs, "args"))
		out, err = p.exec(ctx, append([]string{"run", task}, args...)...)
	default:
		return "unknown mise action " + action
	}
	if err != nil && out == "" {
		out = err.Error()
	}
	p.notify("ui/status", map[string]any{
		"id":      "mise.status",
		"text":    statusText(action, err == nil),
		"tooltip": firstLine(out),
	})
	if err != nil {
		p.notify("ui/notify", map[string]any{"level": "error", "message": "mise: " + firstLine(out)})
	}
	return out
}

func statusText(action string, ok bool) string {
	if !ok {
		return "mise command failed"
	}
	switch action {
	case "tasks":
		return "mise tasks"
	case "tools":
		return "mise tools"
	case "outdated":
		return "mise outdated"
	case "install":
		return "mise tools installed"
	case "run":
		return "mise task finished"
	default:
		return "mise ready"
	}
}

func (p *plugin) exec(ctx context.Context, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, p.binary, args...)
	cmd.Dir = p.root
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	text := strings.TrimSpace(string(out))
	errText := strings.TrimSpace(stderr.String())
	if errText != "" {
		if text != "" {
			text += "\n"
		}
		text += errText
	}
	if err != nil && text == "" {
		text = err.Error()
	}
	if len(text) > 2<<20 {
		text = text[:2<<20] + "\n… output truncated"
	}
	return text, err
}

func (p *plugin) reply(id *int64, result any) {
	p.mu.Lock()
	defer p.mu.Unlock()
	_ = p.encoder.Encode(map[string]any{"jsonrpc": "2.0", "id": id, "result": result})
}

func (p *plugin) notify(method string, params any) {
	p.mu.Lock()
	defer p.mu.Unlock()
	_ = p.encoder.Encode(map[string]any{"jsonrpc": "2.0", "method": method, "params": params})
}

func stringInput(inputs map[string]any, key string) string {
	value, _ := inputs[key].(string)
	return strings.TrimSpace(value)
}

func splitArgs(value string) []string {
	return strings.Fields(value)
}

func firstLine(value string) string {
	value = strings.TrimSpace(value)
	if index := strings.IndexByte(value, '\n'); index >= 0 {
		value = value[:index]
	}
	if len(value) > 180 {
		value = value[:180] + "…"
	}
	if value == "" {
		return "mise command failed"
	}
	return value
}
