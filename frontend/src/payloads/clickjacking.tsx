import { useState } from 'react'
import { DISCLAIMER, Note, TextInput, Readout } from './shared'

export function normalizeFrameTarget(input: string): string | null {
  const value = input.trim()
  if (!value) return null

  const candidate = value.startsWith('//')
    ? `https:${value}`
    : /^[a-z][a-z\d+.-]*:/i.test(value)
      ? value
      : `https://${value}`

  try {
    const parsed = new URL(candidate)
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return null
    if (parsed.username || parsed.password) return null
    return parsed.href
  } catch {
    return null
  }
}

function escapeHtmlAttribute(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

export function buildFrameCheckHtml(target: string): string {
  const safeTarget = normalizeFrameTarget(target)
  if (!safeTarget) return ''
  return `<!doctype html><html lang="ko"><meta charset="utf-8"><title>iframe 삽입 확인</title><iframe src="${escapeHtmlAttribute(safeTarget)}" title="승인된 대상 페이지" style="display:block;width:100%;height:600px;border:0"></iframe></html>`
}

export function ClickjackingPoCBuilder() {
  const [url, setUrl] = useState('')
  const target = normalizeFrameTarget(url)
  const html = target ? buildFrameCheckHtml(target) : ''

  return <div className="payload-builder">
    <Note>{DISCLAIMER} 본인이 통제하거나 명시적으로 승인받은 대상에만 사용하세요.</Note>
    <p className="payload-builder-hint">대상 페이지를 가리지 않고 그대로 iframe에 표시합니다. 페이지가 보이면 해당 응답이 이 브라우저에서 프레임 삽입을 허용한다는 뜻입니다. 민감한 화면의 악용 가능성까지 확정하려면 실제 사용자 동작과 영향도 별도로 확인해야 합니다. 브라우저는 교차 출처 프레임의 차단 사유를 페이지 코드에 공개하지 않으므로, 표시되지 않으면 개발자 도구 Console/Network를 확인하세요.</p>
    <TextInput label="대상 URL" value={url} onChange={setUrl} placeholder="https://example.com/account" />
    {url.trim() && !target && <p className="payload-builder-hint" role="alert">http:// 또는 https:// 주소를 입력하세요. 사용자 이름·비밀번호가 URL에 포함된 주소는 허용하지 않습니다.</p>}
    <Readout title="iframe 삽입 확인 HTML" value={html} wrap="anywhere" />
    <div className="clickjacking-preview">
      <div className="clickjacking-preview-label">대상 iframe 미리보기</div>
      {target ? <iframe key={target} src={target} className="clickjacking-preview-frame" title="승인된 대상 iframe 미리보기" /> : <div className="clickjacking-preview-placeholder">대상 URL을 입력하면 미리보기에 그대로 표시됩니다.</div>}
    </div>
  </div>
}

export default ClickjackingPoCBuilder
