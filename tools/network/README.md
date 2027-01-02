# 인연 지도

연락·지원 기록을 연결 지도(JSON)로 만들고, 먼저 볼 곳을 고릅니다. 보내는 기능은 없습니다.

1. `records.json`: `{"me": "나", "contacts": [{"name", "email", "status", "field", "region", "source", "official", "date", "evidence", "note", "type", "signals"}]}`
   `signals`: 받은 요청·실패 이유 같은 짧은 말. 같은 말이 두 곳 이상이면 "한 번에 고칠 것"으로 묶입니다.
   status: request, question, replied, draft, auto, sent, hold, delayed, bounced, nocontact
2. `python network.py build records.json -o out` → `map.json`(전체), `ai_view.json`(AI가 읽는 요약), `web.html`(휴대폰 화면)
새 답장·반송은 `python network.py update records.json changes.json -o out` 한 번으로 반영합니다(반송·연락 안 함은 유지).

3. `python network.py find out/map.json 부산 가죽`

AI에게는 전체 기록 대신 `ai_view.json`이나 `find` 결과만 주면 됩니다.
실제 기록과 결과물은 개인정보라 저장소에 올리지 않습니다.
