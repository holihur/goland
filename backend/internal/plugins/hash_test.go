package plugins

import (
	"os"
	"path/filepath"
	"testing"
)

func TestHashDirIsDeterministicAndDetectsChanges(t *testing.T) {
	root := writePackageDir(t, packageFiles(t))
	first, err := HashDir(root)
	if err != nil {
		t.Fatal(err)
	}
	second, err := HashDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if first == "" || first != second {
		t.Fatalf("hash is not deterministic: %q vs %q", first, second)
	}
	if err := os.WriteFile(filepath.Join(root, "README.md"), []byte("changed"), 0o644); err != nil {
		t.Fatal(err)
	}
	changed, err := HashDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if changed == first {
		t.Fatal("content change did not change the package hash")
	}
	if err := os.Chmod(filepath.Join(root, "README.md"), 0o600); err != nil {
		t.Fatal(err)
	}
	modeChanged, err := HashDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if modeChanged == changed {
		t.Fatal("mode change did not change the package hash")
	}
}
