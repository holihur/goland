package isolation

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNetworkManagerWritesOwnerRules(t *testing.T) {
	dir := t.TempDir()
	log := filepath.Join(dir, "calls.log")
	script := "#!/bin/sh\ncase \"$*\" in -C*|*\" -C \"*) exit 1;; esac\nprintf '%s\\n' \"$*\" >> \"$FAKE_IPTABLES_LOG\"\nexit 0\n"
	for _, name := range []string{"iptables", "ip6tables"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(script), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("FAKE_IPTABLES_LOG", log)
	m, err := newNetworkManager("isolated")
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Ensure(1234); err != nil {
		t.Fatal(err)
	}
	if err := m.Remove(1234); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(log)
	if err != nil {
		t.Fatal(err)
	}
	text := string(data)
	for _, want := range []string{
		"-A GOLAND-WORKSPACES -o lo -j RETURN",
		"-A GOLAND-WORKSPACES -m owner --uid-owner 1234 -j REJECT",
		"-D GOLAND-WORKSPACES -m owner --uid-owner 1234 -j REJECT",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("iptables log missing %q:\n%s", want, text)
		}
	}
}
