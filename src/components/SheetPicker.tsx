import { useEffect, useRef, useState } from 'react'
import { songCharts } from '../lib/charts'
import { chartFile } from '../lib/files'
import { useLive } from '../lib/live'
import { pdfDoc } from '../lib/pdf'
import { errorText } from '../lib/supabase'
import type { Chart, SheetRef } from '../lib/types'
import { Icon, Notice } from './ui'

const THUMB_WIDTH = 480

// 고를 때 보는 작은 악보 그림. 못 그리면 아이콘만 둡니다.
function Thumb({ chart, page }: { chart: Chart; page: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState('')
  const [state, setState] = useState<'wait' | 'done' | 'failed'>('wait')

  useEffect(() => {
    let gone = false
    let made = ''
    const fail = () => !gone && setState('failed')
    if (chart.kind === 'image') {
      chartFile(chart.pages[page])
        .then((blob) => {
          if (gone) return
          made = URL.createObjectURL(blob)
          setUrl(made)
          setState('done')
        })
        .catch(fail)
    } else {
      pdfDoc(chart.pages[0])
        .then(async (doc) => {
          const sheet = await doc.getPage(page + 1)
          const el = canvas.current
          if (gone || !el) return
          const base = sheet.getViewport({ scale: 1 })
          const viewport = sheet.getViewport({ scale: THUMB_WIDTH / base.width })
          el.width = Math.floor(viewport.width)
          el.height = Math.floor(viewport.height)
          await sheet.render({ canvas: el, viewport }).promise
          sheet.cleanup()
          if (!gone) setState('done')
        })
        .catch(fail)
    }
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [chart.id, page])

  return (
    <span className="sheet-thumb">
      {chart.kind === 'pdf' && <canvas ref={canvas} hidden={state !== 'done'} />}
      {url && <img src={url} alt="" />}
      {state === 'failed' && <Icon name="image" size={32} />}
    </span>
  )
}

const same = (a: SheetRef, b: SheetRef) => a.c === b.c && a.p === b.p

// 콘티에서 보여 줄 악보를 쪽 단위로 고릅니다. 하나도 안 고르면 연주 키에 맞는 악보를 보여 줍니다.
export default function SheetPicker({
  songId,
  value,
  onChange,
}: {
  songId: string
  value: SheetRef[]
  onChange: (next: SheetRef[]) => void
}) {
  const [charts, setCharts] = useState<Chart[] | null>(null)
  // PDF의 쪽 수
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [error, setError] = useState('')

  const [turn, setTurn] = useState(0)
  useLive(() => setTurn((n) => n + 1))

  useEffect(() => {
    let gone = false
    songCharts(songId)
      .then((list) => {
        if (gone) return
        setCharts(list)
        setError('')
        for (const chart of list) {
          if (chart.kind !== 'pdf') continue
          pdfDoc(chart.pages[0])
            .then((doc) => !gone && setCounts((c) => ({ ...c, [chart.id]: doc.numPages })))
            .catch(() => !gone && setError('PDF 악보를 열지 못했어요. 인터넷 연결을 확인해 주세요.'))
        }
      })
      .catch((e) => !gone && setError(errorText(e)))
    return () => {
      gone = true
    }
  }, [songId, turn])

  const all = (charts ?? []).flatMap((chart) =>
    Array.from({ length: chart.kind === 'pdf' ? (counts[chart.id] ?? 0) : chart.pages.length }, (_, p) => ({ chart, p })),
  )

  function toggle(ref: SheetRef) {
    // 아직 못 읽은 PDF의 선택은 빠뜨리지 않고, 누른 것만 더하거나 뺍니다.
    const next = value.some((x) => same(x, ref)) ? value.filter((x) => !same(x, ref)) : [...value, ref]
    // 누른 순서와 상관없이 늘어놓은 순서대로 보여 줍니다.
    const order = (x: SheetRef) => (charts ?? []).findIndex((c) => c.id === x.c)
    onChange(next.sort((a, b) => order(a) - order(b) || a.p - b.p))
  }

  // 지워진 악보의 선택은 세지 않습니다. 뷰어도 보여 주지 않습니다.
  const kept = value.filter((x) => charts?.some((c) => c.id === x.c && (c.kind === 'pdf' || x.p < c.pages.length))).length

  return (
    <fieldset className="sheet-picker stack-sm">
      <legend>보여 줄 악보</legend>
      {error && <Notice>{error}</Notice>}
      {!charts && !error && <p className="muted">악보를 불러오는 중이에요</p>}
      {charts?.length === 0 && <p className="muted">아직 올린 악보가 없어요.</p>}
      {all.length > 0 && (
        <>
          <p className="hint">
            {kept > 0 ? `고른 ${kept}장만 보여요.` : '고르지 않으면 연주 키에 맞는 악보가 모두 보여요.'}
          </p>
          <div className="sheet-grid">
            {all.map(({ chart, p }) => {
              const ref = { c: chart.id, p }
              const on = value.some((x) => same(x, ref))
              return (
                <button key={`${chart.id}:${p}`} type="button" className="sheet-choice" aria-pressed={on} onClick={() => toggle(ref)}>
                  <Thumb chart={chart} page={p} />
                  <span className="sheet-label">
                    {on && <Icon name="check" size={18} />}
                    {chart.key}키 {p + 1}쪽
                  </span>
                </button>
              )
            })}
          </div>
          {value.length > 0 && (
            <button type="button" className="text-link" onClick={() => onChange([])}>
              모두 선택 해제
            </button>
          )}
        </>
      )}
    </fieldset>
  )
}
