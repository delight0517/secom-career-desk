# 디스코드 피드백 채널 구성안

서버 만들기, 봇 토큰, 계정은 직접 해야 해요. FocusFense는 README에 있는 기존 디스코드를 그대로 써요.

## 채널
- `#announcements` 새 버전 안내 (읽기 전용)
- `#bug-reports` 버그: 앱 이름, 버전, 한 일, 생긴 일
- `#feedback-ideas` 원하는 기능
- `#show-and-ask` 사용법 질문

## 첫 안내 글 (영어)
> Welcome! Tell us what broke or what you wish the app did.
> Bugs go to #bug-reports (app, version, what you did, what happened). Ideas go to #feedback-ideas.
> Please do not post passwords, keys or personal data. We may copy your message into our issue list.

## 세콤으로 모으기 (AI 호출 없음)
- 지금: 메시지를 복사해 `🌏 해외 → 피드백`에 붙여넣어요. 키워드로 버그·결제·요청·기타를 나누고 `~/.moasis/feedback_inbox.json`에 써서 PC 에이전트가 읽어요.
- GitHub 공개 이슈는 세콤이 켜져 있으면 6시간마다 자동으로 가져와요.
- 나중에 봇을 쓰면 메시지 오른쪽 메뉴(컨텍스트 메뉴)나 슬래시 명령을 쓰면 특별 권한 없이 내용을 받을 수 있어요: https://docs.discord.com/developers/gateway/you-might-not-need-a-privileged-intent
