# 내 혜택: 설계 노트 (2027-01-02)

받을 수 있는 지원을 놓치지 않게, 폰 웹에 `web/benefits.html`을 둡니다.

## 나눔
- `web/benefits-data.json`: 지원 목록. 이름, 주는 것, 조건(`need`), 확인할 조건, 마감(`until`), 공식 링크, 확인한 날.
- `web/benefits-core.js`: 조건 맞춤과 마감 계산.
- `web/benefits.js`, `benefits.html`: 화면.

## 개인 정보
나이·지역·집 형태 같은 조건은 사용자가 자기 기기에서 적고 `localStorage`에만 둡니다. 서버로 보내지 않고 저장소에도 넣지 않습니다. 주소 칸은 없습니다.

## 매주 다시 확인
1. `web/benefits-data.json`의 항목마다 공식 페이지를 다시 읽습니다.
2. 읽은 항목만 `checked`를 바꾸고, 못 연 곳은 그대로 둡니다. 새 지원은 공식 페이지를 읽은 것만 더합니다.
3. `updated`를 바꾸고 `npm test` 후 PR, 병합, `gh-pages`에 이 파일을 반영합니다.
4. 마감 14일 안의 항목과 새로 열린 항목을 알립니다.

## 2027-01-02에 못 연 곳
4242.or.kr, sejong.go.kr, mohw.go.kr (자동 접근 거절), 복지로 상세 화면 (오류·응답 없음). 세종의 대학생 전입 지원금은 근거를 찾지 못했습니다.

## 플러그인과 AI 연결
`find_benefits` 도구가 `cloud/src/benefits.cjs`에 있습니다. 계산 파일은 `web/benefits-core.js`를 `cloud/src/`와 플러그인 `server/`에 복사해 씁니다(시험이 같은지 확인).

## 다음
- 캘린더에 마감 넣기, 푸시 알림은 아직 없습니다.
