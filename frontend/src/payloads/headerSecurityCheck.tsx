import { useState } from 'react'
import { Note, Readout } from './shared'

const HEADERS = [
  ['Content-Security-Policy', 'on', '존재 여부'],
  ['Strict-Transport-Security', 'on', '존재 여부'],
  ['X-Content-Type-Options', 'on', '값이 nosniff인지 검사'],
  ['X-Frame-Options', 'on', '존재 여부 (CSP에 frame-ancestors가 있으면 없어도 안전할 수 있음)'],
  ['Referrer-Policy', 'on', '존재 여부'],
  ['Permissions-Policy', '', '존재 여부'],
  ['Cross-Origin-Opener-Policy', '', '존재 여부'],
  ['Cross-Origin-Embedder-Policy', '', '존재 여부'],
  ['Cross-Origin-Resource-Policy', '', '존재 여부'],
  ['Cache-Control', '', '로그인/세션/개인정보 응답에만 의미 있음, 정적 리소스에는 오탐 가능'],
] as const

export function HeaderSecurityCheckBuilder() {
  const [host, setHost] = useState('')
  const [subdomains, setSubdomains] = useState(false)
  const [selected, setSelected] = useState<string[]>(HEADERS.filter(([, initial]) => initial).map(([name]) => name))
  const [cookies, setCookies] = useState(false)
  const targetHost = host.trim().toLowerCase()
  const checked = [...selected, ...(cookies ? ['Set-Cookie flags'] : [])]
  const code = targetHost && checked.length ? [
    'if (requestResponse.response() == null) return false;',
    'HttpRequest request = requestResponse.request();',
    'HttpResponse response = requestResponse.response();',
    'String host = request.httpService().host();',
    `String targetHost = ${JSON.stringify(targetHost)};`,
    `boolean hostMatches = ${subdomains ? 'host.toLowerCase().equals(targetHost) || host.toLowerCase().endsWith("." + targetHost)' : 'host.equalsIgnoreCase(targetHost)'};`,
    'if (!hostMatches) return false;',
    'java.util.List<String> missing = new java.util.ArrayList<>();',
    ...selected.flatMap(name => name === 'X-Content-Type-Options'
      ? ['String xcto = response.headerValue("X-Content-Type-Options");', 'if (xcto == null || !xcto.trim().equalsIgnoreCase("nosniff")) missing.add("X-Content-Type-Options");']
      : [`if (response.headerValue(${JSON.stringify(name)}) == null) missing.add(${JSON.stringify(name)});`]),
    ...(cookies ? [
      'for (HttpHeader header : response.headers()) {',
      '    if (header.name().equalsIgnoreCase("Set-Cookie")) {',
      '        String v = header.value().toLowerCase();',
      '        if (!v.contains("secure") || !v.contains("httponly") || !v.contains("samesite")) {',
      '            missing.add("Set-Cookie(" + header.value().split("=")[0] + ")");',
      '            break;',
      '        }',
      '    }',
      '}',
    ] : []),
    'return !missing.isEmpty();',
  ].join('\n') : ''

  return <div className="payload-builder">
    <Note>이 코드는 Burp Suite의 <strong>Proxy &gt; HTTP history 필터 &gt; Bambda</strong> 또는 <strong>Logger</strong> 필터 입력창에 붙여넣는 용도다. 이 사이트의 Burp History 뷰어(로컬 JS 필터)와는 다른, 진짜 Burp 안에서 쓰는 Java 기반 Bambda 코드다.</Note>
    <label className="payload-builder-label" htmlFor="header-check-host">HOST</label>
    <input id="header-check-host" className="payload-builder-input" value={host} onChange={e => setHost(e.target.value)} placeholder="예: example.com" />
    <label className="payload-builder-label"><input type="checkbox" checked={subdomains} onChange={e => setSubdomains(e.target.checked)} /> 하위 도메인 포함</label>
    <div className="payload-builder-label">점검할 헤더</div>
    {HEADERS.map(([name, , description]) => <label className="payload-builder-label" key={name}>
      <input type="checkbox" checked={selected.includes(name)} onChange={e => setSelected(current => e.target.checked ? [...current, name] : current.filter(item => item !== name))} /> {name} <small>{description}</small>
    </label>)}
    <label className="payload-builder-label"><input type="checkbox" checked={cookies} onChange={e => setCookies(e.target.checked)} /> 쿠키 플래그 점검 <small>Set-Cookie의 Secure / HttpOnly / SameSite</small></label>
    {!checked.length && <p className="payload-builder-hint">최소 1개 헤더를 선택하세요.</p>}
    {!targetHost && checked.length > 0 && <p className="payload-builder-hint">HOST를 입력하세요.</p>}
    {targetHost && checked.length > 0 && <>
      <p className="payload-builder-hint">검사 대상: {targetHost} ({subdomains ? '하위 도메인 포함' : '정확히 일치'}) · 점검 헤더: {checked.join(', ')}</p>
      <Readout title="Burp Bambda 코드" value={code} />
    </>}
  </div>
}

export default HeaderSecurityCheckBuilder
