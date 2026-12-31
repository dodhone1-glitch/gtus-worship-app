// PDF를 그릴 때 필요한 글자표(cMap), 글꼴, 스캔 압축 해제 파일을 public/pdfjs로 복사합니다.
// npm run dev, npm run build 전에 자동으로 실행됩니다.
import { cpSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const from = new URL('../node_modules/pdfjs-dist/', import.meta.url)
const to = new URL('../public/pdfjs/', import.meta.url)
rmSync(fileURLToPath(to), { recursive: true, force: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(fileURLToPath(new URL(dir, from)), fileURLToPath(new URL(dir, to)), { recursive: true })
}
