# Secom Career Desk

A Windows career planning workspace for tracking applications, organizing career documents, and managing class and exam reminders.

## Install

Download the Windows x64 Setup executable from the repository's Releases page. The installer provides Start menu and desktop shortcuts. Remove the app from Windows Settings → Apps. Uninstall preserves the user's application data. Back up important files before upgrading.

## Build

Install Node.js 24, Rust (stable), and the Windows C++ build tools. On Windows run:

    npm ci
    npm test
    npm run build:win

The installer and update metadata are written to dist/. The Rust helper is built from locked source. The public edition starts with an empty career library. Google integrations require a publisher-configured OAuth client in google-oauth-config.json; never commit personal tokens. The separately licensed ChatGPT DevKit is excluded. Only Chat integration requires a separately available compatible service.

## Updates

NSIS installations check GitHub Releases automatically at startup and download available updates. Installation requires user confirmation, no active work, and valid matching Authenticode publishers on the installed app and downloaded installer. Unsigned builds cannot install updates automatically. Publish the Setup, blockmap and latest.yml together. Sign production builds with a trusted certificate using electron-builder's CSC_LINK and CSC_KEY_PASSWORD, and set SECOM_SIGNING_PUBLISHER to the certificate publisher name. Never commit signing material.

## Microsoft Store

Reserve the product in Partner Center, then set SECOM_STORE_IDENTITY, SECOM_STORE_PUBLISHER and SECOM_STORE_PUBLISHER_DISPLAY_NAME to its assigned values. Run npm run build:store on Windows. Store packages use Store-managed updates. Verify package identity, signing and certification in Partner Center before submission. Store submission is a separate step.

## Licensing

Original project code is MIT licensed. Bundled third-party code retains its own licenses; see vendor notices and the Electron distribution license files. The public edition excludes personal data, credentials and the noncommercial ChatGPT DevKit.
