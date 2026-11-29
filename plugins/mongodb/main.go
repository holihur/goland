// Command mongodb is a Goland plugin for inspecting MongoDB with mongosh.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net/url"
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
	mu       sync.Mutex
	encoder  *json.Encoder
	binary   string
	uri      string
	database string
	timeout  time.Duration
	root     string
}

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64<<10), 4<<20)
	p := &plugin{
		encoder: json.NewEncoder(os.Stdout),
		binary:  "mongosh", uri: "mongodb://127.0.0.1:27017", timeout: 15 * time.Second,
	}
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
			p.reply(req.ID, map[string]any{"name": "MongoDB", "version": "1.0.0"})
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
	if value, ok := config["mongodb.settings.binary"].(string); ok && strings.TrimSpace(value) != "" {
		p.binary = strings.TrimSpace(value)
	}
	if value, ok := config["mongodb.settings.uri"].(string); ok && strings.TrimSpace(value) != "" {
		p.uri = strings.TrimSpace(value)
	}
	if value, ok := config["mongodb.settings.database"].(string); ok {
		p.database = strings.TrimSpace(value)
	}
	if value, ok := config["mongodb.settings.timeout"].(float64); ok && value >= 5 && value <= 55 {
		p.timeout = time.Duration(value) * time.Second
	}
}

func (p *plugin) updateStatus() {
	ctx, cancel := context.WithTimeout(context.Background(), minDuration(p.timeout, 6*time.Second))
	defer cancel()
	out, err := p.eval(ctx, "db.runCommand({ ping: 1 })", "")
	text, tooltip := "MongoDB ready", firstLine(out)
	if err != nil {
		text = "MongoDB unavailable"
		if tooltip == "" || tooltip == "MongoDB command failed" {
			tooltip = "MongoDB is not reachable or mongosh is unavailable"
		}
	}
	p.notify("ui/status", map[string]any{"id": "mongodb.status", "text": text, "tooltip": tooltip})
}

func (p *plugin) run(params commandParams) string {
	action := stringInput(params.Inputs, "action")
	switch params.CommandID {
	case "mongodb.ping":
		action = "ping"
	case "mongodb.databases":
		action = "databases"
	case "mongodb.collections":
		action = "collections"
	case "mongodb.stats":
		action = "stats"
	case "mongodb.eval":
		action = "eval"
	case "mongodb.run":
		if action == "" {
			action = "ping"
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
	database := stringInput(params.Inputs, "database")
	switch action {
	case "ping":
		out, err = p.eval(ctx, "db.runCommand({ ping: 1 })", database)
	case "databases":
		out, err = p.eval(ctx, "db.adminCommand({ listDatabases: 1 })", database)
	case "collections":
		out, err = p.eval(ctx, "db.getCollectionNames()", database)
	case "stats":
		out, err = p.eval(ctx, "db.stats()", database)
	case "eval":
		script := stringInput(params.Inputs, "script")
		if script == "" {
			return "JavaScript is required"
		}
		out, err = p.eval(ctx, script, database)
	default:
		return "unknown MongoDB action " + action
	}
	if err != nil && out == "" {
		out = err.Error()
	}
	p.notify("ui/status", map[string]any{
		"id":      "mongodb.status",
		"text":    statusText(action, err == nil),
		"tooltip": firstLine(out),
	})
	if err != nil {
		p.notify("ui/notify", map[string]any{"level": "error", "message": "MongoDB: " + firstLine(out)})
	}
	return out
}

func (p *plugin) eval(ctx context.Context, script, database string) (string, error) {
	if len(script) > 100<<10 || strings.ContainsRune(script, 0) {
		return "", errInvalidScript
	}
	uri, err := databaseURI(p.uri, database, p.database)
	if err != nil {
		return "", err
	}
	args := []string{uri, "--quiet", "--norc", "--json=relaxed", "--eval", script}
	return p.exec(ctx, args...)
}

func (p *plugin) exec(ctx context.Context, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, p.binary, args...)
	cmd.Dir = p.root
	cmd.Env = append(os.Environ(), "MONGOSH_DISABLE_TELEMETRY=true", "MONGOSH_TELEMETRY=false")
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

var errInvalidScript = pluginError("JavaScript is too large or contains a NUL byte")

type pluginError string

func (e pluginError) Error() string { return string(e) }

func databaseURI(base, override, configured string) (string, error) {
	base = strings.TrimSpace(base)
	if len(base) == 0 || len(base) > 2048 || strings.ContainsAny(base, "\r\n\x00") {
		return "", pluginError("MongoDB URI is invalid")
	}
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "mongodb" && u.Scheme != "mongodb+srv") || u.Host == "" {
		return "", pluginError("MongoDB URI must start with mongodb:// or mongodb+srv://")
	}
	database := strings.TrimSpace(override)
	if database == "" {
		database = strings.TrimSpace(configured)
	}
	if database != "" {
		if len(database) > 128 || strings.ContainsAny(database, "/\\\x00\r\n") {
			return "", pluginError("database name is invalid")
		}
		u.Path = "/" + database
	}
	return u.String(), nil
}

func statusText(action string, ok bool) string {
	if !ok {
		return "MongoDB command failed"
	}
	switch action {
	case "ping":
		return "MongoDB ready"
	case "databases":
		return "MongoDB databases listed"
	case "collections":
		return "MongoDB collections listed"
	case "stats":
		return "MongoDB stats loaded"
	default:
		return "MongoDB ready"
	}
}

func stringInput(inputs map[string]any, key string) string {
	value, _ := inputs[key].(string)
	return strings.TrimSpace(value)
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
		return "MongoDB command failed"
	}
	return value
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}
