import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFWorker } from 'pdfjs-dist'
import './polyfill'
import workerUrl from './pdf-worker?worker&url'
import { chartFile } from './files'

type Open = { doc: Promise<PDFDocumentProxy>; task?: PDFDocumentLoadingTask; dropped?: boolean }

const docs = new Map<string, Open>()
let worker: PDFWorker | null = null

// PDF 도구는 크기가 커서, PDF 악보를 처음 열 때만 받아 옵니다.
async function load(path: string, entry: Open): Promise<PDFDocumentProxy> {
  const [pdfjs, file] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), chartFile(path)])
  const data = await file.arrayBuffer()
  if (entry.dropped) throw new Error('dropped')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  // 악보마다 작업자를 새로 만들면 메모리가 쌓여서 하나를 같이 씁니다.
  worker ??= new pdfjs.PDFWorker()
  const base = new URL('./pdfjs/', document.baseURI).href
  entry.task = pdfjs.getDocument({
    data,
    worker,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  })
  return entry.task.promise
}

export function pdfDoc(path: string): Promise<PDFDocumentProxy> {
  let hit = docs.get(path)
  if (!hit) {
    const entry = {} as Open
    entry.doc = load(path, entry)
    entry.doc.catch(() => docs.get(path) === entry && docs.delete(path))
    docs.set(path, entry)
    hit = entry
  }
  return hit.doc
}

// 지금 곡과 앞뒤 곡이 아닌 PDF는 닫아서 메모리를 돌려줍니다.
export function keepPdfs(paths: string[]): void {
  for (const [path, entry] of docs) {
    if (paths.includes(path)) continue
    docs.delete(path)
    entry.dropped = true
    void entry.task?.destroy()
  }
}
