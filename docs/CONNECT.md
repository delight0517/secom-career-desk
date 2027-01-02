# 세콤을 AI에 연결하기

다른 사람에게 줄 안내는 `docs/INSTALL.md`. 아래는 서버 주인용입니다.

**세콤 = 세콤 비서 앱 = Secom Career Desk.** 같은 앱이고, 저장소는 `delight0517/secom-career-desk`입니다.

어느 AI든 원격 MCP 주소 하나를 씁니다. 주소와 열쇠는 `node cloud/deploy.cjs`를 실행한 PC의 홈 폴더 `secom-connect.txt`에 있습니다. 열쇠는 비밀번호이니 채팅이나 저장소에 붙이지 않습니다.

| 어디서 | 연결 방법 |
|---|---|
| ChatGPT | 플러그인 → + → Add custom MCP server → 주소 입력, 인증 OAuth → 뜨는 "세콤 연결" 화면에 열쇠 입력 |
| claude.ai (웹·휴대폰) | 설정 → 커넥터 → 커스텀 커넥터 추가 → 주소 입력 → 뜨는 화면에 열쇠 입력 |
| Claude Code | 환경 변수 `SECOM_MCP_URL`=주소, `SECOM_API_TOKEN`=열쇠를 두고 `/plugin marketplace add delight0517/secom-career-desk` → `/plugin install secom-career-desk@secom` |
| Codex CLI | `~/.codex/config.toml`에 `[mcp_servers.secom]`, `url = "주소"`, `bearer_token_env_var = "SECOM_API_TOKEN"` |
| 그 밖의 에이전트 | HTTP MCP + `Authorization: Bearer <열쇠>` 헤더, 또는 OAuth |

- 계정 요금제에 따라 ChatGPT·claude.ai에서 커스텀 MCP 추가가 안 보일 수 있습니다.
- 원격 서버의 자료는 데스크톱 세콤 자료와 아직 자동으로 맞춰지지 않습니다.
- 끊으려면 `secom-connect.txt`를 지우고 다시 배포합니다(열쇠가 바뀌면 모든 연결이 끊깁니다).

## 장소 후기 (교회·식당·수업·여행)

2027-01-02 추가. 도구 `find_places`, `get_place`, `preview_review`, `add_review`. Claude Code 플러그인에는 `secom-places` 로 들어 있어 세콤 앱이 꺼져 있어도 됩니다. 웹: https://brainwire-games-edge.rogan2534.workers.dev/places/

## 지원·혜택 찾기 (누구나, 2027-01-02)

도구 `find_benefits`. 조건은 저장하지 않습니다.

- Claude Code: `/plugin marketplace add delight0517/secom-career-desk` → `/plugin install secom-career-desk@secom`. 열쇠 없이 됩니다.
- claude.ai·ChatGPT: 원격 서버의 `/public/benefits` 주소를 인증 없이 추가합니다. **서버를 다시 배포해야 열립니다.**
