# macOS arm64 component inventory

AE MCP Studio 0.4.0 ships the macOS Apple Silicon components below. Paths are relative to the installed application unless otherwise indicated.

## Library sources and replacement

The optional companion archive `AE-MCP-Studio-0.4.0-mac-arm64-native-sources.zip` contains the source archives, build scripts, four upstream patches, a checksum list and build guide. Get it alongside the installer or use the upstream downloads below.

Archive SHA-256 &nbsp; `0bf130453f114036859f192683e573d191d3aa0b004c1883467a0782a52fe9e5`

1. For the shared image library, extract [sharp-libvips v1.3.5](https://github.com/lovell/sharp-libvips/tree/v1.3.5). On Apple Silicon follow its `.github/workflows/ci.yml` macOS setup and run `./build.sh darwin-arm64v8` in that project. The recipe in `build/posix.sh` integrates the dependencies listed in `versions.properties`. The collection includes all 28 versioned library sources, including the libvips C++ interface, and the four patches fetched by this recipe. The recipe also edits sources in place. To use the local archives, replace the corresponding curl commands with reads of the included files, keeping the extraction, patch and edit steps. A stock build uses external tools and network downloads including Rust crates.
2. For the native Node.js add-on, use [sharp v0.35.6](https://github.com/lovell/sharp/tree/v0.35.6), its `src/binding.gyp` and its `.github/workflows/ci.yml` macOS arm64 build. Use compatible headers and libraries if rebuilding against modified libvips.
3. Close clients using the server and make a separate copy of the installed application tree. Put compatible replacement binaries in that copy at the paths listed below and sign rebuilt binaries as required by macOS. From the copy, run `runtime/node --no-global-search-paths scripts/verify-mac-runtime.mjs --en` to check image loading. Retain the original installation for maintenance and recovery.

AE MCP Studio permits modification of these library components and reverse engineering for debugging those modifications. Each component retains its license. See [third-party notices](../THIRD_PARTY_NOTICES.md).

### Native binaries

These hashes refer to the original binaries from [Node.js 24.16.0](https://nodejs.org/dist/v24.16.0/) and the locked npm packages.

| File | SHA-256 |
| --- | --- |
| `runtime/node` | `1ee75375e33b94fc34b3b19aede049e11dae90efb63b374dc96d6bdace70c4b8` |
| `node_modules/@img/sharp-darwin-arm64/lib/sharp-darwin-arm64-0.35.6.node` | `c70d340c4cf655da4ec2a78d1def4ce3bc7b54054d8bd60a5a5dd75dd31aadc7` |
| `node_modules/@img/sharp-libvips-darwin-arm64/lib/libvips-cpp.8.18.8.dylib` | `0aaeafbb19b24bf98807ce6e850b22bfb8bc3c118bd251ba01a896f5e8e6722b` |

### Image source files

The [upstream recipe](https://github.com/lovell/sharp-libvips/blob/v1.3.5/build/posix.sh) uses the versions listed in `node_modules/@img/sharp-libvips-darwin-arm64/versions.json`. libnsgif is included in the libvips source tree. The libimagequant source is the BSD-licensed fork.

| Original source | Component | SHA-256 |
| --- | --- | --- |
| [libaom-3.15.3.tar.gz](https://storage.googleapis.com/aom-releases/libaom-3.15.3.tar.gz) | aom | `12c01dc731ed7b5a999e28120b45bf58a002ba3435a4ba2cfbc1e084a27c9c04` |
| [cairo-1.18.6.tar.xz](https://cairographics.org/releases/cairo-1.18.6.tar.xz) | Cairo | `1c767308174337a74694da0f3ec069c271452163a1ef4540964c50c301f157d4` |
| [cgif-0.5.4.tar.gz](https://codeload.github.com/dloebl/cgif/tar.gz/refs/tags/v0.5.4) | cgif | `83a70a15bc2da41f081a44ebc58ee48e2e1d524a6d3fdb4a24064afa08d5ad4d` |
| [expat-2.11.0.tar.xz](https://github.com/libexpat/libexpat/releases/download/R_2_11_0/expat-2.11.0.tar.xz) | Expat | `61e7614b602201c28a189dafee78f5bceaee192bbde46a930752ff09cf5542fa` |
| [fontconfig-2.18.4.tar.gz](https://gitlab.freedesktop.org/fontconfig/fontconfig/-/archive/2.18.4/fontconfig-2.18.4.tar.gz) | fontconfig | `cecf4125622ed674d5630b6deaeff43e3695afe197bdcc560363a1820d858112` |
| [freetype-2.15.0.tar.gz](https://codeload.github.com/freetype/freetype/tar.gz/refs/tags/VER-2-15-0) | FreeType | `87c7f1f8699b91e89f773f7dcfa505b044e1dae67f62a55d4e29c3afdcac4fb8` |
| [fribidi-1.0.18.tar.xz](https://github.com/fribidi/fribidi/releases/download/v1.0.18/fribidi-1.0.18.tar.xz) | FriBidi | `1de5e8073d035388b71d0b2d452b1da1f8caeea8a7702997b401fe1b6250727f` |
| [glib-2.91.0.tar.xz](https://download.gnome.org/sources/glib/2.91/glib-2.91.0.tar.xz) | GLib | `f1bd54b70a58aabd408adf9bb48c5e9e2dfa7894c4c5be26ba508f088a704dcf` |
| [glib-without-gregex.patch](https://gist.githubusercontent.com/kleisauke/284d685efa00908da99ea6afbaaf39ae/raw/bdad5489a61c217850631571caf57f5db6ea8b2c/glib-without-gregex.patch) | glib patch | `b1f2930a11292e529de137c7eb723850e0cc0969b1a2b0358196389312acd272` |
| [harfbuzz-15.2.0.tar.gz](https://codeload.github.com/harfbuzz/harfbuzz/tar.gz/refs/tags/15.2.0) | HarfBuzz | `4e0a74d85b38a5ade5e4556e00d07fbfb9fa6b0ef24816949d46518fea89e2df` |
| [highway-1.4.0.tar.gz](https://codeload.github.com/google/highway/tar.gz/refs/tags/1.4.0) | Highway | `e72241ac9524bb653ae52ced768b508045d4438726a303f10181a38f764a453c` |
| [libarchive-3.8.11.tar.xz](https://github.com/libarchive/libarchive/releases/download/v3.8.11/libarchive-3.8.11.tar.xz) | libarchive | `a3dc0872b1b39da34dc18ef1b944f0f11ffd37425d70ae04be679279f1cf43d2` |
| [libexif-0.6.26.tar.xz](https://github.com/libexif/libexif/releases/download/v0.6.26/libexif-0.6.26.tar.xz) | libexif | `4a055ed6575e61ca46c3172be3c753cc16c9becd0f99ec71d58dd0e471476c0c` |
| [libffi-3.8.2.tar.gz](https://github.com/libffi/libffi/releases/download/v3.8.2/libffi-3.8.2.tar.gz) | libffi | `a699fda2b090c4b46cb79cf60c4dacfce480eb05742c0de66acf3af174a47f92` |
| [libheif-1.23.7.tar.gz](https://github.com/strukturag/libheif/releases/download/v1.23.7/libheif-1.23.7.tar.gz) | libheif | `f7483e818503ea6224c8863e4a56ac02c7089021a98472c811c12aa19faf2475` |
| [libimagequant-2.4.1.tar.gz](https://codeload.github.com/lovell/libimagequant/tar.gz/refs/tags/v2.4.1) | libimagequant | `c38461991a42bb8c9745cb6ea96a0da55cc7fb510b35fc18803276afa59e63aa` |
| [libpng-1.6.59.tar.gz](https://codeload.github.com/pnggroup/libpng/tar.gz/refs/tags/v1.6.59) | libpng | `2540302a1844ad2b2b501977abecfa850f265f97b78f065a712ab4074a89f5b5` |
| [librsvg-2.63.4.tar.xz](https://download.gnome.org/sources/librsvg/2.63/librsvg-2.63.4.tar.xz) | librsvg | `31f07d9350dad3f8964fd613c31309ac160fdef13dfac59df6fd082de78d6e8f` |
| [libtiff-v4.7.2.tar.gz](https://gitlab.com/libtiff/libtiff/-/archive/v4.7.2/libtiff-v4.7.2.tar.gz) | libtiff | `62b15f44c10106065211efa22a2dc77937bd97ee1f6e3afd2c9659010de112eb` |
| [libultrahdr-2.0.2.tar.gz](https://codeload.github.com/google/libultrahdr/tar.gz/refs/tags/v2.0.2) | libultrahdr | `aa8d193bb887c348c419780511dd03b374f4e07af8812b6d3f80c8537cf1ef2c` |
| [libultrahdr-7ffee24.patch](https://github.com/google/libultrahdr/commit/7ffee24f286b40109f73fb32c17d9d8775d6c90b.patch) | libultrahdr patch | `03b30a16e5fc48152ef14110e04c01f34ae9cc87c66de0f60e0c5bd7b3a21cf2` |
| [vips-8.18.8.tar.xz](https://github.com/libvips/libvips/releases/download/v8.18.8/vips-8.18.8.tar.xz) | libvips | `7871fc98498d90879d866b7de46cb52209dc859de7662dd6f596e7b0ff95014b` |
| [libvips-cpp-soversion.patch](https://gist.githubusercontent.com/lovell/313a6901e9db1bf285f2a1f1180499e4/raw/3988223c7dfa4d22745d9392034b0117abef1446/libvips-cpp-soversion.patch) | libvips patch | `256b7d6f8c973bb53b20cff5171c7117d6b35d3aa4e72d22cb906f4fe1e2c890` |
| [libwebp-1.6.0.tar.gz](https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-1.6.0.tar.gz) | libwebp | `e4ab7009bf0629fd11982d4c2aa83964cf244cffba7347ecd39019a9e38c4564` |
| [libxml2-2.15.4.tar.xz](https://download.gnome.org/sources/libxml2/2.15/libxml2-2.15.4.tar.xz) | libxml2 | `98087fd181d9070724f3fbc65c7377db03038eb92bd882374daff44940138821` |
| [lcms2-2.20.tar.gz](https://github.com/mm2/Little-CMS/releases/download/lcms2.20/lcms2-2.20.tar.gz) | LittleCMS | `18ff5504fa9cc8a2b1f3591180d90ead16c8a2ea78e530523b46eab70e1ca6b9` |
| [mozjpeg-0826579.tar.gz](https://codeload.github.com/mozilla/mozjpeg/tar.gz/0826579) | mozjpeg | `1dc1e510d1f0a550f5dfc6f6924ba01143cbb427a02d17f102701d4d427d135d` |
| [mozjpeg-f90668e.patch](https://github.com/mozilla/mozjpeg/commit/f90668e0e4fb79c81e1f24a0ccc0e2090af761bf.patch) | mozjpeg patch | `a65f87cadf3a6052e44d6314c906f6e2891352f82646b8a6f0b8fcf2c1891e7c` |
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
| @img/sharp-darwin-arm64 | 0.35.6 | Apache-2.0 | `@img/sharp-darwin-arm64/LICENSE` |
| @img/sharp-libvips-darwin-arm64 | 1.3.5 | LGPL-3.0-or-later | `@img/sharp-libvips-darwin-arm64/README.md` |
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
