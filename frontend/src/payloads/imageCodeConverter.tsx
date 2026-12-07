import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { Field, Note, Pick, Readout, TextInput } from './shared'

/* ── 바이너리 <-> 텍스트 인코딩 (전부 Uint8Array 기준, 문자열 중간 변환 없음) ───── */

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')
}
function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '')
  const out = new Uint8Array(Math.floor(clean.length / 2))
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16)
  return out
}
function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}
function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.replace(/\s+/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
function bytesToAscii85(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i)
    let value = 0
    for (let j = 0; j < 4; j++) value = value * 256 + (j < n ? bytes[i + j] : 0)
    const digits: number[] = []
    let v = value
    for (let k = 0; k < 5; k++) { digits.unshift(v % 85); v = Math.floor(v / 85) }
    out += digits.map(d => String.fromCharCode(d + 33)).join('').slice(0, n + 1)
  }
  return out
}
function ascii85ToBytes(str: string): Uint8Array {
  const clean = str.replace(/^<~/, '').replace(/~>$/, '').replace(/\s+/g, '')
  const out: number[] = []
  for (let i = 0; i < clean.length; i += 5) {
    const group = clean.slice(i, i + 5)
    const n = group.length
    if (n === 0) break
    const padded = group + 'u'.repeat(5 - n)
    let value = 0
    for (let j = 0; j < 5; j++) value = value * 85 + (padded.charCodeAt(j) - 33)
    const quad = [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]
    out.push(...quad.slice(0, n - 1))
  }
  return Uint8Array.from(out)
}
function bytesToUrlEncoded(bytes: Uint8Array): string {
  return Array.from(bytes).map(b => '%' + b.toString(16).padStart(2, '0').toUpperCase()).join('')
}
function urlEncodedToBytes(text: string): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '%' && i + 2 < text.length) { out.push(parseInt(text.substr(i + 1, 2), 16) || 0); i += 2 }
    else out.push(text.charCodeAt(i) & 0xff)
  }
  return Uint8Array.from(out)
}
function bytesToCArray(bytes: Uint8Array, name = 'img'): string {
  const body = Array.from(bytes).map(b => '0x' + b.toString(16).padStart(2, '0')).join(', ')
  return `unsigned char ${name}[] = {\n  ${body}\n};\nunsigned int ${name}_len = ${bytes.length};\n`
}
function bytesToPyBytes(bytes: Uint8Array, name = 'img'): string {
  const body = Array.from(bytes).map(b => '\\x' + b.toString(16).padStart(2, '0')).join('')
  return `${name} = b'${body}'\n`
}
function bytesToJsArray(bytes: Uint8Array, name = 'img'): string {
  const body = Array.from(bytes).map(b => '0x' + b.toString(16).padStart(2, '0')).join(', ')
  return `const ${name} = new Uint8Array([${body}]);\n`
}

/** 바이트 배열 파싱, 최선 추정: \xHH(Python) -> 0xHH(C/JS) -> [대괄호 안 10진수] 순으로 시도.
 * shortcut: 순서가 섞인/주석 낀 코드는 깨질 수 있음, 그럴 땐 Hex나 Base64로 바꿔서 붙여넣을 것. */
function extractBytesFromCode(text: string): Uint8Array {
  let m = text.match(/\\x[0-9a-fA-F]{2}/g)
  if (m && m.length >= 1) return Uint8Array.from(m.map(s => parseInt(s.slice(2), 16)))
  m = text.match(/0x[0-9a-fA-F]{1,2}\b/g)
  if (m && m.length >= 1) return Uint8Array.from(m.map(s => parseInt(s, 16)))
  const bracket = text.match(/[[{][\s\S]*[\]}]/)
  const scope = bracket ? bracket[0] : text
  m = scope.match(/\b\d{1,3}\b/g)
  if (m && m.length >= 1) return Uint8Array.from(m.map(s => Math.min(255, parseInt(s, 10))))
  return new Uint8Array(0)
}

const MIME_EXT: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
  'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/x-icon': 'ico',
}
function sniffMime(bytes: Uint8Array): string {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'image/gif'
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp'
  return 'application/octet-stream'
}

/* ── XBM (1비트 흑백) ───────────────────────────────────────────── */

function imageDataToXbm(imgData: ImageData, name = 'img'): string {
  const { width, height, data } = imgData
  const rowBytes = Math.ceil(width / 8)
  const bytes = new Array(rowBytes * height).fill(0)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const idx = (y * width + x) * 4
    const lum = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114
    const bit = data[idx + 3] > 32 && lum < 128 ? 1 : 0
    if (bit) bytes[y * rowBytes + (x >> 3)] |= 1 << (x % 8)
  }
  const body = bytes.map((b: number) => '0x' + b.toString(16).padStart(2, '0')).join(', ')
  return `#define ${name}_width ${width}\n#define ${name}_height ${height}\nstatic unsigned char ${name}_bits[] = {\n  ${body}\n};\n`
}
function xbmToImageData(src: string): { width: number; height: number; imgData: ImageData } | null {
  const wM = src.match(/_width\s+(\d+)/)
  const hM = src.match(/_height\s+(\d+)/)
  if (!wM || !hM) return null
  const width = parseInt(wM[1], 10), height = parseInt(hM[1], 10)
  const bitsSrc = src.slice(src.indexOf('_bits'))
  const bytesArr = extractBytesFromCode(bitsSrc)
  const rowBytes = Math.ceil(width / 8)
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')!
  const imgData = ctx.createImageData(width, height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const byte = bytesArr[y * rowBytes + (x >> 3)] ?? 0
    const bit = (byte >> (x % 8)) & 1
    const idx = (y * width + x) * 4
    const v = bit ? 0 : 255
    imgData.data[idx] = v; imgData.data[idx + 1] = v; imgData.data[idx + 2] = v; imgData.data[idx + 3] = 255
  }
  return { width, height, imgData }
}

/* ── XPM (팔레트 컬러) ──────────────────────────────────────────── */

const XPM_CHARS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter(c => c !== '"' && c !== '\\')

function quantizeChannel(v: number, levels: number): number {
  const step = 255 / (levels - 1)
  return Math.round(Math.round(v / step) * step)
}
function imageDataToXpm(imgData: ImageData, name = 'img'): string {
  const { width, height, data } = imgData
  let levels = 8
  let paletteMap = new Map<string, [number, number, number]>()
  while (true) {
    const map = new Map<string, [number, number, number]>()
    for (let i = 0; i < width * height; i++) {
      const idx = i * 4
      const r = quantizeChannel(data[idx], levels), g = quantizeChannel(data[idx + 1], levels), b = quantizeChannel(data[idx + 2], levels)
      map.set(`${r},${g},${b}`, [r, g, b])
    }
    if (map.size <= XPM_CHARS.length || levels <= 2) { paletteMap = map; break }
    levels -= 1
  }
  const colorKeys = Array.from(paletteMap.keys())
  const charFor = new Map(colorKeys.map((k, i) => [k, XPM_CHARS[i]]))
  const rows: string[] = []
  for (let y = 0; y < height; y++) {
    let row = ''
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const r = quantizeChannel(data[idx], levels), g = quantizeChannel(data[idx + 1], levels), b = quantizeChannel(data[idx + 2], levels)
      row += charFor.get(`${r},${g},${b}`)
    }
    rows.push(row)
  }
  const paletteLines = colorKeys.map(k => {
    const [r, g, b] = k.split(',').map(Number)
    const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')
    return `"${charFor.get(k)} c ${hex}",`
  })
  const header = `"${width} ${height} ${colorKeys.length} 1",`
  const body = rows.map(r => `"${r}",`)
  body[body.length - 1] = body[body.length - 1].slice(0, -1)
  return `/* XPM */\nstatic char * ${name}_xpm[] = {\n${header}\n${paletteLines.join('\n')}\n${body.join('\n')}\n};\n`
}
function xpmToImageData(src: string): { width: number; height: number; imgData: ImageData } | null {
  const quoted = Array.from(src.matchAll(/"([^"]*)"/g)).map(m => m[1])
  if (quoted.length < 2) return null
  const header = quoted[0].trim().split(/\s+/).map(Number)
  const [width, height, numColors, cpp] = header
  if (!width || !height || !numColors || !cpp) return null
  const palette = new Map<string, [number, number, number]>()
  for (let i = 1; i <= numColors; i++) {
    const line = quoted[i] ?? ''
    const code = line.slice(0, cpp)
    const m = line.slice(cpp).match(/c\s+(#[0-9a-fA-F]{6}|\S+)/)
    let r = 0, g = 0, b = 0
    if (m) {
      const colorStr = m[1]
      if (colorStr.startsWith('#')) { r = parseInt(colorStr.slice(1, 3), 16); g = parseInt(colorStr.slice(3, 5), 16); b = parseInt(colorStr.slice(5, 7), 16) }
      else if (colorStr.toLowerCase() === 'none') { r = 255; g = 255; b = 255 }
    }
    palette.set(code, [r, g, b])
  }
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')!
  const imgData = ctx.createImageData(width, height)
  for (let y = 0; y < height; y++) {
    const rowStr = quoted[1 + numColors + y] ?? ''
    for (let x = 0; x < width; x++) {
      const code = rowStr.slice(x * cpp, x * cpp + cpp)
      const [r, g, b] = palette.get(code) ?? [0, 0, 0]
      const idx = (y * width + x) * 4
      imgData.data[idx] = r; imgData.data[idx + 1] = g; imgData.data[idx + 2] = b; imgData.data[idx + 3] = 255
    }
  }
  return { width, height, imgData }
}

/** 업로드한 파일을 maxDim 안으로 줄여서 캔버스에 그린다 -- XBM/XPM은 1비트/제한된 팔레트라
 * 원본 해상도 그대로면 출력 코드가 지나치게 커지므로 항상 축소본으로만 생성한다. */
async function fileToImageData(file: File, maxDim: number): Promise<{ canvas: HTMLCanvasElement; imgData: ImageData }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0, w, h)
  return { canvas, imgData: ctx.getImageData(0, 0, w, h) }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/* ── 이미지 -> 코드 ─────────────────────────────────────────────── */

function EncodeTab() {
  const [file, setFile] = useState<File | null>(null)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [raster, setRaster] = useState<{ xbm: string; xpm: string } | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')

  const onFile = async (f: File | null) => {
    setFile(f); setRaster(null)
    if (!f) { setBytes(null); setPreviewUrl(''); return }
    const buf = new Uint8Array(await f.arrayBuffer())
    setBytes(buf)
    setPreviewUrl(URL.createObjectURL(f))
    const { imgData } = await fileToImageData(f, 160)
    setRaster({ xbm: imageDataToXbm(imgData), xpm: imageDataToXpm(imgData) })
  }

  const outputs = useMemo(() => {
    if (!bytes) return null
    const mime = file?.type || 'application/octet-stream'
    return {
      base64: bytesToBase64(bytes),
      dataUri: `data:${mime};base64,${bytesToBase64(bytes)}`,
      hex: bytesToHex(bytes),
      ascii85: bytesToAscii85(bytes),
      url: bytesToUrlEncoded(bytes),
      c: bytesToCArray(bytes),
      py: bytesToPyBytes(bytes),
      js: bytesToJsArray(bytes),
    }
  }, [bytes, file])

  return <div className="payload-builder-content">
    <Note>이미지를 업로드하면 원본 바이트를 Base64/Hex/Ascii85/URL 인코딩 + C/Python/JS 바이트 배열로 그대로 변환한다. XBM(1비트)·XPM(팔레트)은 포맷 특성상 가로/세로 160px 이내로 축소한 뒤 변환한다 -- 원본 해상도 그대로 쓰면 코드 길이가 과도해진다.</Note>
    <Field label="이미지 업로드">
      <input type="file" accept="image/*" onChange={e => void onFile(e.target.files?.[0] ?? null)}/>
    </Field>
    {previewUrl && <img src={previewUrl} alt="업로드 미리보기" className="img-code-preview"/>}
    {file && <p className="cheatsheet-note">{file.name} · {file.type || '알 수 없는 MIME'} · {bytes?.length ?? 0} bytes</p>}
    {outputs && <div className="payload-readout-group">
      <Readout title="Base64" value={outputs.base64} wrap="anywhere"/>
      <Readout title="Data URI" value={outputs.dataUri} wrap="anywhere"/>
      <Readout title="Hex" value={outputs.hex} wrap="anywhere"/>
      <Readout title="Ascii85 / Base85" value={outputs.ascii85} wrap="anywhere"/>
      <Readout title="URL 인코딩" value={outputs.url} wrap="anywhere"/>
      <Readout title="C 바이트 배열" value={outputs.c} wrap="pre"/>
      <Readout title="Python 바이트 배열" value={outputs.py} wrap="anywhere"/>
      <Readout title="JavaScript Uint8Array" value={outputs.js} wrap="pre"/>
    </div>}
    {raster && <div className="payload-readout-group">
      <Readout title="XBM (160px 이내, 1비트 흑백)" value={raster.xbm} wrap="pre"/>
      <Readout title="XPM (160px 이내, 팔레트)" value={raster.xpm} wrap="pre"/>
    </div>}
  </div>
}

/* ── 코드 -> 이미지 ─────────────────────────────────────────────── */

type DecodeFormat = 'base64' | 'dataUri' | 'hex' | 'ascii85' | 'url' | 'bytearray' | 'xbm' | 'xpm'
const DECODE_FORMATS: { id: DecodeFormat; label: string }[] = [
  { id: 'base64', label: 'Base64' },
  { id: 'dataUri', label: 'Data URI' },
  { id: 'hex', label: 'Hex' },
  { id: 'ascii85', label: 'Ascii85 / Base85' },
  { id: 'url', label: 'URL 인코딩' },
  { id: 'bytearray', label: '바이트 배열 (C/Python/JS)' },
  { id: 'xbm', label: 'XBM' },
  { id: 'xpm', label: 'XPM' },
]

function guessDecodeFormat(text: string): DecodeFormat {
  const t = text.trim()
  if (t.startsWith('data:')) return 'dataUri'
  if (/\/\*\s*XPM\s*\*\//.test(t) || /static char \*/.test(t)) return 'xpm'
  if (/_bits\s*\[\]/.test(t) || /#define\s+\w+_width/.test(t)) return 'xbm'
  if (/\\x[0-9a-fA-F]{2}/.test(t) || /0x[0-9a-fA-F]{1,2}\s*,/.test(t)) return 'bytearray'
  if (/%[0-9a-fA-F]{2}/.test(t) && (t.match(/%[0-9a-fA-F]{2}/g)?.length ?? 0) > 3) return 'url'
  if (/^[0-9a-fA-F\s]+$/.test(t) && t.replace(/\s/g, '').length % 2 === 0 && t.replace(/\s/g, '').length > 0) return 'hex'
  if (/^[A-Za-z0-9+/=\s]+$/.test(t) && t.length > 0) return 'base64'
  return 'ascii85'
}

function DecodeTab() {
  const [text, setText] = useState('')
  const [format, setFormat] = useState<DecodeFormat>('base64')
  const [touched, setTouched] = useState(false)
  const [result, setResult] = useState<{ url: string; filename: string; error?: string } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const onText = (v: string) => { setText(v); if (!touched) setFormat(guessDecodeFormat(v)) }

  useEffect(() => {
    const trimmed = text.trim()
    if (!trimmed) { setResult(null); return }
    try {
      if (format === 'xbm' || format === 'xpm') {
        const parsed = format === 'xbm' ? xbmToImageData(trimmed) : xpmToImageData(trimmed)
        if (!parsed) { setResult({ url: '', filename: '', error: '헤더(width/height) 또는 팔레트를 찾지 못했다.' }); return }
        const canvas = canvasRef.current
        if (!canvas) return
        canvas.width = parsed.width; canvas.height = parsed.height
        canvas.getContext('2d')!.putImageData(parsed.imgData, 0, 0)
        canvas.toBlob(blob => { if (blob) setResult({ url: URL.createObjectURL(blob), filename: 'Security_Test_decoded.png' }) }, 'image/png')
        return
      }
      let dataUriMime: string | null = null
      let bytes: Uint8Array
      if (format === 'dataUri') {
        const m = trimmed.match(/^data:([^;,]+)(;base64)?,(.*)$/s)
        if (!m) throw new Error('data: URI 형식이 아니다.')
        dataUriMime = m[1]
        bytes = m[2] ? base64ToBytes(m[3]) : urlEncodedToBytes(decodeURIComponent(m[3]))
      } else if (format === 'base64') bytes = base64ToBytes(trimmed)
      else if (format === 'hex') bytes = hexToBytes(trimmed)
      else if (format === 'ascii85') bytes = ascii85ToBytes(trimmed)
      else if (format === 'url') bytes = urlEncodedToBytes(trimmed)
      else bytes = extractBytesFromCode(trimmed)
      if (!bytes.length) { setResult({ url: '', filename: '', error: '바이트를 추출하지 못했다 -- 형식을 다시 확인.' }); return }
      const mime = dataUriMime || sniffMime(bytes)
      const ext = MIME_EXT[mime] ?? 'bin'
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime })
      setResult({ url: URL.createObjectURL(blob), filename: `Security_Test_decoded.${ext}` })
    } catch (e) {
      setResult({ url: '', filename: '', error: e instanceof Error ? e.message : String(e) })
    }
  }, [text, format])

  const isRaster = format === 'xbm' || format === 'xpm'
  return <div className="payload-builder-content">
    <Note>인코딩된 값을 붙여넣으면 형식을 추정해 선택한다 -- 틀리면 아래에서 직접 바꿀 것. 모든 디코딩은 이 브라우저 안에서만 일어난다.</Note>
    <Pick label="입력 형식" value={format} onChange={f => { setFormat(f); setTouched(true) }} options={DECODE_FORMATS}/>
    <Field label="인코딩된 값">
      <textarea className="payload-builder-input img-code-textarea" value={text} onChange={e => onText(e.target.value)}
        placeholder="Base64, Hex, data: URI, 바이트 배열, XBM/XPM 소스 등을 붙여넣기" spellCheck={false}/>
    </Field>
    {result?.error && <p className="cheatsheet-note img-code-error">{result.error}</p>}
    <canvas ref={canvasRef} className={isRaster && result?.url ? 'img-code-preview' : 'img-code-hidden'}/>
    {!isRaster && result?.url && <img src={result.url} alt="디코딩 결과" className="img-code-preview" onError={() => setResult(r => r ? { ...r, error: '브라우저가 렌더링할 수 없는 바이너리 -- 다운로드는 가능.' } : r)}/>}
    {result?.url && <button className="secondary-button csrf-action-btn" onClick={() => { void fetch(result.url).then(r => r.blob()).then(b => downloadBlob(b, result.filename)) }}>
      <Download size={14}/>다운로드 ({result.filename})
    </button>}
  </div>
}

/* ── 테스트 마커 이미지 생성 (파일 업로드 취약점 검증용) ───────────── */

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word
      if (ctx.measureText(candidate).width > maxWidth && line) { lines.push(line); line = word }
      else line = candidate
    }
    lines.push(line)
  }
  return lines
}

function MarkerTab() {
  const [markerText, setMarkerText] = useState('SECURITY TEST\nuploaded via profile-image field\n' + new Date().toLocaleString())
  const [width, setWidth] = useState(640)
  const [height, setHeight] = useState(360)
  const [bgColor, setBgColor] = useState('#1b1830')
  const [textColor, setTextColor] = useState('#ffffff')
  const [fontSize, setFontSize] = useState(28)
  const [bgFile, setBgFile] = useState<File | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = width; canvas.height = height
    const ctx = canvas.getContext('2d')!
    let cancelled = false
    const draw = async () => {
      ctx.clearRect(0, 0, width, height)
      if (bgFile) {
        try {
          const bitmap = await createImageBitmap(bgFile)
          if (cancelled) return
          ctx.drawImage(bitmap, 0, 0, width, height)
        } catch { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, width, height) }
      } else { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, width, height) }
      ctx.font = `bold ${fontSize}px system-ui, sans-serif`
      const lines = wrapLines(ctx, markerText, width - 48)
      const lineHeight = fontSize * 1.35
      const blockHeight = lines.length * lineHeight
      const startY = Math.max(fontSize, (height - blockHeight) / 2 + fontSize)
      if (bgFile) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)'
        ctx.fillRect(16, startY - fontSize - 10, width - 32, blockHeight + 20)
      }
      ctx.fillStyle = textColor
      ctx.textAlign = 'center'
      lines.forEach((line, i) => ctx.fillText(line, width / 2, startY + i * lineHeight))
      ctx.strokeStyle = textColor; ctx.lineWidth = 2
      ctx.strokeRect(4, 4, width - 8, height - 8)
    }
    void draw()
    return () => { cancelled = true }
  }, [markerText, width, height, bgColor, textColor, fontSize, bgFile])

  const download = () => canvasRef.current?.toBlob(blob => { if (blob) downloadBlob(blob, 'Security_Test.png') }, 'image/png')

  return <div className="payload-builder-content">
    <Note>파일 업로드 취약점 검증용 -- 이미지를 열거나 렌더링하면 진단 마커 텍스트가 보이도록 이미지 자체(픽셀)에 텍스트를 그려 넣는다. 바탕 이미지를 올리면 그 위에 반투명 박스 + 텍스트로 덧씌운다(지정한 가로/세로로 늘려서 채움).</Note>
    <Field label="마커 텍스트">
      <textarea className="payload-builder-input img-code-textarea-sm" value={markerText} onChange={e => setMarkerText(e.target.value)} spellCheck={false}/>
    </Field>
    <div className="img-code-row">
      <TextInput label="가로(px)" value={String(width)} onChange={v => setWidth(Math.max(32, Math.min(2000, parseInt(v, 10) || 640)))}/>
      <TextInput label="세로(px)" value={String(height)} onChange={v => setHeight(Math.max(32, Math.min(2000, parseInt(v, 10) || 360)))}/>
      <TextInput label="글자 크기(px)" value={String(fontSize)} onChange={v => setFontSize(Math.max(8, Math.min(120, parseInt(v, 10) || 28)))}/>
    </div>
    <div className="img-code-row">
      <Field label="배경색"><input type="color" value={bgColor} onChange={e => setBgColor(e.target.value)}/></Field>
      <Field label="글자색"><input type="color" value={textColor} onChange={e => setTextColor(e.target.value)}/></Field>
      <Field label="바탕 이미지(선택)"><input type="file" accept="image/*" onChange={e => setBgFile(e.target.files?.[0] ?? null)}/></Field>
    </div>
    <canvas ref={canvasRef} className="img-code-preview"/>
    <button className="secondary-button csrf-action-btn" onClick={download}><Download size={14}/>다운로드 (Security_Test.png)</button>
  </div>
}

/* ── 탭 컨테이너 ────────────────────────────────────────────────── */

export function ImageCodeConverterBuilder() {
  const [tab, setTab] = useState<'encode' | 'decode' | 'marker'>('encode')
  return <div className="payload-builder">
    <Note>사전에 서면으로 허가된 대상·범위에서만 사용하세요. 모든 변환은 이 브라우저 안에서만 일어나며 어떤 요청도 보내지 않습니다.</Note>
    <div className="payload-builder-tabs">
      <button className={tab === 'encode' ? 'active' : ''} onClick={() => setTab('encode')}>이미지 → 코드</button>
      <button className={tab === 'decode' ? 'active' : ''} onClick={() => setTab('decode')}>코드 → 이미지</button>
      <button className={tab === 'marker' ? 'active' : ''} onClick={() => setTab('marker')}>테스트 마커 이미지 생성</button>
    </div>
    {/* 세 탭 모두 항상 마운트해둔다 -- 조건부 렌더링으로 언마운트하면 인코딩 탭에서 올린
       파일/결과가 디코딩 탭으로 전환하는 순간 날아가버려서, 바로 이 둘을 오가며 왕복 검증하는
       핵심 사용 흐름 자체가 막힌다. */}
    <div className={tab === 'encode' ? '' : 'img-code-hidden'}><EncodeTab/></div>
    <div className={tab === 'decode' ? '' : 'img-code-hidden'}><DecodeTab/></div>
    <div className={tab === 'marker' ? '' : 'img-code-hidden'}><MarkerTab/></div>
  </div>
}
