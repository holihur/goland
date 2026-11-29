# Hex editor plugin

A virtualized Web Component hex editor for Goland. It contributes the `hex`
viewer kind and opens binary files automatically. It supports byte-level hex
editing, arrow navigation, undo/redo and optimistic saves through the
authenticated binary API.

Build the package (no Go executable is required):

```bash
cd plugins/hex-editor
../../scripts/package-plugin.sh . hex-editor.zip
```

Install the zip from **Plugins → Manage installed packages**, enable **Hex
Editor** for a workspace, then open a binary file from the Explorer.
