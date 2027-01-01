import { useEffect, useRef, useState } from 'react'
import { chartsForSongs } from '../lib/charts'
import { chartFile } from '../lib/files'
import { keepPdfs, pdfDoc } from '../lib/pdf'
import { pullNotes, useNotes } from '../lib/notes'
import { defaultChart, pickedSheets, type Sheet } from '../lib/sheets'
import type { SetlistItem } from '../lib/setlists'
import { autoFaces, drawFace, loadFonts, makePdf, MAX_PER_FACE, type SongHead } from '../lib/book'
import { isIOS } from '../lib/env'
import { Notice } from './ui'

// 종이에 담을 한 쪽
type Leaf = Sheet & { id: string; itemId: string; page: number; pages: number; head: SongHead }

// A3 면에서 악보 한 칸의 높이를 채우는 크기
const PRINT_HEIGHT = 1790
const PRINT_MAX_WIDTH = 2900
const PREVIEW_WIDTH = 900

async function renderPdf(path: string, index: number): Promise<Blob> {
  const page = await (await pdfDoc(path)).getPage(index + 1)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(PRINT_HEIGHT / base.height, PRINT_MAX_WIDTH / base.width) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  try {
    // 'print'는 화면 갱신을 기다리지 않아, 화면이 가려져도 멈추지 않습니다.
    await page.render({ canvas, viewport, intent: 'print' }).promise
    page.cleanup()
    return await toJpeg(canvas)
  } finally {
    canvas.width = canvas.height = 0
  }
}

const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('canvas'))), 'image/jpeg', 0.9))

// PDF를 여는 중에 닫으면 답이 영영 안 올 수 있어, 한 쪽이 뒤의 쪽을 막지 않게 합니다.
function timed<T>(work: Promise<T>): Promise<T> {
  let timer = 0
  const late = new Promise<never>((_, fail) => {
    timer = window.setTimeout(() => fail(new Error('timeout')), 40000)
  })
  return Promise.race([work, late]).finally(() => window.clearTimeout(timer))
}

// 콘티의 곡 순서대로 보여 줄 쪽을 모읍니다. 뷰어와 같은 악보를 고릅니다.
type Found = { leaves: Leaf[]; missing: string[]; bare: string[] }

// 화면을 벗어나면 gone이 참이 되어 PDF를 더 열지 않습니다.
async function collect(items: SetlistItem[], gone: () => boolean): Promise<Found> {
  const charts = await chartsForSongs(items.map((x) => x.song_id))
  const leaves: Leaf[] = []
  const missing: string[] = []
  const bare: string[] = []
  for (const [i, item] of items.entries()) {
    if (gone()) break
    const own = charts.filter((c) => c.song_id === item.song_id)
    const name = `${i + 1}. ${item.songs.title}`
    let sheets = pickedSheets(own, item.sheets ?? [])
    if (sheets.length === 0) {
      const chart = defaultChart(own, item.key)
      if (!chart) {
        bare.push(item.songs.title)
        continue
      }
      try {
        const count = chart.kind === 'image' ? chart.pages.length : (await pdfDoc(chart.pages[0])).numPages
        sheets = Array.from({ length: count }, (_, index) => ({ chart, index }))
      } catch {
        missing.push(name)
      }
    }
    const head: SongHead = {
      itemId: item.id,
      no: i + 1,
      title: item.songs.title,
      key: item.key,
      originalKey: item.songs.original_key,
      form: item.form ?? item.songs.default_form,
      memo: item.memo,
      credit: item.songs.credit ?? '',
    }
    sheets.forEach((s, n) =>
      leaves.push({ ...s, id: `${item.id}:${s.chart.id}:${s.index}`, itemId: item.id, page: n + 1, pages: sheets.length, head }),
    )
  }
  return { leaves, missing, bare }
}

const label = (leaf: Leaf) => `${leaf.head.no}. ${leaf.head.title}${leaf.pages > 1 ? ` ${leaf.page}쪽` : ''}`

// 펼친 그림은 메모리를 많이 써서, 면을 그릴 때만 만들고 바로 버립니다.
async function readImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    await new Promise((done, fail) => {
      image.onload = done
      image.onerror = fail
      image.src = url
    })
    return image
  } finally {
    // 그림은 이미 읽었으니 주소는 놓아도 됩니다.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

// 불러온 악보 파일. 같은 파일인지 id로 구별합니다.
type Loaded = { blob: Blob; id: number }
let serial = 0

// 그려 둔 면. sig가 같으면 다시 그리지 않습니다. url은 작게 줄인 미리보기입니다.
type Face = { sig: string; blob: Blob; url: string }

// 악보와 팀 필기를 A3 가로 면에 담아 PDF로 저장합니다. 내 필기는 담지 않습니다.
export default function PrintSheets({
  userId,
  items,
  title,
  fileName,
  manual,
  setManual,
}: {
  userId: string
  items: SetlistItem[]
  title: string
  fileName: string
  // 직접 고른 배치. null이면 자동 배치를 씁니다.
  manual: string[][] | null
  setManual: (layout: string[][] | null) => void
}) {
  const [found, setFound] = useState<Found | null>(null)
  // 불러온 악보. 못 불러온 것은 null.
  const [images, setImages] = useState<Record<string, Loaded | null>>({})
  const [noted, setNoted] = useState<'wait' | 'fresh' | 'old'>('wait')
  const [sharing, setSharing] = useState(false)
  const [active, setActive] = useState(0)
  const [faces, setFaces] = useState<Face[]>([])
  const [drawnSig, setDrawnSig] = useState('')
  const [error, setError] = useState('')
  const urls = useRef(new Set<string>())
  const cache = useRef(new Map<string, Face>())
  // 아이폰 메모리 때문에 PDF는 한 번에 한 쪽씩 그립니다.
  const drawing = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    let gone = false
    // 화면을 다시 받을 때마다 다시 모으고, 달라졌을 때만 바꿉니다(악보를 더하거나 지운 경우).
    const put = (next: Found) => !gone && setFound((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    collect(items, () => gone)
      .then(put)
      .catch(() => put({ leaves: [], missing: ['악보 목록'], bare: [] }))
    return () => {
      gone = true
    }
  }, [items])

  useEffect(
    () => () => {
      keepPdfs([])
      urls.current.forEach((u) => URL.revokeObjectURL(u))
    },
    [],
  )

  const leaves = found?.leaves ?? []
  useEffect(() => {
    let gone = false
    for (const leaf of found?.leaves ?? []) {
      if (images[leaf.id]) continue
      const pdf = leaf.chart.kind === 'pdf'
      const path = leaf.chart.pages[pdf ? 0 : leaf.index]
      let load: Promise<Blob>
      if (pdf) {
        load = drawing.current.then(() => (gone ? Promise.reject(new Error('gone')) : timed(renderPdf(path, leaf.index))))
        drawing.current = load.catch(() => undefined)
      } else load = chartFile(path)
      load
        .then(async (blob) => {
          await readImage(blob) // 열 수 없는 파일은 여기서 걸러집니다.
          if (!gone) setImages((m) => ({ ...m, [leaf.id]: { blob, id: ++serial } }))
        })
        .catch(() => !gone && setImages((m) => ({ ...m, [leaf.id]: null })))
    }
    return () => {
      gone = true
    }
  }, [found])

  const ids = [...new Set(leaves.map((x) => x.chart.id))]
  const notes = useNotes(userId, ids)
  // 최신 팀 필기를 받은 뒤에 그립니다. 느리면 저장해 둔 것으로 합니다.
  useEffect(() => {
    if (!found) return
    let gone = false
    setNoted('wait')
    const wait = new Promise<boolean>((done) => window.setTimeout(done, 8000, false))
    void Promise.race([pullNotes(userId, ids), wait]).then((ok) => !gone && setNoted(ok ? 'fresh' : 'old'))
    return () => {
      gone = true
    }
  }, [userId, found])

  const teamNotes = (leaf: Leaf) => (notes?.(leaf.chart.id, leaf.index) ?? []).filter((x) => x.shared).map((x) => x.data)
  const total = leaves.length
  const done = leaves.filter((x) => x.id in images).length
  const usable = leaves.filter((x) => images[x.id])
  const loaded = Boolean(found) && done === total && noted !== 'wait' && Boolean(notes)
  const byId = new Map(usable.map((x) => [x.id, x]))

  // 사라진 악보는 빼고, 손대지 않았으면 자동 배치입니다.
  const layout = manual ? manual.map((f) => f.filter((id) => byId.has(id))) : autoFaces(usable)
  const filled = layout.filter((f) => f.length > 0)
  const left = usable.filter((x) => !layout.some((f) => f.includes(x.id)))
  const at = Math.min(active, Math.max(0, layout.length - 1))
  const number = (face: number) => layout.slice(0, face).filter((f) => f.length > 0).length + 1

  const plans = filled.map((face, i) => {
    const sheets = face.map((id) => byId.get(id)!)
    const page = `${i + 1} / ${filled.length}`
    const sig = JSON.stringify([title, page, sheets.map((x) => [x.id, x.head, x.pages, images[x.id]!.id, teamNotes(x)])])
    return { sheets, page, sig }
  })
  const sig = JSON.stringify(plans.map((p) => p.sig))
  const ready = loaded && drawnSig === sig

  // 배치가 바뀌면 달라진 면만 다시 그립니다.
  useEffect(() => {
    if (!loaded) return
    let gone = false
    const run = async () => {
      const words = plans.flatMap((p) => p.sheets.flatMap((s) => teamNotes(s).flatMap((n) => (n.t === 'text' ? [n.v] : []))))
      await loadFonts(title + '키 원키 쪽 (),./…·0123456789' + plans.map((p) => p.sheets.map((s) => JSON.stringify(s.head)).join('')).join(''), words.join(''))
      const canvas = document.createElement('canvas')
      const small = document.createElement('canvas')
      const next: Face[] = []
      try {
        for (const plan of plans) {
          if (gone) return
          let face = cache.current.get(plan.sig)
          if (!face) {
            const placed = []
            for (const s of plan.sheets) {
              const image = await readImage(images[s.id]!.blob)
              placed.push({ head: s.head, page: s.page, pages: s.pages, image, notes: teamNotes(s) })
            }
            if (gone) return
            drawFace(canvas, placed, title, plan.page)
            const blob = await toJpeg(canvas)
            small.width = PREVIEW_WIDTH
            small.height = Math.round((PREVIEW_WIDTH * canvas.height) / canvas.width)
            small.getContext('2d')!.drawImage(canvas, 0, 0, small.width, small.height)
            const preview = await toJpeg(small)
            if (gone) return
            const url = URL.createObjectURL(preview)
            urls.current.add(url)
            face = { sig: plan.sig, blob, url }
            cache.current.set(plan.sig, face)
          }
          next.push(face)
        }
      } finally {
        canvas.width = canvas.height = small.width = small.height = 0
      }
      if (gone) return
      // 이제 쓰지 않는 면의 메모리를 돌려줍니다.
      for (const [key, face] of cache.current) {
        if (next.includes(face)) continue
        URL.revokeObjectURL(face.url)
        urls.current.delete(face.url)
        cache.current.delete(key)
      }
      setFaces(next)
      setDrawnSig(sig)
      setError('')
    }
    run().catch(() => !gone && setError('PDF를 만들지 못했어요. 화면을 다시 열어 주세요.'))
    return () => {
      gone = true
    }
  }, [loaded, sig])

  function toggle(id: string) {
    const next = layout.map((f) => [...f])
    if (next.length === 0) next.push([])
    const on = next[at].includes(id)
    // 다른 면에 있던 악보는 옮깁니다.
    if (!on && next[at].length >= MAX_PER_FACE) return
    for (const face of next) {
      const i = face.indexOf(id)
      if (i >= 0) face.splice(i, 1)
    }
    if (!on) next[at].push(id)
    setManual(next)
  }

  const file = () => new File([makePdf(faces.map((f) => f.blob))], fileName, { type: 'application/pdf' })
  const canShare = Boolean(navigator.canShare?.({ files: [new File([], fileName, { type: 'application/pdf' })] }))

  function download() {
    const url = URL.createObjectURL(file())
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  function share() {
    // 공유 창이 열려 있을 때 또 누르면 오류가 나서 막습니다.
    if (sharing) return
    setSharing(true)
    setError('')
    navigator
      .share({ files: [file()] })
      .catch((e) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setError('보내지 못했어요. 다시 눌러 주세요.')
      })
      .finally(() => setSharing(false))
  }

  const failed = [...(found?.missing ?? []), ...leaves.filter((x) => images[x.id] === null).map(label)]
  // 아이폰은 '내려받기'가 불편해서 공유 창의 '파일에 저장'을 씁니다.
  const viaShare = isIOS() && canShare

  return (
    <>
      {failed.length > 0 && <Notice>불러오지 못해 빠진 악보: {failed.join(', ')}. 인터넷에 연결하고 다시 열어 주세요.</Notice>}
      {found && found.bare.length > 0 && <p className="hint">악보가 없는 곡: {found.bare.join(', ')}</p>}
      {noted === 'old' && <Notice kind="info">팀 필기를 새로 받지 못해, 이 휴대폰에 저장된 것으로 담아요.</Notice>}

      {!loaded && <p className="muted" role="status">악보를 불러오는 중이에요 {total > 0 && `(${done}/${total})`}</p>}
      {loaded && usable.length === 0 && <p className="muted">담을 악보가 없어요.</p>}

      {loaded && usable.length > 0 && (
        <>
          <div className="title-row">
            <h2>A3 가로 {filled.length}면 · 악보 {usable.length}장</h2>
          </div>
          <p className="hint">면을 고른 뒤 아래에서 악보를 순서대로 누르세요. 한 면에 3장까지 담을 수 있어요.</p>
          <ol className="faces">
            {layout.map((face, i) => {
              // 빈 면은 PDF에 없으니 번호를 세지 않습니다.
              const order = layout.slice(0, i).filter((f) => f.length > 0).length
              const drawn = face.length > 0 ? faces.find((f) => f.sig === plans[order].sig) : undefined
              return (
                <li key={i}>
                  <button type="button" className="face" aria-pressed={i === at} onClick={() => setActive(i)}>
                    <span className="face-name">{face.length === 0 ? '빈 면' : `${order + 1}면 · ${face.length}장`}</span>
                    {face.length === 0 ? (
                      <span className="face-empty">비어 있어요. 저장할 때는 빠져요.</span>
                    ) : drawn ? (
                      <img src={drawn.url} alt={`${order + 1}면: ${face.map((id) => label(byId.get(id)!)).join(', ')}`} />
                    ) : (
                      <span className="face-empty">미리보기를 만드는 중이에요</span>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>
          <div className="btn-row">
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setActive(layout.length)
                setManual([...layout, []])
              }}
            >
              면 추가
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setActive(0)
                setManual(layout.map(() => []))
              }}
            >
              비우고 고르기
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!manual}
              onClick={() => {
                setActive(0)
                setManual(null)
              }}
            >
              자동 배치
            </button>
          </div>

          <ul className="leaves" aria-label="고른 면에 담을 악보">
            {usable.map((leaf) => {
              const face = layout.findIndex((f) => f.includes(leaf.id))
              const here = face === at
              return (
                <li key={leaf.id}>
                  <button
                    type="button"
                    className="leaf"
                    aria-pressed={here}
                    disabled={!here && (layout[at]?.length ?? 0) >= MAX_PER_FACE}
                    onClick={() => toggle(leaf.id)}
                  >
                    <span className="leaf-name">{label(leaf)}</span>
                    <span className="leaf-at">
                      {face < 0 ? '안 담음' : `${number(face)}면 ${layout[face].indexOf(leaf.id) + 1}번째`}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="bottom-actions">
            {error && <Notice>{error}</Notice>}
            {left.length > 0 && <Notice kind="info">아직 담지 않은 악보가 {left.length}장 있어요.</Notice>}
            <p className="hint">팀 필기는 담기고 내 필기는 빠져요.</p>
            <button type="button" className="btn big" disabled={!ready || sharing || filled.length === 0} onClick={viaShare ? share : download}>
              {ready ? 'PDF 저장' : 'PDF 만드는 중'}
            </button>
            {!viaShare && canShare && (
              <button type="button" className="btn ghost" disabled={!ready || filled.length === 0} onClick={share}>
                다른 앱으로 보내기
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}
