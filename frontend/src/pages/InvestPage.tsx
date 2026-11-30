import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { ErrorBoundary } from '../components/shared'
import {
  CoinSwing6Dashboard, Em10Dashboard, KrTradingDashboard, MomentumRotationDashboard, VolregR1Dashboard,
} from '../panels/trading'

const BASE = '/dashboard/invest'
const TABS = [
  { to: `${BASE}/coin`, label: '코인 모멘텀', tag: 'live · 2x' },
  { to: `${BASE}/kr`, label: '국장 로테이션', tag: 'paper' },
  { to: `${BASE}/us-em10`, label: '미장 로테이션 1', tag: 'EM10 · 준비중' },
  { to: `${BASE}/us-volreg-r1`, label: '미장 로테이션 2', tag: 'VOLREG-R1 · paper' },
  { to: `${BASE}/funding-arb`, label: '코인 6종목 스윙', tag: 'paper' },
]

export function InvestPage() {
  return <div className="page invest-page">
    <div className="notes-header">
      <h2>투자</h2>
      <nav className="invest-tabs">
        {TABS.map(tab => <NavLink key={tab.to} to={tab.to} className={({ isActive }) => isActive ? 'active' : ''}>
          {tab.label}<small>{tab.tag}</small>
        </NavLink>)}
      </nav>
    </div>
    <ErrorBoundary label="투자">
      <Routes>
        <Route index element={<Navigate to={`${BASE}/coin`} replace/>}/>
        <Route path="coin" element={<MomentumRotationDashboard embedded/>}/>
        <Route path="kr" element={<KrTradingDashboard embedded/>}/>
        <Route path="us-em10" element={<Em10Dashboard embedded/>}/>
        <Route path="us-volreg-r1" element={<VolregR1Dashboard embedded/>}/>
        <Route path="funding-arb" element={<CoinSwing6Dashboard embedded/>}/>
        <Route path="*" element={<Navigate to={`${BASE}/coin`} replace/>}/>
      </Routes>
    </ErrorBoundary>
  </div>
}
