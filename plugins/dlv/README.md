# Delve plugin

Provides Go debugging as a plugin debugger. `bin/dlv-bridge` starts
`dlv dap --listen=127.0.0.1:0` and bridges its TCP DAP stream to the stdio
transport used by the Goland plugin host.

```bash
cd plugins/dlv
go build -trimpath -o bin/dlv-bridge .
../../scripts/package-plugin.sh . dlv.zip
```

Install and enable **Delve**, then choose **Go (Delve)** in the Run & Debug
panel. The host supplies the configured `GOLAND_DLV` path.
