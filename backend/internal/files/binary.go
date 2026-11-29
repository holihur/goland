package files

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"

	"goland/internal/store"
)

// MaxBinarySize bounds binary read/write requests handled by the hex editor.
const MaxBinarySize int64 = 20 << 20

// ReadBinary returns the raw bytes of a file plus its content hash. Text files
// are returned as bytes too; callers decide how to render them.
func (m *Manager) ReadBinary(w *store.Workspace, rel string) (*Content, []byte, error) {
	full, err := m.Resolve(w, rel)
	if err != nil {
		return nil, nil, err
	}
	info, err := os.Stat(full)
	if err != nil {
		return nil, nil, err
	}
	if info.IsDir() {
		return nil, nil, ErrIsDirectory
	}
	if info.Size() > MaxBinarySize {
		return nil, nil, ErrTooLarge
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return nil, nil, err
	}
	return &Content{
		Path: rel, Size: info.Size(), ModifiedAt: info.ModTime().UTC(),
		ETag: etag(data), Binary: true,
	}, data, nil
}

// WriteBinary atomically replaces a file with raw bytes while preserving its
// permission bits. expectedETag enables optimistic concurrency.
func (m *Manager) WriteBinary(w *store.Workspace, rel string, data []byte, expectedETag string) (*Content, error) {
	if int64(len(data)) > MaxBinarySize {
		return nil, ErrTooLarge
	}
	full, err := m.Resolve(w, rel)
	if err != nil {
		return nil, err
	}
	mode := os.FileMode(0o644)
	if info, err := os.Stat(full); err == nil {
		if info.IsDir() {
			return nil, ErrIsDirectory
		}
		old, err := os.ReadFile(full)
		if err != nil {
			return nil, err
		}
		if expectedETag != "" && etag(old) != expectedETag {
			return nil, ErrConflict
		}
		mode = info.Mode().Perm()
	} else if !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	dir := filepath.Dir(full)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	tmp, err := os.CreateTemp(dir, ".goland-write-*")
	if err != nil {
		return nil, err
	}
	tmpName := tmp.Name()
	defer func() { _ = os.Remove(tmpName) }()
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return nil, err
	}
	if err := tmp.Chmod(mode); err != nil {
		_ = tmp.Close()
		return nil, err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return nil, err
	}
	if err := tmp.Close(); err != nil {
		return nil, err
	}
	if err := os.Rename(tmpName, full); err != nil {
		return nil, err
	}
	info, err := os.Stat(full)
	if err != nil {
		return nil, err
	}
	return &Content{
		Path: rel, Size: info.Size(), ModifiedAt: info.ModTime().UTC(),
		ETag: etag(data), Binary: true,
	}, nil
}
