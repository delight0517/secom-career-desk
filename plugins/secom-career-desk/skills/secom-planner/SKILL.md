---
name: secom-planner
description: 세콤(Secom Career Desk) 플래너를 다룰 때 사용합니다. 지원 기록, 마감·면접 일정, 작업 큐, 프로필, 자료실, 알바 공고 정리를 묻거나 바꿔 달라고 할 때 secom MCP 도구로 처리합니다.
---

# 세콤 플래너

세콤은 사용자의 취업·알바 지원 관리 앱입니다. 두 MCP 서버로 다룹니다.
- `secom`: 이 PC에서 켜져 있는 세콤 앱을 바로 조종합니다(화면에 바로 보임).
- `secom-cloud`: 세콤 클라우드 서버의 같은 기록(폰·다른 에이전트와 공유). API 토큰이 필요합니다.

## 시작
- 처음에 `secom_status`를 한 번 불러 연결을 확인합니다. PC 앱이 꺼져 있으면 `secom-cloud`를 씁니다.
- 401이 나오면 `SECOM_API_TOKEN`이 없거나 틀린 것입니다. 사용자에게 토큰 값을 채팅에 붙여 넣으라고 하지 말고, `secom-setup` 스킬이나 플러그인 README의 설정 순서를 안내합니다.

## 자주 쓰는 흐름
- 이번 주 할 일: `list_schedule`(마감·후속 연락) → `list_tasks`.
- 지원 기록 바꾸기: `get_application`으로 현재 값을 먼저 보고 `upsert_application`. 사용자가 말하지 않은 경력·사실은 지어내지 않습니다.
- 알바 공고(`secom-cloud`): `prepare_alba_application`으로 요일·시간·시급과 겹침을 확인하고 지원 문장 초안을 만듭니다. 보내지는 않습니다.
- 근무(`secom-cloud`): `add_shift`, `list_shifts`, `estimate_pay`(세전, 수당 제외 추정).

## 지킬 것
- 삭제 도구는 없습니다. 지울 일은 사용자가 앱에서 합니다.
- 메일은 보내지 않습니다. `open_mail_draft_for_review`는 세콤 화면에 초안만 띄우고, 보내기는 사용자가 누릅니다.
- 지원서 제출, 다른 사람에게 보내는 일은 매번 사용자에게 먼저 묻습니다.
- 토큰 값은 대화, 파일, 커밋 어디에도 적지 않습니다.
