package plugins

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
)

func TestSignedPluginInstall(t *testing.T) {
	src := writePackageDir(t, packageFiles(t))
	root := filepath.Join(t.TempDir(), "plugins")
	unsigned := NewInstaller(root)
	first, err := unsigned.InstallDir(src)
	if err != nil {
		t.Fatal(err)
	}
	if err := first.Commit(); err != nil {
		t.Fatal(err)
	}
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signature := ed25519.Sign(private, []byte(first.SHA256))
	if err := os.WriteFile(filepath.Join(src, SignatureFile), []byte(base64.StdEncoding.EncodeToString(signature)), 0o644); err != nil {
		t.Fatal(err)
	}
	if hash, err := HashDir(src); err != nil || hash != first.SHA256 {
		t.Fatalf("signature file changed package hash: %q vs %q (%v)", hash, first.SHA256, err)
	}
	signed := NewInstaller(root)
	signed.PublicKey = public
	installed, err := signed.InstallDir(src)
	if err != nil {
		t.Fatal(err)
	}
	if err := installed.Commit(); err != nil {
		t.Fatal(err)
	}

	// A modified signature must be rejected before the package becomes active.
	if err := os.WriteFile(filepath.Join(src, SignatureFile), []byte(base64.StdEncoding.EncodeToString(make([]byte, ed25519.SignatureSize))), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := signed.InstallDir(src); err == nil {
		t.Fatal("invalid signature was accepted")
	}
}

func TestSignedPluginRequiresSignature(t *testing.T) {
	src := writePackageDir(t, packageFiles(t))
	public, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	installer := NewInstaller(filepath.Join(t.TempDir(), "plugins"))
	installer.PublicKey = public
	if _, err := installer.InstallDir(src); err == nil {
		t.Fatal("unsigned package was accepted with a configured public key")
	}
}
