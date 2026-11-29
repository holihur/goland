package plugins

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
)

// HashDir returns a deterministic content hash for an installed package. It
// includes relative paths, permission bits and file bytes, so replacing a
// binary or frontend asset after installation changes the hash.
func HashDir(root string) (string, error) {
	info, err := os.Stat(root)
	if err != nil {
		return "", err
	}
	if !info.IsDir() {
		return "", fmt.Errorf("%s is not a directory", root)
	}
	hash := sha256.New()
	err = filepath.WalkDir(root, func(path string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		if rel == "." {
			return nil
		}
		rel = filepath.ToSlash(rel)
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if entry.Type()&os.ModeSymlink != 0 || !info.Mode().IsRegular() && !entry.IsDir() {
			return fmt.Errorf("package contains unsupported entry %q", rel)
		}
		if rel == SignatureFile && entry.Type().IsRegular() {
			return nil
		}
		_, _ = io.WriteString(hash, rel)
		_, _ = hash.Write([]byte{0})
		_, _ = io.WriteString(hash, info.Mode().Perm().String())
		_, _ = hash.Write([]byte{0})
		if entry.IsDir() {
			return nil
		}
		_, _ = io.WriteString(hash, strconv.FormatInt(info.Size(), 10))
		_, _ = hash.Write([]byte{0})
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		_, copyErr := io.Copy(hash, file)
		closeErr := file.Close()
		if copyErr != nil {
			return copyErr
		}
		return closeErr
	})
	if err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}
