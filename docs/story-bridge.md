# 이야기 인터뷰 ↔ For AI·개발 일지 연결

세콤과 For AI·Moasis 에이전트는 같은 PC의 `~/.moasis/` 폴더로 주고받습니다(앱 목록과 같은 곳).

## 세콤 → 밖: `story_outbox.json`
본인 동의가 기록된 이야기만 담깁니다. `items[]`: `taskId`, `title`, `agreedAt`, `publish`, `diary`(개발 일지 log.json 항목), `promos`.

에이전트가 할 일:
1. `taskId`가 For AI Tasks 시트에 없으면 한 줄 추가(상태 todo, 다음 할 일 "일지 게시 확인받기").
2. 목록에서 사라진 `taskId`는 취소 처리. 답이 바뀌면 `taskId`도 바뀝니다.
3. 사용자가 그 글을 확인한 뒤에만 `diary`를 사이트 log.json에 게시.

## 밖 → 세콤: `story_inbox.json`
다른 곳(For AI, Claude Duet)에서 받은 본인 답을 넣습니다.

    { "items": [ { "sourceId": "duet-1", "name": "부를 이름", "answers": { "title": "", "what": "", "why": "" } } ] }

질문 id는 `assets/story-interview.json`을 따릅니다. "🎙 이야기"를 열면 `sourceId`마다 한 번만 들어오고, 동의는 따라오지 않습니다. 본인이 한 말만 넣고 지어내지 않습니다.

## 홍보 채널

`promos`에는 YouTube 설명·게시물, Threads, 에브리타임, 당근 초안이 담깁니다. 영상은 만들지 않습니다. 배포는 글마다 확인받은 뒤에만 합니다.
