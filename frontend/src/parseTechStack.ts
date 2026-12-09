/** "nginx 1.18.0" 같은 한 줄짜리 입력과, Wappalyzer를 캡처/복사했을 때 나오는
 * "이름 줄 + 버전(또는 확신도) 줄이 분리된" 여러 줄 입력을 둘 다 제품/버전 쌍으로 뽑아낸다.
 * shortcut: Wappalyzer 카테고리 라벨은 흔한 것만 걸러낸다(전체 카탈로그 아님) — 못 걸러진
 * 카테고리 줄은 버전 없는 행으로 뜨니 사용자가 직접 지우면 된다.
 */
const VERSION_TOKEN = /^[0-9][0-9a-zA-Z._-]*$/
const EDITION_TOKEN = /^[A-Za-z]{1,6}\d+(\.\d+)*$/
const DOTTED_VERSION = /^[0-9]+(\.[0-9]+){1,}[a-zA-Z0-9.]*$/
const CONFIDENCE_TOKEN = /^\d{1,3}%/

const WAPPALYZER_CATEGORIES = new Set([
  '분석', 'JavaScript 프레임워크', '기타', 'JavaScript 그래픽', '태그 관리자', 'JavaScript 라이브러리',
  '웹 서버', '프로그래밍 언어', 'UI 프레임워크', '콘텐츠 관리 시스템', '결제 처리기', 'CDN', '폰트 스크립트',
  '보안', '위젯', '광고', '마케팅 자동화', '캐싱', '데이터베이스 관리자', '운영 체제', '역방향 프록시', '지도',
  '라이브 채팅', '쿠키 준수', '개발', '네트워크', '미디어 서버', '전자상거래', '블로그', '문서 관리 시스템',
  '모바일 프레임워크', '웹 프레임워크', 'SSL/TLS', '접근성', '피드 리더',
])

function stripLink(line: string): string {
  const m = line.trim().match(/^\[(.+?)\]\(.*\)$/)
  return (m ? m[1] : line).trim()
}

function isDetailLine(line: string): boolean {
  return DOTTED_VERSION.test(line) || EDITION_TOKEN.test(line) || CONFIDENCE_TOKEN.test(line)
}

export function parseTechStackText(text: string): { product: string; version: string }[] {
  const rows: { product: string; version: string }[] = []
  let pending: string | null = null
  const flush = (version: string) => { if (pending) { rows.push({ product: pending, version }); pending = null } }
  for (const raw of text.split(/\r?\n/)) {
    const line = stripLink(raw)
    if (!line || WAPPALYZER_CATEGORIES.has(line)) continue
    const lastSpace = line.lastIndexOf(' ')
    if (lastSpace > 0 && VERSION_TOKEN.test(line.slice(lastSpace + 1))) {
      flush('')
      rows.push({ product: line.slice(0, lastSpace).trim(), version: line.slice(lastSpace + 1).trim() })
      continue
    }
    if (pending && isDetailLine(line)) { flush(CONFIDENCE_TOKEN.test(line) ? '' : line); continue }
    flush('')
    pending = line
  }
  flush('')
  return rows
}
