// Command mysql is a Goland plugin for running SQL against MySQL/MariaDB.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"strconv"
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
	user     string
	password string
	database string
	format   string
	timeout  time.Duration
	root     string
}

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64<<10), 4<<20)
	p := &plugin{
		encoder: json.NewEncoder(os.Stdout),
		binary:  "mysql", host: "127.0.0.1", port: "3306", user: "root", format: "table",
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
			p.reply(req.ID, map[string]any{"name": "MySQL", "version": "1.0.0"})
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
	if value, ok := config["mysql.settings.binary"].(string); ok && strings.TrimSpace(value) != "" {
		p.binary = strings.TrimSpace(value)
	}
	if value, ok := config["mysql.settings.host"].(string); ok && strings.TrimSpace(value) != "" {
		p.host = strings.TrimSpace(value)
	}
	if value, ok := config["mysql.settings.port"].(string); ok && strings.TrimSpace(value) != "" {
		p.port = strings.TrimSpace(value)
	}
	if value, ok := config["mysql.settings.user"].(string); ok {
		p.user = strings.TrimSpace(value)
	}
	if value, ok := config["mysql.settings.password"].(string); ok {
		p.password = value
	}
	if value, ok := config["mysql.settings.database"].(string); ok {
		p.database = strings.TrimSpace(value)
	}
	if value, ok := config["mysql.settings.format"].(string); ok && (value == "table" || value == "batch") {
		p.format = value
	}
	if value, ok := config["mysql.settings.timeout"].(float64); ok && value >= 5 && value <= 55 {
		p.timeout = time.Duration(value) * time.Second
	}
}

func (p *plugin) updateStatus() {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := p.exec(ctx, "--version")
	text, tooltip := "MySQL ready", firstLine(out)
	if err != nil {
		text = "MySQL unavailable"
		if tooltip == "" || tooltip == "MySQL command failed" {
			tooltip = "mysql client is not installed or not executable"
		}
	}
	p.notify("ui/status", map[string]any{"id": "mysql.status", "text": text, "tooltip": tooltip})
}

func (p *plugin) run(params commandParams) string {
	action := stringInput(params.Inputs, "action")
	switch params.CommandID {
	case "mysql.query":
		action = "query"
	case "mysql.databases":
		action = "databases"
	case "mysql.tables":
		action = "tables"
	case "mysql.version":
		action = "version"
	case "mysql.run":
		if action == "" {
			action = "query"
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
	case "databases":
		out, err = p.query(ctx, "SHOW DATABASES;", stringInput(params.Inputs, "database"))
	case "tables":
		database := stringInput(params.Inputs, "database")
		if database == "" {
			database = p.database
		}
		if database == "" {
			return "database is required to list tables"
		}
		out, err = p.query(ctx, "SHOW TABLES;", database)
	case "query":
		sql := stringInput(params.Inputs, "sql")
		if sql == "" {
			return "SQL is required"
		}
		out, err = p.query(ctx, sql, stringInput(params.Inputs, "database"))
	default:
		return "unknown MySQL action " + action
	}
	if err != nil && out == "" {
		out = err.Error()
	}
	p.notify("ui/status", map[string]any{
		"id":      "mysql.status",
		"text":    statusText(action, err == nil),
		"tooltip": firstLine(out),
	})
	if err != nil {
		p.notify("ui/notify", map[string]any{"level": "error", "message": "MySQL: " + firstLine(out)})
	}
	return out
}

func (p *plugin) queryArgs(sql, database string) ([]string, error) {
	if len(sql) > 100<<10 || strings.ContainsRune(sql, 0) {
		return nil, errInvalidSQL
	}
	if database == "" {
		database = p.database
	}
	if database != "" {
		if len(database) > 128 || strings.ContainsAny(database, "\x00\r\n") {
			return nil, errInvalidDatabase
		}
	}
	args := []string{
		"--protocol=TCP",
		"--host=" + p.host,
		"--port=" + p.port,
		"--user=" + p.user,
		"--connect-timeout=" + strconv.Itoa(int(p.timeout.Seconds())),
		"--default-character-set=utf8mb4",
	}
	if p.format == "batch" {
		args = append(args, "--batch", "--raw")
	} else {
		args = append(args, "--table")
	}
	if database != "" {
		args = append(args, "--database="+database)
	}
	args = append(args, "--execute="+sql)
	return args, nil
}

func (p *plugin) query(ctx context.Context, sql, database string) (string, error) {
	args, err := p.queryArgs(sql, database)
	if err != nil {
		return "", err
	}
	return p.exec(ctx, args...)
}

func (p *plugin) exec(ctx context.Context, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, p.binary, args...)
	cmd.Dir = p.root
	env := os.Environ()
	if p.password != "" {
		env = append(env, "MYSQL_PWD="+p.password)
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

type pluginError string

func (e pluginError) Error() string { return string(e) }

const (
	errInvalidSQL      = pluginError("SQL is too large or contains a NUL byte")
	errInvalidDatabase = pluginError("database name is invalid")
)

func statusText(action string, ok bool) string {
	if !ok {
		return "MySQL command failed"
	}
	switch action {
	case "query":
		return "MySQL query finished"
	case "databases":
		return "MySQL databases listed"
	case "tables":
		return "MySQL tables listed"
	case "version":
		return "MySQL ready"
	default:
		return "MySQL ready"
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
		return "MySQL command failed"
	}
	return value
}
