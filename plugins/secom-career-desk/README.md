# 세콤 Claude 플러그인

Claude Code에서 말로 세콤을 다루는 플러그인입니다.

- **`secom` (PC 앱 조종)**: 이 PC에서 켜져 있는 세콤 앱의 지원 기록, 일정, 작업 큐, 프로필, 자료실을 읽고 바꿉니다. 바뀐 내용은 앱 화면에 바로 보입니다. 앱이 `127.0.0.1`에서만 열고, 요청마다 앱이 만든 토큰(`%APPDATA%\…\secom-mcp.json`)을 확인합니다.
- **`secom-cloud` (선택)**: 세콤 클라우드 서버의 기록을 다룹니다(알바 공고 정리, 근무 기록 포함). 모든 요청에 API 토큰(`Authorization: Bearer …`)이 필요하고, 없거나 틀리면 401로 막힙니다.
- **`secom-benefits` (지원·혜택)**: 계정이나 열쇠 없이 누구나 씁니다. "나 2003년생이고 월세 사는 대학생인데 받을 수 있는 지원 알려줘"처럼 말합니다. 조건은 저장하지 않습니다.
- **`secom-promo` (홍보)**: 앱·전시회 홍보 초안을 하루 한 개 쌓고, 고른 글을 PC 세콤의 승인 대기 목록에 넣습니다. 올리지 않습니다. 앱이 꺼져 있어도 초안은 만들 수 있습니다. 폰에서는 https://delight0517.github.io/secom-career-desk/promo.html
- **스킬 `secom-planner`**: "이번 주 마감 보여줘", "이 공고 지원 준비로 바꿔줘" 같은 요청 처리.
- **스킬 `secom-setup`**: "세콤 최신으로 맞춰줘", "세콤 연결 확인해줘"처럼 GitHub·드라이브에만 있는 부분을 말로 받아 와 시험·실행·연결합니다. 설치, 빌드·재설치, 배포, 공개는 사용자에게 먼저 묻습니다.

삭제 도구와 메일 발송 도구는 없습니다. 메일은 세콤 화면에 초안만 띄우고, 보내기는 사용자가 누릅니다.

## 설치

```
claude plugin marketplace add delight0517/secom-career-desk
claude plugin install secom-career-desk@secom
```

PC 앱 조종은 이 플러그인 버전 이상이 들어간 세콤이 켜져 있으면 바로 됩니다(Node 18 이상 필요).

## 세콤 클라우드를 쓸 때 (선택)

세콤 저장소 폴더에서, 내 PC 터미널에서만 실행합니다. 토큰은 화면에 띄우지 않고 바로 환경 변수에 넣습니다.

```
npm run cloud:cli -- create-user me@example.com
setx SECOM_API_TOKEN (npm run --silent cloud:cli -- issue-token <userId> "Claude 플러그인" mcp)
setx SECOM_MCP_URL "http://127.0.0.1:8787/mcp"
npm run cloud:start
```

토큰 값은 채팅, 문서, 시트, 커밋에 붙여 넣지 마세요. 새면 `npm run cloud:cli -- revoke-token <토큰>`으로 끄고 새로 받습니다.
Cloudflare에 올린 세콤을 쓸 때는 `SECOM_MCP_URL`을 `https://<workers.dev 주소>/mcp`로, `SECOM_API_TOKEN`을 배포 때 만든 열쇠로 넣습니다. 이 경우에도 열쇠는 주소가 아니라 헤더로만 갑니다.

클라우드를 안 쓰면 `claude mcp list`에서 `secom-cloud`가 401로 보입니다. 정상입니다.

## 확인 상태

- 클라우드(리눅스)에서 확인: 플러그인·마켓플레이스 검사 통과. 실제 Claude Code에 설치해 `secom-cloud` Connected, 토큰 없으면 401. 플러그인에 든 실행기로 실제 세콤(main) 앱의 도구를 불러 기록 추가·수정, 일정, 작업 큐, 메일 초안 화면 동작.
- 아직: Windows PC 설치와 화면 확인, 자료실 저장(리눅스엔 보안 저장소가 없어 시험 못 함), claude.ai 웹·Claude Duet용 로그인(OAuth).
