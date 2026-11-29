# PDF editor plugin

A same-origin PDF viewer plugin with persistent page bookmarks, page
navigation and quick label editing. The PDF is streamed through the IDE's
authenticated `/raw` endpoint; bookmarks are stored per workspace/file in the
browser.

Build the package (no Go executable is required):

```bash
cd plugins/pdf-editor
../../scripts/package-plugin.sh . pdf-editor.zip
```

Install the zip from **Plugins → Manage installed packages**, enable **PDF
Editor** for a workspace, then open a `.pdf` file from the Explorer.
