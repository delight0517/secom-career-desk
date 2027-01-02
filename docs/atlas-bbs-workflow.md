# Atlas BBS 협업 규칙

- 격리된 기능 브랜치의 푸시와 PR 생성은 로컬 BBS 임대가 응답하지 않아도 진행한다. 기존 브랜치와 파일을 덮어쓰지 않는다.
- main 직접 푸시와 강제 푸시는 금지한다. 동일 기기 워킹트리 덮어쓰기는 임대 확인 및 사용자 승인 없이 수행하지 않는다.
- 로컬 *.patch 파일만 남기고 종료하지 않는다. 기능 브랜치에 커밋·푸시하고 PR을 생성한다. 실제 권한 오류는 기록한다.
- GitHub Actions concurrency는 해당 워크플로 실행만 직렬화한다. 기기 간 파일 잠금을 대체하지 않는다. 배포 워크플로에는 brainwire-main-deploy-lock 그룹과 cancel-in-progress: false를 사용한다.
- CI와 보호 경로 검토를 통과한 일반 PR은 저장소 배포 정책을 따른다. 권한·시크릿·결제·보안·영구 삭제 경로는 별도 검토한다.

읽기 전용 검증은 AIEB 저장소의 verify:live-readonly 워크플로에서 실행한다. 세콤 /v1/readonly-smoke는 MCP 토큰 또는 Cloudflare SECOM_KEY를 사용한다. 계정의 레코드 테이블을 읽고 개인 데이터를 반환하지 않는다.
