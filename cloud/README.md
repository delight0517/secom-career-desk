# Secom Cloud (preview)

Keeps Secom data on a server so the desktop app, a phone, and AI agents such as Claude work on the same records. Node 22.5 or later, no extra packages (uses `node:sqlite`).

```
Secom desktop ──/v1/sync──┐
                          ├─ Secom Cloud (SQLite, data separated per user)
Claude / agents ─/mcp─────┘        └─ command queue → desktop opens mail drafts for review, saves files
```

## Run

    npm run cloud:cli -- create-user me@example.com
    npm run cloud:cli -- issue-token <userId> "My PC" sync
    npm run cloud:cli -- issue-token <userId> "Claude" mcp
    npm run cloud:start            # http://127.0.0.1:8787 (PORT, HOST, SECOM_DB)
    claude mcp add --transport http secom-cloud http://127.0.0.1:8787/mcp --header "Authorization: Bearer <mcp token>"

The desktop side is `cloud-sync-core.cjs`: `createCloudSync({ baseUrl, token, adapters })` with `applicationsAdapter(localStorage)` and `profileAdapter(localStorage)`, then `syncOnce()`.

## ChatGPT 대화창에서 쓰기

ChatGPT는 인터넷의 HTTPS 주소만 붙고, 인증은 OAuth 또는 없음입니다. OAuth가 생기기 전까지 혼자 쓸 때만:

    SECOM_URL_TOKEN=1 npm run cloud:start      # HTTPS 터널이나 호스팅 뒤에서
    # ChatGPT 설정 → 개발자 모드 → 서버 주소: https://<호스트>/mcp/<mcp 열쇠>, 인증 없음

주소 자체가 비밀번호입니다. 다른 사람에게 보여 주지 말고, 새면 `revoke-token` 하세요. 터널·호스팅 쪽 접속 기록에는 주소가 남을 수 있습니다.

`prepare_alba_application`: 공고 글 → 요일·시간·시급, 못 하는 시간과 겹침, 지원 문장. 보내지 않습니다.

## Safety

- Every read and write is scoped to one user id; other accounts are never visible (tested).
- Tokens are stored only as hashes, issued and revoked per device or agent. A sync token cannot use MCP and an MCP token cannot sync.
- Browser requests are refused unless their Origin is in `SECOM_ALLOWED_ORIGINS`. 2 MB body limit, 240 requests per minute per user.
- No delete tool and no mail sending. A mail is only opened on the desktop review screen; the user sends it.
- Library previews mask email addresses, phone numbers and resident registration numbers.

## Not yet

- Not deployed. Sign-up, login and MCP OAuth (needed for claude.ai custom connectors) come later; today access is by token.
- The desktop settings screen that turns sync on is the next change.
