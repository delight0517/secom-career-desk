# ChatGPT 연결 전 로컬 MCP 점검

이 점검은 Node 기반 Secom Cloud의 Bearer 인증과 읽기 전용 도구를 확인합니다.
ChatGPT 플러그인 설치, Cloudflare Worker 배포, 데스크톱 동기화는 수행하지 않습니다.

Node 서버를 실행하고 MCP 전용 토큰을 준비한 뒤 PowerShell에서 실행합니다.

    $secret = Read-Host "MCP 토큰" -AsSecureString
    $env:SECOM_MCP_TOKEN = [System.Net.NetworkCredential]::new("", $secret).Password
    try {
      npm run cloud:check-mcp
    } finally {
      Remove-Item Env:SECOM_MCP_TOKEN -ErrorAction SilentlyContinue
      $secret.Dispose()
    }

기본 주소는 http://127.0.0.1:8787/mcp 입니다. 다른 주소는
SECOM_MCP_URL로 지정합니다. 외부 주소는 HTTPS를 사용합니다.
토큰은 주소나 저장소, 채팅에 넣지 마세요.

점검은 초기화, 도구 목록, 읽기 전용 secom_status 호출만 수행합니다.
성공 시 도구 수와 프로토콜 버전을 출력합니다. 인증 실패 시 토큰과 서버 설정을
확인하세요. 주소에 토큰을 넣는 방식과 리다이렉트는 지원하지 않습니다.

Cloudflare Worker의 비밀 URL 방식은 이 점검의 대상이 아닙니다.
실제 ChatGPT 연결에는 계정의 맞춤형 MCP 사용 권한과 서버 인증 구성이 필요합니다.
연결 성공 여부는 ChatGPT에서 별도로 확인하세요.
