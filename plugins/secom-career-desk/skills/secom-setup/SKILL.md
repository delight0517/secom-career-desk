---
name: secom-setup
description: 세콤(Secom Career Desk)을 말로 설치·업데이트·점검·실행할 때 사용합니다. GitHub 저장소에만 있는 최신 코드, 구글 드라이브의 자료, 세콤 클라우드 서버와 API 토큰, Claude 연결 상태를 확인하고 준비합니다. "세콤 최신으로 맞춰줘", "세콤 연결 확인해줘", "세콤 클라우드 켜줘" 같은 요청에 씁니다.
---

# 세콤 셋업

세콤은 사용자의 Windows용 Electron 앱입니다. 코드는 GitHub `delight0517/secom-career-desk`(main)에 있고, PC의 실제 앱 폴더와 설치판은 사용자 컴퓨터에 있습니다.

## 먼저 확인
- 경로·설치 위치를 사용자에게 묻기 전에 Space Keeper 기록(사용자의 앱 정보 기록 앱)을 먼저 찾아봅니다. 없을 때만 묻습니다.
- 지금 상태: `git -C <세콤 폴더> status`, `git log -1`, `node --version`(22.5 이상이면 클라우드 서버도 돌아감).
- PC 앱 연결: `secom` MCP의 `secom_status`. 실패하면 세콤이 켜져 있는지, `%APPDATA%\Secom Career Desk\secom-mcp.json` 또는 `%APPDATA%\secom-career-desk\secom-mcp.json`이 있는지 봅니다. 이 파일의 토큰 값은 출력하지 않습니다.

## 할 수 있는 일
1. 최신 코드 받기: 작업용 폴더에서 `git pull` 또는 새 폴더로 `git clone`. 사용자가 쓰는 실제 앱 폴더를 바꾸기 전에는 백업(`robocopy <폴더> <폴더>-backup-<날짜> /E /XD node_modules dist`)부터 합니다.
2. 시험: `npm test`. 실패하면 고치기 전에 무엇이 실패했는지 사용자에게 알립니다.
3. 개발 모드 실행: `npm start`. 켜지면 PC 앱 MCP가 `127.0.0.1`에서만 열립니다.
4. 세콤 클라우드(선택): `npm run cloud:cli -- create-user <메일>` → 토큰 발급 → `npm run cloud:start`. 토큰은 화면에 띄우지 말고 바로 환경 변수로 넣습니다. PowerShell 예: `setx SECOM_API_TOKEN (npm run --silent cloud:cli -- issue-token <userId> "Claude 플러그인" mcp)`.
5. 드라이브 자료: 예전 설치 묶음(`세콤 MCP 윈도우 설치 묶음` 폴더)은 0.8.35 기준이라 지금 main과 맞지 않습니다. 코드는 GitHub를 기준으로 합니다.

## 사용자 허락이 먼저인 것
- `npm install` 같은 설치, 설치판 빌드(`npm run build:win`)와 재설치, 삭제.
- Cloudflare 배포(`node cloud/deploy.cjs`), GitHub 공개 배포·릴리스, 외부 공개.
- 사용자 실제 앱 폴더·설정 파일 변경(백업 뒤에만).
- 지원서 제출, 메일·메시지 발송.

## 지킬 것
- 토큰·열쇠 값은 대화, 커밋, PR, 시트, 문서 어디에도 적지 않습니다.
- 막히면 무엇이 막혔는지와 다음에 할 한 가지를 짧게 남깁니다.
