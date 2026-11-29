package server_test

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestBinaryFileRoundTrip(t *testing.T) {
	f := newExtraFixture(t)
	path := filepath.Join(f.wsDir, "data.bin")
	original := []byte{0, 1, 2, 3, 255, 'g', 'o'}
	if err := os.WriteFile(path, original, 0o640); err != nil {
		t.Fatal(err)
	}
	url := f.member.base + "/api/workspaces/" + f.wsID + "/binary?path=data.bin"
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	req.Header.Set("Origin", f.member.base)
	resp, err := f.member.client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK || !bytes.Equal(data, original) {
		t.Fatalf("read binary: %d %v", resp.StatusCode, data)
	}
	etag := resp.Header.Get("X-File-ETag")
	if etag == "" {
		t.Fatal("missing etag")
	}

	updated := []byte{9, 8, 7, 0, 1}
	req, _ = http.NewRequest(http.MethodPut, url, bytes.NewReader(updated))
	req.Header.Set("Origin", f.member.base)
	req.Header.Set("X-CSRF-Token", f.member.csrf)
	req.Header.Set("X-File-ETag", etag)
	resp, err = f.member.client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("write binary: %d %s", resp.StatusCode, readBody(resp))
	}
	_ = resp.Body.Close()
	onDisk, _ := os.ReadFile(path)
	if !bytes.Equal(onDisk, updated) {
		t.Fatalf("binary not written: %v", onDisk)
	}
	info, _ := os.Stat(path)
	if info.Mode().Perm() != 0o640 {
		t.Fatalf("mode not preserved: %v", info.Mode().Perm())
	}

	req, _ = http.NewRequest(http.MethodPut, url, bytes.NewReader([]byte{1}))
	req.Header.Set("Origin", f.member.base)
	req.Header.Set("X-CSRF-Token", f.member.csrf)
	req.Header.Set("X-File-ETag", etag)
	resp, err = f.member.client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusConflict {
		t.Fatalf("expected conflict: %d", resp.StatusCode)
	}
	_ = resp.Body.Close()
}
