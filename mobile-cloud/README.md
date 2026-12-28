# 세콤 커리어 데스크 모바일

모바일 화면과 ChatGPT MCP 도구가 같은 사용자별 D1 기록을 사용합니다.
Sites 로그인으로 사용자를 구분하며 기록 삭제와 외부 메일·지원서 발송 기능은 없습니다.

## 개발

Node 24에서 npm test로 빌드와 테스트를 실행합니다.
worker/app.js는 서버와 MCP 도구, worker/mobile.html은 모바일 화면입니다.
drizzle/은 초기 D1 스키마입니다. 호스팅과 MCP 연결은 Sites 설정을 사용합니다.

## 범위

기존 Electron, GitHub Pages, Cloudflare Worker의 데이터는 자동 이전하지 않습니다.
채용 검색은 외부 사이트 검색 링크를 제공합니다. 실시간 공고 수집은 제공하지 않습니다.
알바비는 세전 기본급이며 주휴·야간·연장 수당과 세금을 제외합니다.


## 커뮤니티와 외부 AI

커뮤니티 프로필과 채용·중고 글의 초안, 공개, 검색을 지원합니다.
추가 MCP 도구와 Claude·Gemini 게이트웨이 설정은 docs/ai-connectors.md를 참고하세요.
외부 게이트웨이는 별도 인증 및 배포 설정이 필요합니다.
