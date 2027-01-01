import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// 빌드한 파일 목록을 sw.js에 적어 두어, 설치할 때 모두 받게 합니다.
function precache(): Plugin {
  let out = 'dist'
  return {
    name: 'precache',
    apply: 'build',
    configResolved(config) {
      out = join(config.root, config.build.outDir)
    },
    closeBundle() {
      const files = (readdirSync(out, { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
        .filter((f) => f.isFile())
        .map((f) => join(f.parentPath, f.name).slice(out.length + 1).replace(/\\/g, '/'))
        .filter((f) => f !== 'sw.js' && !/LICENSE/.test(f))
        .sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)))
      const list = ['./', ...files.map((f) => `./${f}`)]
      const sw = join(out, 'sw.js')
      writeFileSync(
        sw,
        readFileSync(sw, 'utf8')
          .replace("const VERSION = 'dev'", `const VERSION = '${hash.digest('hex').slice(0, 8)}'`)
          .replace('const PRECACHE = []', `const PRECACHE = ${JSON.stringify(list)}`),
      )
    },
  }
}

// 배포본에는 이 앱의 코드만 실행되게 합니다. 개발 서버는 문서 안에 코드를 끼워 넣어서 뺍니다.
const CSP = [
  "script-src 'self' 'wasm-unsafe-eval'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'frame-src https://www.youtube-nocookie.com',
].join('; ')
function csp(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  }
}

// base를 상대 경로로 두어 GitHub Pages의 하위 주소(/저장소이름/)에서도 그대로 동작합니다.
export default defineConfig({
  base: './',
  plugins: [react(), csp(), precache()],
})
