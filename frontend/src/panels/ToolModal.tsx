import { useRef, useState, type ComponentType, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { Clipboard, X } from 'lucide-react'
import { CHEATSHEET_CATEGORIES, CHEATSHEET_QUICK_STARTS, type CheatSheetTool } from '../cheatsheet-data'
import { cheatSheetCommand } from '../lib/util'
import { PanelShell } from '../components/shared'
import { useModalA11y } from '../hooks/useModalA11y'
import { XssPayloadBuilder } from '../payloads/xss'
import { SqliPayloadBuilder } from '../payloads/sqli'
import { SsrfPayloadBuilder } from '../payloads/ssrf'
import { CsrfPayloadBuilder } from '../payloads/csrf'
import { SmartDecoderBuilder } from '../payloads/decoder'
import { SmartDecoderTreeBuilder } from '../payloads/decoderTree'
import { JsonXmlFormatterBuilder } from '../payloads/jsonXmlFormatter'
import { RequestToCurlBuilder } from '../payloads/requestToCurl'
import { GraphqlIntrospectionBuilder } from '../payloads/graphqlIntrospection'
import { SamlAnalyzerBuilder } from '../payloads/samlAnalyzer'
import { JsLibraryVulnScannerBuilder } from '../payloads/jsLibraryVulnScanner'
import { WsdlToSoapBuilder } from '../payloads/wsdlToSoap'
import { RainbowTableBuilder } from '../payloads/rainbow'
import { ClickjackingPoCBuilder } from '../payloads/clickjacking'
import { AdvancedPayloadBuilder } from '../payloads/advancedPayloads'
import { LfiPayloadBuilder } from '../payloads/lfi'
import { CdnProxyBypassBuilder } from '../payloads/cdnProxyBypass'
import { CloudMisconfigBuilder } from '../payloads/cloudMisconfig'
import { ModernStackReconBuilder } from '../payloads/modernStackRecon'
import { HttpSmugglingBuilder } from '../payloads/httpSmuggling'
import { ErrorInducerBuilder } from '../payloads/errorInducer'
import { CorsMisconfigBuilder } from '../payloads/corsMisconfig'
import { HeaderSecurityCheckBuilder } from '../payloads/headerSecurityCheck'
import { FileUploadPayloadBuilder } from '../payloads/fileUploadPayloads'
import { JwtForgeBuilder } from '../payloads/jwtForge'
import { OAuthSsoBuilder } from '../payloads/oauthSso'
import { WebshellPayloadBuilder } from '../payloads/webshell'
import { ReverseShellBuilder } from '../payloads/reverseShell'
import { GitSecretsExposureBuilder } from '../payloads/gitSecretsExposure'
import { CloudStorageCheckBuilder } from '../payloads/cloudStorageCheck'
import { OsCommandInjectionBuilder } from '../payloads/osCommandInjection'
import { PromptInjectionBuilder } from '../payloads/promptInjection'
import { DnsTakeoverCheckBuilder } from '../payloads/dnsTakeoverCheck'
import { ImageCodeConverterBuilder } from '../payloads/imageCodeConverter'
import {
  CdnCacheBehaviorBuilder,
  DnsDelegationAuditBuilder,
  MsfPreconditionReviewBuilder,
  ReleaseArtifactCheckBuilder,
  StackFingerprintBuilder,
} from '../payloads/approvedDiagnosticBuilders'
import { useCurlCommandMode } from '../context/CurlCommandMode'
import { formatCurlCommand } from '../lib/curl-command'

const PAYLOAD_BUILDERS: Record<string, ComponentType> = {
  'xss-payloads': XssPayloadBuilder,
  'sqli-payloads': SqliPayloadBuilder,
  'ssrf-payloads': SsrfPayloadBuilder,
  'csrf-payloads': CsrfPayloadBuilder,
  'smart-decoder': SmartDecoderBuilder,
  'smart-decoder-tree': SmartDecoderTreeBuilder,
  'json-xml-formatter': JsonXmlFormatterBuilder,
  'request-to-curl': RequestToCurlBuilder,
  'graphql-introspection': GraphqlIntrospectionBuilder,
  'saml-analyzer': SamlAnalyzerBuilder,
  'js-library-vuln-scanner': JsLibraryVulnScannerBuilder,
  'wsdl-to-soap': WsdlToSoapBuilder,
  'rainbow-crack': RainbowTableBuilder,
  'clickjacking-poc': ClickjackingPoCBuilder,
  'advanced-payloads': AdvancedPayloadBuilder,
  'lfi-payloads': LfiPayloadBuilder,
  'cdn-proxy-bypass': CdnProxyBypassBuilder,
  'cloud-misconfig': CloudMisconfigBuilder,
  'modern-stack-recon': ModernStackReconBuilder,
  'http-smuggling': HttpSmugglingBuilder,
  'error-inducer': ErrorInducerBuilder,
  'cors-misconfig': CorsMisconfigBuilder,
  'header-security-check': HeaderSecurityCheckBuilder,
  'file-upload-payloads': FileUploadPayloadBuilder,
  'jwt-forge': JwtForgeBuilder,
  'oauth-sso-payloads': OAuthSsoBuilder,
  'webshell-payloads': WebshellPayloadBuilder,
  'reverse-shell': ReverseShellBuilder,
  'git-secrets-exposure': GitSecretsExposureBuilder,
  'cloud-storage-check': CloudStorageCheckBuilder,
  'os-command-injection': OsCommandInjectionBuilder,
  'prompt-injection': PromptInjectionBuilder,
  'dns-takeover-check': DnsTakeoverCheckBuilder,
  'image-code-converter': ImageCodeConverterBuilder,
  'cdn-cache-behavior': CdnCacheBehaviorBuilder,
  'stack-fingerprint': StackFingerprintBuilder,
  'release-artifact-check': ReleaseArtifactCheckBuilder,
  'dns-delegation-audit': DnsDelegationAuditBuilder,
  'msf-precondition-review': MsfPreconditionReviewBuilder,
}

/* 치트시트 도구 하나를 곧장 보여주는 모달. 타일 그리드(DiagnosticsPage)에서 도구를 클릭하면
   카테고리 목록을 거치지 않고 바로 이 화면으로 연다 -- 이전 CheatSheetModal의 사이드바를
   그리드가 대신하므로, 여기는 우측 프리뷰였던 부분만 남긴다. */
export function ToolModal({ tool, onClose, embedded }: { tool: CheatSheetTool; onClose?: () => void; embedded?: boolean }) {
  const modalRef = useModalA11y(!embedded, onClose ?? (() => {}))
  const [selectedOptions, setSelectedOptions] = useState<Set<string>>(new Set())
  const [values, setValues] = useState<Record<string, string>>({})
  const [target, setTarget] = useState('')
  const [copied, setCopied] = useState<boolean | 'error'>(false)
  const builderRef = useRef<HTMLDivElement>(null)
  const { mode } = useCurlCommandMode()

  const toggleOption = (id: string) => { setSelectedOptions(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next }); setCopied(false) }
  const command = cheatSheetCommand(tool, selectedOptions, values, target)
  const visibleOptions = tool.options.filter(option => !(tool.portPlaceholder && option.id === 'p'))
  const sectionOrder = ['오픈포트 점검', '인증서 점검', '인프라 점검', '공통 옵션']
  const hasSections = visibleOptions.some(option => option.section)
  const optionGroups = hasSections
    ? Array.from(new Set([...sectionOrder, ...visibleOptions.map(option => option.section ?? '공통 옵션')]))
        .map(name => ({ name, options: visibleOptions.filter(option => (option.section ?? '공통 옵션') === name) }))
        .filter(group => group.options.length > 0)
    : [{ name: null as string | null, options: visibleOptions }]
  const copy = async (text = command) => {
    if (!text) return
    try { await navigator.clipboard.writeText(formatCurlCommand(text, mode)); setCopied(true) } catch { setCopied('error') }
    window.setTimeout(() => setCopied(false), 1500)
  }
  // 목적별 권장 명령은 고정 예시 텍스트라 <TARGET>/<URL>/[SSL 적용 포트] 자리표시자를 그대로 담고 있다.
  // 상단 "대상"/"포트" 입력칸에 값이 있으면 그 값으로 채워서 보여주고 복사한다 -- 값이 비어있으면 원문 그대로 둬서 뭘 바꿔야 하는지 계속 보이게 한다.
  const fillQuickStart = (raw: string) => {
    let filled = raw
    if (tool.targetPlaceholder && target.trim()) filled = filled.replace(/<TARGET>|<URL>/g, target.trim())
    if (tool.portPlaceholder && (values['p'] ?? '').trim()) filled = filled.replace(/\[SSL 적용 포트\]/g, values['p'].trim())
    return filled
  }

  const Builder = PAYLOAD_BUILDERS[tool.id]
  const relatedIds = ['smart-decoder', 'smart-decoder-tree', 'rainbow-crack', 'jwt-forge']
  const relatedTools = relatedIds.includes(tool.id) ? CHEATSHEET_CATEGORIES.flatMap(category => category.tools).filter(item => relatedIds.includes(item.id) && item.id !== tool.id) : []
  const confirmNavigation = (event: MouseEvent<HTMLAnchorElement>) => {
    const fields = builderRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      '.decoder-input-pane textarea, .dectree-input-pane textarea, .fmt-input-pane textarea, .request-curl-input, .graphql-input, .saml-input, .js-library-vuln-input, .wsdl-input, .jwt-layout textarea, .rainbow-mode-pane textarea, .payload-builder input.payload-builder-input:not([type=number]), .prompt-injection-input'
    )
    if (fields && Array.from(fields).some(field => field.value.trim()) && !window.confirm('입력한 내용이 사라집니다. 이동할까요?')) event.preventDefault()
  }

  return <PanelShell embedded={embedded} className="file-explorer tool-modal" modalRef={modalRef}>
    <div className="sheet-header"><div><p className="eyebrow">CHEAT SHEET</p><h2>{tool.name}</h2></div>{onClose && <button className="sheet-close" onClick={onClose}><X size={18}/></button>}</div>
    {relatedTools.length > 0 && <div className="diag-tool-links"><Link to="/dashboard/diag" onClick={confirmNavigation}>진단 도구</Link>{relatedTools.map(item => <Link key={item.id} to={`/dashboard/diag/${item.id}`} onClick={confirmNavigation}>{item.name}</Link>)}</div>}
    <div className="explorer-preview tool-modal-body" ref={builderRef}>
      {Builder ? <div className={`explorer-preview-body cheatsheet-options-body${relatedTools.length > 0 ? ' diag-payload-body' : ''}`}><Builder/></div> : <>
        <div className="explorer-preview-body cheatsheet-options-body">
          {tool.note && <p className="cheatsheet-note">{tool.note}</p>}
          {tool.targetPlaceholder && <div className="cheatsheet-target-top">
            <label className="cheatsheet-option cheatsheet-target">
              <span className="cheatsheet-option-body">
                <span className="cheatsheet-option-head"><b>대상</b></span>
                <input className="cheatsheet-option-value" value={target} onChange={event => setTarget(tool.stripUrlScheme ? event.target.value.replace(/^https?:\/\//i, '').replace(/\/.*$/, '') : event.target.value)} placeholder={tool.targetPlaceholder}/>
              </span>
            </label>
            {tool.portPlaceholder && <label className="cheatsheet-option cheatsheet-target">
              <span className="cheatsheet-option-body">
                <span className="cheatsheet-option-head"><b>포트</b></span>
                <input className="cheatsheet-option-value" value={values['p'] ?? ''} onChange={event => {
                  const value = event.target.value
                  setValues(current => ({ ...current, p: value }))
                  setSelectedOptions(current => {
                    const next = new Set(current)
                    if (value.trim()) next.add('p'); else next.delete('p')
                    return next
                  })
                  setCopied(false)
                }} placeholder={tool.portPlaceholder}/>
              </span>
            </label>}
          </div>}
          {(CHEATSHEET_QUICK_STARTS[tool.id] ?? []).length > 0 && <section className="cheatsheet-quick-starts">
            <div><b>목적별 권장 명령</b><small>대상 값을 바꾼 뒤 복사한다. 명령 실행 전 승인 범위와 영향도를 확인한다.</small></div>
            {CHEATSHEET_QUICK_STARTS[tool.id].map(quickStart => <article key={quickStart.id}>
              <header><div><strong>{quickStart.label}</strong><p>{quickStart.description}</p></div><button onClick={() => void copy(fillQuickStart(quickStart.command))}><Clipboard size={13}/>복사</button></header>
              <pre>{formatCurlCommand(fillQuickStart(quickStart.command), mode)}</pre>
              <p><b>예상 결과:</b> {quickStart.expected}</p>
              <p className="cheatsheet-caution"><b>주의:</b> {quickStart.caution}</p>
            </article>)}
          </section>}
          {visibleOptions.length > 0 && <h3 className="cheatsheet-options-title">세부 옵션 조합</h3>}
          {tool.options.length === 0 && !tool.targetPlaceholder && <p className="empty-state">이 명령어는 별도 옵션 없이 그대로 사용합니다.</p>}
          {hasSections ? <div className="cheatsheet-option-sections">
            {optionGroups.map(group => <section className="cheatsheet-option-section" key={group.name}>
              <h4 className="cheatsheet-option-section-title">{group.name}</h4>
              <div className="cheatsheet-option-grid">
                {group.options.map(option => <label className="cheatsheet-option" key={option.id}>
                  <input type="checkbox" checked={selectedOptions.has(option.id)} onChange={() => toggleOption(option.id)}/>
                  <span className="cheatsheet-option-body">
                    <span className="cheatsheet-option-head">{option.flag && <code>{option.flag}</code>}<b>{option.label}</b></span>
                    <small>{option.description}</small>
                    {option.needsValue && selectedOptions.has(option.id) && <input className="cheatsheet-option-value" value={values[option.id] ?? ''} onChange={event => setValues(current => ({ ...current, [option.id]: event.target.value }))} placeholder={option.placeholder}/>}
                  </span>
                </label>)}
              </div>
            </section>)}
          </div> : <>
            {optionGroups[0].options.map(option => <label className="cheatsheet-option" key={option.id}>
              <input type="checkbox" checked={selectedOptions.has(option.id)} onChange={() => toggleOption(option.id)}/>
              <span className="cheatsheet-option-body">
                <span className="cheatsheet-option-head">{option.flag && <code>{option.flag}</code>}<b>{option.label}</b></span>
                <small>{option.description}</small>
                {option.needsValue && selectedOptions.has(option.id) && <input className="cheatsheet-option-value" value={values[option.id] ?? ''} onChange={event => setValues(current => ({ ...current, [option.id]: event.target.value }))} placeholder={option.placeholder}/>}
              </span>
            </label>)}
          </>}
        </div>
        <div className="cheatsheet-command-bar">
          <pre className="cheatsheet-command">{formatCurlCommand(command || tool.base || '(옵션을 선택하세요)', mode)}</pre>
          <button className="cheatsheet-copy" onClick={() => void copy()} disabled={!command}><Clipboard size={14}/>{copied === 'error' ? '복사 실패' : copied ? '복사됨' : '복사'}</button>
        </div>
      </>}
    </div>
  </PanelShell>
}
