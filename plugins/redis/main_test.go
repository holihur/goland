package main

import (
	"reflect"
	"testing"
)

func TestSplitArgs(t *testing.T) {
	got, err := splitArgs(`SET greeting "hello world"`)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"SET", "greeting", "hello world"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("splitArgs = %#v, want %#v", got, want)
	}
	if _, err := splitArgs(`GET "unterminated`); err == nil {
		t.Fatal("unterminated quote accepted")
	}
	if _, err := splitArgs("-x dangerous"); err == nil {
		t.Fatal("option-like command accepted")
	}
	if _, err := splitArgs("   "); err == nil {
		t.Fatal("empty command accepted")
	}
}

func TestInfoSectionValidation(t *testing.T) {
	for _, value := range []string{"server", "memory", "keyspace", "commandstats"} {
		if !validInfoSection(value) {
			t.Fatalf("%q rejected", value)
		}
	}
	for _, value := range []string{"bad section", "server\nmemory", "x;y", ""} {
		if validInfoSection(value) {
			t.Fatalf("%q accepted", value)
		}
	}
}

func TestFirstLine(t *testing.T) {
	if got := firstLine("ERR value\nsecond"); got != "ERR value" {
		t.Fatalf("firstLine = %q", got)
	}
}
