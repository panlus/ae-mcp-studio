# Third-party notices

AE MCP Studio's project code is © 2026 Panlus Jing, distributed under the [MIT license](LICENSE). Third-party components retain their respective licenses.

## Windows x64 installer

The installer includes Node.js, the production npm packages for Windows x64 and native image libraries. See the [Windows inventory, source downloads and replacement instructions](third-party/Windows-x64.md) for versions and file hashes. The optional companion archive is `AE-MCP-Studio-0.4.0-win-x64-native-sources.zip`. The application runs without this archive.

- Node.js 24.16.0 includes its license and third-party notices in `runtime/LICENSE`. [Node.js source and notices](https://github.com/nodejs/node/tree/v24.16.0).
- The npm packages retain their licensing materials under `node_modules/`. The lockfile lists package URLs and integrity values, including optional packages for other systems.
- sharp 0.35.6 is licensed under Apache 2.0. Its Windows native package includes libvips 8.18.8 and other libraries. See `node_modules/@img/sharp-win32-x64/README.md`, `LICENSE` and `versions.json` in that directory, the [native notices](third-party/Native-notices.txt), [GNU LGPL v3 and GNU GPL v3](third-party/LGPL-3.0.txt) and [Mozilla Public License 1.1](third-party/MPL-1.1.txt). The upstream Windows package uses LGPLv3 for libvips, FriBidi, GLib, libexif, libheif, librsvg, Pango and proxy-libintl.
- The Windows installer is built with [Inno Setup](https://jrsoftware.org/). Its license is reproduced in the native notices.

This software is based in part on the work of the Independent JPEG Group.

Portions of this software are copyright © 2026 The FreeType Project (https://freetype.org). All rights reserved.

## macOS Apple Silicon installer

The application includes Node.js 24.16.0, 104 npm packages and native image libraries. See the [component inventory and library replacement guide](third-party/macOS-arm64.md) for versions, file hashes and original source locations. The optional companion archive `AE-MCP-Studio-0.4.0-mac-arm64-native-sources.zip` contains the image library sources, build scripts and patches. The application runs without this ZIP.

- The [Node.js distribution](https://nodejs.org/dist/v24.16.0/node-v24.16.0-darwin-arm64.tar.gz) includes its license and third-party notices in `runtime/LICENSE`. [Node.js source](https://nodejs.org/dist/v24.16.0/node-v24.16.0.tar.xz).
- The npm packages retain their licensing materials under `node_modules/`. The lockfile lists package URLs and integrity values, including optional packages for other systems.
- sharp 0.35.6 and its macOS arm64 add-on use the Apache License 2.0. See `node_modules/@img/sharp-darwin-arm64/LICENSE`.
- The shared library in `@img/sharp-libvips-darwin-arm64` 1.3.5 includes libvips 8.18.8 and its dependencies. See `node_modules/@img/sharp-libvips-darwin-arm64/README.md`, `versions.json` in the same directory, the [native notices](third-party/macOS-native-notices.txt), [GNU LGPL v3 and GNU GPL v3](third-party/LGPL-3.0.txt) and [Mozilla Public License 1.1](third-party/MPL-1.1.txt). The package uses LGPLv3 for libvips, FriBidi, GLib, libexif, libheif, librsvg, Pango and proxy-libintl.

This software is based in part on the work of the Independent JPEG Group.

Portions of this software are copyright © 2026 The FreeType Project (https://freetype.org). All rights reserved.

## Panel and external software

The panel uses Adobe's built-in CEP runtime through `window.__adobe_cep__`. Adobe After Effects, its SDK wrapper `CSInterface.js`, FFmpeg and ffprobe are external to the installer. Historical releases remain unchanged.

`cep/jsx/vendor/json2.js` is Douglas Crockford's public domain software. The original header is retained. See the project README for further acknowledgements.
