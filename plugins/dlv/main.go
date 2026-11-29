// Command dlv-bridge adapts Delve's TCP DAP server to the stdio protocol used
// by the Goland plugin worker host.
package main

import (
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"time"
)

func main() {
	dlv := os.Getenv("GOLAND_DLV")
	if dlv == "" {
		dlv = "dlv"
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fmt.Fprintln(os.Stderr, "dlv bridge: allocate port:", err)
		os.Exit(1)
	}
	address := listener.Addr().String()
	_ = listener.Close()

	cmd := exec.Command(dlv, "dap", "--listen="+address)
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		fmt.Fprintln(os.Stderr, "dlv bridge: start dlv:", err)
		os.Exit(1)
	}
	defer func() {
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
	}()

	var conn net.Conn
	for attempt := 0; attempt < 200; attempt++ {
		conn, err = net.DialTimeout("tcp", address, 100*time.Millisecond)
		if err == nil {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if conn == nil {
		fmt.Fprintln(os.Stderr, "dlv bridge: connect to dlv:", err)
		os.Exit(1)
	}
	defer conn.Close()

	done := make(chan struct{})
	go func() {
		_, _ = io.Copy(os.Stdout, conn)
		close(done)
	}()
	_, _ = io.Copy(conn, os.Stdin)
	if tcp, ok := conn.(*net.TCPConn); ok {
		_ = tcp.CloseWrite()
	}
	select {
	case <-done:
	case <-time.After(2 * time.Second):
	}
}
