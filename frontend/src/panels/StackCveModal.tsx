import { useState, type ClipboardEvent } from 'react'
import { Bug, X } from 'lucide-react'
import { PanelShell } from '../components/shared'
import { useModalA11y } from '../hooks/useModalA11y'
import { Note } from '../payloads/shared'
import { parseTechStackText } from '../parseTechStack'

type StackResult = {
  product: string
  version: string
  vulnerabilities: { cveId: string; title: string; description: string }[]
  error: string | null
}

export function StackCveModal({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const modalRef = useModalA11y(!embedded, onClose ?? (() => {}))
  const [text, setText] = useState('')
  const [results, setResults] = useState<StackResult[] | null>(null)
  const [skippedLines, setSkippedLines] = useState<string[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrError, setOcrError] = useState('')

  const runOcr = async (file?: File) => {
    if (!file) return
    setOcrBusy(true); setOcrError('')
    try {
      const { createWorker } = await import('tesseract.js')
      const worker = await createWorker('kor+eng')
      const { data } = await worker.recognize(file)
      await worker.terminate()
      setText(current => (current.trim() ? current + '\n' : '') + data.text.trim())
    } catch {
      setOcrError('OCR 처리에 실패했습니다. 이미지를 확인하거나 직접 입력해 주세요.')
    } finally { setOcrBusy(false) }
  }

  const pasteImage = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const item = Array.from(event.clipboardData.items).find(i => i.type.startsWith('image/'))
    if (!item) return
    const file = item.getAsFile()
    if (!file) return
    event.preventDefault()
    void runOcr(file)
  }

  const convert = async () => {
    const parsed = parseTechStackText(text)
    const items = parsed.filter(p => p.version)
    const noVersion = parsed.filter(p => !p.version).map(p => p.product)
    setSkippedLines(noVersion)
    if (!items.length) { setResults(null); setError('유효한 "이름 버전" 항목이 없습니다.'); return }
    setLoading(true); setError(''); setResults(null)
    try {
      const response = await fetch('/api/diag/stack-cve', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.map(i => ({ product: i.product, version: i.version })) }),
      })
      if (!response.ok) throw new Error('조회에 실패했습니다.')
      setResults(await response.json() as StackResult[])
    } catch (reason) { setError(reason instanceof Error ? reason.message : '조회에 실패했습니다.') }
    finally { setLoading(false) }
  }

  return <PanelShell embedded={embedded} className="file-explorer tool-modal diag-modal" modalRef={modalRef}>
    <div className="sheet-header"><div><p className="eyebrow">진단 · 취약점</p><h2><Bug size={18} style={{ verticalAlign: '-3px', marginRight: 6 }}/>기술스택 CVE 일괄 조회</h2></div>{onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}</div>
    <div className="explorer-preview tool-modal-body"><div className="explorer-preview-body cheatsheet-options-body">
      <Note>Wappalyzer 등에서 본 기술스택명+버전을 줄바꿈으로 입력(예: nginx 1.18.0)하거나, Wappalyzer 팝업을 그대로 복사해 붙여넣거나(이름/버전 줄이 분리돼 있어도 인식), 스크린샷을 파일로 올리거나 이미지를 바로 붙여넣으면(Ctrl+V) OCR로 텍스트를 뽑아 아래에 채웁니다 — 결과는 직접 수정 가능합니다. 각 항목을 Vulners 취약점 DB로 조회해 CVE 표를 보여줍니다(최대 25줄, 로컬 DB 없이 실시간 조회).</Note>
      <input type="file" accept="image/*" onChange={event => void runOcr(event.target.files?.[0])} disabled={ocrBusy}/>
      {ocrBusy && <p className="diag-result-empty">이미지에서 텍스트를 인식하고 있습니다…</p>}
      {ocrError && <p role="alert" className="network-diagnostics-error">{ocrError}</p>}
      <textarea className="payload-builder-textarea" rows={8} value={text} onChange={event => setText(event.target.value)} onPaste={pasteImage}
        placeholder={'nginx 1.18.0\napache tomcat 9.0.1\njquery 3.3.1'}/>
      <button className="btn btn-primary" onClick={() => void convert()} disabled={loading || !text.trim()}>{loading ? '조회 중…' : '변환'}</button>
      {error && <p role="alert" className="network-diagnostics-error">{error}</p>}
      {skippedLines.length > 0 && <p className="network-diagnostics-result-label">버전 미확인({skippedLines.length}개, 직접 입력 후 다시 변환해 주세요): {skippedLines.join(', ')}</p>}
      {results && <div className="stack-cve-results" aria-live="polite">
        {results.map((result, index) => <section className="stack-cve-item" key={`${result.product}-${result.version}-${index}`}>
          <h3>{result.product} {result.version} <span className="network-diagnostics-result-label">/ CVE {result.vulnerabilities.length}건</span></h3>
          {result.error && <p role="status" className="network-diagnostics-error">{result.error}</p>}
          {!result.error && result.vulnerabilities.length === 0 && <p className="diag-result-empty">확인된 CVE가 없습니다.</p>}
          {!result.error && result.vulnerabilities.length > 0 && <table className="stack-cve-table">
            <thead><tr><th>CVE</th><th>취약점명</th><th>취약점 설명</th></tr></thead>
            <tbody>{result.vulnerabilities.map(v => <tr key={v.cveId}>
              <td><a href={`https://nvd.nist.gov/vuln/detail/${v.cveId}`} target="_blank" rel="noreferrer">{v.cveId}</a></td>
              <td>{v.title}</td>
              <td>{v.description}</td>
            </tr>)}</tbody>
          </table>}
        </section>)}
      </div>}
    </div></div>
  </PanelShell>
}
