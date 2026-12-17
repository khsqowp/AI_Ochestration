import { useEffect, useState } from 'react'

export type UpdateGroup = {
  date: string
  items: string[]
}

// Public-facing product updates, kept separate from private task execution history.
export const updates: UpdateGroup[] = [
  {
    date: '2026-12-17',
    items: [
      '보안 캘린더(CTF) 목록에서 해외 현장 전용 대회, 재학생/대학(원)생 전용 대회, 초대·사전예선 통과자만 참가 가능한 비공개 대회를 자동 제외 -- 온라인 대회나 국내 현장 대회는 그대로 노출',
      '같은 대회가 CTFtime과 Dreamhack 양쪽에 중복으로 올라오던 문제 수정(같은 날짜·제목이면 하나만 표시)',
    ],
  },
  {
    date: '2026-12-15',
    items: [
      '진단 도구 Nmap 등 "목적별 권장 명령"에 상단 대상/포트 입력값이 자동 반영되도록 개선 -- 값을 비워두면 기존처럼 <TARGET> 등 자리표시자 그대로 표시',
      '새로운 업데이트 팝업에 하단 닫기 버튼 추가, 팝업 바깥(어두워진 영역) 클릭 시에도 닫히도록 개선, 좁은 화면에서 팝업 너비가 화면에 맞게 표시되도록 수정',
      '우측 상단 이름/권한 영역을 눌러 들어가는 마이페이지 추가 -- 본인 이름 변경, 비밀번호 변경 가능(좁은 화면에서도 사람 아이콘으로 진입 가능)',
      '진단 기록판(노트북) 미리보기에서 엔터 한 번으로도 줄바꿈되고, 빈 줄을 여러 번 눌러도 전부 반영되도록 수정',
      '진단 기록판에 "MD로 저장"(이미지 있으면 zip으로, md 안엔 base64로 임베드해 바로 보이고 images 폴더엔 원본도 같이 포함), "PDF로 저장"(파일명이 기록 제목으로 저장됨) 버튼 추가',
    ],
  },
  {
    date: '2026-12-10',
    items: [
      '진단 도구 Nmap 페이지 개편: 대상(IP/도메인) 입력을 화면 상단으로 옮기고 포트 전용 입력칸을 추가(쉼표로 여러 개 지정 가능), 옵션을 오픈포트 점검/인증서 점검/인프라 점검/공통 옵션 섹션으로 나누고 2~3열 그리드로 배치해 스크롤 없이 한 번에 확인 가능',
      '진단 도구 대상 입력에서 호스트/IP를 받는 명령(nmap, netcat, hydra, enum4linux, crackmapexec, ssh, ping, nslookup)은 http://·https:// 를 붙여 넣어도 자동으로 제거 -- URL을 그대로 받는 nuclei/curl/wget은 영향 없음',
      '대상 자동 정제가 스킴 제거만 하고 끝 슬래시·경로는 남기던 문제 수정(예: 호스트 끝에 "/"가 붙어 있으면 nmap 스캔이 실패하던 case) -- 스킴 제거 뒤 첫 "/" 이후는 전부 제거',
    ],
  },
  {
    date: '2026-12-09',
    items: [
      'CVE 조회에서 반복해서 닫은 후보가 같은 검색어의 다음 조회에서 상단에 뜨지 않도록 개선',
      '"기술스택 CVE 일괄 조회"·"로컬 CVE DB 조회"에 Wappalyzer 팝업 복사-붙여넣기 지원 추가 -- 이름/버전 줄이 분리돼 있어도 자동 인식, 이미지 Ctrl+V 붙여넣기로도 OCR 실행 가능',
      '로컬 CVE DB 조회에서 미러에 데이터가 있는 경우 취약점 설명·CVSS 심각도와 알려진 외부 참고 출처 표시',
      '로컬 CVE DB 조회가 wildcard 항목의 실제 버전 범위를 판정하고 포함 근거를 표시',
      '로컬 CVE 조회가 NVD CPE 사전에 항목이 없는 Vue.js 등 npm 프런트엔드 라이브러리도 OSV 패키지 취약점 데이터로 조회',
      '로컬 CVE 조회가 후보 0건일 때, Wappalyzer 분류 기준 SaaS/추적 스크립트로 확인되면 "조회 실패"가 아니라 "설치형 소프트웨어가 아니라 CVE 대상이 아닐 수 있음" 안내 표시',
      '로컬 CVE 조회에서 NVD가 REJECTED 처리한 CVE를 결과에서 제외, NVD/CPE와 OSV/npm 양쪽에 같은 CVE가 잡히면 한 번만 표시, SaaS 분류 제품이 다른 소프트웨어와 이름이 겹쳐 결과가 나오는 경우 오탐 가능성 안내 추가',
      '로컬 CVE 조회에서 같은 제품을 NVD/CPE와 OSV/npm 양쪽이 각각 추적할 때 결과를 하나로 통합 표시(CVE/GHSA 건수·출처 구분 포함), 두 출처의 영향 버전 판단이 엇갈리면 "검토 필요"로 표시, CPE 사전에 WordPress 플러그인으로만 등록된 제품명은 동명 오탐 가능성 안내',
      '로컬 CVE 조회에서 NVD가 "실행 환경/의존성" 조건으로만 표시한 CPE(해당 소프트웨어 자체의 취약점이 아님)를 결과에서 제외(Apache, OpenSSL 등 다중 모듈 소프트웨어의 과다 집계 개선), 한 번에 조회 가능한 항목 수를 25개에서 60개로 확대하고 초과 시 안내 표시',
      '로컬 CVE 미러 재적재 로직 개선: GitHub가 "철회됨(withdrawn)"으로 표시한 중복 Advisory를 제외, OSV 전용 취약점(CVE 미할당 GHSA 등)에도 설명·심각도 표시',
    ],
  },
  {
    date: '2026-12-08',
    items: [
      '진단 도구에 로컬 CVE DB 조회 추가 — 제품명·버전별 CPE 기준과 버전 특정 가능 여부를 확인',
      '진단 도구에 "기술스택 CVE 일괄 조회" 추가 -- Wappalyzer 등에서 확인한 기술스택명+버전을 줄바꿈으로 입력하거나 스크린샷을 올려 OCR로 텍스트를 뽑아낸 뒤, 변환을 누르면 항목별로 CVE 목록을 표로 보여줌',
    ],
  },
  {
    date: '2026-12-07',
    items: [
      '진단 도구에 "이미지 ↔ 코드 변환기" 추가 -- 이미지를 Base64/Hex/Ascii85/URL 인코딩, C/Python/JS 바이트 배열, XBM/XPM으로 변환하거나 반대로 복원. 파일 업로드 취약점 검증용 마커 이미지 생성 기능 포함',
    ],
  },
  {
    date: '2026-12-06',
    items: [
      '랜딩 페이지 날씨 위에 로그인 상태에서만 보이는 다가오는 CTF·최근 사건사고 요약 리스트 추가',
      '로그인 시 새 업데이트 안내 팝업이 화면 아래쪽에 깨진 것처럼 뜨던 위치 문제 수정',
    ],
  },
  {
    date: '2026-12-03',
    items: [
      'iframe 삽입 확인 도구를 대상 페이지가 가려지지 않고 보이도록 수정하고, 표시 결과와 취약점 영향 판정을 구분',
    ],
  },
  {
    date: '2026-12-02',
    items: [
      '진단 도구 목록에 웹훅 캐처 바로가기 추가',
      '로그인 시 확인하지 않은 업데이트가 있으면 안내 팝업으로 모아서 보여주는 기능 추가',
    ],
  },
  {
    date: '2026-11-30',
    items: [
      '웹 보안 헤더 점검 도구에 선택한 헤더 누락 여부를 찾는 Burp Bambda 필터 생성 기능 추가',
      '브라우저 확대 시 스마트 디코더·디코더 트리·해시·JWT 도구 입력 영역이 눌려 사용하기 어려워지는 문제 수정',
    ],
  },
  {
    date: '2026-11-29',
    items: [
      '프롬프트 인젝션 테스트 도구 신규 추가 (Jailbreak, 시스템 프롬프트 추출, 간접 인젝션 등 5개 카테고리)',
      'LFI, SSTI/XXE/역직렬화, HTTP 스머글링, OS 커맨드 인젝션 페이로드 종류 확충',
      '클릭재킹 PoC를 실제 오버레이/드래그/더블클릭 템플릿으로 재구성, OAuth redirect_uri·CORS·파일 업로드 점검 항목 추가',
      'JWT 위조 도구에 jku/x5u, embedded jwk 공격 시나리오 추가, SAML 분석기에 서명 제거·XML 주석 변형 추가',
      'Nuclei/Burp/sqlmap/ffuf/hashcat/curl/PowerShell 등 치트시트 커맨드 옵션 다수 보강, 기술스택 지문 항목 확대',
    ],
  },
  {
    date: '2026-11-28',
    items: [
      '진단 도구에 GraphQL 쿼리 생성기, SAML 디코더/XSW 테스트, WSDL→SOAP 생성기, HTTP/2·HTTP/3 지원 여부 점검 추가',
      '취약 JavaScript 라이브러리 탐지 도구 추가 (내장 DB 최종 업데이트 2026-11-28 기준, 참고용)',
      '스마트 디코더에 Base32/58, Ascii85, Quoted-Printable, UTF-7/16, Punycode, ROT47, 8진·10진 escape, Base36, 단일 바이트 XOR 자동 추정 등 인코딩 종류 대폭 확충',
      '1920×1080 기준 페이지 여백이 과도하게 커지는 문제 수정 (주문/웹훅/피드백/토론/아카이브/오마카세 등)',
    ],
  },
  {
    date: '2026-11-23',
    items: [
      '진단 도구에 CDN 캐시 비교, 응답 헤더 기술 단서, 배포 산출물 경로, DNS 위임·DNSSEC 점검, Metasploit 사전조건 검토 추가',
    ],
  },
  {
    date: '2026-11-19',
    items: [
      '진단 페이지에 네트워크 진단 도구 추가: DNS, TCP 포트 연결, 직접/프록시 HTTP 접속을 한 번에 점검하고 원인 추정 결과까지 표시 (로그인 계정 전체 이용 가능)',
    ],
  },
  {
    date: '2026-11-17',
    items: [
      '보안 뉴스 노트의 중복 출처 표시 버그 수정, 새로 수집된 내용이 없으면 재노출되지 않도록 개선',
    ],
  },
  {
    date: '2026-11-15',
    items: [
      'XSS 치트시트에 PortSwigger·PayloadsAllTheThings 기반 페이로드 150개 이상 추가',
    ],
  },
  {
    date: '2026-11-01',
    items: [
      '대상 사이트 콘솔에서 실행하는 XSS Scout 콘솔 스캐너 전용 페이지와 결과 뷰어 추가',
      'XSS 콘솔 스캐너를 스크립트 1개 실행 후 콘솔 전체 복사·붙여넣기만으로 결과 확인하도록 단순화',
    ],
  },
  {
    date: '2026-10-28',
    items: [
      '에러 페이지 핑거프린트 도구에 리눅스/윈도우 curl 명령 전환 체크박스 추가',
    ],
  },
  {
    date: '2026-10-25',
    items: [
      '정보 소스가 7회 연속 콘텐츠 없이 실패하면 자동 비활성화하도록 개선',
      'HAR 분석에서 콘솔로 바로 넘겨 암호 진단 명령을 실행하는 타일 추가',
      '노트북·경로 트리 화면 UI 개선',
    ],
  },
  {
    date: '2026-10-24',
    items: [
      '클라우드 모의해킹, 랜섬웨어 위협 인텔 학습 자료 추가',
    ],
  },
  {
    date: '2026-10-22',
    items: [
      '기본 에러 페이지 탐지 도구 커버리지 보강',
      '진단 도구 9종 레이아웃·UX 재설계(중복 헤더 제거, 결과 영역 확장)',
      '진단 도구에 기본 에러 페이지 탐지, 오류 유발 요청 빌더 추가',
      '에러 페이지 탐지 도구 미리보기 패널 스크롤 고정',
      'Burp Comparer와 경로 트리 분석 도구 3종 라이트 애플 스타일로 리스킨',
      '사이트 전체 애플 스타일 리스킨 및 선별적 모션 적용',
    ],
  },
  {
    date: '2026-10-21',
    items: [
      '공개 게임·도구 모음 페이지와 실시간 서버 통합',
      '오마카세 문서에 구조화 데이터 보강 및 보안 헤더 강화',
      'GAME 대시보드 타일 그리드가 한 줄로 찌그러지는 레이아웃 버그 수정',
      '넓은 화면에서 진단 도구 페이지가 가로/세로 꽉 차게 표시되도록 수정',
    ],
  },
  {
    date: '2026-10-18',
    items: [
      '진단 페이지 카테고리 재구성: 클라우드를 클라우드 설정/CDN·프록시/기술스택/Git·시크릿/DNS·서브도메인 5개로 분리',
      '카테고리마다 전용 아이콘·색상 적용해 한눈에 구분되도록 개선, 작은 글씨 가독성 개선',
      '웹쉘 레퍼런스에 업로드 필터 우회용 위장 포맷(HTML/PDF/DOCX/TXT/MD/JPG/JPEG/MKV/MP4) 추가',
      '역쉘, Git·시크릿 노출 점검, 클라우드 스토리지 버킷 권한 점검, OS Command Injection, DNS 테이크오버 점검 도구 추가',
      '펜테스트 도구 카테고리를 네트워크 정찰/웹 공격·퍼징/인증·크리덴셜 공격/내부망(AD·SMB)/익스플로잇 프레임워크 5개로 분리',
      '표준 도구(TOOL)·OS 명령어(OS) 섹션 구분 라벨 추가, Burp Comparer를 상단 분석 도구로 재배치',
      '오마카세 131개 문서를 검색엔진이 읽을 수 있는 정적 페이지(/omakase/문서별 URL)로 전환, sitemap.xml·robots.txt·검색엔진 소유권 인증 추가',
    ],
  },
  {
    date: '2026-10-21',
    items: [
      '진단 기록판 사이드바에 상태별 필터·건수와 항목별 상태 표시 추가',
      '넓은 화면에서 진단 도구가 가로·세로 공간을 채우도록 표시 개선',
      '오마카세 문서에 구조화 데이터·수정일·앞뒤 글 이동 추가, 사이트 보안 헤더 보강',
      '게임 7종과 무료 도구 5종을 모은 공개 페이지 추가, 게임 타일 배치 오류 수정',
      '오목 온라인 대국·타자 레이스와 스네이크·지뢰찾기·반응속도 순위표 추가',
    ],
  },
  {
    date: '2026-10-20',
    items: [
      '사용자별 진단 기록판 추가: 기록 작성·수정·삭제, 이미지 첨부와 상태 관리 지원',
      '진단 기록판 이미지 보관 및 업로드 형식 제한 개선, 저장 실패 시 이동 방지',
      '진단 기록판에서 저장하지 못한 초안을 다시 열었을 때 복구하도록 개선',
      'JavaScript 파서에서 aes-256-cbc 등 암호 알고리즘·모드 문자열 전체를 탐지하도록 개선',
    ],
  },
  {
    date: '2026-10-19',
    items: [
      'JavaScript 파서에 보안 키워드 탐지와 코드 문법·탐지 결과 강조 표시 추가',
      '폐쇄망에서 사용하는 해시 분석 도구 추가: 사전·브루트포스 대조와 일괄 처리 지원',
      'HAR 엔드포인트·JavaScript 경로 트리·공통 경로 체크리스트를 각각 독립 도구로 분리',
      '공통 경로 체크리스트에 카테고리별 일괄 선택과 Intruder용 목록 생성 추가, 경로 트리에 제외 키워드 필터 추가',
    ],
  },
  {
    date: '2026-10-17',
    items: [
      '개선함 페이지 추가 및 권한별 열람 범위 적용',
    ],
  },
  {
    date: '2026-10-16',
    items: [
      '진단 페이지에 HTTP 스머글링, CORS, 파일 업로드, JWT, OAuth·SSO, 웹쉘 점검 도구 추가',
      '진단 페이지에 JavaScript 파서, SSTI·XXE·역직렬화, LFI, Nuclei, CDN 우회, 클라우드 노출 점검 도구 추가',
      'OAuth 리다이렉트, JWT 검증, 클라우드 점검 및 JavaScript 파서 오류 수정',
      '웹쉘 레퍼런스에 Security_Test 다운로드와 실행 안내 추가',
    ],
  },
  {
    date: '2026-10-09',
    items: [
      '정찰 도구의 기본 파일 탐색 예산 배분 수정 및 수동 탐지 기능 보강',
    ],
  },
  {
    date: '2026-10-08',
    items: [
      '복합 인코딩을 단계별로 확인하는 트리형 디코더 추가',
      '여러 해시를 한 번에 처리하는 기능 추가',
      'Burp Comparer의 JSON·XML 자동 포맷 및 비교 오류 수정',
    ],
  },
  {
    date: '2026-10-07',
    items: [
      '정찰 도구의 요청 진행 상황 표시와 여러 세션 쿠키 지원 추가',
    ],
  },
  {
    date: '2026-10-06',
    items: [
      '진단 도구를 독립 페이지로 분리하고 Burp Comparer 추가',
      '경로 트리 분석기의 확대·축소와 화면 표시 개선',
    ],
  },
  {
    date: '2026-10-05',
    items: [
      'HAR 엔드포인트 트리와 JavaScript URL·API 경로 트리 추가',
      '정찰·백업 파일 탐색 기능을 통합 도구로 정리',
      '학습 자료에서 파일별 마지막 위치와 스크롤 위치 기억',
    ],
  },
  {
    date: '2026-10-03',
    items: [
      'Obsidian 스타일의 마크다운 학습 자료 뷰어 추가',
      '웹 취약점 진단 체크리스트와 KISA 주요정보통신기반시설 주제 추가',
      '로컬 LLM 대화 모달을 실제 대화 모드와 스트리밍 응답에 맞게 개선',
    ],
  },
  {
    date: '2026-10-01',
    items: [
      '정찰 스캐너의 XSS·경로 탐색 기능과 입력 자료 확장',
      '취약점 판정에 실제 관측 근거를 우선하도록 진단 결과 표현 개선',
      'JWT 분석기에 JWE 구조 분석 지원 추가',
    ],
  },
  {
    date: '2026-09-30',
    items: [
      'Next.js 기술 식별과 여러 워드리스트 결합 기능 추가',
      '진단 스크립트와 워드리스트를 오프라인 번들로 제공',
    ],
  },
  {
    date: '2026-09-28',
    items: [
      'XSS Scout와 Client Route Scout를 진단 도구에 추가',
      '웹훅 수신 테스트 도구와 Clickjacking PoC 작성 도구 추가',
      'Nmap TLS 암호군 점검 시작 안내와 Burp Suite 치트시트 보강',
    ],
  },
  {
    date: '2026-09-26',
    items: [
      '정찰·취약점 스캐너 모음과 경로·백업 파일 탐색 모듈 추가',
      '프롬프트 인젝션 진단에 단계형 가이드 추가',
      '랜딩 화면의 3D 배경과 대시보드 시각 요소 개선',
    ],
  },
  {
    date: '2026-09-23',
    items: [
      '프롬프트 인젝션 테스트에 표현별 시나리오 비교 기능 추가',
      '점심 룰렛을 실제 추첨·시각화 방식으로 개선',
      '대화·노트 화면의 사용성과 보관 자료 오류 안내 개선',
    ],
  },
  {
    date: '2026-09-22',
    items: [
      '점심 룰렛 후보 등록과 추첨 화면 추가',
    ],
  },
  {
    date: '2026-09-12',
    items: [
      '증거 중심 진단 작업대와 도구 명령어 안내 페이지 추가',
    ],
  },
  {
    date: '2026-09-11',
    items: [
      '자동 판별과 재인코딩을 지원하는 스마트 디코더 추가',
    ],
  },
  {
    date: '2026-09-10',
    items: [
      'XSS·SQLi·SSRF·CSRF 요청 작성을 돕는 페이로드 빌더 확장',
      '대시보드와 노트 화면의 구역 크기 조절 기능 추가',
      '3D 배경과 실시간 날씨를 포함한 랜딩 화면 개편',
    ],
  },
  {
    date: '2026-09-03',
    items: [
      '로컬 LLM 연결과 대화 모달의 연결 오류 복구 개선',
    ],
  },
  {
    date: '2026-09-02',
    items: [
      '로컬 LLM 대화에 모델명 표시와 마크다운 응답 렌더링 추가',
      '대시보드에서 사용자별 로컬 LLM 세션을 구분하도록 개선',
    ],
  },
  {
    date: '2026-08-30',
    items: [
      '보안 뉴스 수집 결과를 날짜별 자료로 정리하도록 개선',
    ],
  },
  {
    date: '2026-08-27',
    items: [
      'Orchestration Lab 초기 버전 공개: 대시보드, 보안 진단 도구, 자료 보관 화면 제공',
    ],
  },
]

export function DashboardUpdates() {
  const [generatedUpdates, setGeneratedUpdates] = useState<UpdateGroup[]>([])

  useEffect(() => {
    let active = true
    fetch('/product-updates.generated.json', { cache: 'no-store' })
      .then(response => response.ok ? response.json() as Promise<{ groups?: UpdateGroup[] }> : null)
      .then(data => { if (active && Array.isArray(data?.groups)) setGeneratedUpdates(data.groups) })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  const merged = new Map<string, string[]>()
  for (const group of [...generatedUpdates, ...updates]) {
    const items = merged.get(group.date) ?? []
    for (const item of group.items) if (!items.includes(item)) items.push(item)
    merged.set(group.date, items)
  }
  const orderedUpdates = [...merged.entries()]
    .map(([date, items]) => ({ date, items }))
    .sort((a, b) => b.date.localeCompare(a.date))

  return <section id="dash-updates" className="dashboard-updates" aria-labelledby="dashboard-updates-title">
    <header className="dashboard-updates-header">
      <div>
        <span className="dashboard-updates-eyebrow">PRODUCT UPDATES</span>
        <h2 id="dashboard-updates-title">업데이트 기록</h2>
      </div>
      <span className="dashboard-updates-caption">최신 변경 사항</span>
    </header>
    <div className="dashboard-updates-list">
      {orderedUpdates.map(group => <section className="dashboard-update-group" key={group.date}>
        <h3><time dateTime={group.date}>{group.date.replaceAll('-', '.')}</time></h3>
        <ul>
          {group.items.map(item => <li key={item}>{item}</li>)}
        </ul>
      </section>)}
    </div>
  </section>
}
