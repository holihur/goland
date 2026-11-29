// Command plugin-sign signs an installed-format plugin directory with an
// Ed25519 private key. The resulting package.sig is verified by the backend
// when GOLAND_PLUGIN_PUBLIC_KEY is configured.
package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"goland/internal/plugins"
)

func main() {
	dir := flag.String("dir", "", "plugin package directory containing manifest.json")
	keyPath := flag.String("key", "", "file containing a base64 Ed25519 private key (64 bytes) or seed (32 bytes)")
	flag.Parse()
	if *dir == "" || *keyPath == "" {
		fmt.Fprintln(os.Stderr, "usage: plugin-sign -dir <plugin-dir> -key <base64-key-file>")
		os.Exit(2)
	}
	raw, err := os.ReadFile(*keyPath)
	if err != nil {
		fatal(err)
	}
	secret, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil {
		fatal(fmt.Errorf("decode key: %w", err))
	}
	var private ed25519.PrivateKey
	switch len(secret) {
	case ed25519.SeedSize:
		private = ed25519.NewKeyFromSeed(secret)
	case ed25519.PrivateKeySize:
		private = ed25519.PrivateKey(secret)
	default:
		fatal(fmt.Errorf("key must be a base64 Ed25519 seed (32 bytes) or private key (64 bytes)"))
	}
	hash, err := plugins.HashDir(*dir)
	if err != nil {
		fatal(err)
	}
	signature := ed25519.Sign(private, []byte(hash))
	path := filepath.Join(*dir, plugins.SignatureFile)
	if err := os.WriteFile(path, []byte(base64.StdEncoding.EncodeToString(signature)+"\n"), 0o644); err != nil {
		fatal(err)
	}
	fmt.Printf("signed %s\nhash: %s\nsignature: %s\n", *dir, hash, path)
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "plugin-sign:", err)
	os.Exit(1)
}
