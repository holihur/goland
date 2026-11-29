// Command redis is a Goland plugin for inspecting and querying Redis.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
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
	host     string
	port     string
	username string
	password string
	database string
	tls      bool
	timeout  time.Duration
	root     string
}

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64<<10), 4<<20)
	p := &plugin{
		encoder: json.NewEncoder(os.Stdout),
		binary:  "redis-cli", host: "127.0.0.1", port: "6379", database: "0",
		timeout: 15 * time.Second,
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
			p.reply(req.ID, map[string]any{"name": "Redis", "version": "1.0.0"})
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
	if value, ok := config["redis.settings.binary"].(string); ok && strings.TrimSpace(value) != "" {
		p.binary = strings.TrimSpace(value)
	}
	if value, ok := config["redis.settings.host"].(string); ok && strings.TrimSpace(value) != "" {
		p.host = strings.TrimSpace(value)
	}
	if value, ok := config["redis.settings.port"].(string); ok && strings.TrimSpace(value) != "" {
		p.port = strings.TrimSpace(value)
	}
	if value, ok := config["redis.settings.username"].(string); ok {
		p.username = strings.TrimSpace(value)
	}
	if value, ok := config["redis.settings.password"].(string); ok {
		p.password = value
	}
	if value, ok := config["redis.settings.database"].(string); ok && strings.TrimSpace(value) != "" {
		p.database = strings.TrimSpace(value)
	}
	if value, ok := config["redis.settings.tls"].(bool); ok {
		p.tls = value
	}
	if value, ok := config["redis.settings.timeout"].(float64); ok && value >= 5 && value <= 55 {
		p.timeout = time.Duration(value) * time.Second
	}
}

func (p *plugin) connectionArgs() []string {
	args := []string{"-h", p.host, "-p", p.port}
	if p.database != "" && p.database != "0" {
		args = append(args, "-n", p.database)
	}
	if p.username != "" {
		args = append(args, "--user", p.username)
	}
	if p.tls {
		args = append(args, "--tls")
	}
	return args
}

func (p *plugin) updateStatus() {
	ctx, cancel := context.WithTimeout(context.Background(), minDuration(p.timeout, 5*time.Second))
	defer cancel()
	out, err := p.exec(ctx, "PING")
	text, tooltip := "Redis ready", firstLine(out)
	if err != nil || !strings.Contains(strings.ToUpper(out), "PONG") {
		text = "Redis unavailable"
		if tooltip == "" || tooltip == "Redis command failed" {
			tooltip = "Redis server is not reachable"
		}
	}
	p.notify("ui/status", map[string]any{"id": "redis.status", "text": text, "tooltip": tooltip})
}

func (p *plugin) run(params commandParams) string {
	action := stringInput(params.Inputs, "action")
	switch params.CommandID {
	case "redis.ping":
		action = "ping"
	case "redis.info":
		action = "info"
	case "redis.scan":
		action = "scan"
	case "redis.get":
		action = "get"
	case "redis.dbsize":
		action = "dbsize"
	case "redis.command":
		action = "command"
	case "redis.run":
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
	switch action {
	case "ping":
		out, err = p.exec(ctx, "PING")
	case "info":
		section := strings.TrimSpace(stringInput(params.Inputs, "section"))
		if section != "" && !validInfoSection(section) {
			return "invalid INFO section"
		}
		args := []string{"INFO"}
		if section != "" {
			args = append(args, section)
		}
		out, err = p.exec(ctx, args...)
	case "dbsize":
		out, err = p.exec(ctx, "DBSIZE")
	case "scan":
		pattern := stringInput(params.Inputs, "pattern")
		if pattern == "" {
			pattern = "*"
		}
		if len(pattern) > 512 || strings.ContainsAny(pattern, "\r\n\x00") {
			return "invalid scan pattern"
		}
		out, err = p.exec(ctx, "--scan", "--pattern", pattern)
	case "get":
		key := stringInput(params.Inputs, "key")
		if key == "" {
			return "key is required"
		}
		out, err = p.exec(ctx, "GET", key)
	case "command":
		command := stringInput(params.Inputs, "command")
		args, parseErr := splitArgs(command)
		if parseErr != nil {
			return parseErr.Error()
		}
		if len(args) == 0 {
			return "command is required"
		}
		out, err = p.exec(ctx, args...)
	default:
		return "unknown Redis action " + action
	}
	if err != nil && out == "" {
		out = err.Error()
	}
	p.notify("ui/status", map[string]any{
		"id":      "redis.status",
		"text":    statusText(action, err == nil),
		"tooltip": firstLine(out),
	})
	if err != nil {
		p.notify("ui/notify", map[string]any{"level": "error", "message": "Redis: " + firstLine(out)})
	}
	return out
}

func statusText(action string, ok bool) string {
	if !ok {
		return "Redis command failed"
	}
	switch action {
	case "ping":
		return "Redis ready"
	case "info":
		return "Redis info loaded"
	case "scan":
		return "Redis keys scanned"
	case "get":
		return "Redis value loaded"
	case "dbsize":
		return "Redis size read"
	default:
		return "Redis ready"
	}
}

func (p *plugin) exec(ctx context.Context, command ...string) (string, error) {
	args := append(p.connectionArgs(), command...)
	cmd := exec.CommandContext(ctx, p.binary, args...)
	cmd.Dir = p.root
	env := os.Environ()
	if p.password != "" {
		env = append(env, "REDISCLI_AUTH="+p.password)
	}
	cmd.Env = env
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

func validInfoSection(value string) bool {
	if value == "" {
		return false
	}
	for _, char := range value {
		if !(char >= 'a' && char <= 'z') && !(char >= 'A' && char <= 'Z') && char != '_' && char != '-' {
			return false
		}
	}
	return len(value) <= 40
}

func splitArgs(input string) ([]string, error) {
	var args []string
	var current strings.Builder
	var quote rune
	escaped := false
	for _, char := range strings.TrimSpace(input) {
		if escaped {
			current.WriteRune(char)
			escaped = false
			continue
		}
		if char == '\\' && quote != '\'' {
			escaped = true
			continue
		}
		if quote != 0 {
			if char == quote {
				quote = 0
			} else {
				current.WriteRune(char)
			}
			continue
		}
		if char == '\'' || char == '"' {
			quote = char
			continue
		}
		if char == ' ' || char == '\t' {
			if current.Len() > 0 {
				args = append(args, current.String())
				current.Reset()
			}
			continue
		}
		current.WriteRune(char)
	}
	if escaped || quote != 0 {
		return nil, fmt.Errorf("unterminated quote or escape in command")
	}
	if current.Len() > 0 {
		args = append(args, current.String())
	}
	if len(args) == 0 {
		return nil, fmt.Errorf("command is required")
	}
	if strings.HasPrefix(args[0], "-") {
		return nil, fmt.Errorf("command must not start with '-'")
	}
	if len(args) > 64 {
		return nil, fmt.Errorf("too many command arguments (max 64)")
	}
	for _, arg := range args {
		if len(arg) > 4096 || strings.ContainsAny(arg, "\r\n\x00") {
			return nil, fmt.Errorf("command argument is invalid")
		}
	}
	return args, nil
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
		return "Redis command failed"
	}
	return value
}

func minDuration(a, b time.Duration) time.Duration {
	if a < b {
		return a
	}
	return b
}
