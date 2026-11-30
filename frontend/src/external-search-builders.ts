export type ExternalSearchField = {
  id: string
  label: string
  placeholder: string
  help: string
  type?: 'text' | 'number' | 'checkbox'
}

export type ExternalSearchProvider = {
  id: string
  name: string
  description: string
  url: string
  searchUrl?: (query: string) => string
  fields: ExternalSearchField[]
  build: (values: Record<string, string>) => string
  outputLabel?: string
  caution: string
}

const cleanHost = (value: string) => value.trim().replace(/^https?:\/\//i, '').split(/[/?#]/, 1)[0].replace(/\.$/, '')
const quote = (value: string) => `"${value.trim().replaceAll('"', '\\"')}"`
const add = (parts: string[], label: string, value: string, quoted = false) => {
  const clean = value.trim()
  if (clean) parts.push(`${label}:${quoted ? quote(clean) : clean}`)
}

export const EXTERNAL_SEARCH_PROVIDERS: ExternalSearchProvider[] = [
  {
    id: 'google-dorks', name: 'Google Dorks', description: '검색엔진에 색인된 페이지와 파일을 조건별로 찾습니다.', url: 'https://www.google.com/',
    searchUrl: query => `https://www.google.com/search?q=${encodeURIComponent(query)}`,
    fields: [
      { id: 'domain', label: '대상 도메인', placeholder: 'example.com', help: '입력하면 site: 조건으로 범위를 제한합니다.' },
      { id: 'keywords', label: '포함할 단어', placeholder: '관리자 페이지', help: '일반 검색어입니다.' },
      { id: 'exact', label: '정확히 일치할 문구', placeholder: 'confidential report', help: '따옴표로 감싸 정확한 문구 검색을 요청합니다.' },
      { id: 'fileType', label: '파일 형식', placeholder: 'pdf', help: '확장자 또는 문서 형식입니다.' },
      { id: 'inUrl', label: 'URL에 포함할 단어', placeholder: 'login', help: 'inurl: 조건으로 URL 문자열을 제한합니다.' },
      { id: 'inTitle', label: '페이지 제목에 포함할 단어', placeholder: '관리자', help: 'intitle: 조건으로 페이지 제목을 제한합니다.' },
      { id: 'exclude', label: '제외할 단어', placeholder: '채용', help: '검색 결과에서 제외할 단어입니다.' },
    ],
    build: v => {
      const q: string[] = []
      const domain = cleanHost(v.domain ?? '')
      if (domain) q.push(`site:${domain}`)
      if (v.keywords?.trim()) q.push(v.keywords.trim())
      if (v.exact?.trim()) q.push(quote(v.exact))
      if (v.fileType?.trim()) q.push(`filetype:${v.fileType.trim().replace(/^\./, '')}`)
      if (v.inUrl?.trim()) q.push(`inurl:${v.inUrl.trim()}`)
      if (v.inTitle?.trim()) q.push(`intitle:${v.inTitle.trim()}`)
      if (v.exclude?.trim()) q.push(`-${v.exclude.trim()}`)
      return q.join(' ')
    },
    caution: '검색 결과는 Google 색인에 의존하며 누락·오래된 페이지가 있을 수 있습니다. 허가된 도메인만 site: 범위에 입력하세요.',
  },
  {
    id: 'shodan', name: 'Shodan', description: '인터넷에 노출된 호스트와 서비스 배너를 필터링합니다.', url: 'https://www.shodan.io/',
    searchUrl: query => `https://www.shodan.io/search?query=${encodeURIComponent(query)}`,
    fields: [
      { id: 'terms', label: '배너 검색어', placeholder: 'nginx', help: '서비스 배너에서 찾을 문자열입니다.' },
      { id: 'hostname', label: '호스트명', placeholder: 'example.com', help: 'hostname: 필터입니다.' },
      { id: 'net', label: 'IP 또는 CIDR', placeholder: '203.0.113.0/24', help: 'net: 필터입니다. 본인에게 허가된 주소 범위만 입력하세요.' },
      { id: 'port', label: '포트', placeholder: '443', help: 'port: 필터입니다.', type: 'number' },
      { id: 'product', label: '서비스 제품명', placeholder: 'Apache httpd', help: 'product: 필터입니다.' },
      { id: 'org', label: '조직명', placeholder: 'Example Inc', help: 'org: 필터입니다.' },
      { id: 'country', label: '국가 코드', placeholder: 'KR', help: 'country: 필터입니다.' },
    ],
    build: v => {
      const q: string[] = []
      if (v.terms?.trim()) q.push(v.terms.trim())
      add(q, 'hostname', cleanHost(v.hostname ?? ''))
      add(q, 'net', v.net ?? '')
      add(q, 'port', v.port ?? '')
      add(q, 'product', v.product ?? '', true)
      add(q, 'org', v.org ?? '', true)
      add(q, 'country', v.country ?? '')
      return q.join(' ')
    },
    caution: 'Shodan은 수집 시점의 공개 서비스 배너를 보여주는 검색 인덱스입니다. 현재 상태나 취약 여부는 대상에서 별도로 검증해야 하며 일부 검색은 계정 크레딧이 필요합니다.',
  },
  {
    id: 'publicwww', name: 'PublicWWW', description: '웹 페이지의 HTML·JavaScript·CSS 소스 조각을 검색합니다.', url: 'https://publicwww.com/',
    fields: [
      { id: 'snippet', label: '찾을 소스 문자열', placeholder: '"Google Analytics" 또는 특정 스크립트 경로', help: '소스에 포함된 문자열·코드 조각을 입력합니다.' },
    ],
    build: v => v.snippet?.trim() ?? '',
    caution: 'PublicWWW 검색은 색인된 페이지 소스에 한정됩니다. 이 빌더는 검색할 소스 문자열을 만들며 서비스의 유료 기능이나 색인 범위를 우회하지 않습니다.',
  },
  {
    id: 'onyphe', name: 'ONYPHE', description: '도메인·IP·프로토콜·제품 조건으로 공개 자산 데이터를 검색합니다.', url: 'https://search.onyphe.io/',
    fields: [
      { id: 'domain', label: '도메인', placeholder: 'example.com', help: 'domain: 조건입니다.' },
      { id: 'ip', label: 'IP 또는 CIDR', placeholder: '203.0.113.10', help: 'ip: 조건입니다.' },
      { id: 'protocol', label: '프로토콜', placeholder: 'ssh', help: 'protocol: 조건입니다.' },
      { id: 'product', label: '제품명', placeholder: 'nginx', help: 'product: 조건입니다.' },
      { id: 'organization', label: '조직명', placeholder: 'Example Inc', help: 'organization: 조건입니다.' },
    ],
    build: v => {
      const q: string[] = []
      add(q, 'domain', cleanHost(v.domain ?? ''))
      add(q, 'ip', v.ip ?? '')
      add(q, 'protocol', v.protocol ?? '')
      add(q, 'product', v.product ?? '', true)
      add(q, 'organization', v.organization ?? '', true)
      return q.join(' ')
    },
    caution: '쿼리는 ONYPHE Query Language 형식이며 계정·구독에 따라 데이터 범위와 기능이 다릅니다. 검색 인덱스의 결과는 직접 진단 결과가 아닙니다.',
  },
  {
    id: 'fullhunt', name: 'FullHunt', description: '도메인 또는 호스트에 대한 외부 공격표면 상세를 API 형식으로 구성합니다.', url: 'https://fullhunt.io/',
    fields: [{ id: 'domain', label: '도메인 또는 호스트', placeholder: 'example.com', help: '도메인 상세 조회 API 경로를 구성합니다.' }],
    build: v => {
      const domain = cleanHost(v.domain ?? '')
      return domain ? `GET https://fullhunt.io/api/v1/domain/${encodeURIComponent(domain)}/details\nX-API-KEY: <로컬에서_직접_설정>` : ''
    }, outputLabel: 'API 요청 템플릿',
    caution: '이 결과는 FullHunt API 요청 템플릿입니다. API 키가 필요하며 Codex 사이트나 브라우저에 키를 입력하지 마세요. 공식 문서는 키를 브라우저 코드에 노출하지 말고 서버에 보관하라고 안내합니다.',
  },
  {
    id: 'vulners', name: 'Vulners', description: '제품·취약점 키워드를 Lucene 검색식으로 조합합니다.', url: 'https://vulners.com/',
    searchUrl: query => `https://vulners.com/search?query=${encodeURIComponent(query)}`,
    fields: [
      { id: 'product', label: '제품·벤더', placeholder: 'Apache HTTP Server', help: '제품 또는 벤더 이름입니다.' },
      { id: 'keyword', label: '취약점·기술 키워드', placeholder: 'RCE, authentication bypass', help: '검색할 일반 키워드입니다.' },
      { id: 'cve', label: 'CVE ID(선택)', placeholder: 'CVE-2024-12345', help: '특정 CVE 식별자를 추가합니다.' },
    ],
    build: v => {
      const q: string[] = []
      if (v.product?.trim()) q.push(quote(v.product))
      if (v.keyword?.trim()) q.push(quote(v.keyword))
      if (v.cve?.trim()) q.push(v.cve.trim().toUpperCase())
      return q.join(' AND ')
    },
    caution: '여기서는 웹 검색용 쿼리만 만듭니다. Vulners API 검색은 API 키가 필요하므로 키 입력·전송 기능은 제공하지 않습니다.',
  },
  {
    id: 'crtsh', name: 'crt.sh 인증서 검색', description: 'Certificate Transparency 로그에서 도메인이 포함된 공개 인증서를 찾습니다.', url: 'https://crt.sh/',
    searchUrl: query => `https://crt.sh/?q=${encodeURIComponent(query)}`,
    fields: [
      { id: 'domain', label: '도메인', placeholder: 'example.com', help: '인증서 이름에 포함된 도메인을 찾습니다.' },
      { id: 'wildcard', label: '하위 도메인 패턴 포함', placeholder: '', help: '선택하면 %.example.com 패턴으로 검색합니다.', type: 'checkbox' },
    ],
    build: v => {
      const domain = cleanHost(v.domain ?? '')
      if (!domain) return ''
      return v.wildcard === 'true' ? `%.${domain}` : domain
    }, outputLabel: 'crt.sh 검색어',
    caution: '인증서에 이름이 기록된 이력이 있다는 뜻이지, 해당 호스트가 현재 운영 중이거나 접근 가능하다는 뜻은 아닙니다.',
  },
  {
    id: 'censys', name: 'Censys', description: 'CenQL로 인터넷 호스트의 DNS 이름·포트·제품 정보를 검색합니다.', url: 'https://search.censys.io/',
    fields: [
      { id: 'domain', label: 'DNS 이름', placeholder: 'example.com', help: 'DNS 이름이 일치하는 호스트를 검색합니다.' },
      { id: 'certificateName', label: '서비스 인증서 이름(선택)', placeholder: 'example.com', help: '서비스 인증서 이름 필드를 추가합니다.' },
      { id: 'port', label: '서비스 포트(선택)', placeholder: '443', help: '서비스 포트가 일치하는 호스트를 추가합니다.', type: 'number' },
      { id: 'product', label: '서비스 제품(선택)', placeholder: 'nginx', help: '서비스 소프트웨어 제품을 추가합니다.' },
    ],
    build: v => {
      const q: string[] = []
      const domain = cleanHost(v.domain ?? '')
      const cert = cleanHost(v.certificateName ?? '')
      if (domain) q.push(`host.dns.names = ${quote(domain)}`)
      if (cert) q.push(`host.services.cert.names = ${quote(cert)}`)
      if (v.port?.trim()) q.push(`host.services.port = ${v.port.trim()}`)
      if (v.product?.trim()) q.push(`host.services.software.product = ${quote(v.product)}`)
      return q.join(' AND ')
    },
    caution: 'CenQL 필드·결과 범위는 서비스 인덱스와 계정 등급에 따라 달라질 수 있습니다. 결과는 수집 시점의 후보 데이터이며 실제 운영 상태를 확정하지 않습니다.',
  },
]

export function findExternalSearchProvider(id: string) {
  return EXTERNAL_SEARCH_PROVIDERS.find(provider => provider.id === id)
}
