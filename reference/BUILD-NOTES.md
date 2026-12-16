# Build notes — Print Calc Pro 3.2.0 (Electron)

Layout: `main.js` (shell), `server/` (the tested Node server, run by Electron's own Node via ELECTRON_RUN_AS_NODE), `shared/`, `Print-Calc-Pro.html`, `branding/`, `installer/` (NSIS script + tools/verify-install.ps1).

Rebuild (Linux or Windows):
1. `npm install` (Electron 45.6.1 + electron-builder 26.18.0, see package.json)
2. `npx electron-builder --win dir --x64`  -> dist-installer/win-unpacked  (icon + version info are embedded by rcedit, which needs Wine on Linux)
3. Optional: delete every file in win-unpacked/locales except ar.pak and en-US.pak (saves ~45 MB).
4. `cd installer && makensis PrintCalcProSetup.nsi`  -> dist-installer/PrintCalcPro-Setup-3.2.0.exe
   (solid LZMA of ~380 MB takes about 5-6 minutes.)

Set the support WhatsApp number and name in `shared/vendor.config.json` BEFORE building.

Licensing was removed in 3.2.0: server/server.js always reports an unlimited Pro status and never read-only; the client hides every licence banner and card. The old vendor key tool is no longer needed.

Not verified (needs a real Windows PC): running the installer, shortcut icons, upgrade over an older install, the Cloudflare tunnel (cloudflared.exe is bundled but could not be run here), SmartScreen behaviour. The installer is UNSIGNED. Windows 10/11 64-bit only (Electron 45 / Node 24).

## 3.2.0 changes
- Sales menu (settings.catalog, editable by the owner) in front of the old quote calculator; cart with several lines saved as ONE quote; server prices every role in server mode.
- First run: shop name, owner name, own username, e-mail, password, backup folder (native folder picker via preload.js); automatic sign-in; recovery code can be mailed to oneself (mailto); recovery also accepts the owner e-mail.
- QR: the hand-written encoder was replaced by qrcode-generator (MIT); verified by decoding its output with OpenCV.
- Tunnel: ignores api.trycloudflare.com, uses --protocol http2, shows the link only after "Registered tunnel connection" and a successful probe of the public URL.
- Known difference: the owner's old quick-quote screen (local engine) and the server engine differ by a small fixed amount (about 15 EGP in our test data, looks like a machine set-up cost). The new menu always uses the server price.
