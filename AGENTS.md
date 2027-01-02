# 세콤 (Secom Career Desk)

- "세콤", "세콤 비서 앱", "Secom", "Secom Career Desk"는 모두 이 저장소의 앱입니다. 어느 앱인지 되묻지 않습니다.
- AI 연결은 원격 MCP 하나입니다: `cloud/src/` (Cloudflare 진입점 `worker.mjs`, 로그인 `oauth.mjs`, 도구 `tools.cjs`·`shifts.cjs`·`alba.cjs`). 연결 방법은 `docs/CONNECT.md`.
- 새 서버나 새 저장소를 따로 만들지 말고 여기에 도구를 더합니다.
- PC 앱 조종용 MCP와 Claude 플러그인은 `secom-mcp-*.cjs`, `plugins/secom-career-desk/`.
- 이 저장소는 공개입니다. 열쇠·토큰·개인 자료를 커밋하지 않습니다.
- 확인: `npm test` (Node 22.5 이상).
