package main

import (
	"strings"
	"testing"
	"time"
)

func TestQueryArgs(t *testing.T) {
	p := &plugin{
		host: "db.internal", port: "3307", user: "app", database: "default",
		format: "table", timeout: 12 * time.Second,
	}
	args, err := p.queryArgs("SELECT 1", "")
	if err != nil {
		t.Fatal(err)
	}
	joined := strings.Join(args, " ")
	for _, want := range []string{"--host=db.internal", "--port=3307", "--user=app", "--database=default", "--table", "--execute=SELECT 1"} {
		if !strings.Contains(joined, want) {
			t.Fatalf("args %q missing %q", joined, want)
		}
	}
	p.format = "batch"
	args, err = p.queryArgs("SELECT 2", "other")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(strings.Join(args, " "), "--batch --raw") {
		t.Fatalf("batch flags missing: %v", args)
	}
	if _, err := p.queryArgs("SELECT 3", "bad\nname"); err == nil {
		t.Fatal("unsafe database accepted")
	}
	if _, err := p.queryArgs(strings.Repeat("x", 100<<10+1), ""); err == nil {
		t.Fatal("oversized SQL accepted")
	}
}
