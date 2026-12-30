# Secom Career Desk

Windows용 취업 준비와 일정 관리 워크스페이스입니다. 지원 기록, 취업 문서, 수업과 시험 일정을 한곳에서 관리합니다.

## 빠른 시작

1. [최신 공개 릴리스](https://github.com/delight0517/secom-career-desk/releases/latest)를 열고 Windows x64 설치 파일을 확인하세요.
2. 설치 후 시작 메뉴에서 Secom Career Desk를 실행하세요. 공개판의 커리어 서재는 비어 있습니다.
3. 지원할 공고와 일정을 직접 추가해 보세요. 외부 계정 연동은 별도 설정이 필요합니다.

설치 파일이 Windows 보안 경고를 표시할 수 있습니다. 릴리스 설명과 파일 출처를 확인하세요. [문제 제보](https://github.com/delight0517/secom-career-desk/issues/new)에서 설치 오류를 알려줄 수 있습니다.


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
