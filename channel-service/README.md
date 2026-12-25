# 세콤 채널 (첫 기능: 폰에서 유튜브 예약 업로드)

Cloudflare Workers + D1. 영상은 브라우저가 유튜브로 바로 보내고, 예약 공개는 유튜브의 `publishAt`이 처리해서 PC가 필요 없어요.
아직 배포하지 않았고, 실제 구글 로그인으로는 시험하지 않았어요.

## 배포 전에 직접 할 일
1. Google Cloud 프로젝트 만들기, YouTube Data API v3 켜기, 웹 OAuth 클라이언트 만들기 (리디렉션 `https://<주소>/auth/callback`)
2. Cloudflare 계정에서 `wrangler d1 create secom-channel` 후 ID를 `wrangler.toml`에 넣기
3. `wrangler d1 execute secom-channel --remote --file=schema.sql`, `wrangler secret put` 3개, `wrangler deploy`
4. 처음에는 OAuth "테스트" 상태 (등록한 100명까지, 7일마다 다시 로그인)
5. 구독자에게 열기 전: 개인정보 안내에 연락처 넣기, 이용약관 만들기, OAuth 검수 신청

## 테스트
`node --test channel-service/test/*.test.mjs` (Node 22.5 이상, 구글은 가짜 응답)

## 다음
댓글 모아 보기 → 답글 초안 → 눌러서 승인한 것만 게시 (답글 하나에 50 유닛, 하루 전체 10,000 유닛).
