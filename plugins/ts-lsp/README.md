# TypeScript LSP plugin

Contributes TypeScript/JavaScript language support (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`)
through `typescript-language-server`. The wrapper uses the host's configured
`GOLAND_TSSERVER` path, falling back to the binary on `PATH`.

```bash
cd plugins/ts-lsp
../../scripts/package-plugin.sh . ts-lsp.zip
```

Install and enable the plugin to route JS/TS language features through the plugin LSP socket.
