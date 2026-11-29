# Go LSP plugin

Contributes Go language support (`.go`) through `gopls`. The plugin wrapper uses the
host's configured `GOLAND_GOPLS` path, falling back to `gopls` on `PATH`.

```bash
cd plugins/go-lsp
../../scripts/package-plugin.sh . go-lsp.zip
```

Install and enable the plugin. Go files now use the plugin LSP socket; diagnostics,
completion, hover, navigation, formatting, rename and code actions are unchanged.
