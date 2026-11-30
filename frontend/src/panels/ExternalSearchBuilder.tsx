import { useMemo, useState } from 'react'
import { Check, Clipboard, ExternalLink } from 'lucide-react'
import { findExternalSearchProvider } from '../external-search-builders'

export function ExternalSearchBuilder({ providerId }: { providerId: string }) {
  const provider = findExternalSearchProvider(providerId)
  const [values, setValues] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState<boolean | 'error'>(false)
  const query = useMemo(() => provider?.build(values) ?? '', [provider, values])

  if (!provider) return <p className="empty-state">지원하지 않는 검색 서비스입니다.</p>

  const copy = async () => {
    if (!query) return
    try {
      await navigator.clipboard.writeText(query)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied('error')
    }
  }

  return <section className="external-search-builder" aria-labelledby="external-search-title">
    <p className="cheatsheet-note">{provider.description} 입력값은 이 브라우저에서만 조합하며 서버로 전송하지 않습니다.</p>
    <div className="external-search-fields">
      {provider.fields.map(field => field.type === 'checkbox' ? <label className="external-search-checkbox" key={field.id}>
        <input type="checkbox" checked={values[field.id] === 'true'} onChange={event => setValues(current => ({ ...current, [field.id]: event.target.checked ? 'true' : '' }))}/>
        <span><b>{field.label}</b><small>{field.help}</small></span>
      </label> : <label className="external-search-field" key={field.id}>
        <span>{field.label}</span>
        <input type={field.type ?? 'text'} value={values[field.id] ?? ''} placeholder={field.placeholder}
          onChange={event => setValues(current => ({ ...current, [field.id]: event.target.value }))}/>
        <small>{field.help}</small>
      </label>)}
    </div>
    <div className="external-search-output">
      <div className="external-search-output-head"><b>{provider.outputLabel ?? '생성된 검색식'}</b><div>
        <button className="external-search-action" type="button" onClick={() => void copy()} disabled={!query}>
          {copied === true ? <Check size={14}/> : <Clipboard size={14}/>}{copied === 'error' ? '복사 실패' : copied ? '복사됨' : '검색식 복사'}
        </button>
        <a className="external-search-action" href={query && provider.searchUrl ? provider.searchUrl(query) : provider.url} target="_blank" rel="noreferrer"><ExternalLink size={14}/>{query && provider.searchUrl ? '검색 실행' : '서비스 열기'}</a>
      </div></div>
      <pre aria-live="polite" className={query ? '' : 'is-empty'}>{query || '위 항목을 입력하면 검색식이 여기에 표시됩니다.'}</pre>
    </div>
    <p className="external-search-caution"><b>사용 전 확인</b>{provider.caution}</p>
  </section>
}
