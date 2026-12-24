# Third-party notices

Project-owned code uses the standard MIT license in LICENSE, copyright 2026 Panlus Jing. Third-party files keep their own terms; MIT does not relicense them.

## Adobe CEP runtime interface

The CEP panel talks directly to the Adobe After Effects CEP runtime (`window.__adobe_cep__`) and does **not** bundle or require downloading Adobe's `CSInterface.js` SDK wrapper. Historical commits/releases before this change are untouched.

## json2.js

`cep/jsx/vendor/json2.js`: Douglas Crockford, Public Domain; original header retained. Other existing source acknowledgements remain in README. Node dependencies are installed from their own distributions; this source release does not bundle `node_modules` or DLLs.

## Windows x64 runtime verification bundle

The separate test ZIP includes Node.js 24.16.0 for Windows x64 with its license and third-party notices in `runtime/LICENSE`. It also includes the production npm packages from `package-lock.json` and their distributed license files. The native sharp module and libvips DLLs are in `node_modules/@img/sharp-win32-x64/lib`. See the parent directory for its LICENSE, README and versions.json. FFmpeg and Adobe applications are not included.
