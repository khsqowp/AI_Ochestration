import { useState, type ClipboardEvent } from 'react'
import { Bug, Plus, X } from 'lucide-react'
import { PanelShell } from '../components/shared'
import { useModalA11y } from '../hooks/useModalA11y'
import { Note } from '../payloads/shared'
import { parseTechStackText } from '../parseTechStack'

type Row = { product: string; version: string }
type Cve = { cveId: string; criteria: string; versionBounded: boolean; versionConflict?: boolean; rangeEvidence?: string | null; description?: string | null; cvssScore?: number | null; cvssVector?: string | null; cvssSeverity?: string | null; references?: string[] }
type Candidate = { vendor: string; product: string; popularity: number; cves: Cve[]; sources?: string[] }
type ItemResult = { product: string; version: string; ambiguous: boolean; candidates: Candidate[]; error: string | null; note?: string | null }

export function LocalCveLookupModal({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const modalRef = useModalA11y(!embedded, onClose ?? (() => {}))
  const [rows, setRows] = useState<Row[]>([{ product: '', version: '' }])
  const [results, setResults] = useState<ItemResult[] | null>(null)
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrError, setOcrError] = useState('')

  const appendRow = () => setRows(current => [...current, { product: '', version: '' }])
  const updateRow = (index: number, field: keyof Row, value: string) => setRows(current => current.map((row, i) => i === index ? { ...row, [field]: value } : row))
  const runOcr = async (file?: File) => {
    if (!file) return
    setOcrBusy(true); setOcrError('')
    try {
      const { createWorker } = await import('tesseract.js')
      const worker = await createWorker('kor+eng')
      const { data } = await worker.recognize(file)
      await worker.terminate()
      const parsed = parseTechStackText(data.text).filter(row => row.product)
      if (parsed.length) setRows(current => [...current.filter(row => row.product || row.version), ...parsed])
    } catch {
      setOcrError('OCR 처리에 실패했습니다. 이미지를 확인하거나 직접 입력해 주세요.')
    } finally { setOcrBusy(false) }
  }

  const pasteRow = (event: ClipboardEvent<HTMLInputElement>) => {
    const image = Array.from(event.clipboardData.items).find(i => i.type.startsWith('image/'))
    if (image) {
      const file = image.getAsFile()
      if (file) { event.preventDefault(); void runOcr(file) }
      return
    }
    const text = event.clipboardData.getData('text')
    const lineCount = text.split(/\r?\n/).filter(line => line.trim()).length
    if (lineCount < 2) return
    const parsed = parseTechStackText(text).filter(row => row.product)
    if (!parsed.length) return
    event.preventDefault()
    setRows(current => [...current.filter(row => row.product || row.version), ...parsed])
  }

  const convert = async () => {
    const items = rows.filter(row => row.product.trim() || row.version.trim())
    if (!items.length) { setError('제품명 또는 버전을 입력해 주세요.'); setResults(null); return }
    setLoading(true); setError(''); setResults(null); setDismissed(new Set())
    try {
      const response = await fetch('/api/diag/local-cve-lookup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }),
      })
      if (!response.ok) throw new Error('조회에 실패했습니다.')
      setResults(await response.json() as ItemResult[])
    } catch (reason) { setError(reason instanceof Error ? reason.message : '조회에 실패했습니다.') }
    finally { setLoading(false) }
  }

  return <PanelShell embedded={embedded} className="file-explorer tool-modal diag-modal" modalRef={modalRef}>
    <div className="sheet-header"><div><p className="eyebrow">진단 · 취약점</p><h2><Bug size={18} style={{ verticalAlign: '-3px', marginRight: 6 }}/>로컬 CVE DB 조회</h2></div>{onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}</div>
    <div className="explorer-preview tool-modal-body"><div className="explorer-preview-body cheatsheet-options-body">
      <Note>제품명과 버전을 입력해 로컬 NVD/CPE 미러에서 조회합니다. 스크린샷 업로드/붙여넣기(Ctrl+V) 또는 Wappalyzer 팝업을 그대로 복사해 아래 칸에 붙여넣으면 여러 행이 자동으로 채워집니다(이름/버전 줄이 분리돼 있어도 인식). 버전 범위 정보가 원본 미러에 없어 정확히 일치하는 버전과 버전 특정이 불가능한 wildcard 결과를 구분합니다. 설명과 CVSS, 외부 참고 출처는 로컬 미러에 데이터가 있는 경우 표시합니다.</Note>
      <input type="file" accept="image/*" onChange={event => void runOcr(event.target.files?.[0])} disabled={ocrBusy}/>
      {ocrBusy && <p className="diag-result-empty">이미지에서 텍스트를 인식하고 있습니다…</p>}
      {ocrError && <p role="alert" className="network-diagnostics-error">{ocrError}</p>}
      <div className="local-cve-input-rows">{rows.map((row, index) => <div key={index} className="local-cve-row">
        <input className="payload-builder-input" aria-label="벤더/제품명" value={row.product} onChange={event => updateRow(index, 'product', event.target.value)} onPaste={pasteRow} placeholder="벤더/제품명 (예: nginx, f5 nginx)"/>
        <input className="payload-builder-input" aria-label="버전" value={row.version} onChange={event => updateRow(index, 'version', event.target.value)} onPaste={pasteRow} onBlur={() => { if (index === rows.length - 1 && row.version.trim()) appendRow() }} placeholder="버전"/>
        <button className="btn" aria-label="행 삭제" disabled={rows.length === 1} onClick={() => setRows(current => current.filter((_, i) => i !== index))}><X size={16}/></button>
      </div>)}</div>
      <div className="local-cve-actions"><button className="btn" onClick={appendRow}><Plus size={16}/> 추가</button><button className="btn btn-primary" onClick={() => void convert()} disabled={loading}>{loading ? '조회 중…' : '변환'}</button></div>
      {error && <p role="alert" className="network-diagnostics-error">{error}</p>}
      {results && <div className="stack-cve-results" aria-live="polite">{results.map((result, itemIndex) => <section className="stack-cve-item" key={`${result.product}-${result.version}-${itemIndex}`}>
        <h3>{result.product} {result.version} <span className="network-diagnostics-result-label">/ 후보 {result.candidates.length}개</span></h3>
        {result.error && <p role="status" className="network-diagnostics-error">{result.error}</p>}
        {!result.error && result.candidates.length === 0 && <p className="diag-result-empty">{result.note || '일치하는 제품 후보가 없습니다.'}</p>}
        {!result.error && result.candidates.length > 0 && result.note && <p className="diag-result-empty">{result.note}</p>}
        {!result.error && result.candidates.map((candidate, candidateIndex) => {
          const key = `${itemIndex}:${candidate.vendor}:${candidate.product}`
          if (!result.ambiguous && candidateIndex > 0) return null
          if (dismissed.has(key)) return null
          const cveCount = candidate.cves.filter(cve => cve.cveId.startsWith('CVE-')).length
          const ghsaCount = candidate.cves.length - cveCount
          return <section className="stack-cve-item" key={key}>
            <div className="sheet-header"><h3>해석: {candidate.vendor} {candidate.product} <span className="network-diagnostics-result-label">/ {ghsaCount > 0 ? `전체 취약점 ${candidate.cves.length}건 (CVE ${cveCount}건 + GHSA 미할당 ${ghsaCount}건)` : `CVE ${candidate.cves.length}건`}{candidate.sources && candidate.sources.length > 1 ? ` · 출처: ${candidate.sources.join(', ')}` : ''}</span></h3>{result.ambiguous && <button className="sheet-close" aria-label="후보 닫기" onClick={() => { setDismissed(current => new Set(current).add(key)); void fetch('/api/diag/local-cve-lookup/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: result.product, vendor: candidate.vendor, candidateProduct: candidate.product }) }).catch(() => {}) }}><X size={16}/></button>}</div>
            {candidate.cves.length === 0 ? <p className="diag-result-empty">해당 버전에서 일치하는 CVE 기준이 없습니다.</p> : <table className="stack-cve-table">
              <thead><tr><th>CVE</th><th>버전 일치</th><th>취약점 설명</th><th>비고</th></tr></thead>
              <tbody>{candidate.cves.map((cve, index) => <tr key={`${cve.cveId}-${index}`}>
                <td><a href={cve.cveId.startsWith('CVE-') ? `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve.cveId)}` : `https://github.com/advisories/${encodeURIComponent(cve.cveId)}`} target="_blank" rel="noreferrer">{cve.cveId}</a>{!cve.cveId.startsWith('CVE-') && <div className="network-diagnostics-result-label">CVE 미할당 (GHSA)</div>}{cve.cvssSeverity && <div><span className={`diag-chip diag-chip-severity-${cve.cvssSeverity.toLowerCase()}`} title={cve.cvssVector ?? undefined}>{cve.cvssScore != null ? `${cve.cvssScore} ` : ''}{cve.cvssSeverity.toUpperCase()}</span></div>}</td>
                <td>{cve.versionConflict ? '출처 간 영향 버전 불일치 — 검토 필요' : cve.rangeEvidence ? `버전 범위 포함 (${cve.rangeEvidence})` : cve.versionBounded ? '정확한 버전 일치' : '버전 특정 불가 — 포함 가능'}</td>
                <td>{cve.description || <span className="diag-result-empty">로컬 미러에 설명 없음</span>}</td>
                <td><code className="network-diagnostics-result-label">{cve.criteria}</code>{cve.references?.length ? <div className="network-diagnostics-result-label">참고 출처: {cve.references.join(', ')}</div> : null}</td>
              </tr>)}</tbody>
            </table>}
          </section>
        })}
      </section>)}</div>}
    </div></div>
  </PanelShell>
}
