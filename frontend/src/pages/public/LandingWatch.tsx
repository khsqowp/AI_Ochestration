import { useEffect, useState } from 'react'
import type { SecurityCalendarEntry, SecurityCalendarTimelineEntry } from '../../lib/types'

/* 보안 캘린더(다가오는 CTF·최근 사건사고) 축약 리스트. 세션 쿠키 있을 때만 보인다 --
   비로그인 방문자는 /api/security-calendar/** 가 401이라 그냥 날씨만 보이게 조용히 숨긴다. */

const DOT: Record<string, string> = { INCIDENT: '#f2a0a0', CTF: '#9277ee' }

function Row({ entry }: { entry: SecurityCalendarEntry }) {
  return <li>
    <i className="lwatch-dot" style={{ background: DOT[entry.category] }}/>
    <span className="lwatch-title">{entry.title}</span>
    <b className="lwatch-date">{entry.eventDate.slice(5)}</b>
  </li>
}

export function LandingWatch() {
  const [items, setItems] = useState<SecurityCalendarTimelineEntry[] | null>(null)

  useEffect(() => {
    let alive = true
    fetch('/api/security-calendar/timeline?limit=40', { credentials: 'include' })
      .then(res => { if (!res.ok) throw new Error(`timeline ${res.status}`); return res.json() })
      .then((data: SecurityCalendarTimelineEntry[]) => { if (alive) setItems(data) })
      .catch(() => { if (alive) setItems(null) })
    return () => { alive = false }
  }, [])

  if (!items) return null
  const today = new Date().toISOString().slice(0, 10)
  const ctf = items
    .filter(i => i.event.category === 'CTF' && (i.event.eventEndDate || i.event.eventDate) >= today)
    .sort((a, b) => a.event.eventDate.localeCompare(b.event.eventDate))
    .slice(0, 3)
  const incidents = items.filter(i => i.event.category === 'INCIDENT').slice(0, 3)
  if (ctf.length === 0 && incidents.length === 0) return null

  return <div className="landing-watch">
    {ctf.length > 0 && <ul>{ctf.map(i => <Row key={i.event.id} entry={i.event}/>)}</ul>}
    {incidents.length > 0 && <ul>{incidents.map(i => <Row key={i.event.id} entry={i.event}/>)}</ul>}
  </div>
}
