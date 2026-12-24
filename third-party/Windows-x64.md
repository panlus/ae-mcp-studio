# Windows x64 component inventory

AE MCP Studio 0.4.0 ships the Windows x64 npm and native distributions listed here. The installer copies their binaries as supplied. Directory names in this file are relative to the installed application unless otherwise indicated.

## Library sources and replacement

The separate companion archive `AE-MCP-Studio-0.4.0-win-x64-native-sources.zip` contains the original archives in the source table below, build recipes, upstream patches, a checksum list and a build guide. Get it alongside the installer or use the direct upstream downloads below.

Archive SHA-256 &nbsp; `6d0a36e5ac217c57c1d8584b73f825b5392b25fe0473239f597b4bd54e5a467a`

1. For `libvips-42.dll`, see the [Windows cross-build](https://github.com/libvips/build-win64-mxe/tree/v8.18.8) at v8.18.8. Its `build/` directory contains the overrides and patches. The base build environment uses [MXE llvm-mingw-20261105](https://github.com/kleisauke/mxe/tree/llvm-mingw-20261105). The included 28 library source archives match the recipe checksums in these trees. Use the upstream Linux build environment and instructions in `README.md` and `build.sh --help`, selecting `./build.sh --target x86_64-w64-mingw32.static vips-web` for the Windows x64 web build. Its dependencies are compiled into the shared library. To change one, use its source, adjust that recipe and rebuild the DLL. Stock builds also use external development tools, containers and downloads.
2. The [sharp-libvips v1.3.5 packaging scripts](https://github.com/lovell/sharp-libvips/tree/v1.3.5) describe the Windows development files in `build/win.sh`. The original [x64 web development ZIP](https://github.com/libvips/build-win64-mxe/releases/download/v8.18.8/vips-dev-x64-web-8.18.8-static.zip) contains the matching import library and headers. Its `libvips-42.dll` matches the DLL bundled with AE MCP Studio. The C++ binding uses the separate build described below.
3. [sharp v0.35.6](https://github.com/lovell/sharp/tree/v0.35.6) builds both `libvips-cpp-8.18.8.dll` and `sharp-win32-x64-0.35.6.node` on Windows. Refer to `src/binding.gyp`, the source tree's Windows build workflow and its package manifest. The libvips C++ sources are in `cplusplus/` of vips-8.18.8. Use a Windows x64 development environment with a compatible C++ toolchain and the corresponding headers and import library.
4. Close clients using the server and make a separate copy of the application tree. Put compatible replacement DLLs or the rebuilt add-on in that copy's `node_modules/@img/sharp-win32-x64/lib/`. From the copy, run `runtime\node.exe --no-global-search-paths scripts\verify-win-runtime.mjs --en` to exercise image loading. Retain the original installation for repair and uninstall. These maintenance operations check the install manifest and may restore original files or preserve modified ones.

AE MCP Studio permits modification of these library components and reverse engineering for debugging those modifications. The license terms for each component are preserved. See [third-party notices](../THIRD_PARTY_NOTICES.md) for license texts and acknowledgements.

### Windows image binaries

These three files are under `node_modules/@img/sharp-win32-x64/lib/`.

| File | SHA-256 |
| --- | --- |
| `libvips-42.dll` | `7179d5a0821f8633a47c1077b1a4609c0e6607d3bd98621b386c9742560a882c` |
| `libvips-cpp-8.18.8.dll` | `cee26e8889f15c8ec75f5ada6d776de01e08fe1c534104a281d8d773b7aaeea5` |
| `sharp-win32-x64-0.35.6.node` | `3933d113bc5653963df1243ee35ee7ee35ec88fbcb6d9e59e8c2e84bd09246a9` |

### Source archives

The Windows x64 web build uses [these upstream library versions and license choices](https://github.com/libvips/build-win64-mxe/blob/v8.18.8/README.md#libvips-web-dependencies). Its MXE and override recipes specify matching digests for the 28 libraries. The libimagequant source is the BSD-licensed fork, and mozjpeg is pinned to commit `08265790774cd0714832c9e675522acbe5581437`.

| Original source | Component | SHA-256 |
| --- | --- | --- |
| [libaom-3.15.3.tar.gz](https://storage.googleapis.com/aom-releases/libaom-3.15.3.tar.gz) | aom | `12c01dc731ed7b5a999e28120b45bf58a002ba3435a4ba2cfbc1e084a27c9c04` |
| [build-win64-mxe-8.18.8.tar.gz](https://codeload.github.com/libvips/build-win64-mxe/tar.gz/refs/tags/v8.18.8) | build-win64-mxe | `38db4a1e7d1b2b132100ab269dd4c9233ecdf075c71caddc0b8558527808995e` |
| [cairo-1.18.6.tar.xz](https://cairographics.org/releases/cairo-1.18.6.tar.xz) | Cairo | `1c767308174337a74694da0f3ec069c271452163a1ef4540964c50c301f157d4` |
| [cgif-0.5.4.tar.gz](https://codeload.github.com/dloebl/cgif/tar.gz/refs/tags/v0.5.4) | cgif | `83a70a15bc2da41f081a44ebc58ee48e2e1d524a6d3fdb4a24064afa08d5ad4d` |
| [expat-2.11.0.tar.xz](https://github.com/libexpat/libexpat/releases/download/R_2_11_0/expat-2.11.0.tar.xz) | Expat | `61e7614b602201c28a189dafee78f5bceaee192bbde46a930752ff09cf5542fa` |
| [fontconfig-2.18.4.tar.xz](https://gitlab.freedesktop.org/api/v4/projects/890/packages/generic/fontconfig/2.18.4/fontconfig-2.18.4.tar.xz) | fontconfig | `95013637eff5f81d4871dd16cd098c273264c16d0f9f0b27cc43b81b2794bee3` |
| [freetype-2.15.0.tar.xz](https://download.savannah.gnu.org/releases/freetype/freetype-2.15.0.tar.xz) | FreeType | `93cd47eb719c325107f2d3cf087d06299e944c3b48a40b55537302304dea1dd5` |
| [fribidi-1.0.18.tar.xz](https://github.com/fribidi/fribidi/releases/download/v1.0.18/fribidi-1.0.18.tar.xz) | FriBidi | `1de5e8073d035388b71d0b2d452b1da1f8caeea8a7702997b401fe1b6250727f` |
| [glib-2.91.0.tar.xz](https://download.gnome.org/sources/glib/2.91/glib-2.91.0.tar.xz) | GLib | `f1bd54b70a58aabd408adf9bb48c5e9e2dfa7894c4c5be26ba508f088a704dcf` |
| [harfbuzz-15.2.0.tar.xz](https://github.com/harfbuzz/harfbuzz/releases/download/15.2.0/harfbuzz-15.2.0.tar.xz) | HarfBuzz | `e2ec49090744383cdbe7df808c1cedaafba06a97be8dc4211fe546ba585f12cb` |
| [highway-1.4.0.tar.gz](https://github.com/google/highway/releases/download/1.4.0/highway-1.4.0.tar.gz) | Highway | `36f672ab48ddb3c8555e9e89e16fe400cd7d16c6eb455a1a3d0c146a63ababdc` |
| [libarchive-3.8.11.tar.xz](https://github.com/libarchive/libarchive/releases/download/v3.8.11/libarchive-3.8.11.tar.xz) | libarchive | `a3dc0872b1b39da34dc18ef1b944f0f11ffd37425d70ae04be679279f1cf43d2` |
| [libexif-0.6.26.tar.xz](https://github.com/libexif/libexif/releases/download/v0.6.26/libexif-0.6.26.tar.xz) | libexif | `4a055ed6575e61ca46c3172be3c753cc16c9becd0f99ec71d58dd0e471476c0c` |
| [libffi-3.8.2.tar.gz](https://github.com/libffi/libffi/releases/download/v3.8.2/libffi-3.8.2.tar.gz) | libffi | `a699fda2b090c4b46cb79cf60c4dacfce480eb05742c0de66acf3af174a47f92` |
| [libheif-1.23.7.tar.gz](https://github.com/strukturag/libheif/releases/download/v1.23.7/libheif-1.23.7.tar.gz) | libheif | `f7483e818503ea6224c8863e4a56ac02c7089021a98472c811c12aa19faf2475` |
| [libimagequant-2.4.1.tar.gz](https://codeload.github.com/lovell/libimagequant/tar.gz/refs/tags/v2.4.1) | libimagequant | `c38461991a42bb8c9745cb6ea96a0da55cc7fb510b35fc18803276afa59e63aa` |
| [libpng-1.6.59.tar.xz](https://downloads.sourceforge.net/project/libpng/libpng16/1.6.59/libpng-1.6.59.tar.xz) | libpng | `d80dd2a38a37f803cb9b6ac7b14bd6e74ddc3b654780a8380bdf93523fdb4389` |
| [librsvg-2.63.4.tar.xz](https://download.gnome.org/sources/librsvg/2.63/librsvg-2.63.4.tar.xz) | librsvg | `31f07d9350dad3f8964fd613c31309ac160fdef13dfac59df6fd082de78d6e8f` |
| [tiff-4.7.2.tar.xz](https://download.osgeo.org/libtiff/tiff-4.7.2.tar.xz) | libtiff | `4996f0c4f93094719b1ca5c6279b20e588773ba8a247533e486416fb662ddb88` |
| [libultrahdr-2.0.2.tar.gz](https://codeload.github.com/google/libultrahdr/tar.gz/refs/tags/v2.0.2) | libultrahdr | `aa8d193bb887c348c419780511dd03b374f4e07af8812b6d3f80c8537cf1ef2c` |
| [vips-8.18.8.tar.xz](https://github.com/libvips/libvips/releases/download/v8.18.8/vips-8.18.8.tar.xz) | libvips | `7871fc98498d90879d866b7de46cb52209dc859de7662dd6f596e7b0ff95014b` |
| [libwebp-1.6.0.tar.gz](https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-1.6.0.tar.gz) | libwebp | `e4ab7009bf0629fd11982d4c2aa83964cf244cffba7347ecd39019a9e38c4564` |
| [libxml2-2.15.4.tar.xz](https://download.gnome.org/sources/libxml2/2.15/libxml2-2.15.4.tar.xz) | libxml2 | `98087fd181d9070724f3fbc65c7377db03038eb92bd882374daff44940138821` |
| [lcms2-2.20.tar.gz](https://github.com/mm2/Little-CMS/releases/download/lcms2.20/lcms2-2.20.tar.gz) | LittleCMS | `18ff5504fa9cc8a2b1f3591180d90ead16c8a2ea78e530523b46eab70e1ca6b9` |
| [mozjpeg-0826579.tar.gz](https://codeload.github.com/mozilla/mozjpeg/legacy.tar.gz/08265790774cd0714832c9e675522acbe5581437) | mozjpeg | `375d19302f09dfa267651dcfd3ddb62862ab3a488862b6168ce755bb1a925860` |
| [mxe-llvm-mingw-20261105.tar.gz](https://codeload.github.com/kleisauke/mxe/tar.gz/llvm-mingw-20261105) | MXE | `6d22a1525b492b74ae5d43634156f5f73e89ab829364814408ce6e196ede49fc` |
| [pango-1.58.2.tar.xz](https://download.gnome.org/sources/pango/1.58/pango-1.58.2.tar.xz) | Pango | `342385b6ca3b7c73455d7c80a13b7dbe4489e00bc3bd4c5bd6ed4dce421e374a` |
| [pixman-0.46.4.tar.gz](https://cairographics.org/releases/pixman-0.46.4.tar.gz) | pixman | `d09c44ebc3bd5bee7021c79f922fe8fb2fb57f7320f55e97ff9914d2346a591c` |
| [proxy-libintl-0.5.tar.gz](https://codeload.github.com/frida/proxy-libintl/tar.gz/refs/tags/0.5) | proxy-libintl | `f7a1cbd7579baaf575c66f9d99fb6295e9b0684a28b095967cfda17857595303` |
| [sharp-0.35.6.tar.gz](https://codeload.github.com/lovell/sharp/tar.gz/refs/tags/v0.35.6) | sharp | `5d7a5b746180bc56539892f3d202ca38fa267a66cd713dd198c0df9720e7e0ad` |
| [sharp-libvips-1.3.5.tar.gz](https://codeload.github.com/lovell/sharp-libvips/tar.gz/refs/tags/v1.3.5) | sharp-libvips | `f9e9ef57d817bf14c213cf8aabf6f892e338e9da561fc3a77fa3b12f72ecb625` |
| [zlib-ng-2.3.3.tar.gz](https://codeload.github.com/zlib-ng/zlib-ng/tar.gz/refs/tags/2.3.3) | zlib-ng | `f9c65aa9c852eb8255b636fd9f07ce1c406f061ec19a2e7d508b318ca0c907d1` |

## npm packages

The following list covers packages present under `node_modules/`. Locations in this table are relative to that directory. The MIT license for fft.js is at the end of its README. Each package's original metadata and the full dependency graph are available through its `package.json` and the application lockfile.

| Package | Version | License | Notice location |
| --- | --- | --- | --- |
| @hono/node-server | 2.1.11 | MIT | `@hono/node-server/LICENSE` |
| @img/colour | 1.1.0 | MIT | `@img/colour/LICENSE.md` |
| @img/sharp-win32-x64 | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later | `@img/sharp-win32-x64/LICENSE` |
| @modelcontextprotocol/sdk | 1.32.2 | MIT | `@modelcontextprotocol/sdk/LICENSE` |
| accepts | 2.0.0 | MIT | `accepts/LICENSE` |
| ajv | 8.20.0 | MIT | `ajv/LICENSE` |
| ajv-formats | 3.0.1 | MIT | `ajv-formats/LICENSE` |
| body-parser | 2.4.0 | MIT | `body-parser/LICENSE` |
| content-type | 2.1.0 | MIT | `body-parser/node_modules/content-type/LICENSE` |
| bytes | 3.1.2 | MIT | `bytes/LICENSE` |
| call-bind-apply-helpers | 1.0.2 | MIT | `call-bind-apply-helpers/LICENSE` |
| call-bound | 1.0.4 | MIT | `call-bound/LICENSE` |
| content-disposition | 2.0.1 | MIT | `content-disposition/LICENSE` |
| content-type | 1.0.5 | MIT | `content-type/LICENSE` |
| cookie | 0.7.2 | MIT | `cookie/LICENSE` |
| cookie-signature | 1.2.2 | MIT | `cookie-signature/LICENSE` |
| cors | 2.8.6 | MIT | `cors/LICENSE` |
| cross-spawn | 7.1.2 | MIT | `cross-spawn/LICENSE` |
| debug | 4.4.3 | MIT | `debug/LICENSE` |
| depd | 2.0.0 | MIT | `depd/LICENSE` |
| detect-libc | 2.1.2 | Apache-2.0 | `detect-libc/LICENSE` |
| dunder-proto | 1.0.1 | MIT | `dunder-proto/LICENSE` |
| ee-first | 1.1.1 | MIT | `ee-first/LICENSE` |
| encodeurl | 2.0.3 | MIT | `encodeurl/LICENSE` |
| es-define-property | 1.0.1 | MIT | `es-define-property/LICENSE` |
| es-errors | 1.3.0 | MIT | `es-errors/LICENSE` |
| es-object-atoms | 1.1.2 | MIT | `es-object-atoms/LICENSE` |
| escape-html | 1.0.3 | MIT | `escape-html/LICENSE` |
| etag | 1.8.1 | MIT | `etag/LICENSE` |
| eventsource | 3.0.7 | MIT | `eventsource/LICENSE` |
| eventsource-parser | 3.1.1 | MIT | `eventsource-parser/LICENSE` |
| express | 5.3.0 | MIT | `express/LICENSE` |
| express-rate-limit | 8.7.5 | MIT | `express-rate-limit/license` |
| content-type | 2.1.0 | MIT | `express/node_modules/content-type/LICENSE` |
| fast-deep-equal | 3.1.3 | MIT | `fast-deep-equal/LICENSE` |
| fast-uri | 3.1.9 | BSD-3-Clause | `fast-uri/LICENSE` |
| fft.js | 4.0.4 | MIT | `fft.js/README.md` |
| finalhandler | 2.1.1 | MIT | `finalhandler/LICENSE` |
| forwarded | 0.2.0 | MIT | `forwarded/LICENSE` |
| fresh | 2.0.0 | MIT | `fresh/LICENSE` |
| function-bind | 1.1.2 | MIT | `function-bind/LICENSE` |
| get-intrinsic | 1.3.0 | MIT | `get-intrinsic/LICENSE` |
| get-proto | 1.0.1 | MIT | `get-proto/LICENSE` |
| gopd | 1.2.0 | MIT | `gopd/LICENSE` |
| has-symbols | 1.1.0 | MIT | `has-symbols/LICENSE` |
| hasown | 2.0.4 | MIT | `hasown/LICENSE` |
| hono | 4.13.23 | MIT | `hono/LICENSE` |
| http-errors | 2.0.1 | MIT | `http-errors/LICENSE` |
| iconv-lite | 0.7.3 | MIT | `iconv-lite/LICENSE` |
| inherits | 2.0.4 | ISC | `inherits/LICENSE` |
| ip-address | 10.7.7 | MIT | `ip-address/LICENSE` |
| ipaddr.js | 1.9.1 | MIT | `ipaddr.js/LICENSE` |
| is-promise | 4.0.0 | MIT | `is-promise/LICENSE` |
| isexe | 2.0.0 | ISC | `isexe/LICENSE` |
| jose | 6.2.18 | MIT | `jose/LICENSE.md` |
| json-schema-traverse | 1.0.0 | MIT | `json-schema-traverse/LICENSE` |
| json-schema-typed | 8.0.2 | BSD-2-Clause | `json-schema-typed/LICENSE.md` |
| math-intrinsics | 1.1.0 | MIT | `math-intrinsics/LICENSE` |
| media-typer | 1.1.1 | MIT | `media-typer/LICENSE` |
| merge-descriptors | 2.0.0 | MIT | `merge-descriptors/license` |
| mime-db | 1.54.0 | MIT | `mime-db/LICENSE` |
| mime-types | 3.0.2 | MIT | `mime-types/LICENSE` |
| ms | 2.1.3 | MIT | `ms/license.md` |
| music-tempo | 1.0.3 | MIT | `music-tempo/LICENCE` |
| negotiator | 1.1.0 | MIT | `negotiator/LICENSE` |
| content-type | 2.1.0 | MIT | `negotiator/node_modules/content-type/LICENSE` |
| object-assign | 4.1.1 | MIT | `object-assign/license` |
| object-inspect | 1.14.0 | MIT | `object-inspect/LICENSE` |
| on-finished | 2.4.2 | MIT | `on-finished/LICENSE` |
| once | 1.4.0 | ISC | `once/LICENSE` |
| parseurl | 1.3.3 | MIT | `parseurl/LICENSE` |
| path-key | 3.1.1 | MIT | `path-key/license` |
| path-to-regexp | 8.4.2 | MIT | `path-to-regexp/LICENSE` |
| pkce-challenge | 5.0.2 | MIT | `pkce-challenge/LICENSE` |
| proxy-addr | 2.0.8 | MIT | `proxy-addr/LICENSE` |
| qs | 6.17.1 | BSD-3-Clause | `qs/LICENSE.md` |
| range-parser | 1.3.0 | MIT | `range-parser/LICENSE` |
| raw-body | 3.0.2 | MIT | `raw-body/LICENSE` |
| require-from-string | 2.0.2 | MIT | `require-from-string/license` |
| router | 2.3.0 | MIT | `router/LICENSE` |
| safer-buffer | 2.1.2 | MIT | `safer-buffer/LICENSE` |
| semver | 7.8.6 | ISC | `semver/LICENSE` |
| send | 1.2.1 | MIT | `send/LICENSE` |
| serve-static | 2.2.1 | MIT | `serve-static/LICENSE` |
| setprototypeof | 1.2.0 | ISC | `setprototypeof/LICENSE` |
| sharp | 0.35.6 | Apache-2.0 | `sharp/LICENSE` |
| shebang-command | 2.0.0 | MIT | `shebang-command/license` |
| shebang-regex | 3.0.0 | MIT | `shebang-regex/license` |
| side-channel | 1.1.1 | MIT | `side-channel/LICENSE` |
| side-channel-list | 1.0.1 | MIT | `side-channel-list/LICENSE` |
| side-channel-map | 1.0.1 | MIT | `side-channel-map/LICENSE` |
| side-channel-weakmap | 1.0.2 | MIT | `side-channel-weakmap/LICENSE` |
| srt-parser-2 | 1.2.3 | MIT | `srt-parser-2/LICENSE` |
| statuses | 2.0.2 | MIT | `statuses/LICENSE` |
| toidentifier | 1.0.1 | MIT | `toidentifier/LICENSE` |
| type-is | 2.1.0 | MIT | `type-is/LICENSE` |
| content-type | 2.1.0 | MIT | `type-is/node_modules/content-type/LICENSE` |
| unpipe | 1.0.0 | MIT | `unpipe/LICENSE` |
| vary | 1.1.2 | MIT | `vary/LICENSE` |
| which | 2.0.2 | ISC | `which/LICENSE` |
| wrappy | 1.0.2 | ISC | `wrappy/LICENSE` |
| zod | 3.25.76 | MIT | `zod/LICENSE` |
| zod-to-json-schema | 3.25.2 | ISC | `zod-to-json-schema/LICENSE` |
