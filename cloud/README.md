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

## AI 대화창에서 쓰기

ChatGPT, claude.ai, Claude Code, Codex 연결 방법은 `docs/CONNECT.md`.

## 알바 근무 기록 도구

`add_shift`(근무 기록·일정), `list_shifts`(이번 주), `estimate_pay`(예상 알바비, 세전·수당 제외), `set_available_hours` / `get_available_hours`.

## 원서 접수 승인함

에이전트는 `prepare_submission`으로 접수 패킷(이메일: 받는 주소·제목·본문·자료실 첨부, 사이트: https 지원 주소·항목별 답변)을 만들고 `list_submissions`로 볼 수만 있어요. 승인·거절 도구는 없어요.
사용자 기기는 sync 토큰으로 `GET /v1/submissions`를 보고 `POST /v1/submissions/<id>/decision` `{"decision":"approve"|"reject"}`로 정해요. 승인한 패킷만 `submit_application` 명령으로 기기에 넘어가고, 거절하면 아무것도 넘어가지 않아요. 한 번 정하면 바꿀 수 없어요.
승인한 뒤 폰이 메일 앱·사이트에서 보내면 `POST /v1/submissions/<id>/result` `{"result":"접수함"|"접수 실패"}`로 기록하고, 접수함이면 지원 기록이 '지원 완료'로 바뀌어요.
Cloudflare 워커에서는 이 주소들이 폰 열쇠(`SECOM_PHONE_KEY`, `deploy.cjs`가 만들어 `~/secom-connect.txt`에 적음)로만 열리고, AI 열쇠·로그인으로는 안 열려요. 세콤 폰 웹(`PHONE_ORIGIN`, 기본 https://delight0517.github.io)에서만 브라우저로 부를 수 있어요.
채용 사이트의 동의·서명·최종 제출은 사용자가 직접 해요. 에이전트에게는 mcp 토큰만 주세요(all 토큰은 승인 주소에도 닿아요).

## 인터넷에 올리기 (Cloudflare 무료 요금제, 혼자 쓰기)

    node cloud/deploy.cjs

주소와 열쇠가 홈 폴더 `secom-connect.txt`에 적힙니다. 로그인(열쇠 또는 OAuth) 없이는 열리지 않습니다. 데스크톱 세콤 자료와의 동기화는 아직 없습니다.

## Safety

- Every read and write is scoped to one user id; other accounts are never visible (tested).
- Tokens are stored only as hashes, issued and revoked per device or agent. A sync token cannot use MCP and an MCP token cannot sync.
- Browser requests are refused unless their Origin is in `SECOM_ALLOWED_ORIGINS`. 2 MB body limit, 240 requests per minute per user.
- No delete tool and no mail sending. A mail is only opened on the desktop review screen; the user sends it.
- Library previews mask email addresses, phone numbers and resident registration numbers.

## Not yet

- Not deployed. No sign-up for other people: the deployed Worker has one owner (key or OAuth login). The local Node server uses tokens only.
- The desktop settings screen that turns sync on is the next change.
