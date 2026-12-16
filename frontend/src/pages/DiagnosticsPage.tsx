import { type ComponentType, type CSSProperties } from 'react'
import {
  AppWindow, Binary, Bomb, Bug, CloudCog, Compass, Crosshair, Database,
  FileCode2, FlaskConical, FolderSearch, GitBranch, GitCompare, Globe, History,
  KeyRound, Layers, Network, Radar, SearchCheck, ServerCog, ServerCrash, SquareTerminal,
  Terminal, Webhook, Wifi,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CHEATSHEET_CATEGORIES } from '../cheatsheet-data'
import { ROUTE_TREE_TOOLS } from '../route-tree-tools'
import { useAppState } from '../context/AppState'

/* 진단 탭의 타일은 항목별 모달로 연결되며, 카테고리별 색상은 섹션에서 상속한다. */
const CATEGORY_META: Record<string, { icon: ComponentType<{ size?: number; color?: string }>; color: string }> = {
  payloads: { icon: FlaskConical, color: '#7667dc' },
  decoder: { icon: Binary, color: '#2f9e68' },
  'cloud-config': { icon: CloudCog, color: '#4338ca' },
  cdn: { icon: Network, color: '#0e9488' },
  techstack: { icon: Layers, color: '#c2740c' },
  'git-secrets': { icon: GitBranch, color: '#d14343' },
  'dns-takeover': { icon: Radar, color: '#a3298a' },
  'network-recon': { icon: Crosshair, color: '#1d4ed8' },
  'web-attack': { icon: Bug, color: '#b91c1c' },
  'credential-attack': { icon: KeyRound, color: '#a16207' },
  'internal-network': { icon: ServerCog, color: '#15803d' },
  exploitation: { icon: Bomb, color: '#581c87' },
  linux: { icon: SquareTerminal, color: '#334155' },
  windows: { icon: AppWindow, color: '#0284c7' },
  database: { icon: Database, color: '#713f12' },
}

/* network-recon부터는 표준 펜테스트 도구 모음, linux부터는 OS 명령어 모음 — 구분용 라벨. */
const GROUP_LABELS: Record<string, string> = {
  'network-recon': 'TOOL',
  linux: 'OS',
}

/* 도구 1~2개뿐인 카테고리들이 따로 섹션을 차지하면 휑해 보여서 하나로 묶는다. */
const RECON_MERGE_IDS = ['cloud-config', 'cdn', 'techstack', 'git-secrets', 'dns-takeover']

export function DiagnosticsPage() {
  const { isAdmin } = useAppState()
  return <div className="page diag-page">
    <div className="diag-grid">
      <section className="diag-section" style={{ '--diag-accent': '#6b7280' } as CSSProperties}>
        <h3 className="diag-section-title"><Compass size={14}/>분석 도구</h3>
        <div className="diag-tile-grid">
          <Link className="diag-tile" to="/dashboard/diag/scanner-tools">
            <FolderSearch size={20}/><span>정찰/취약점 스캐너</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/network-diagnose">
            <Wifi size={20}/><span>네트워크 진단</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/cve-poc">
            <Bug size={20}/><span>CVE/PoC 조회</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/stack-cve">
            <Layers size={20}/><span>기술스택 CVE 일괄 조회</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/local-cve-lookup">
            <Database size={20}/><span>로컬 CVE DB 조회</span>
          </Link>
          {ROUTE_TREE_TOOLS.map(({ id, name, icon: Icon }) => <Link className="diag-tile" key={id} to={`/dashboard/diag/${id}`}>
            <Icon size={20}/><span>{name}</span>
          </Link>)}
          <Link className="diag-tile" to="/dashboard/diag/js-parser">
            <FileCode2 size={20}/><span>JS Beautifier & 추출기</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/burp-comparer">
            <GitCompare size={20}/><span>Burp Comparer</span>
          </Link>
          <Link className="diag-tile" to="/webhook">
            <Webhook size={20}/><span>웹훅 캐처</span>
          </Link>
          {isAdmin && <Link className="diag-tile" to="/dashboard/diag/burp-history-viewer">
            <History size={20}/><span>Burp History 뷰어</span>
          </Link>}
          <Link className="diag-tile" to="/dashboard/diag/error-page-fingerprint">
            <ServerCrash size={20}/><span>기본 에러 페이지 탐지</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/soft-404-analyzer">
            <SearchCheck size={20}/><span>Soft-404 응답 기준 분석</span>
          </Link>
          <Link className="diag-tile" to="/dashboard/diag/xss-scout-console">
            <Bug size={20}/><span>XSS 콘솔 스캐너</span>
          </Link>
        </div>
      </section>

      <section className="diag-section" style={{ '--diag-accent': '#087f8c' } as CSSProperties}>
        <h3 className="diag-section-title"><Globe size={14}/>웹 검색 서비스</h3>
        <p className="diag-service-description">검색 필터를 몰라도 입력값만으로 각 서비스의 검색식이나 API 요청 템플릿을 만듭니다. 검색은 해당 서비스에서 직접 실행됩니다.</p>
        <div className="diag-tile-grid">
          {[
            ['google-dorks', 'Google Dorks'], ['shodan', 'Shodan'], ['publicwww', 'PublicWWW'],
            ['onyphe', 'ONYPHE'], ['fullhunt', 'FullHunt'], ['vulners', 'Vulners'],
            ['crtsh', 'crt.sh 인증서 검색'], ['censys', 'Censys'],
          ].map(([id, name]) => <Link className="diag-tile" key={id} to={`/dashboard/diag/web-search-${id}`}>
            <Globe size={20}/><span>{name}</span>
          </Link>)}
        </div>
      </section>

      {CHEATSHEET_CATEGORIES.map(category => {
        if (RECON_MERGE_IDS.includes(category.id) && category.id !== RECON_MERGE_IDS[0]) return null
        if (category.id === RECON_MERGE_IDS[0]) {
          return <section className="diag-section" key="recon-merged" style={{ '--diag-accent': '#5b4bb8' } as CSSProperties}>
            <h3 className="diag-section-title"><Radar size={14}/>정찰 · 노출 점검</h3>
            {CHEATSHEET_CATEGORIES.filter(c => RECON_MERGE_IDS.includes(c.id)).map(sub => {
              const subMeta = CATEGORY_META[sub.id] ?? { icon: Terminal, color: '#7667dc' }
              const SubIcon = subMeta.icon
              return <div className="diag-subgroup" key={sub.id}>
                <span className="diag-subgroup-title">{sub.name}</span>
                <div className="diag-subgroup-tiles">
                  {sub.tools.map(t => <Link className="diag-subgroup-tile" key={t.id} to={`/dashboard/diag/${t.id}`}>
                    <SubIcon size={14} color={subMeta.color}/><span>{t.name}</span>
                  </Link>)}
                </div>
              </div>
            })}
          </section>
        }
        const meta = CATEGORY_META[category.id] ?? { icon: Terminal, color: '#7667dc' }
        const Icon = meta.icon
        const groupLabel = GROUP_LABELS[category.id]
        return <div className="diag-group" key={category.id}>
          {groupLabel && <div className="diag-group-divider"><span>{groupLabel}</span></div>}
          <section className="diag-section" style={{ '--diag-accent': meta.color } as CSSProperties}>
            <h3 className="diag-section-title"><Icon size={14}/>{category.name}</h3>
            <div className="diag-tile-grid">
              {category.tools.map(t => <Link className="diag-tile" key={t.id} to={`/dashboard/diag/${t.id}`}>
                <Icon size={20}/><span>{t.name}</span>
              </Link>)}
            </div>
          </section>
        </div>
      })}
    </div>
  </div>
}
