# Image viewer plugin

A dependency-free Web Component image viewer for Goland. It contributes the
`image` viewer kind for common raster and SVG extensions, with zoom, fit,
reset and open-original actions.

Build the package (no Go executable is required):

```bash
cd plugins/image-viewer
../../scripts/package-plugin.sh . image-viewer.zip
```

Install the zip from **Plugins → Manage installed packages**, enable **Image
Viewer** for a workspace, then open an image from the Explorer.
