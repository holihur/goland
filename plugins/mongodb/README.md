# MongoDB plugin

Inspect MongoDB databases and collections, read statistics and evaluate JavaScript through
`mongosh`.

Configuration lives in **Plugins → MongoDB**: binary, connection URI, default database and
timeout. Results use relaxed Extended JSON so documents and command replies stay machine-readable.

```bash
cd plugins/mongodb
go build -trimpath -o bin/mongodb .
../../scripts/package-plugin.sh . mongodb.zip
```

Install and enable **MongoDB**, then open **MongoDB console**. Scripts execute as the workspace
Unix user with `MONGOSH_DISABLE_TELEMETRY=true`.
