package isolation

import (
	"fmt"
	"os/exec"
	"strconv"
)

const networkChain = "GOLAND-WORKSPACES"

// NetworkManager applies an egress firewall for workspace UIDs. It is opt-in:
// workspaces that need package downloads or external database plugins must stay
// in host mode.
type NetworkManager struct {
	iptables  string
	ip6tables string
}

func newNetworkManager(mode string) (*NetworkManager, error) {
	if mode == "" || mode == "host" {
		return nil, nil
	}
	if mode != "isolated" {
		return nil, fmt.Errorf("GOLAND_WORKSPACE_NETWORK must be host or isolated")
	}
	iptables, err := exec.LookPath("iptables")
	if err != nil {
		return nil, fmt.Errorf("network isolation requires iptables: %w", err)
	}
	m := &NetworkManager{iptables: iptables}
	if path, err := exec.LookPath("ip6tables"); err == nil {
		m.ip6tables = path
	}
	if err := m.reset(); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *NetworkManager) reset() error {
	if err := m.ensureChain(m.iptables); err != nil {
		return err
	}
	if m.ip6tables != "" {
		if err := m.ensureChain(m.ip6tables); err != nil {
			return err
		}
	}
	return nil
}

func (m *NetworkManager) ensureChain(binary string) error {
	_ = run(binary, "-N", networkChain)
	_ = run(binary, "-F", networkChain)
	if err := run(binary, "-A", networkChain, "-o", "lo", "-j", "RETURN"); err != nil {
		return fmt.Errorf("allow workspace loopback: %w", err)
	}
	check := run(binary, "-C", "OUTPUT", "-j", networkChain)
	if check != nil {
		if err := run(binary, "-A", "OUTPUT", "-j", networkChain); err != nil {
			return fmt.Errorf("install workspace firewall chain: %w", err)
		}
	}
	return nil
}

func (m *NetworkManager) Ensure(uid int) error {
	if m == nil || uid <= 0 {
		return nil
	}
	binaries := []string{m.iptables}
	if m.ip6tables != "" {
		binaries = append(binaries, m.ip6tables)
	}
	for _, binary := range binaries {
		args := []string{"-C", networkChain, "-m", "owner", "--uid-owner", strconv.Itoa(uid), "-j", "REJECT"}
		if run(binary, args...) == nil {
			continue
		}
		args[0] = "-A"
		if err := run(binary, args...); err != nil {
			return fmt.Errorf("block workspace network: %w", err)
		}
	}
	return nil
}

func (m *NetworkManager) Remove(uid int) error {
	if m == nil || uid <= 0 {
		return nil
	}
	binaries := []string{m.iptables}
	if m.ip6tables != "" {
		binaries = append(binaries, m.ip6tables)
	}
	for _, binary := range binaries {
		_ = run(binary, "-D", networkChain, "-m", "owner", "--uid-owner", strconv.Itoa(uid), "-j", "REJECT")
	}
	return nil
}

func run(binary string, args ...string) error {
	cmd := exec.Command(binary, args...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s %v: %s", binary, args, string(out))
	}
	return nil
}
