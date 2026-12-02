# Third-party notices and Adobe prerequisite

Project-owned code uses the standard MIT license in LICENSE, copyright 2026 Panlus Jing. Third-party files keep their own terms; MIT does not relicense them.

## Adobe CSInterface v11.0.0 (local prerequisite)

Copyright 2020 Adobe Systems Incorporated. All rights reserved. Preserve the original header. The local file was verified byte-for-byte against Adobe CEP_11.x, commit `ab5e4e3e53a42fad08e1225a22a991bb1ffe73f6`:

- [Official JS](https://raw.githubusercontent.com/Adobe-CEP/CEP-Resources/ab5e4e3e53a42fad08e1225a22a991bb1ffe73f6/CEP_11.x/CSInterface.js)
- SHA-256: `d940cbc991553b4885d1b3b04d99c17f448041a738a12cc0b24ce688ace2d263`
- [Official CEP SDK agreement](https://github.com/Adobe-CEP/CEP-Resources/blob/ab5e4e3e53a42fad08e1225a22a991bb1ffe73f6/License/GenSDK_IHC-en_US-20120323_1224.pdf), identifier `SDK_IHC-en_US-20120323_1224`; PDF SHA-256 `32e814081efd3495074202f7f8717aad14743b2d17b55298e92d7c4ece495383`.

The agreement's sections 1.2/1.7 distinguish API Development Software from Sample Code. Section 2.1(a) limits Sample Code distribution to object code within products; 2.1(c) permits unmodified API Development Software solely with products on the same media. Sections 2.2(b)/(c) restrict unbundling and transfer, and section 3 preserves Adobe notices. Section 6 is not an unrestricted source redistribution grant. The README's inclusion guidance does not establish which category covers this JS or override those conditions. We therefore do not claim permission to redistribute its raw source under MIT.

Obtain this prerequisite directly from Adobe after reading and agreeing to Adobe's terms yourself. Downloading/copying/installing/using the SDK is treated as acceptance by the agreement. The file header requires prior written Adobe permission when the file was received from another source. This project does not accept terms on your behalf and does not auto-download the library.

Save the official linked JS as `cep/lib/CSInterface.js`, then verify its SHA-256 before running the existing installer:

```powershell
Get-FileHash -LiteralPath .\cep\lib\CSInterface.js -Algorithm SHA256
```

On macOS: `shasum -a 256 cep/lib/CSInterface.js`. Both installers check the pinned hash before changing settings or links. Existing local library files and installed extensions are preserved. Git source archives and npm packages exclude this file. The release tree no longer tracks this local prerequisite. Historical commits/releases are not rewritten by this change.

## json2.js

`cep/jsx/vendor/json2.js`: Douglas Crockford, Public Domain; original header retained. Other existing source acknowledgements remain in README. Node dependencies are installed from their own distributions; this source release does not bundle node_modules or DLLs.
