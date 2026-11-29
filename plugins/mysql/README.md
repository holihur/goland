# MySQL plugin

Run SQL against MySQL or MariaDB, inspect databases/tables and query the client version from
Goland.

Configuration lives in **Plugins → MySQL**: binary, host, port, user, password, default
database, output format and timeout. Passwords use `MYSQL_PWD`, not command arguments.

```bash
cd plugins/mysql
go build -trimpath -o bin/mysql .
../../scripts/package-plugin.sh . mysql.zip
```

Install and enable **MySQL**, then open **MySQL console**. Queries run with the workspace Unix
user and are bounded by the configured timeout and output limit.
