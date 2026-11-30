import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Globe2, Landmark, TrendingUp, X } from 'lucide-react'
import type {
  ChartPoint, CoinStrategyReturnsState, Em10State, MomentumRotationState,
  PaperTradingTab, RealTradingTab, StockRotationState, TradingPeriod, TradingState,
  VolregR1State,
} from '../lib/types'
import {
  ROTATION_MARKETS, TRADING_PERIOD_DAYS, TRADING_PERIOD_LABEL, TRADING_PERIOD_ORDER,
  clampChartDomain, filterChartPoints, historySpanDays, mergeHistorySeries, periodPnlFromSeries,
} from '../lib/util'
import { BotStatusPill, ErrorBoundary, type BotTone } from '../components/shared'

/** TradingView 식 확대/이동 차트. 휠로 커서 위치 기준 확대·축소, 드래그로 좌우 이동, 호버 시 값 툴팁 표시. */
function EquityLineChart({ points, formatValue, resetKey, comparisonPoints }: { points: ChartPoint[]; formatValue: (value: number) => string; resetKey?: string | number; comparisonPoints?: ChartPoint[] }) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ x: number; domain: [number, number] } | null>(null)
  const [domain, setDomain] = useState<[number, number]>([0, Math.max(points.length - 1, 1)])
  const [hover, setHover] = useState<{ index: number; x: number; y: number } | null>(null)

  useEffect(() => { setDomain([0, Math.max(points.length - 1, 1)]) }, [resetKey])

  useEffect(() => {
    const el = svgRef.current
    if (!el || points.length < 2) return
    const handler = (event: WheelEvent) => {
      const isZoomGesture = event.ctrlKey || event.metaKey
      const isPanGesture = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      if (!isZoomGesture && !isPanGesture) return
      event.preventDefault()
      const rect = el.getBoundingClientRect()
      if (isPanGesture) {
        setDomain(([s, e]) => {
          const span = Math.max(e - s, 1)
          const deltaIndex = (event.deltaX / rect.width) * span
          return clampChartDomain(s + deltaIndex, e + deltaIndex, points.length)
        })
        return
      }
      setDomain(([s, e]) => {
        const span = Math.max(e - s, 1)
        const ratio = (event.clientX - rect.left) / rect.width
        const cursorIndex = s + ratio * span
        const factor = event.deltaY > 0 ? 1.15 : 1 / 1.15
        const minSpan = Math.min(4, points.length - 1)
        const newSpan = Math.max(minSpan, Math.min(points.length - 1, span * factor))
        const ratioAtCursor = (cursorIndex - s) / span
        const newStart = cursorIndex - ratioAtCursor * newSpan
        return clampChartDomain(newStart, newStart + newSpan, points.length)
      })
    }
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [points.length])

  if (points.length < 2) return <p className="empty-state">아직 표시할 데이터가 부족합니다.</p>

  const width = 640
  const height = 89
  const padLeft = 8
  const padRight = 56
  const padTop = 8
  const padBottom = 18
  const plotLeft = padLeft
  const plotRight = width - padRight
  const plotTop = padTop
  const plotBottom = height - padBottom
  const [startIndex, endIndex] = clampChartDomain(domain[0], domain[1], points.length)
  const span = Math.max(endIndex - startIndex, 1)
  const visible = points.slice(startIndex, endIndex + 1)
  const comparisonVisible = comparisonPoints?.slice(startIndex, endIndex + 1) ?? []
  const values = [...visible.map(point => point.value), ...comparisonVisible.map(point => point.value)]
  const min = Math.min(...values, 0)
  const max = Math.max(...values, 0)
  const range = max - min || 1
  const toX = (index: number) => plotLeft + ((index - startIndex) / span) * (plotRight - plotLeft)
  const toY = (value: number) => plotBottom - ((value - min) / range) * (plotBottom - plotTop)
  const path = visible.map((point, i) => `${i === 0 ? 'M' : 'L'} ${toX(startIndex + i).toFixed(2)} ${toY(point.value).toFixed(2)}`).join(' ')
  const comparisonPath = comparisonVisible.map((point, i) => `${i === 0 ? 'M' : 'L'} ${toX(startIndex + i).toFixed(2)} ${toY(point.value).toFixed(2)}`).join(' ')
  const zeroY = toY(0)
  const last = visible[visible.length - 1].value
  const yTicks = [0, 1, 2, 3].map(i => min + (range * i) / 3)
  const formatAxisDate = (ts: string) => { const d = new Date(ts); return `${d.getMonth() + 1}/${d.getDate()}` }
  const xTicks = [0, 1 / 3, 2 / 3, 1].map(f => ({
    x: plotLeft + f * (plotRight - plotLeft),
    anchor: (f === 0 ? 'start' : f === 1 ? 'end' : 'middle') as 'start' | 'end' | 'middle',
    label: formatAxisDate(points[Math.round(startIndex + f * span)].ts),
  }))

  const onMouseDown = (event: React.MouseEvent<SVGSVGElement>) => {
    dragRef.current = { x: event.clientX, domain: [startIndex, endIndex] }
  }
  const onMouseMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    if (dragRef.current) {
      const dragSpan = Math.max(dragRef.current.domain[1] - dragRef.current.domain[0], 1)
      const deltaIndex = ((dragRef.current.x - event.clientX) / rect.width) * dragSpan
      setDomain(clampChartDomain(dragRef.current.domain[0] + deltaIndex, dragRef.current.domain[1] + deltaIndex, points.length))
      return
    }
    const ratio = (event.clientX - rect.left) / rect.width
    const index = Math.min(endIndex, Math.max(startIndex, Math.round(startIndex + ratio * span)))
    const point = points[index]
    if (point) setHover({ index, x: toX(index), y: toY(point.value) })
  }
  const endDrag = () => { dragRef.current = null }
  const onMouseLeave = () => { dragRef.current = null; setHover(null) }
  const resetZoom = () => setDomain([0, points.length - 1])
  const hoveredPoint = hover ? points[hover.index] : null
  const zoomed = span < points.length - 1

  return <div className="chart-wrap">
    {zoomed && <button type="button" className="chart-reset-zoom" onClick={resetZoom}>축소</button>}
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} width="100%" height={height} className="line-chart"
      onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={endDrag} onMouseLeave={onMouseLeave}>
      {yTicks.map((value, i) => <g key={i}>
        <line x1={plotLeft} y1={toY(value)} x2={plotRight} y2={toY(value)} className="chart-grid-line"/>
        <text x={plotRight + 6} y={toY(value)} dy="3.5" className="chart-axis-label">{formatValue(value)}</text>
      </g>)}
      {min < 0 && max > 0 && <line x1={plotLeft} y1={zeroY} x2={plotRight} y2={zeroY} className="chart-zero-line"/>}
      <path d={path} className={`chart-line ${last >= 0 ? 'positive' : 'negative'}`} fill="none"/>
      {comparisonPath && <path d={comparisonPath} className="chart-line comparison" fill="none"/>}
      {xTicks.map((tick, i) => <text key={i} x={tick.x} y={height - 6} textAnchor={tick.anchor} className="chart-axis-label">{tick.label}</text>)}
      {hover && hoveredPoint && <g>
        <line x1={hover.x} y1={plotTop} x2={hover.x} y2={plotBottom} className="chart-hover-line"/>
        <circle cx={hover.x} cy={hover.y} r={3.5} className={`chart-hover-dot ${hoveredPoint.value >= 0 ? 'positive' : 'negative'}`}/>
      </g>}
    </svg>
    {hover && hoveredPoint && <div className="chart-tooltip" style={{ left: `${Math.min(92, Math.max(8, (hover.x / width) * 100))}%` }}>
      <b className={hoveredPoint.value >= 0 ? 'positive' : 'negative'}>{formatValue(hoveredPoint.value)}</b>
      <span>{new Date(hoveredPoint.ts).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
    </div>}
    <p className="chart-hint">Ctrl(⌘)+휠로 확대·축소 · 드래그로 좌우 이동</p>
  </div>
}

/** 다음 리밸런스까지 남은 시간 — 일:시:분:초:1/100초 로 라이브 카운트다운. */
function RebalanceCountdown({ target }: { target: string | null | undefined }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!target) return
    let raf = 0
    const tick = () => { setNow(Date.now()); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  if (!target) return <b>—</b>
  const ms = new Date(target).getTime() - now
  if (Number.isNaN(ms)) return <b>—</b>
  if (ms <= 0) return <b className="positive countdown">리밸런스 대기</b>
  const p2 = (n: number) => String(n).padStart(2, '0')
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const cs = Math.floor((ms % 1000) / 10)
  return <b className="countdown">{d}:{p2(h)}:{p2(m)}:{p2(s)}:{p2(cs)}</b>
}

/** 명령 전송 후 봇이 실제로 처리할 때까지 걸리는 최대 대기 시간 — 봇 루프가 무거운 사이클(가격 조회·
 * 리밸런스) 중이면 다음 제어 폴링까지 밀릴 수 있어, 폴링 주기(5~10초)보다 훨씬 길게 잡는다. 이 시간이
 * 지나도 처리 안 됐으면 스피너를 계속 돌리는 대신 로그 확인을 안내한다. */
const CONTROL_CONFIRM_TIMEOUT_MS = 150000
const CONTROL_POLL_MS = 3000

const CONTROL_CMD_LABEL: Record<'flatten' | 'enter' | 'rebalance', string> = { flatten: '청산', enter: '진입', rebalance: '리밸런스' }

/** 즉시 매도 / 즉시 진입 / 즉시 리밸런스 — 로테이션 봇 수동 제어. flat 이면 진입 버튼, 아니면 청산 버튼(2단계 확인)과 리밸런스 버튼. */
function BotControlPanel({ bot, live, manualFlat, manualFlatPending, manualFlatTs, nextRebalanceTs, consumedControlNonce, allowRebalance, onDone }: {
  bot: 'momentum-rotation' | 'kr-rotation' | 'us-rotation'
  live?: boolean
  manualFlat?: boolean
  manualFlatPending?: boolean
  manualFlatTs?: string | null
  nextRebalanceTs?: string | null
  consumedControlNonce?: string | null
  allowRebalance?: boolean
  onDone: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 방금 보낸 명령이 봇에 실제로 반영됐는지 nonce 로 추적한다 — POST 가 성공해도 그건 "control.json 에
  // 써졌다"는 뜻일 뿐, 봇이 그 다음 폴링 틱에 실제로 처리했는지는 별개다. consumedControlNonce 가 이
  // nonce 와 같아질 때까지 "처리 중"으로 표시하고, 같아지는 순간 잠깐 "처리 완료"를 보여준다.
  type Pending = { nonce: string; cmd: 'flatten' | 'enter' | 'rebalance'; since: number }
  const storageKey = `trading-control-pending:${bot}`
  const readStoredPending = (): Pending | null => {
    try {
      const raw = window.localStorage.getItem(storageKey)
      return raw ? (JSON.parse(raw) as Pending) : null
    } catch { return null }
  }
  const writeStoredPending = (value: Pending | null) => {
    try {
      if (value) window.localStorage.setItem(storageKey, JSON.stringify(value))
      else window.localStorage.removeItem(storageKey)
    } catch { /* storage unavailable — in-memory state still works for this tab */ }
  }

  // 명령 처리 대기 상태를 localStorage 에도 보관한다 — 새로고침하면 React state 는 사라지지만,
  // 아직 처리 전인 명령에 "즉시 리밸런스" 버튼이 다시 떠서 중복으로 누르게 되면 안 된다.
  const [pending, setPending] = useState<Pending | null>(readStoredPending)
  const [justDone, setJustDone] = useState<'flatten' | 'enter' | 'rebalance' | null>(null)

  const send = async (cmd: 'flatten' | 'enter' | 'rebalance') => {
    setBusy(true); setError(''); setJustDone(null)
    try {
      const res = await fetch(`/api/trading/${bot}/${cmd}`, { method: 'POST', credentials: 'include' })
      if (!res.ok) { setError(`${CONTROL_CMD_LABEL[cmd]} 명령 전송 실패`); return }
      const body = await res.json().catch(() => null) as { command?: { nonce?: string } } | null
      const nonce = body?.command?.nonce
      setConfirming(false)
      if (nonce) {
        const next = { nonce, cmd, since: Date.now() }
        setPending(next)
        writeStoredPending(next)
      }
      onDone()
    } catch {
      setError('네트워크 오류')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!pending) return
    if (consumedControlNonce === pending.nonce) {
      setPending(null); writeStoredPending(null); setJustDone(pending.cmd)
      const clear = window.setTimeout(() => setJustDone(null), 6000)
      return () => window.clearTimeout(clear)
    }
    if (Date.now() - pending.since > CONTROL_CONFIRM_TIMEOUT_MS) { setPending(null); writeStoredPending(null); return }
    const timer = window.setTimeout(onDone, CONTROL_POLL_MS)
    return () => window.clearTimeout(timer)
  }, [pending, consumedControlNonce, onDone])

  const fmt = (v: string) => new Date(v).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const locked = busy || !!pending
  const statusLine = pending
    ? <p className="bot-control-status pending">⏳ {CONTROL_CMD_LABEL[pending.cmd]} 명령 처리 대기 중… 봇이 다음 폴링에 반영합니다(최대 2~3분 소요될 수 있음). 화면을 벗어나도 계속 진행됩니다.</p>
    : justDone
      ? <p className="bot-control-status done">✓ {CONTROL_CMD_LABEL[justDone]} 처리 완료 — 아래 최근 로그와 포지션에 반영됐습니다.</p>
      : null

  if (manualFlat) {
    return <div className="bot-control bot-control-flat">
      <div>
        <b>수동 정지됨 (전량 청산)</b>
        <small>
          {manualFlatPending ? '장 마감 중 — 다음 개장 시 매도 체결. ' : ''}
          {manualFlatTs ? `${fmt(manualFlatTs)} 청산. ` : ''}
          진입 버튼을 누르거나{nextRebalanceTs ? ' 다음 정기 리밸런스 시각' : ' 다음 리밸런스'}에 자동 재진입합니다.
        </small>
      </div>
      <button className="source-add" disabled={locked} onClick={() => send('enter')}>{busy ? '전송 중…' : pending ? '처리 대기 중…' : '지금 진입'}</button>
      {statusLine}
      {error && <p className="form-error">{error}</p>}
    </div>
  }

  return <div className="bot-control">
    {confirming ? <>
      <div>
        <b>{live ? '실계좌 전량 청산 — 되돌릴 수 없습니다.' : '전량 청산하시겠습니까?'}</b>
        <small>모든 롱/숏 포지션을 시장가로 청산하고 자동 재진입을 정지합니다. {live ? `봇이 다음 폴링(5초 내)에 실행합니다.` : '개장 중이면 이번 사이클, 장외면 개장 시 체결됩니다.'}</small>
      </div>
      <div className="bot-control-actions">
        <button className="source-cancel" disabled={locked} onClick={() => setConfirming(false)}>취소</button>
        <button className="source-add danger" disabled={locked} onClick={() => send('flatten')}>{busy ? '전송 중…' : pending ? '처리 대기 중…' : '청산 확인'}</button>
      </div>
    </> : <>
      <div><small>고점이라 판단되면 즉시 전량 청산하고 정지할 수 있습니다. 재진입은 진입 버튼 또는 다음 정기 리밸런스.{allowRebalance ? ' 리밸런스 시각까지 기다리지 않고 지금 랭킹으로 즉시 재구성할 수도 있습니다.' : ''}</small></div>
      <div className="bot-control-actions">
        {allowRebalance && <button className="source-add" disabled={locked} onClick={() => send('rebalance')}>{busy ? '전송 중…' : pending ? '처리 대기 중…' : '즉시 리밸런스'}</button>}
        <button className="source-cancel" disabled={locked} onClick={() => setConfirming(true)}>{pending ? '처리 대기 중…' : '즉시 매도'}</button>
      </div>
    </>}
    {statusLine}
    {error && <p className="form-error">{error}</p>}
  </div>
}

function PeriodTabs({ period, onChange, historyDays }: { period: TradingPeriod; onChange: (value: TradingPeriod) => void; historyDays?: number }) {
  return <div className="period-tabs">{TRADING_PERIOD_ORDER.map(value => {
    const days = TRADING_PERIOD_DAYS[value]
    const short = historyDays != null && days != null && historyDays < days
    return <button key={value} className={`${period === value ? 'active' : ''}${short ? ' short' : ''}`}
      title={short ? `보유 데이터 약 ${Math.floor(historyDays!)}일 — 이 기간은 전체와 동일하게 표시됩니다` : undefined}
      onClick={() => onChange(value)}>{TRADING_PERIOD_LABEL[value]}{short ? ' ·' : ''}</button>
  })}</div>
}

function PositionHistorySection({ symbolSeries, formatValue, nameFor }: { symbolSeries: Record<string, ChartPoint[]>; formatValue: (value: number) => string; nameFor?: (symbol: string) => string }) {
  const symbols = Object.keys(symbolSeries)
  const [selected, setSelected] = useState<string | null>(symbols[0] ?? null)
  useEffect(() => { if (selected === null || !symbols.includes(selected)) setSelected(symbols[0] ?? null) }, [symbols.join(',')])
  if (symbols.length === 0) return <p className="empty-state">아직 종목별 기록이 없습니다.</p>
  return <div className="position-history-section">
    <div className="source-actions">{symbols.map(symbol => <button key={symbol} className={selected === symbol ? 'source-add' : 'source-cancel'} onClick={() => setSelected(symbol)}>{nameFor ? nameFor(symbol) : symbol}</button>)}</div>
    {selected && <EquityLineChart points={symbolSeries[selected]} formatValue={formatValue} resetKey={selected}/>}
  </div>
}

function PositionTable({ title, head, rows, empty }: { title: string; head: string[]; rows: { key: string; cells: React.ReactNode[] }[]; empty: string }) {
  return <div className="position-table-section">
    <b>{title} ({rows.length})</b>
    <div className="position-table-wrap">
      <table className="position-table">
        <thead><tr>{head.map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0
            ? <tr><td colSpan={head.length} className="empty-state">{empty}</td></tr>
            : rows.map(row => <tr key={row.key}>{row.cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  </div>
}

type PositionBookEntry = { side: 'long' | 'short'; entryPrice: number; markPrice?: number; notionalUsdt: number; unrealizedPnlUsdt: number; leverage?: number }

// 거래소 포지션 탭 스타일 — 롱/숏 한 표에 방향 배지·ROE·미실현손익, ROE 내림차순 정렬.
function PositionBook({ positions, fallbackLeverage = 4 }: { positions: [string, PositionBookEntry][]; fallbackLeverage?: number }) {
  if (positions.length === 0) return <div className="posbook"><p className="empty-state">보유 중인 포지션이 없습니다.</p></div>
  const price = (v: number) => v >= 1000 ? v.toFixed(1) : v >= 1 ? v.toFixed(4) : v.toPrecision(3)
  const rows = positions
    .map(([symbol, p]) => ({
      symbol,
      side: p.side,
      notional: Math.abs(p.notionalUsdt),
      entry: p.entryPrice,
      mark: p.markPrice,
      pnl: p.unrealizedPnlUsdt,
      leverage: p.leverage && p.leverage > 0 ? p.leverage : fallbackLeverage,
      leverageSource: p.leverage && p.leverage > 0 ? '포지션 leverage 값' : 'broker/state 설정값, 없으면 기본 4x',
      roe: p.notionalUsdt ? MomentumDisplayRoe(p.unrealizedPnlUsdt, p.notionalUsdt, p.leverage || fallbackLeverage) : 0,
      priceReturn: p.notionalUsdt ? (p.unrealizedPnlUsdt / Math.abs(p.notionalUsdt)) * 100 : 0,
    }))
    .sort((a, b) => b.roe - a.roe)
  const longN = rows.filter(r => r.side === 'long').length
  const shortN = rows.filter(r => r.side === 'short').length
  const totalPnl = rows.reduce((sum, r) => sum + r.pnl, 0)
  const gross = rows.reduce((sum, r) => sum + r.notional, 0)
  return <div className="posbook">
    <div className="posbook-head">
      <div className="posbook-title">
        포지션
        <span className="posbook-tag long">롱 {longN}</span>
        <span className="posbook-tag short">숏 {shortN}</span>
        <span className="posbook-gross">명목 ${gross.toFixed(2)}</span>
      </div>
      <div className={`posbook-total ${totalPnl >= 0 ? 'up' : 'down'}`}>
        미실현 {totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}
      </div>
    </div>
    <div className="posbook-grid">
      <div className="posbook-row posbook-hd" style={{ gridTemplateColumns: '1.3fr .8fr 1fr .9fr .9fr 1.1fr 1.1fr 1.1fr' }}>
        <span>종목</span><span>방향</span><span className="ta-r">명목가치</span>
        <span className="ta-r">진입가</span><span className="ta-r">현재가</span><span className="ta-r" title="uPnL ÷ (명목가치 ÷ 레버리지). ROE 산식은 바이낸스 앱과 동일하며, 레버리지 출처는 포지션 값 → broker/state 설정값 → 기본 4x 순입니다.">ROE (증거금 대비)</span><span className="ta-r" title="uPnL ÷ 명목가치">가격 변동률 (명목 대비)</span><span className="ta-r">미실현 PnL</span>
      </div>
      {rows.map(r => (
        <div key={r.symbol} className={`posbook-row side-${r.side}`} style={{ gridTemplateColumns: '1.3fr .8fr 1fr .9fr .9fr 1.1fr 1.1fr 1.1fr' }}>
          <span className="posbook-sym">{r.symbol}<i>/USDT</i></span>
          <span><em className={`posbook-dir ${r.side}`}>{r.side === 'long' ? 'LONG' : 'SHORT'}</em></span>
          <span className="ta-r mono">${r.notional.toFixed(2)}</span>
          <span className="ta-r mono">{price(r.entry)}</span>
          <span className="ta-r mono">{r.mark ? price(r.mark) : '-'}</span>
          <span className={`ta-r mono ${r.roe >= 0 ? 'up' : 'down'}`} title={`${r.leverage}x · ${r.leverageSource}`}>{r.roe >= 0 ? '+' : ''}{r.roe.toFixed(2)}%</span>
          <span className={`ta-r mono ${r.priceReturn >= 0 ? 'up' : 'down'}`}>{r.priceReturn >= 0 ? '+' : ''}{r.priceReturn.toFixed(2)}%</span>
          <span className={`ta-r mono ${r.pnl >= 0 ? 'up' : 'down'}`}>{r.pnl >= 0 ? '+' : ''}${r.pnl.toFixed(2)}</span>
        </div>
      ))}
      <div className="posbook-row posbook-hd" style={{ gridTemplateColumns: '1.3fr .8fr 1fr .9fr .9fr 1.1fr 1.1fr 1.1fr' }}>
        <span style={{ gridColumn: '1 / 8' }}>포지션 합계 (이번 세션 손익)</span>
        <span className={`ta-r mono ${totalPnl >= 0 ? 'up' : 'down'}`}>{totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}</span>
      </div>
    </div>
  </div>
}

function MomentumDisplayRoe(pnl: number, notional: number, leverage?: number) {
  const margin = Math.abs(notional) / (leverage && leverage > 0 ? leverage : 4)
  return margin > 0 ? pnl / margin * 100 : 0
}

function Wrap({ embedded, onClose, eyebrow, title, children }: { embedded?: boolean; onClose?: () => void; eyebrow: string; title: string; children: React.ReactNode }) {
  if (embedded) return <div className="trading-dashboard-embedded">{children}</div>
  return <aside className="side-modal trading-dashboard" role="dialog" aria-modal="true">
    <div className="sheet-header"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>{onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}</div>
    {children}
  </aside>
}

export function TradingDashboard({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const [data, setData] = useState<TradingState | null>(null)
  const [period, setPeriod] = useState<TradingPeriod>('week')
  useEffect(() => {
    const load = () => { if (!document.hidden) fetch('/api/trading/state', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setData) }
    load()
    const timer = window.setInterval(load, 30000)
    return () => window.clearInterval(timer)
  }, [])
  const fmt = (value: string) => new Date(value).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const fmtDate = (value: string) => new Date(value).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
  const positions = data ? Object.entries(data.positions) : []
  const openNotional = positions.reduce((sum, [, p]) => sum + p.notionalUsdt, 0)
  const pnlSeries: ChartPoint[] = data ? data.equityHistory.map(point => ({ ts: point.ts, value: point.totalPnlUsdt })) : []
  const { pnl: periodPnl, shortHistory: periodShort } = data
    ? periodPnlFromSeries(pnlSeries, data.totalPnlUsdt, period)
    : { pnl: 0, shortHistory: false }
  const periodReturnPct = data && data.totalCapitalUsdt > 0 ? (periodPnl / data.totalCapitalUsdt) * 100 : 0
  const startingCapital = data ? data.totalCapitalUsdt - data.totalPnlUsdt : 0
  const overallReturnPct = startingCapital > 0 && data ? (data.totalPnlUsdt / startingCapital) * 100 : 0
  const chartPoints: ChartPoint[] = filterChartPoints(pnlSeries, period)
  const symbolSeries: Record<string, ChartPoint[]> = data ? Object.fromEntries(Object.entries(data.positionHistory).map(([symbol, points]) => [symbol, points.map(point => ({ ts: point.ts, value: point.unrealizedPnlUsdt }))])) : {}
  return <Wrap embedded={embedded} onClose={onClose} eyebrow="TRADER Q" title="트레이딩 대시보드">
    <p className="source-intro">바이낸스 실계좌 실거래 현황입니다. 실제 자금이 투입되며, 총 자본은 매 사이클 실제 잔고를 조회해 동적으로 산정됩니다 — 펀딩비·현물/선물 체결가는 실거래소 실측치이며, 두 다리의 가격 괴리(베이시스)·슬리피지에서 나는 손익도 총 손익에 반영됩니다.</p>
    <div className="trading-status-card">
      <BotStatusPill tone={data?.tradingHalted ? 'deprecated' : 'paused'} label={data?.tradingHalted ? '⚠ 손실 한도로 중지됨' : '신규 진입 중단 · 자금 이관 중'}/>
      <p>전략: 펀딩비 차익거래(현물 롱 + 무기한선물 숏, ETH·XRP·DOGE) · 총 자본 ${data?.totalCapitalUsdt?.toFixed(2) ?? '-'}</p>
      <p>시작일: {data?.inceptionTs ? fmtDate(data.inceptionTs) : '아직 시작 전'}</p>
    </div>
    {data?.tradingHalted && <p className="trading-halt-banner">누적 손실이 총 자본의 8%를 넘어 전 포지션을 자동 청산하고 신규 진입을 중지했습니다. 재개하려면 서버의 상태 파일을 수동으로 초기화해야 합니다.</p>}
    {data ? <>
      <PeriodTabs period={period} onChange={setPeriod} historyDays={historySpanDays(pnlSeries)}/>
      <div className="trading-metrics">
        <div><b>${startingCapital.toFixed(2)}</b><span>시작 자본</span></div>
        <div><b>${data.totalCapitalUsdt.toFixed(2)}</b><span>현재 자본</span></div>
        <div><b className={overallReturnPct >= 0 ? 'positive' : 'negative'}>{overallReturnPct >= 0 ? '+' : ''}{overallReturnPct.toFixed(2)}%</b><span>전체 수익률</span></div>
        <div><b className={periodReturnPct >= 0 ? 'positive' : 'negative'}>{periodReturnPct >= 0 ? '+' : ''}{periodReturnPct.toFixed(2)}%</b><span>{TRADING_PERIOD_LABEL[period]} 수익률{periodShort ? ' *' : ''}</span></div>
        <div><b className={periodPnl >= 0 ? 'positive' : 'negative'}>{periodPnl >= 0 ? '+' : ''}${periodPnl.toFixed(2)}</b><span>{TRADING_PERIOD_LABEL[period]} 손익{periodShort ? ' *' : ''}</span></div>
        <div><b>{positions.length}</b><span>보유 종목</span></div>
        <div><b>${openNotional.toFixed(2)}</b><span>매수 금액(진입시점 기준)</span></div>
      </div>
      {periodShort && <p className="usage-note">* 보유 equity 히스토리가 선택 기간보다 짧아, 기록이 시작된 시점부터의 값으로 표시됩니다(전체와 동일).</p>}
      <EquityLineChart points={chartPoints} formatValue={value => `$${value.toFixed(2)}`} resetKey={period}/>
      <p className="usage-note">매수 금액은 각 포지션이 진입한 시점의 노셔널로 고정됩니다 — 청산 전까지 재조정하지 않으므로(왕복수수료 절감), 총 자본이 늘어도 이미 보유중인 포지션의 금액은 그대로입니다. 신규 진입/재진입 시에만 그 시점의 총 자본 기준으로 다시 계산됩니다.</p>
      <PositionTable title="보유 포지션" empty="현재 보유 중인 포지션이 없습니다." head={['종목', '진입가(현물/선물)', '수량', '누적 펀딩수취', '미실현 가격손익', '진입수수료', '순손익', '수익률']}
        rows={positions.map(([symbol, p]) => {
          const netPnl = p.accruedFundingUsdt + p.unrealizedPricePnlUsdt - p.entryFeeUsdt
          const returnPct = p.notionalUsdt > 0 ? (netPnl / p.notionalUsdt) * 100 : 0
          return { key: symbol, cells: [
            <b>{symbol}</b>,
            `${p.entrySpotPrice || p.entryPrice} / ${p.entryPerpPrice || p.entryPrice}`,
            p.amount.toFixed(4),
            `$${p.accruedFundingUsdt.toFixed(2)}`,
            `$${p.unrealizedPricePnlUsdt.toFixed(2)}`,
            `$${p.entryFeeUsdt.toFixed(2)}`,
            <span className={netPnl >= 0 ? 'positive' : 'negative'}>{netPnl >= 0 ? '+' : ''}${netPnl.toFixed(2)}</span>,
            <span className={returnPct >= 0 ? 'positive' : 'negative'}>{returnPct >= 0 ? '+' : ''}{returnPct.toFixed(2)}%</span>,
          ] }
        })}/>
      <b className="chart-section-title">종목별 미실현손익 추이</b>
      <PositionHistorySection symbolSeries={symbolSeries} formatValue={value => `$${value.toFixed(2)}`}/>
      <div className="usage-table">
        <b>최근 로그</b>
        {data.tradeLog.length === 0 ? <p className="empty-state">아직 기록이 없습니다.</p> : data.tradeLog.slice(-15).reverse().map((entry, index) => <article key={index}><span>{fmt(entry.ts)}</span><small>{entry.message}</small></article>)}
      </div>
      <p className="usage-note">누적 펀딩수취 ${data.cumulativeFundingUsdt.toFixed(2)} · 누적 가격손익(베이시스/슬리피지) ${data.cumulativePricePnlUsdt.toFixed(2)} · 미실현 가격손익 ${data.unrealizedPricePnlUsdt.toFixed(2)} · 누적 수수료 ${data.cumulativeFeeUsdt.toFixed(2)} · 전체 누적 순손익 ${data.totalPnlUsdt.toFixed(2)} · 30초마다 자동 새로고침됩니다.</p>
    </> : <p className="empty-state">상태를 불러오는 중…</p>}
  </Wrap>
}

function StockRotationDashboard({ market, onClose, embedded }: { market: 'kr' | 'us'; onClose?: () => void; embedded?: boolean }) {
  const cfg = ROTATION_MARKETS[market]
  const [data, setData] = useState<StockRotationState | null>(null)
  const [period, setPeriod] = useState<TradingPeriod>('week')
  const load = useCallback(() => {
    if (!document.hidden) fetch(cfg.endpoint, { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setData)
  }, [cfg.endpoint])
  useEffect(() => {
    load()
    const timer = window.setInterval(load, 30000)
    return () => window.clearInterval(timer)
  }, [load])
  const fmt = (value: string) => new Date(value).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const name = (symbol: string) => { const n = data?.symbolNames?.[symbol]; return n && market === 'kr' ? `${n} (${symbol})` : symbol }
  const brokerPositions = Object.entries(data?.broker?.positions ?? {})
  const pendingSells = data?.pendingSells ?? []
  const pendingBuys = data?.pendingBuys ?? []
  const targetBasket = data?.targetBasket ?? []
  const heldSymbols = data?.heldSymbols ?? []
  const realized = data?.realizedPnl ?? 0
  const unrealized = data?.broker?.positionsUnrealizedPnl ?? data?.unrealizedPnl ?? 0
  const totalPnl = realized + unrealized
  const budget = data?.budget || cfg.budget
  const equity = data?.equity ?? budget
  const entryValue = data?.broker?.positionsEntry ?? data?.entryValue ?? 0
  const currentValue = data?.broker?.positionsEval ?? data?.deployedValue ?? 0
  const returnPct = data?.returnPct ?? (budget > 0 ? (totalPnl / budget) * 100 : 0)
  const pnlSeries: ChartPoint[] = mergeHistorySeries(
    (data?.equityHistory ?? []).map(p => ({ ts: p.ts, value: p.totalPnl })),
    data?.equityHistoryDaily ?? [],
  )
  const { pnl: periodPnl, shortHistory: periodShort } = periodPnlFromSeries(pnlSeries, totalPnl, period)
  const periodReturnPct = budget > 0 ? (periodPnl / budget) * 100 : 0
  const chartPoints: ChartPoint[] = filterChartPoints(pnlSeries, period)
  const symbolSeries: Record<string, ChartPoint[]> = Object.fromEntries(Object.entries(data?.positionHistory ?? {}).map(([s, pts]) => [s, (pts ?? []).map(p => ({ ts: p.ts, value: p.unrealizedPnl }))]))
  const queued = [...pendingSells, ...pendingBuys]
  return <Wrap embedded={embedded} onClose={onClose} eyebrow="TRADER Q" title={cfg.title}>
    <p className="source-intro">{cfg.intro}</p>
    <div className="trading-status-card">
      <BotStatusPill tone="live" label={data?.regimeCash ? '가동 중 · 레짐필터(전액 현금)' : '가동 중 · 모의투자'}/>
      <p>잔고(KIS API 조회) {data ? <b className={totalPnl >= 0 ? 'positive' : 'negative'}>{cfg.money(equity)}</b> : '-'} · 손익 {data ? <b className={totalPnl >= 0 ? 'positive' : 'negative'}>{totalPnl >= 0 ? '+' : ''}{cfg.money(totalPnl)}</b> : '-'} (실현 {cfg.money(realized)} + 미실현 {cfg.money(unrealized)})</p>
      <p>마지막 리밸런스일: {data?.lastRebalanceDate ?? '아직 없음'} · 최근 계획일: {data?.lastPlanDate ?? '없음'}{data?.broker?.queriedTs ? ` · 잔고조회 ${fmt(data.broker.queriedTs)}` : ''}</p>
      {data?.broker && market === 'us' && <p className="usage-note">계좌 KRW 예수금(국장·미장 공용) {Math.round(data.broker.accountCashKrw).toLocaleString()}원 · 계좌 총평가 {Math.round(data.broker.accountTotalKrw).toLocaleString()}원</p>}
    </div>
    {data && data.consecutiveCycleFailures >= 30 && <p className="budget-alert">
      ⚠ KIS 서버 연결이 계속 실패하고 있습니다(연속 {data.consecutiveCycleFailures}회{data.lastCycleErrorTs ? `, 마지막 ${fmt(data.lastCycleErrorTs)}` : ''}) — 매수/매도가 진행되지 않고 있을 수 있습니다.
      {data.lastCycleError ? <><br/><span className="usage-note">{data.lastCycleError}</span></> : null}
    </p>}
    {data && <BotControlPanel bot={market === 'kr' ? 'kr-rotation' : 'us-rotation'}
      manualFlat={data.broker?.manualFlat} manualFlatPending={data.broker?.manualFlatPending}
      manualFlatTs={data.broker?.manualFlatTs} consumedControlNonce={data.consumedControlNonce} onDone={load}/>}
    {data ? <>
      <PeriodTabs period={period} onChange={setPeriod} historyDays={historySpanDays(pnlSeries)}/>
      <div className="trading-metrics">
        <div><b>{cfg.money(budget)}</b><span>배정 예산</span></div>
        <div><b>{cfg.money(entryValue)}</b><span>진입금액(매입원가)</span></div>
        <div><b>{cfg.money(currentValue)}</b><span>현재금액(평가금액)</span></div>
        <div><b>{cfg.money(equity)}</b><span>현재 잔고(API)</span></div>
        <div><b className={returnPct >= 0 ? 'positive' : 'negative'}>{returnPct >= 0 ? '+' : ''}{returnPct.toFixed(2)}%</b><span>전체 수익률</span></div>
        <div><b className={periodReturnPct >= 0 ? 'positive' : 'negative'}>{periodReturnPct >= 0 ? '+' : ''}{periodReturnPct.toFixed(2)}%</b><span>{TRADING_PERIOD_LABEL[period]} 수익률{periodShort ? ' *' : ''}</span></div>
        <div><b className={periodPnl >= 0 ? 'positive' : 'negative'}>{periodPnl >= 0 ? '+' : ''}{cfg.money(periodPnl)}</b><span>{TRADING_PERIOD_LABEL[period]} 손익{periodShort ? ' *' : ''}</span></div>
        <div><b>{brokerPositions.length}</b><span>보유 종목</span></div>
        <div><b>{pendingBuys.length}</b><span>매수 대기</span></div>
        <div><b>{pendingSells.length}</b><span>매도 대기</span></div>
      </div>
      {periodShort && <p className="usage-note">* 보유 equity 히스토리가 선택 기간보다 짧아, 기록이 시작된 시점부터의 값으로 표시됩니다(전체와 동일).</p>}
      <EquityLineChart points={chartPoints} formatValue={cfg.money} resetKey={period}/>
      <PositionTable title="보유 포지션 (KIS 잔고 API)" empty="현재 보유 중인 포지션이 없습니다." head={['종목', '수량', '현재가', '평가금액', '평가손익']}
        rows={brokerPositions.map(([symbol, p]) => ({ key: symbol, cells: [
          <b>{name(symbol)}</b>,
          `${p.qty}`,
          cfg.money(p.price),
          cfg.money(p.evalAmt),
          <span className={p.pnl >= 0 ? 'positive' : 'negative'}>{p.pnl >= 0 ? '+' : ''}{cfg.money(p.pnl)} ({p.pnlPct >= 0 ? '+' : ''}{p.pnlPct.toFixed(2)}%)</span>,
        ] }))}/>
      {targetBasket.length > 0 && <PositionTable title="목표 바스켓 (최근 리밸런스)" empty="없음" head={['종목', '상태']}
        rows={targetBasket.map(symbol => ({ key: `t-${symbol}`, cells: [<b>{name(symbol)}</b>, heldSymbols.includes(symbol) ? '보유 중' : (pendingBuys.includes(symbol) ? '매수 대기' : '미체결')] }))}/>}
      {queued.length > 0 && <PositionTable title="매매 대기열 (다음 장중 체결)" empty="없음" head={['종목', '방향']}
        rows={[
          ...pendingSells.map(s => ({ key: `s-${s}`, cells: [<b>{name(s)}</b>, '매도'] })),
          ...pendingBuys.map(s => ({ key: `b-${s}`, cells: [<b>{name(s)}</b>, '매수'] })),
        ]}/>}
      <b className="chart-section-title">종목별 평가손익 추이</b>
      <PositionHistorySection symbolSeries={symbolSeries} formatValue={cfg.money} nameFor={name}/>
      <div className="usage-table">
        <b>최근 로그</b>
        {(data.tradeLog ?? []).length === 0 ? <p className="empty-state">아직 기록이 없습니다.</p> : (data.tradeLog ?? []).slice(-15).reverse().map((entry, index) => <article key={index}><span>{fmt(entry.ts)}</span><small>{entry.message}</small></article>)}
      </div>
      <p className="usage-note">30초마다 자동 새로고침 · 잔고·평가·손익은 KIS 잔고조회 API 값을 그대로 표시합니다(자체 계산 아님).</p>
    </> : <p className="empty-state">상태를 불러오는 중…</p>}
  </Wrap>
}

export function KrTradingDashboard(props: { onClose?: () => void; embedded?: boolean }) {
  return <StockRotationDashboard market="kr" {...props}/>
}

export function UsTradingDashboard(props: { onClose?: () => void; embedded?: boolean }) {
  return <StockRotationDashboard market="us" {...props}/>
}

export function MomentumRotationDashboard({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const [data, setData] = useState<MomentumRotationState | null>(null)
  const [period, setPeriod] = useState<TradingPeriod>('week')
  const load = useCallback(() => {
    if (!document.hidden) fetch('/api/trading/momentum-rotation/state', { credentials: 'include' }).then(r => r.ok ? r.json() : null).then(setData)
  }, [])
  useEffect(() => {
    load()
    const timer = window.setInterval(load, 30000)
    return () => window.clearInterval(timer)
  }, [load])
  const fmt = (value: string) => new Date(value).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const live = data?.mode === 'live'
  const positions = Object.entries(data?.broker?.positions ?? data?.positions ?? {})
  const longs = positions.filter(([, p]) => p.side === 'long')
  const shorts = positions.filter(([, p]) => p.side === 'short')
  const equity = data?.broker?.equityUsdt ?? data?.equityUsdt ?? 0
  const unrealized = positions.reduce((sum, [, p]) => sum + p.unrealizedPnlUsdt, 0)
  const displayEquity = data?.marginBalance ?? equity
  const startingCapital = data?.entryCapitalUsdt ?? data?.inceptionEquityUsdt ?? 0
  const totalPnl = displayEquity - startingCapital
  const overallReturnPct = startingCapital > 0 ? (totalPnl / startingCapital) * 100 : 0
  const drawdown = data?.broker?.drawdown ?? data?.drawdown ?? 0
  const hwm = data?.broker?.hwmUsdt ?? data?.hwmUsdt ?? 0
  const grossNotional = data?.broker?.grossNotionalUsdt ?? 0
  const grossMultiple = equity > 0 && grossNotional > 0 ? `${(grossNotional / equity).toFixed(1)}x` : '-'
  // 세션 손익은 현재 포지션 uPnL 합계이며 ROE 분모는 equity에서 이 미실현 금액을 뺀 자본이다.
  const sessionPnl = unrealized
  const sessionReturnPct = displayEquity > unrealized ? unrealized / (displayEquity - unrealized) * 100 : 0
  const pnlSeries: ChartPoint[] = mergeHistorySeries(
    (data?.equityHistory ?? []).map(point => ({ ts: point.ts, value: point.totalPnlUsdt })),
    data?.equityHistoryDaily ?? [],
  )
  const rollingKey = period === 'day' ? 'day' : period === 'week' ? 'week' : period === 'month' ? 'month' : null
  const rolling = rollingKey ? data?.rollingPeriods?.[rollingKey] : null
  const legacyPeriod = periodPnlFromSeries(pnlSeries, totalPnl, period)
  const periodPnl = period === 'all' ? totalPnl : (rolling?.pnl ?? legacyPeriod.pnl)
  const periodReturnPct = period === 'all' ? overallReturnPct : (rolling?.returnPct ?? 0)
  const periodShort = period === 'all' ? false : (rolling?.shortHistory ?? legacyPeriod.shortHistory)
  const chartPoints: ChartPoint[] = filterChartPoints(pnlSeries, period)
  const symbolSeries: Record<string, ChartPoint[]> = Object.fromEntries(Object.entries(data?.positionHistory ?? {}).map(([symbol, points]) => [symbol, (points ?? []).map(point => ({ ts: point.ts, value: point.unrealizedPnlUsdt }))]))
  const statusTone: BotTone = data?.halted ? 'deprecated' : 'live'
  const statusLabel = data?.halted ? '⚠ 킬 스위치 발동 · 정지됨' : (live ? `가동 중 · mainnet 총 ${grossMultiple}` : '가동 중 · 백테스트(페이퍼)')
  return <Wrap embedded={embedded} onClose={onClose} eyebrow="TRADER Q" title="모멘텀 로테이션 대시보드">
    <p className="source-intro">{live
      ? `바이낸스 실계좌(mainnet) 코인 선물 상대모멘텀 롱숏 로테이션입니다. 14일 모멘텀 · 3일마다 리밸런스 · 롱/숏 각 최대 8종목 · 레버리지 4x · 총명목 약 3.8x(equity의 95% 배치) · 디레버 없음 · 손실 35% 도달 시 전량 청산 후 14일 쉬고 자동 재개 · BTC 14일 -10% 급락 시 전량 현금 대기.`
      : '코인 선물 상대모멘텀 롱숏 로테이션 백테스트(페이퍼) 현황입니다. 실주문 없음 — 가상자본 시뮬레이션.'}</p>
    <div className="trading-status-card">
      <BotStatusPill tone={statusTone} label={statusLabel}/>
      {(data?.accountStale || data?.realizedIncome?.realizedStale) && <p className="usage-note">바이낸스 표시 데이터 갱신 지연{data?.accountAsOf ? ` · 계좌 ${fmt(data.accountAsOf)}` : ''}{data?.realizedIncome?.realizedAsOf ? ` · 실현손익 ${fmt(data.realizedIncome.realizedAsOf)}` : ''}</p>}
      {data && <p className="trading-headline-stat">이번 세션 수익률 (equity − 미실현 PnL 기준금액 대비) <b className={sessionReturnPct >= 0 ? 'positive' : 'negative'}>{sessionReturnPct >= 0 ? '+' : ''}{sessionReturnPct.toFixed(2)}% ({sessionPnl >= 0 ? '+' : ''}${sessionPnl.toFixed(2)})</b></p>}
      <p>지갑잔고 <b>{data?.marginBalance == null ? '-' : `$${data.marginBalance.toFixed(2)}`}</b> <small>(미실현 포함)</small> · 바이낸스 앱 Asset Value(미실현 제외) <b>{data?.walletBalance == null ? '-' : `$${data.walletBalance.toFixed(2)}`}</b> · 미실현손익 {data ? `$${unrealized.toFixed(2)}` : '-'}</p>
      <p>전체 누적손익 {data ? <b className={totalPnl >= 0 ? 'positive' : 'negative'}>{totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}</b> : '-'} · 실현 누적손익(수수료·펀딩 포함) <span title="실현 누적손익 = 바이낸스 앱 PNL 정의(실현+수수료+펀딩, 미실현 제외)">ⓘ</span> 3개월 {data?.realizedIncome?.realized3m == null ? '-' : `$${data.realizedIncome.realized3m.toFixed(2)}`} / 30일 {data?.realizedIncome?.realized30d == null ? '-' : `$${data.realizedIncome.realized30d.toFixed(2)}`} / 7일 {data?.realizedIncome?.realized7d == null ? '-' : `$${data.realizedIncome.realized7d.toFixed(2)}`}</p>
      <p>마지막 리밸런스: {data?.lastRebalanceTs ? fmt(data.lastRebalanceTs) : '아직 없음'}{data?.broker?.queriedTs ? ` · 잔고조회 ${fmt(data.broker.queriedTs)}` : ''}</p>
      {live && <p className="usage-note">고점(HWM) ${hwm.toFixed(2)} · 현재 낙폭 {(drawdown * 100).toFixed(1)}% (킬 35%, 디레버 없음)</p>}
    </div>
    {data && !data.halted && <BotControlPanel bot="momentum-rotation" live={live} allowRebalance
      manualFlat={data.broker?.manualFlat} manualFlatTs={data.broker?.manualFlatTs}
      nextRebalanceTs={data.nextRebalanceTs} consumedControlNonce={data.consumedControlNonce} onDone={load}/>}
    {data ? <>
      <PeriodTabs period={period} onChange={setPeriod} historyDays={historySpanDays(pnlSeries)}/>
      <div className="trading-metrics">
        {/* 2열 그리드라 인접 두 칸이 한 행 — 서로 짝이 되는 지표끼리 붙여야 시각적으로 헷갈리지 않는다
            (전엔 세션수익률/세션손익이 다른 행에 떨어져 표시됐음). */}
        <div><b>${startingCapital.toFixed(2)}</b><span title="바이낸스 income TRANSFER 순합계. 조회 실패 시 마지막 성공값, 최초 실패 시 봇 inception 자본">진입금액(순입금 합계) ⓘ</span></div>
        <div><b>{data?.marginBalance == null ? '-' : `$${data.marginBalance.toFixed(2)}`}</b><span>지갑잔고 <small>(미실현 포함)</small></span></div>
        <div><b><small>{data?.walletBalance == null ? '-' : `$${data.walletBalance.toFixed(2)}`}</small></b><span><small>바이낸스 앱 Asset Value(미실현 제외)</small></span></div>
        <div><b className={sessionReturnPct >= 0 ? 'positive' : 'negative'}>{sessionReturnPct >= 0 ? '+' : ''}{sessionReturnPct.toFixed(2)}%</b><span title="분모 = totalMarginBalance(equity) − 포지션 미실현 PnL">이번 세션 수익률 (equity − 미실현 기준금액 대비)</span></div>
        <div><b className={sessionPnl >= 0 ? 'positive' : 'negative'}>{sessionPnl >= 0 ? '+' : ''}${sessionPnl.toFixed(2)}</b><span>이번 세션 손익</span></div>
        <div><b className={overallReturnPct >= 0 ? 'positive' : 'negative'}>{overallReturnPct >= 0 ? '+' : ''}{overallReturnPct.toFixed(2)}%</b><span title="(현재 equity − 바이낸스 income TRANSFER 순합계) ÷ 순입금 합계">전체 수익률 (순입금 대비)</span></div>
        <div><b>{data?.marginUtilization == null ? '-' : `${(data.marginUtilization * 100).toFixed(1)}%`}{data?.marginUtilization != null && data.marginUtilization >= .95 && <small className="negative"> 경고</small>}</b><span>마진 사용률(초기증거금/마진잔고)</span></div>
        <div><b>${grossNotional.toFixed(2)}</b><span>명목 노출(롱+숏)</span></div>
        <div><b className={periodReturnPct >= 0 ? 'positive' : 'negative'}>{periodReturnPct >= 0 ? '+' : ''}{periodReturnPct.toFixed(2)}%</b><span title={`equity 변화에서 기간 내 Binance TRANSFER 순입출금을 제거한 수익률. 기준 시점: ${rolling?.basisTs ? fmt(rolling.basisTs) : '기록 없음'}`}>{period === 'all' ? '전체' : `롤링 ${period === 'day' ? '1일' : period === 'week' ? '7일' : '30일'} 대비`} 수익률{periodShort ? ' *' : ''}</span></div>
        <div><b className={periodPnl >= 0 ? 'positive' : 'negative'}>{periodPnl >= 0 ? '+' : ''}${periodPnl.toFixed(2)}</b><span title={`equity 변화에서 기간 내 Binance TRANSFER 순입출금을 제거. 기준 시점: ${rolling?.basisTs ? fmt(rolling.basisTs) : '기록 없음'}`}>{period === 'all' ? '전체' : `롤링 ${period === 'day' ? '1일' : period === 'week' ? '7일' : '30일'} 대비`} 손익{periodShort ? ' *' : ''}</span></div>
        <div><b className={drawdown > 0.15 ? 'negative' : ''}>{(drawdown * 100).toFixed(1)}%</b><span>현재 낙폭</span></div>
        <div><RebalanceCountdown target={data.nextRebalanceTs}/><span>다음 리밸런스까지{data.rebalanceEveryDays ? ` (${data.rebalanceEveryDays}일 주기)` : ''}</span></div>
        <div><b>{longs.length}</b><span>롱 포지션</span></div>
        <div><b>{shorts.length}</b><span>숏 포지션</span></div>
      </div>
      {periodShort && <p className="usage-note">* 보유 equity 히스토리가 선택 기간보다 짧아, 기록이 시작된 시점부터의 값으로 표시됩니다(전체와 동일).</p>}
      <EquityLineChart points={chartPoints} formatValue={value => `$${value.toFixed(2)}`} resetKey={period}/>
      <PositionBook positions={positions} fallbackLeverage={data?.broker?.leverage || 4}/>
      <b className="chart-section-title">종목별 미실현손익 추이</b>
      <PositionHistorySection symbolSeries={symbolSeries} formatValue={value => `$${value.toFixed(2)}`}/>
      <div className="usage-table">
        <b>최근 로그</b>
        {(data.tradeLog ?? []).length === 0 ? <p className="empty-state">아직 기록이 없습니다.</p> : (data.tradeLog ?? []).slice(-15).reverse().map((entry, index) => <article key={index}><span>{fmt(entry.ts)}</span><small>{entry.message}</small></article>)}
      </div>
      <p className="usage-note">30초마다 자동 새로고침 · 잔고/포지션/낙폭은 바이낸스 API(totalMarginBalance, fetch_positions) 조회값입니다.</p>
    </> : <p className="empty-state">상태를 불러오는 중…</p>}
  </Wrap>
}

const COIN_SWING6_SYMBOLS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB']

// 6종목 롱숏 EMA크로스 완전 페이퍼봇 — 레버리지/리밸런스/세션 개념 없음(종목당 슬롯 1개,
// 신호 뜨면 진입해 고정 익절+5%/손절-3%까지 들고 있다가 청산, 계속 반복). "펀딩 아비" 탭 자리를
// 이어받음(그 전략은 신규진입 중단으로 유휴 상태였음).
export function CoinSwing6Dashboard({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const [data, setData] = useState<CoinStrategyReturnsState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (document.hidden) return
    try {
      const response = await fetch('/api/trading/coin-swing6/strategy-returns', { credentials: 'include' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setData(await response.json() as CoinStrategyReturnsState)
      setError(null)
    } catch {
      setError('전략별 모의투자 수익률을 불러오지 못했습니다.')
    }
  }, [])
  useEffect(() => {
    load()
    const timer = window.setInterval(load, 30000)
    return () => window.clearInterval(timer)
  }, [load])
  return <Wrap embedded={embedded} onClose={onClose} eyebrow="TRADER Q" title="코인 6종목 스윙 대시보드">
    <div className="coin-strategy-board-head">
      <span>6종목 페이퍼 테스트</span>
      <small>{COIN_SWING6_SYMBOLS.join(' · ')}</small>
    </div>
    {error ? <p className="empty-state">{error}</p> : !data ? <p className="empty-state">전략별 수익률을 불러오는 중…</p> : data.strategies.length === 0 ? <p className="empty-state">6종목 데이터 수집이 시작되기를 기다리는 중입니다.</p> : <div className="coin-strategy-grid" aria-label="20개 전략별 수익률">
      {data.strategies.map(strategy => <article className="coin-strategy-card" key={strategy.strategyId}>
        <span title={strategy.name}>{strategy.name}</span>
        <b className={strategy.returnPct >= 0 ? 'positive' : 'negative'}>{strategy.returnPct >= 0 ? '+' : ''}{strategy.returnPct.toFixed(2)}%</b>
      </article>)}
    </div>}
    {data?.updatedAt && <p className="coin-strategy-updated">데이터 갱신 {new Date(data.updatedAt).toLocaleString('ko-KR')}</p>}
  </Wrap>
}

function StateTradeLog({ entries }: { entries: Record<string, unknown>[] }) {
  return <div className="usage-table"><b>최근 거래 기록</b>{entries.length === 0 ? <p className="empty-state">아직 기록이 없습니다.</p> : entries.slice(-10).reverse().map((entry, i) => <article key={i}><small>{Object.entries(entry).map(([key, value]) => `${key}: ${String(value)}`).join(' · ')}</small></article>)}</div>
}

function StrategyStateView({ nav, holdings, history, log }: { nav: number; holdings: Record<string, number>; history: { ts: string; nav: number; spyNav: number }[]; log: Record<string, unknown>[] }) {
  const points = history.map(p => ({ ts: p.ts, value: p.nav }))
  const comparison = history.map(p => ({ ts: p.ts, value: p.spyNav }))
  return <>
    <div className="coin-strategy-board-head"><span>현재 NAV</span><b className="metric-value">${nav.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
    <div className="usage-table"><b>보유 수량</b>{Object.keys(holdings).length === 0 ? <p className="empty-state">보유 종목이 없습니다.</p> : Object.entries(holdings).map(([symbol, qty]) => <article key={symbol}><span>{symbol}</span><b>{qty.toLocaleString()}</b></article>)}</div>
    <b className="chart-section-title">NAV vs SPY 보유</b>
    {points.length > 1 ? <><EquityLineChart points={filterChartPoints(points, 'all')} comparisonPoints={filterChartPoints(comparison, 'all')} formatValue={value => `$${value.toFixed(2)}`}/><p className="usage-note">실선: 전략 NAV · 비교선: SPY 보유</p></> : <p className="empty-state">차트 기록이 없습니다.</p>}
    <StateTradeLog entries={log}/>
  </>
}

function useTradingState<T>(url: string, failureMessage: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (document.hidden) return
    try {
      const response = await fetch(url, { credentials: 'include' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setData(await response.json() as T)
      setError(null)
    } catch { setError(failureMessage) }
  }, [failureMessage, url])
  useEffect(() => { load(); const timer = window.setInterval(load, 30000); return () => window.clearInterval(timer) }, [load])
  return { data, error }
}

export function VolregR1Dashboard({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const { data, error } = useTradingState<VolregR1State>('/api/trading/volreg-r1/state', 'VOLREG-R1 상태를 불러오지 못했습니다.')
  const weights = data?.executedWeights ?? {}
  const holdings = data?.holdings ?? {}
  return <Wrap embedded={embedded} onClose={onClose} eyebrow="TRADER Q" title="VOLREG-R1 대시보드">
    <p className="usage-note"><b>실거래 아님 · 가상 장부(paper)</b></p>
    {error ? <p className="empty-state">{error}</p> : !data ? <p className="empty-state">상태를 불러오는 중…</p> : <>
      <div className="stats-grid"><div><b>{data.regimeState === 1 ? '위험선호' : data.regimeState === 0 ? '위험회피' : `상태 ${data.regimeState}`}</b><span>레짐 · {data.regimeStateAsofDate ?? '날짜 없음'}</span></div><div><b>${data.navUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b><span>가상 계좌 NAV</span></div><div><b>{data.lastSignalDate ?? '—'}</b><span>마지막 신호일</span></div><div><b>{data.lastRebalanceDate ?? '—'}</b><span>마지막 리밸런스일</span></div></div>
      <div className="usage-table"><b>현재 보유 비중</b>{Object.keys(weights).length ? Object.entries(weights).map(([symbol, weight]) => <article key={symbol}><span>{symbol}</span><b>{(weight * 100).toFixed(1)}% · {holdings[symbol] ?? 0}주</b></article>) : Object.entries(holdings).map(([symbol, qty]) => <article key={symbol}><span>{symbol}</span><b>{qty}주</b></article>)}</div>
      <b className="chart-section-title">NAV vs SPY 보유</b>
      {data.equityHistory.length > 1 && <><EquityLineChart points={filterChartPoints(data.equityHistory.map(p => ({ ts: p.ts, value: p.nav })), 'all')} comparisonPoints={filterChartPoints(data.equityHistory.map(p => ({ ts: p.ts, value: p.spyNav })), 'all')} formatValue={value => `$${value.toFixed(2)}`}/><p className="usage-note">실선: 전략 NAV · 비교선: SPY 보유</p></>}
      <StateTradeLog entries={data.tradeLog}/>
    </>}
  </Wrap>
}

export function Em10Dashboard({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  const { data, error } = useTradingState<Em10State>('/api/trading/em10/state', 'EM10 상태를 불러오지 못했습니다.')
  const empty = !data || (Object.keys(data.holdings).length === 0 && data.equityHistory.length === 0)
  return <Wrap embedded={embedded} onClose={onClose} eyebrow="TRADER Q" title="EM10 대시보드">
    {error ? <p className="empty-state">{error}</p> : !data ? <p className="empty-state">상태를 불러오는 중…</p> : empty ? <div className="empty-state">EM10 러너는 아직 라이브로 돌고 있지 않습니다. 사용자 승인 후 시작되면 이 페이지에 자동으로 표시됩니다.</div> : <>
      <p className="usage-note"><b>실거래 아님 · paper 상태 표시</b></p>
      <div className="stats-grid"><div><b>${data.navUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b><span>가상 계좌 NAV</span></div><div><b>{data.lastSignalDate ?? '—'}</b><span>마지막 신호일</span></div><div><b>{data.lastRebalanceDate ?? '—'}</b><span>마지막 리밸런스일</span></div></div>
      <StrategyStateView nav={data.navUsd} holdings={data.holdings} history={data.equityHistory} log={data.tradeLog}/>
    </>}
  </Wrap>
}

export function RealTradingHub({ onClose, initialTab, embedded }: { onClose?: () => void; initialTab: RealTradingTab; embedded?: boolean }) {
  const [tab, setTab] = useState<RealTradingTab>(initialTab)
  useEffect(() => setTab(initialTab), [initialTab])
  const body = <>
    <div className="explorer-body">
      <nav className="explorer-sidebar">
        <div className="file-list">
          <button className={tab === 'momentum-rotation-trading' ? 'active' : ''} onClick={() => setTab('momentum-rotation-trading')}><TrendingUp size={16}/><span><b>모멘텀 로테이션</b><small>바이낸스 실계좌 · 4x</small></span></button>
          <button className={tab === 'trading' ? 'active' : ''} onClick={() => setTab('trading')}><TrendingUp size={16}/><span><b>펀딩비 차익거래</b><small>바이낸스 실계좌</small></span></button>
        </div>
      </nav>
      <div className="explorer-preview">
        <ErrorBoundary label="실물투자">
          {tab === 'momentum-rotation-trading' && <MomentumRotationDashboard embedded/>}
          {tab === 'trading' && <TradingDashboard embedded/>}
        </ErrorBoundary>
      </div>
    </div>
  </>
  if (embedded) return <div className="panel-embedded file-explorer trading-hub">{body}</div>
  return <aside className="file-explorer trading-hub" role="dialog" aria-modal="true">
    <div className="sheet-header"><div><p className="eyebrow">TRADER Q</p><h2>실물투자</h2></div>{onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}</div>
    {body}
  </aside>
}

export function PaperTradingHub({ onClose, initialTab, embedded }: { onClose?: () => void; initialTab: PaperTradingTab; embedded?: boolean }) {
  const [tab, setTab] = useState<PaperTradingTab>(initialTab)
  useEffect(() => setTab(initialTab), [initialTab])
  const body = <>
    <div className="explorer-body">
      <nav className="explorer-sidebar">
        <div className="file-list">
          <button className={tab === 'kr-trading' ? 'active' : ''} onClick={() => setTab('kr-trading')}><Landmark size={16}/><span><b>국장 로테이션</b><small>한투 모의투자 · top8</small></span></button>
          <button className={tab === 'us-trading' ? 'active' : ''} onClick={() => setTab('us-trading')}><Globe2 size={16}/><span><b>미장 로테이션</b><small>한투 모의투자 · top8</small></span></button>
        </div>
      </nav>
      <div className="explorer-preview">
        <ErrorBoundary label="모의투자">
          {tab === 'kr-trading' && <KrTradingDashboard embedded/>}
          {tab === 'us-trading' && <UsTradingDashboard embedded/>}
        </ErrorBoundary>
      </div>
    </div>
  </>
  if (embedded) return <div className="panel-embedded file-explorer trading-hub">{body}</div>
  return <aside className="file-explorer trading-hub" role="dialog" aria-modal="true">
    <div className="sheet-header"><div><p className="eyebrow">TRADER Q</p><h2>모의투자</h2></div>{onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}</div>
    {body}
  </aside>
}
