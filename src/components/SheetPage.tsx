import { useEffect, useRef, useState, type ReactNode } from 'react'
import { chartFile } from '../lib/files'
import { pdfDoc } from '../lib/pdf'
import type { Chart } from '../lib/types'

// 캔버스가 너무 크면 아이폰이 그리지 못하므로 가로 픽셀을 제한합니다.
const MAX_CANVAS_WIDTH = 2000

// 악보 한 쪽. 화면에 들어가게 맞추고, 비율은 --ratio(가로/세로)로 알려 줍니다.
export default function SheetPage({
  chart,
  index,
  alt,
  onPages,
  overlay,
}: {
  chart: Chart
  index: number
  alt: string
  onPages: (chartId: string, pages: number) => void
  overlay: (ratio: number) => ReactNode
}) {
  const [url, setUrl] = useState('')
  const [ratio, setRatio] = useState(0)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pdfPath = chart.kind === 'pdf' ? chart.pages[0] : ''
  const imagePath = chart.kind === 'image' ? chart.pages[index] : ''

  useEffect(() => {
    if (!imagePath) return
    let made = ''
    let gone = false
    setFailed(false)
    chartFile(imagePath)
      .then((blob) => {
        if (gone) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      })
      .catch(() => !gone && setFailed(true))
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [imagePath, attempt])

  useEffect(() => {
    if (!pdfPath) return
    let gone = false
    let task: { cancel: () => void } | null = null
    let drawn: { cleanup: () => unknown } | null = null
    const el = canvas.current
    setFailed(false)
    pdfDoc(pdfPath)
      .then(async (doc) => {
        onPages(chart.id, doc.numPages)
        const page = await doc.getPage(index + 1)
        drawn = page
        if (gone || !el) return
        const base = page.getViewport({ scale: 1 })
        // 확대해도 글씨가 덜 흐리도록 화면보다 두 배 크게 그립니다.
        const wanted = Math.min(window.innerWidth, 900) * window.devicePixelRatio * 2
        const viewport = page.getViewport({ scale: Math.min(wanted, MAX_CANVAS_WIDTH) / base.width })
        el.width = Math.floor(viewport.width)
        el.height = Math.floor(viewport.height)
        const render = page.render({ canvas: el, viewport })
        task = render
        await render.promise
        page.cleanup()
        if (!gone) setRatio(base.width / base.height)
      })
      .catch(() => !gone && setFailed(true))
    return () => {
      gone = true
      task?.cancel()
      drawn?.cleanup()
      // 화면에서 벗어난 쪽의 메모리를 바로 돌려줍니다.
      if (el) el.width = el.height = 0
    }
  }, [pdfPath, index, attempt])

  const style = { '--ratio': ratio || undefined } as React.CSSProperties

  return (
    <>
      {failed ? (
        <div className="sheet-state">
          <p>악보를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>
          <button type="button" className="btn small" onClick={() => setAttempt((n) => n + 1)}>
            다시 불러오기
          </button>
        </div>
      ) : (
        !ratio && <p className="sheet-state">악보를 불러오는 중이에요</p>
      )}
      <div className="sheet" style={style} hidden={failed || !ratio}>
        {pdfPath && <canvas ref={canvas} role="img" aria-label={alt} />}
        {url && (
          <img
            src={url}
            alt={alt}
            draggable={false}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            onError={() => setFailed(true)}
          />
        )}
        {ratio > 0 && overlay(ratio)}
      </div>
    </>
  )
}
