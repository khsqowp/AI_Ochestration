import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bot } from 'lucide-react'
import { GlassFold } from '../../components/GlassFold'
import { LandingWeather } from './LandingWeather'
import { LandingWatch } from './LandingWatch'

export function LandingPage() {
  const navigate = useNavigate()
  const clicks = useRef({ n: 0, t: 0 })
  const [now, setNow] = useState(() => new Date())

  // 연월일 3연타(각 600ms 이내) → 대시보드. 미인증이면 RequireAuth 가 /login?next= 로.
  const tapDate = () => {
    const ts = Date.now()
    const c = clicks.current
    c.n = ts - c.t < 600 ? c.n + 1 : 1
    c.t = ts
    if (c.n >= 3) { c.n = 0; navigate('/dashboard') }
  }
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const time = now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  const date = now.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })

  return <div className="landing landing-3d">
    <div className="landing-canvas-host">
      <GlassFold className="landing-canvas" color1="#2a2458" color2="#07070d" color3="#9d8dff" speed={0.3} scale={1.1} noise={0.08}/>
    </div>
    <div className="landing-veil" aria-hidden="true"/>
    <div className="landing-ui">
      <div className="landing-mark">
        <Bot size={18}/> <h1>Orchestration Lab</h1>
        <Link to="/order" className="landing-order-link">ORDER</Link>
        <Link to="/lunch" className="landing-order-link">LUNCH</Link>
        <Link to="/webhook" className="landing-order-link">WEBHOOK</Link>
        <Link to="/omakase" className="landing-order-link">OMAKASE</Link>
        <Link to="/tools" className="landing-order-link">GAME</Link>
      </div>
      <div className="landing-foot">
        <div className="landing-clock">
          <time className="landing-time">{time}</time>
          <p className="landing-date" onClick={tapDate}>{date}</p>
        </div>
        <div className="landing-right">
          <LandingWatch/>
          <LandingWeather/>
        </div>
      </div>
    </div>
  </div>
}
