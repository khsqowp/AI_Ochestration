import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { updates } from './DashboardUpdates'
import { PanelFrame } from './shared'

export function DashboardUpdatePopup() {
  const [newGroups, setNewGroups] = useState<typeof updates | null>(null)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    let active = true
    fetch('/api/dashboard-updates/last-seen', { credentials: 'include' })
      .then(response => response.ok ? response.json() as Promise<{ lastSeenDate: string }> : null)
      .then(data => { if (active) setNewGroups(data ? updates.filter(group => group.date > data.lastSeenDate) : []) })
      .catch(() => { if (active) setNewGroups([]) })
    return () => { active = false }
  }, [])

  const close = () => {
    setVisible(false)
    const latestDate = updates.map(group => group.date).sort((a, b) => b.localeCompare(a))[0]
    if (latestDate) fetch('/api/dashboard-updates/last-seen', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: latestDate }),
    }).catch(error => console.debug('Could not save dashboard update date', error))
  }

  if (!visible || !newGroups?.length) return null
  return <div className="dashboard-update-overlay" onClick={event => { if (event.target === event.currentTarget) close() }}>
    <PanelFrame eyebrow="PRODUCT UPDATES" title="새로운 업데이트" onClose={close} className="dashboard-update-popup">
      <div className="dashboard-updates-list">
        {newGroups.map(group => <section className="dashboard-update-group" key={group.date}>
          <h3><time dateTime={group.date}>{group.date.replaceAll('-', '.')}</time></h3>
          <ul>{group.items.map(item => <li key={item}>{item}</li>)}</ul>
        </section>)}
      </div>
      <div className="dashboard-update-footer"><button className="dashboard-update-close" onClick={close}>닫기</button></div>
    </PanelFrame>
  </div>
}
