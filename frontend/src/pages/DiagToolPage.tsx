import { type ComponentType } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { CHEATSHEET_CATEGORIES } from '../cheatsheet-data'
import { ToolModal } from '../panels/ToolModal'
import { PromptInjectionModal } from '../panels/PromptInjectionModal'
import { ScannerToolsModal } from '../panels/ScannerToolsModal'
import { BurpComparerModal } from '../panels/BurpComparerModal'
import { BurpHistoryViewerModal } from '../panels/BurpHistoryViewerModal'
import { JsParserModal } from '../panels/JsParserModal'
import { ErrorPageFingerprintModal } from '../panels/ErrorPageFingerprintModal'
import { XssScoutConsoleModal } from '../panels/XssScoutConsoleModal'
import { NetworkDiagnosticsModal } from '../panels/NetworkDiagnosticsModal'
import { CvePocModal } from '../panels/CvePocModal'
import { StackCveModal } from '../panels/StackCveModal'
import { LocalCveLookupModal } from '../panels/LocalCveLookupModal'
import { RouteTreeToolPage } from './RouteTreeToolPage'
import { ROUTE_TREE_TOOLS } from '../route-tree-tools'
import { CurlCommandModeToggle } from '../context/CurlCommandMode'
import { Soft404AnalyzerModal } from '../panels/Soft404AnalyzerModal'
import { useAppState } from '../context/AppState'
import { ExternalSearchBuilder } from '../panels/ExternalSearchBuilder'
import { findExternalSearchProvider } from '../external-search-builders'

const SPECIAL: Record<string, ComponentType<{ embedded?: boolean }>> = {
  'prompt-injection': PromptInjectionModal,
  'scanner-tools': ScannerToolsModal,
  'burp-comparer': BurpComparerModal,
  'burp-history-viewer': BurpHistoryViewerModal,
  'js-parser': JsParserModal,
  'error-page-fingerprint': ErrorPageFingerprintModal,
  'xss-scout-console': XssScoutConsoleModal,
  'network-diagnose': NetworkDiagnosticsModal,
  'cve-poc': CvePocModal,
  'stack-cve': StackCveModal,
  'local-cve-lookup': LocalCveLookupModal,
  'soft-404-analyzer': Soft404AnalyzerModal,
}

export function DiagToolPage() {
  const { isAdmin } = useAppState()
  const { toolId } = useParams<{ toolId: string }>()
  const Special = toolId ? SPECIAL[toolId] : undefined
  const tool = !Special && toolId ? CHEATSHEET_CATEGORIES.flatMap(c => c.tools).find(t => t.id === toolId) : undefined

  if (toolId === 'burp-history-viewer' && !isAdmin) return <Navigate to="/dashboard/diag" replace/>
  if (toolId && ROUTE_TREE_TOOLS.some(item => item.id === toolId)) return <RouteTreeToolPage toolId={toolId}/>
  if (toolId?.startsWith('web-search-')) {
    const providerId = toolId.slice('web-search-'.length)
    const provider = findExternalSearchProvider(providerId)
    if (!provider) return <Navigate to="/dashboard/diag" replace/>
    return <div className="page diag-tool-page"><section className="panel-embedded file-explorer external-search-panel">
      <header className="sheet-header"><div><p className="eyebrow">웹 서비스 검색식 빌더</p><h2 id="external-search-title">{provider.name}</h2></div></header>
      <ExternalSearchBuilder providerId={providerId}/>
    </section></div>
  }
  if (Special) return <div className="page diag-tool-page"><CurlCommandModeToggle/><Special embedded/></div>
  if (tool) return <div className="page diag-tool-page"><CurlCommandModeToggle/><ToolModal tool={tool} embedded/></div>
  return <Navigate to="/dashboard/diag" replace/>
}
