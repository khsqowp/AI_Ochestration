import { useState, type FormEvent } from 'react'
import { useAppState } from '../context/AppState'

async function responseJson<T>(response: Response): Promise<T> {
  const raw = await response.text()
  let body: unknown = null
  if (raw.trim()) {
    try { body = JSON.parse(raw) } catch { throw new Error('서버 응답을 읽지 못했습니다.') }
  }
  if (!response.ok) {
    const message = typeof body === 'object' && body !== null && 'message' in body ? String(body.message ?? '') : ''
    throw new Error(message || `요청 실패 (${response.status})`)
  }
  return body as T
}

export function MyPage() {
  const { session, isAdmin, updateSessionUser, notify } = useAppState()
  const user = session?.user
  const [displayName, setDisplayName] = useState(user?.displayName ?? '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [error, setError] = useState('')

  if (!user) return null

  const saveDisplayName = async (event: FormEvent) => {
    event.preventDefault()
    if (!displayName.trim()) { setError('이름을 입력하세요.'); return }
    setSavingName(true); setError('')
    try {
      const updated = await responseJson<typeof user>(await fetch('/api/auth/me', {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: displayName.trim() }),
      }))
      updateSessionUser(updated)
      notify('info', '이름을 변경했습니다.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '이름 변경에 실패했습니다.')
    } finally { setSavingName(false) }
  }

  const changePassword = async (event: FormEvent) => {
    event.preventDefault()
    if (newPassword.length < 8) { setError('새 비밀번호는 8자 이상이어야 합니다.'); return }
    if (newPassword !== confirmPassword) { setError('새 비밀번호 확인이 일치하지 않습니다.'); return }
    setSavingPassword(true); setError('')
    try {
      const updated = await responseJson<typeof user>(await fetch('/api/auth/me', {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: user.displayName, currentPassword, newPassword }),
      }))
      updateSessionUser(updated)
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('')
      notify('info', '비밀번호를 변경했습니다.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '비밀번호 변경에 실패했습니다.')
    } finally { setSavingPassword(false) }
  }

  return <div className="page mypage">
    <section className="panel-embedded file-explorer mypage-page">
      <header className="sheet-header"><div><p className="eyebrow">MY PAGE</p><h2>마이페이지</h2></div></header>
      <div className="explorer-preview-body mypage-body">
        {error && <p className="cheatsheet-caution"><b>오류:</b> {error}</p>}

        <section className="mypage-section">
          <h3>계정 정보</h3>
          <div className="mypage-readonly-row"><span>아이디(이메일)</span><b>{user.email}</b></div>
          <div className="mypage-readonly-row"><span>권한</span><b>{isAdmin ? '관리자' : '사용자'}</b></div>
        </section>

        <form className="mypage-section" onSubmit={saveDisplayName}>
          <h3>이름</h3>
          <label className="cheatsheet-option">
            <span className="cheatsheet-option-body">
              <input className="cheatsheet-option-value" value={displayName} onChange={event => setDisplayName(event.target.value)} maxLength={120} placeholder="표시 이름"/>
            </span>
          </label>
          <button type="submit" className="primary-button mypage-save" disabled={savingName || displayName.trim() === user.displayName}>{savingName ? '저장 중…' : '이름 저장'}</button>
        </form>

        <form className="mypage-section" onSubmit={changePassword}>
          <h3>비밀번호 변경</h3>
          <label className="cheatsheet-option">
            <span className="cheatsheet-option-body">
              <input className="cheatsheet-option-value" type="password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} placeholder="현재 비밀번호" autoComplete="current-password"/>
            </span>
          </label>
          <label className="cheatsheet-option">
            <span className="cheatsheet-option-body">
              <input className="cheatsheet-option-value" type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="새 비밀번호 (8자 이상)" autoComplete="new-password"/>
            </span>
          </label>
          <label className="cheatsheet-option">
            <span className="cheatsheet-option-body">
              <input className="cheatsheet-option-value" type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="새 비밀번호 확인" autoComplete="new-password"/>
            </span>
          </label>
          <button type="submit" className="primary-button mypage-save" disabled={savingPassword || !newPassword}>{savingPassword ? '변경 중…' : '비밀번호 변경'}</button>
        </form>
      </div>
    </section>
  </div>
}
