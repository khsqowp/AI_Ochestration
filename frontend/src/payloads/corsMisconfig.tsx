import { useState } from 'react'
import { DISCLAIMER, Note, Readout, TextInput } from './shared'
import { CORS_ORIGIN_CASES, shellQuote } from './reconCatalog'

export function CorsMisconfigBuilder() {
  const [url, setUrl] = useState('')
  const trimmed = url.trim()
  const base = trimmed || 'https://TARGET.example.com'

  const getDomain = (u: string) => {
    try {
      const parsed = new URL(u)
      return parsed.hostname
    } catch {
      return 'TARGET.example.com'
    }
  }
  const domain = getDomain(base)
  const corsPoc = `<!doctype html>
<meta charset="utf-8">
<title>승인된 CORS 진단</title>
<pre id="result">요청 중...</pre>
<script>
fetch(${JSON.stringify(base)}, { credentials: 'include' })
  .then(async response => {
    const body = await response.text();
    document.getElementById('result').textContent = 'HTTP ' + response.status + '\\n' + body;
  })
  .catch(error => { document.getElementById('result').textContent = '브라우저가 응답을 읽지 못함: ' + error; });
</script>`
  const preflight = `curl -sS -i -X OPTIONS --max-time 8 ${shellQuote(base)} -H ${shellQuote('Origin: https://audit.example')} -H ${shellQuote('Access-Control-Request-Method: POST')} -H ${shellQuote('Access-Control-Request-Headers: authorization,content-type,x-audit-probe')}`

  const tests = CORS_ORIGIN_CASES.map(test => {
    const origin = test.origin
      .replaceAll('TARGET.example.com', domain)
      .replaceAll('target.example.com', domain.toLowerCase())
      .replaceAll('target-example.com', domain.replace(/\./g, '-'))
    return {
      ...test,
      cmd: `curl -sS -I --max-time 8 ${origin ? `-H ${shellQuote(`Origin: ${origin}`)} ` : ''}${shellQuote(base)}`,
    }
  })

  return (
    <div className="payload-builder">
      <Note>{DISCLAIMER}</Note>
      <TextInput label="대상 URL" value={url} onChange={setUrl} placeholder="https://api.example.com" />
      
      <div className="payload-readout-group">
        <strong className="payload-group-title">CORS Origin 경계 테스트 (curl)</strong>
        {tests.map((t, i) => (
          <div key={i} style={{ marginBottom: '16px' }}>
            <Readout title={t.label} value={t.cmd} wrap="anywhere" />
            <Note>{t.note}</Note>
          </div>
        ))}
      </div>
      <div className="payload-readout-group">
        <strong className="payload-group-title">브라우저 credentialed fetch PoC</strong>
        <Note>HTML을 별도 파일로 저장해 승인된 테스트 대상에서만 여세요. 브라우저 세션 쿠키를 포함한 요청을 보내며, CORS가 허용되면 응답 본문을 표시합니다.</Note>
        <Readout title="HTML / JavaScript PoC" value={corsPoc} wrap="anywhere" />
      </div>
      <div className="payload-readout-group">
        <strong className="payload-group-title">OPTIONS 프리플라이트 전용</strong>
        <Readout title="커스텀 헤더 포함 preflight 요청" value={preflight} wrap="anywhere" />
        <Note>Allow-Origin, Allow-Credentials, Allow-Methods, Allow-Headers 응답을 확인하세요. curl은 브라우저 정책을 적용하지 않으므로 실제 교차 출처 읽기 가능 여부는 PoC로 별도 확인합니다.</Note>
      </div>
      <Note>각 응답에서 Access-Control-Allow-Origin, Access-Control-Allow-Credentials, Vary를 비교하세요. 와일드카드·반사 한 가지로 즉시 취약 판정하지 말고 인증 응답에 대한 브라우저 동작과 허용 Origin 정책을 함께 확인하세요. 이 명령은 응답 헤더만 요청합니다.</Note>
    </div>
  )
}

export default CorsMisconfigBuilder
