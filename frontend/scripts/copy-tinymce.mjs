import { cp, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'

// TinyMCE 공식 문서가 권장하는 자가호스팅 방식: node_modules/tinymce 를 정적 파일로 그대로
// public/ 아래 복사해서 <script src="/tinymce/tinymce.min.js">로 로드한다(번들러 ESM import 방식은
// 공식 문서에 없음). Docker 빌드는 `npm ci --ignore-scripts`라 postinstall이 안 돈다 -- 그래서
// 이 스크립트를 postinstall이 아니라 build 스크립트 자체에 넣는다.
const src = 'node_modules/tinymce'
const dest = 'public/tinymce'
if (!existsSync(src)) {
  console.error(`[copy-tinymce] ${src} not found -- run npm install first.`)
  process.exit(1)
}
await rm(dest, { recursive: true, force: true })
await cp(src, dest, { recursive: true })
console.log(`[copy-tinymce] copied ${src} -> ${dest}`)
