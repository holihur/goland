# mise plugin

Run mise tasks, inspect installed tools and install toolchains from the IDE.

Build and package:

```bash
cd plugins/mise
go build -trimpath -o bin/mise .
../../scripts/package-plugin.sh . mise.zip
```

Install `mise.zip` from the admin Plugins dialog, enable **mise** in a workspace, then open
**mise console** from the activity bar. Commands execute in the workspace root with the
workspace Unix user. Configure the binary name and timeout in plugin settings.
