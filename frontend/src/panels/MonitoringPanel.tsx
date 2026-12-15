import { ExternalLink, X } from 'lucide-react'
import { PanelShell } from '../components/shared'

const STATUS_URL = 'https://dashboard.khsqowp1.my/'
const GRAFANA_URL = 'https://dashboard.khsqowp1.my/grafana/'
const PROMETHEUS_URL = 'https://dashboard.khsqowp1.my/prometheus/'

export function MonitoringPanel({ onClose, embedded }: { onClose?: () => void; embedded?: boolean }) {
  return <PanelShell embedded={embedded} className="side-modal">
    <div className="sheet-header">
      <div><p className="eyebrow">MONITORING</p><h2>모니터링</h2></div>
      {onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}
    </div>

    <p className="monitoring-intro">
      Grafana는 서버 상태를 그래프와 대시보드로 보여주는 화면이고, Prometheus는 수집된 원시 지표를 저장하는 곳이라
      보통은 직접 보기보다 Grafana를 통해 봅니다. 아래는 서버 가동 상태 페이지이며, 버튼으로 각 도구를 새 탭에서 엽니다.
    </p>

    <iframe className="monitoring-frame" src={STATUS_URL} title="서버 상태"/>

    <div className="monitoring-links">
      <a className="monitoring-link" href={GRAFANA_URL} target="_blank" rel="noopener noreferrer">Grafana 열기 <ExternalLink size={14}/></a>
      <a className="monitoring-link" href={PROMETHEUS_URL} target="_blank" rel="noopener noreferrer">Prometheus 열기 <ExternalLink size={14}/></a>
    </div>
  </PanelShell>
}
