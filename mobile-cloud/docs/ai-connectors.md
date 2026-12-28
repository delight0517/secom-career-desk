# 세콤 커뮤니티와 AI 연결

## 기능

커뮤니티에서 공개 별명, 지역, 기술, 소개를 초안으로 저장할 수 있습니다. 공개 버튼을 누른 내용만 다른 로그인 사용자가 검색할 수 있습니다. 채용 및 중고 글도 초안 저장과 공개를 구분합니다. 수정한 초안은 다시 공개하기 전까지 기존 공개 내용을 바꾸지 않습니다. 공개 숨기기는 기록을 삭제하지 않습니다.

GPT MCP 도구는 사용자·채용·중고 검색, 내 초안 조회 및 저장, 공개·숨김, 목표 직무에 맞는 세콤 채용 검색을 제공합니다. 마감·근무 일정 정리, 면접 질문, 지원 기록 비교도 지원합니다. 채용 추천은 세콤에 공개된 글의 키워드 검색이며 외부 채용 공고를 수집하지 않습니다.

공개 및 숨김 도구를 실행하기 전에 사용자가 해당 내용을 확인하고 승인해야 합니다. 공개 전에 my_community 또는 초안 저장 응답의 draftHash를 확인한 내용과 함께 사용합니다. 초안이 바뀌면 다시 확인해야 합니다. 공개 확인 문자열과 해시는 호출 실수를 줄이는 장치이며 사람의 승인을 암호학적으로 증명하지 않습니다. 실제 클라이언트에서 쓰기 작업 승인 UI를 제공해야 합니다. 공개 설명에 전화번호, 주소, 실명 등 민감한 정보를 넣지 마세요. 사용자 간 메시지, 결제, 지원서 발송은 제공하지 않습니다.

## ChatGPT

기존 Sites MCP 서버가 새 도구 목록을 제공합니다. 코드가 배포된 후 Sites 플러그인 연결을 갱신하고 새 대화에서 도구를 확인하세요. 현재 PR을 저장하는 것만으로 운영 플러그인의 도구가 바뀌지는 않습니다.

Sites의 기존 접근 정책은 그대로입니다. 여러 사용자가 실제로 커뮤니티를 사용하려면 접근 정책과 공개 범위를 운영자가 별도로 승인하고 설정해야 합니다. 개인 기록은 사용자별로 분리합니다.

## Claude 및 Gemini

gateway/worker.js는 별도 Cloudflare Worker용 선택 구성입니다. Sites의 인증 헤더를 외부에서 신뢰하지 않습니다. 외부 클라이언트는 OAuth 발급자의 RS256 JWT 액세스 토큰을 사용하며 발급자, 대상, 만료, 서명과 범위를 확인합니다. 발급자가 불투명 토큰만 발급한다면 이 구현을 그대로 사용할 수 없습니다.

1. 운영자가 OAuth 2.1 인증 서버, HTTPS 주소, JWKS, 리소스 대상, secom:read / secom:write / secom:link 범위를 구성합니다. 인증 서버 자체와 사용자 등록은 이 코드에 포함되지 않습니다.
2. Worker에 PUBLIC_ORIGIN, OAUTH_ISSUER, OAUTH_AUDIENCE, OAUTH_JWKS_URL을 설정합니다. DB는 모바일 세콤과 동일한 D1 데이터베이스여야 합니다. Sites 관리형 D1을 외부 Worker에 바인딩할 수 없는 환경이라면 별도 승인 후 동일한 D1을 쓰는 배포 구조와 데이터 이전을 설계해야 합니다. 데이터는 자동 이전되지 않습니다.
3. npm test를 실행하고 drizzle의 두 마이그레이션을 적용합니다. wrangler.example.json은 설정 예시입니다. 비용 및 운영 배포는 별도 승인 후 진행합니다.
4. 모바일 커뮤니티의 연결 코드 만들기로 10분짜리 일회용 코드를 발급합니다. 신뢰하는 연결 클라이언트에서 인증된 POST /v1/link에 code를 보냅니다. 코드를 모델 대화나 로그에 넣지 마세요. 연결된 외부 계정은 모바일 계정 하나에만 매핑됩니다.
5. Claude의 사용자 지정 원격 MCP 커넥터에 게이트웨이의 /mcp 주소를 등록하고 OAuth를 구성합니다. 읽기 및 쓰기 범위를 필요한 만큼만 승인합니다. Claude 계정의 실제 커넥터 연결은 별도 작업입니다.
6. Gemini API를 사용하는 자체 클라이언트는 gateway/gemini-tools.mjs의 getGeminiTools로 함수 선언을 얻고 executeGeminiCall로 실행 결과를 반환할 수 있습니다. 쓰기 작업은 approveWrite 콜백의 사용자 승인 없이는 실행하지 않습니다. Gemini 소비자 앱에 플러그인이 자동 설치되지는 않습니다.

공식 참고 문서
- https://developers.openai.com/plugins/build/auth
- https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities
- https://ai.google.dev/gemini-api/docs/function-calling

## 검증 범위

Node 24의 npm test는 SQLite와 테스트용 JWT 발급 키로 계정 분리, 공개 스냅샷, 연결 코드, OAuth 범위를 확인합니다. 실제 OAuth 발급자, Cloudflare 배포, Claude 및 Gemini 계정 연결은 테스트에 포함되지 않습니다.
