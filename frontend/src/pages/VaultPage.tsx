import { useCallback, useEffect, useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import '../styles/vault.css'

type Note = { id: string; title?: string; url?: string; category?: string; tags?: string[]; places?: string[]; created_at?: string; summary?: string; ai_note_status?: string; ai_note_excerpt?: string; content_sha256?: string }
type NoteDetail = { frontmatter?: Note & { source?: string; exported?: string; ai_note?: string; ai_note_kind?: string; status?: string; aliases?: string[] }; body?: string }
type Cluster = { cluster_id: string; size: number; members: string[]; notes?: string[]; titles?: string[]; score?: number; status?: string }
type Proposal = { proposal_id: string; a: string; b: string; a_title?: string; b_title?: string; a_note?: string; b_note?: string; score?: number; shared_tags?: string[]; status?: string }
type Merged = Record<string, unknown> & { id?: string; title?: string; body?: string; content?: string }
type Graph = { nodes: { id: string; title?: string; kind?: string }[]; edges: { source?: string | { id?: string }; target?: string | { id?: string }; from?: string; to?: string; [key: string]: unknown }[] }
type Selection = { kind: 'note'; id: string } | { kind: 'cluster'; id: string } | { kind: 'proposal'; id: string } | { kind: 'merged'; id: string }
type Edge = { source: string; target: string; type: 'link' | 'cluster' | 'proposal' }

const tunnelError = 'LinkCollect 연결 실패 — SSH 터널 상태를 확인하세요.'
const titleFor = (note: Note | undefined, fallback: string) => note?.title?.trim() || fallback
const edgeId = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string' ? value.id : ''

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: 'include' })
  if (response.status === 503) throw new Error(tunnelError)
  if (!response.ok) throw new Error(`요청 실패 (${response.status})`)
  return response.json() as Promise<T>
}

function MarkdownBody({ body, notes, onOpen }: { body: string; notes: Note[]; onOpen: (id: string) => void }) {
  const noteIds = useMemo(() => new Set(notes.map(note => note.id)), [notes])
  const markdown = useMemo(() => body.replace(/\[\[([^\]]+)\]\]/g, (_match, raw: string) => {
    const label = raw.trim()
    if (noteIds.has(label)) return `[${label}](https://vault-note.local/${encodeURIComponent(label)})`
    return label
  }), [body, noteIds])
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children, ...props }) => {
    if (href?.startsWith('https://vault-note.local/')) {
      let id = href.slice('https://vault-note.local/'.length)
      try { id = decodeURIComponent(id) } catch { /* Keep the encoded text as a safe fallback. */ }
      return <button className="vault-wikilink" type="button" onClick={() => onOpen(id)}>{children}</button>
    }
    return <a href={href} {...props}>{children}</a>
  } }}>{markdown}</ReactMarkdown>
}

export function VaultPage() {
  const [notes, setNotes] = useState<Note[]>([])
  const [clusters, setClusters] = useState<Cluster[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [merged, setMerged] = useState<Merged[]>([])
  const [graph, setGraph] = useState<Graph>({ nodes: [], edges: [] })
  const [detail, setDetail] = useState<NoteDetail | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [nextNotes, nextClusters, nextProposals, nextMerged, nextGraph] = await Promise.all([
        fetchJson<Note[]>('/api/linkcollect/vault/notes'),
        fetchJson<Cluster[]>('/api/linkcollect/vault/clusters'),
        fetchJson<Proposal[]>('/api/linkcollect/vault/proposals'),
        fetchJson<Merged[]>('/api/linkcollect/vault/merged'),
        fetchJson<Graph>('/api/linkcollect/vault/graph'),
      ])
      setNotes(nextNotes); setClusters(nextClusters); setProposals(nextProposals); setMerged(nextMerged); setGraph(nextGraph)
      setSelection(current => current ?? (nextNotes[0] ? { kind: 'note', id: nextNotes[0].id } : null))
    } catch (cause) { setError(cause instanceof Error ? cause.message : '불러오지 못했습니다.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  const openNote = useCallback((id: string) => { setSelection({ kind: 'note', id }) }, [])

  useEffect(() => {
    if (selection?.kind !== 'note') { setDetail(null); setDetailError(''); setDetailLoading(false); return }
    let active = true
    setDetail(null); setDetailError(''); setDetailLoading(true)
    void fetchJson<NoteDetail>(`/api/linkcollect/vault/notes/${encodeURIComponent(selection.id)}`)
      .then(value => { if (active) setDetail(value) })
      .catch(cause => { if (active) setDetailError(cause instanceof Error ? cause.message : '노트 내용을 불러오지 못했습니다.') })
      .finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [selection])

  const edges = useMemo<Edge[]>(() => {
    const result: Edge[] = graph.edges.map((edge): Edge => ({ source: edgeId(edge.source ?? edge.from), target: edgeId(edge.target ?? edge.to), type: 'link' })).filter(edge => edge.source && edge.target)
    for (const cluster of clusters) for (let i = 0; i < cluster.members.length; i += 1) for (let j = i + 1; j < cluster.members.length; j += 1) result.push({ source: cluster.members[i], target: cluster.members[j], type: 'cluster' })
    for (const proposal of proposals) result.push({ source: proposal.a, target: proposal.b, type: 'proposal' })
    return result
  }, [graph, clusters, proposals])

  const selectedNote = selection?.kind === 'note' ? notes.find(note => note.id === selection.id) : undefined
  const backlinks = selection?.kind === 'note' ? [
    ...clusters.filter(cluster => cluster.members.includes(selection.id)).map(cluster => ({ kind: 'cluster' as const, id: cluster.cluster_id, label: `클러스터 ${cluster.cluster_id}` })),
    ...proposals.filter(proposal => proposal.a === selection.id || proposal.b === selection.id).map(proposal => ({ kind: 'proposal' as const, id: proposal.proposal_id, label: `제안 ${proposal.proposal_id}` })),
  ] : []
  const related = selection?.kind === 'note' ? edges.filter(edge => edge.source === selection.id || edge.target === selection.id).map(edge => ({ id: edge.source === selection.id ? edge.target : edge.source, type: edge.type })) : []
  const noteById = useMemo(() => new Map(notes.map(note => [note.id, note])), [notes])
  const select = (next: Selection) => setSelection(next)

  return <main className="vault-page">
    <header className="vault-header"><div><p className="eyebrow">LINKCOLLECT</p><h1>Obsidian Vault</h1></div><div className="vault-header-actions"><span>읽기 전용</span><button type="button" onClick={() => void refresh()} disabled={loading}>새로고침</button></div></header>
    {error ? <div className="vault-state vault-error" role="alert"><p>{error}</p><button type="button" onClick={() => void refresh()}>다시 시도</button></div> : loading ? <div className="vault-state" role="status">Vault 자료를 불러오는 중…</div> : <div className="vault-layout">
      <aside className="vault-sidebar" aria-label="Vault 목록">
        <VaultSection title="노트" count={notes.length}>{notes.length ? notes.map(note => <button key={note.id} type="button" className={`vault-item${selection?.kind === 'note' && selection.id === note.id ? ' is-active' : ''}`} onClick={() => openNote(note.id)}><strong className={!note.title?.trim() ? 'vault-placeholder' : ''}>{titleFor(note, note.id)}</strong><small>{note.category || note.id}</small></button>) : <p className="vault-empty">노트가 없습니다.</p>}</VaultSection>
        <VaultSection title="클러스터" count={clusters.length}>{clusters.length ? clusters.map(cluster => <button key={cluster.cluster_id} type="button" className={`vault-item${selection?.kind === 'cluster' && selection.id === cluster.cluster_id ? ' is-active' : ''}`} onClick={() => select({ kind: 'cluster', id: cluster.cluster_id })}><strong>클러스터 {cluster.cluster_id}</strong><small>{cluster.size}개 노트 · {cluster.status || '상태 없음'}</small></button>) : <p className="vault-empty">클러스터가 없습니다.</p>}</VaultSection>
        <VaultSection title="제안" count={proposals.length}>{proposals.length ? proposals.map(proposal => <button key={proposal.proposal_id} type="button" className={`vault-item${selection?.kind === 'proposal' && selection.id === proposal.proposal_id ? ' is-active' : ''}`} onClick={() => select({ kind: 'proposal', id: proposal.proposal_id })}><strong>{titleFor(noteById.get(proposal.a), proposal.a)} ↔ {titleFor(noteById.get(proposal.b), proposal.b)}</strong><small>{proposal.score ?? '—'}점 · {proposal.status || '상태 없음'}</small></button>) : <p className="vault-empty">제안이 없습니다.</p>}</VaultSection>
        <VaultSection title="완성 노트" count={merged.length}>{merged.length ? merged.map((item, index) => <button key={String(item.id ?? index)} type="button" className={`vault-item${selection?.kind === 'merged' && selection.id === String(item.id ?? index) ? ' is-active' : ''}`} onClick={() => select({ kind: 'merged', id: String(item.id ?? index) })}><strong>{item.title?.trim() || String(item.id ?? `완성 노트 ${index + 1}`)}</strong></button>) : <p className="vault-empty">아직 병합된 노트가 없습니다</p>}</VaultSection>
      </aside>
      <section className="vault-content" aria-label="선택한 자료">
        {selection?.kind === 'note' && <>
          <div className="vault-note-heading"><p className="vault-kicker">노트 · {selection.id}</p><h2 className={!selectedNote?.title?.trim() ? 'vault-placeholder' : ''}>{titleFor(detail?.frontmatter ?? selectedNote, selection.id)}</h2>
            <div className="vault-chips">{detail?.frontmatter?.category && <span>{detail.frontmatter.category}</span>}{(detail?.frontmatter?.tags ?? selectedNote?.tags ?? []).map(tag => <span key={tag}>#{tag}</span>)}{(detail?.frontmatter?.created_at ?? selectedNote?.created_at) && <span>{(detail?.frontmatter?.created_at ?? selectedNote?.created_at)?.slice(0, 10)}</span>}</div>
          </div>
          {detailError && <p className="vault-inline-error" role="alert">{detailError}</p>}{detailLoading ? <p className="vault-empty">노트 내용을 불러오는 중…</p> : detail && <div className="vault-markdown"><MarkdownBody body={detail.body ?? ''} notes={notes} onOpen={openNote}/></div>}
        </>}
        {selection?.kind === 'cluster' && (() => { const cluster = clusters.find(item => item.cluster_id === selection.id); return cluster ? <><p className="vault-kicker">클러스터 · {cluster.cluster_id}</p><h2>클러스터 구성 노트</h2><p className="vault-summary">{cluster.size}개 노트 · 점수 {cluster.score ?? '—'} · <StatusBadge value={cluster.status}/></p><div className="vault-member-list">{cluster.members.map((id, index) => <button type="button" key={`${id}-${index}`} onClick={() => openNote(id)}><b>{titleFor(noteById.get(id), id)}</b><small>{id}</small></button>)}</div></> : null })()}
        {selection?.kind === 'proposal' && (() => { const proposal = proposals.find(item => item.proposal_id === selection.id); return proposal ? <><p className="vault-kicker">노트 연결 제안 · {proposal.proposal_id}</p><h2>관련 노트 제안</h2><p className="vault-summary">점수 {proposal.score ?? '—'} · <StatusBadge value={proposal.status}/></p>{proposal.shared_tags?.length ? <div className="vault-chips">{proposal.shared_tags.map(tag => <span key={tag}>#{tag}</span>)}</div> : null}<div className="vault-proposal-pair">{[[proposal.a, proposal.a_title], [proposal.b, proposal.b_title]].map(([id, providedTitle]) => <button type="button" key={String(id)} onClick={() => openNote(String(id))}><b>{String(providedTitle || titleFor(noteById.get(String(id)), String(id)))}</b><small>{String(id)}</small></button>)}</div></> : null })()}
        {selection?.kind === 'merged' && (() => { const index = Number(selection.id); const item = merged.find((entry, i) => String(entry.id ?? i) === selection.id); const body = typeof item?.body === 'string' ? item.body : typeof item?.content === 'string' ? item.content : ''; return item ? <><p className="vault-kicker">완성 노트</p><h2>{item.title?.trim() || String(item.id ?? `완성 노트 ${index + 1}`)}</h2>{body ? <div className="vault-markdown"><MarkdownBody body={body} notes={notes} onOpen={openNote}/></div> : <p className="vault-empty">내용 없음</p>}</> : null })()}
        {!selection && <p className="vault-empty">표시할 자료가 없습니다.</p>}
      </section>
      <aside className="vault-context" aria-label="관련 정보">
        <div className="vault-context-block"><h2>백링크</h2>{selection?.kind !== 'note' ? <p className="vault-empty">노트를 선택하면 표시됩니다.</p> : backlinks.length ? backlinks.map(item => <button className="vault-context-link" type="button" key={`${item.kind}-${item.id}`} onClick={() => select({ kind: item.kind, id: item.id })}>{item.label}</button>) : <p className="vault-empty">연결된 클러스터·제안이 없습니다.</p>}</div>
        <div className="vault-context-block"><h2>관련 노트</h2><div className="vault-legend"><span><i className="is-link"/>실제 링크</span><span><i className="is-cluster"/>클러스터</span><span><i className="is-proposal"/>제안</span></div>{related.length ? related.map((edge, index) => <button className={`vault-related vault-related--${edge.type}`} type="button" key={`${edge.id}-${edge.type}-${index}`} title={edge.type === 'link' ? '실제 그래프 링크' : edge.type === 'cluster' ? '클러스터에서 합성한 관계' : '제안에서 합성한 관계'} onClick={() => openNote(edge.id)}><span>{edge.type === 'link' ? '링크' : edge.type === 'cluster' ? '클러스터' : '제안'}</span><b>{titleFor(noteById.get(edge.id), edge.id)}</b></button>) : <p className="vault-empty">관련 노트가 없습니다.</p>}</div>
      </aside>
    </div>}
  </main>
}

function VaultSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <details className="vault-section" open><summary><strong>{title}</strong><span>{count}</span></summary><div className="vault-section-items">{children}</div></details>
}

function StatusBadge({ value }: { value?: string }) { return <span className="vault-status">{value || '상태 없음'}</span> }
