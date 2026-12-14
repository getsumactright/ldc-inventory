# Third-party code

Copied unchanged from npm so the app works offline with no network calls.

| File | Package | Version | Licence |
|---|---|---|---|
| `qrcode.mjs` | qrcode-generator (Kazuhiko Arase) | 2.0.4 | MIT, stated in the file's header |
| `jsQR.js` | jsqr (cozmo) | 1.4.0 | Apache-2.0, see `jsQR-LICENSE.txt` |

`qrcode.mjs` draws the QR codes on bin labels. `jsQR.js` reads them from the camera; it is
loaded only when the Scan screen opens.
