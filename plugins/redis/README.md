# Redis plugin

Production-oriented Redis tooling for Goland: connectivity checks, INFO sections,
`DBSIZE`, pattern scanning, key lookup and arbitrary `redis-cli` commands.

Configuration lives in **Plugins → Redis** (host, port, database, ACL user, password, TLS,
timeout). Passwords are supplied through `REDISCLI_AUTH`, not command arguments.

```bash
cd plugins/redis
go build -trimpath -o bin/redis .
../../scripts/package-plugin.sh . redis.zip
```

Install and enable the plugin, then open **Redis console**. Commands run as the workspace
Unix user with the workspace environment.
