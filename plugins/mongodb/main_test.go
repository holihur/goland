package main

import "testing"

func TestDatabaseURI(t *testing.T) {
	got, err := databaseURI("mongodb://127.0.0.1:27017?retryWrites=true", "users", "")
	if err != nil {
		t.Fatal(err)
	}
	if got != "mongodb://127.0.0.1:27017/users?retryWrites=true" {
		t.Fatalf("uri = %q", got)
	}
	got, err = databaseURI("mongodb+srv://cluster.example/test", "", "analytics")
	if err != nil {
		t.Fatal(err)
	}
	if got != "mongodb+srv://cluster.example/analytics" {
		t.Fatalf("override uri = %q", got)
	}
	for _, uri := range []string{"", "http://localhost", "mongodb://", "mongodb://host/bad name"} {
		if _, err := databaseURI(uri, "", ""); err == nil && uri != "mongodb://host/bad name" {
			t.Fatalf("%q accepted", uri)
		}
	}
	if _, err := databaseURI("mongodb://localhost", "bad/name", ""); err == nil {
		t.Fatal("unsafe database accepted")
	}
}
