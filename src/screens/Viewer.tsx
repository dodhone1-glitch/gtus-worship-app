import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { errorText } from '../lib/supabase'
import { chartsForSongs, songCharts } from '../lib/charts'
import { getSong } from '../lib/songs'
import { leave } from '../lib/route'
import { useLive } from '../lib/live'
import { useWakeLock } from '../lib/wake'
import { keepPdfs, pdfDoc } from '../lib/pdf'
import { chartFile, keepFile } from '../lib/files'
import { listItems } from '../lib/setlists'
import type { Section } from '../lib/form'
import type { Chart } from '../lib/types'
import { FormChips, Icon, Notice } from '../components/ui'
import { chartLabel } from '../components/ChartList'
import SheetPage from '../components/SheetPage'
import SheetStage, { type Draw, type Slide } from '../components/SheetStage'
import NotesLayer from '../components/NotesLayer'
import { addNotes, removeNotes, useNotes, type Note, type Shape } from '../lib/notes'
import { extend, hit, HI_WIDTH, PEN_WIDTH, TEXT_SIZE, type Point, type Tool } from '../lib/draw'
import { newId } from '../lib/id'

// 뷰어에서 넘겨 보는 곡 하나
type Entry = { id: string; songId: string; title: string; key: string; memo: string; form: Section[]; charts: Chart[] }
// page가 -1이면 '마지막 쪽' (PDF는 열어 봐야 쪽 수를 압니다)
type Place = { id: string; page: number }

const startKey = (key: string) => key.split('-')[0]

async function loadSetlist(setlistId: string): Promise<Entry[]> {
  const items = await listItems(setlistId)
  if (items.length === 0) return []
  const data = await chartsForSongs(items.map((x) => x.song_id))
  return items.map((x) => ({
    id: x.id,
    songId: x.song_id,
    title: x.songs.title,
    key: x.key,
    memo: x.memo,
    form: x.form ?? x.songs.default_form,
    charts: data.filter((c) => c.song_id === x.song_id),
  }))
}

async function loadSong(songId: string): Promise<Entry[]> {
  const [song, charts] = await Promise.all([getSong(songId), songCharts(songId)])
  return [
    {
      id: songId,
      songId,
      title: song.title,
      key: song.original_key,
      memo: '',
      form: song.default_form,
      charts,
    },
  ]
}

type Props = { userId: string; teamId: string; setlistId?: string; songId?: string; startId?: string }
// 그리는 중인 획이나 지우개. 시작한 쪽을 기억합니다.
type Stroke = { chartId: string; page: number; shape: Shape | null; last: Point; erased: Note[] }
// 되돌리기 한 번에 해당하는 일
type Step = { added: Note[]; removed: Note[] }

const TOOLS: { id: Tool; label: string; icon: 'pencil' | 'marker' | 'text' | 'eraser' }[] = [
  { id: 'pen', label: '펜', icon: 'pencil' },
  { id: 'hi', label: '형광펜', icon: 'marker' },
  { id: 'text', label: '글자', icon: 'text' },
  { id: 'erase', label: '지우개', icon: 'eraser' },
]

export default function Viewer({ userId, teamId, setlistId, songId, startId }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  // 곡마다 손으로 고른 악보
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [bars, setBars] = useState(true)
  // 필기 모드면 고른 도구, 아니면 null
  const [tool, setTool] = useState<Tool | null>(null)
  const [stroke, setStroke] = useState<Stroke | null>(null)
  const strokeRef = useRef<Stroke | null>(null)
  const [undo, setUndo] = useState<Step[]>([])
  const [typing, setTyping] = useState<{ chartId: string; page: number; at: Point } | null>(null)
  const [word, setWord] = useState('')
  useWakeLock()

  const request = useRef(0)
  const load = useCallback(() => {
    // 먼저 보낸 요청이 늦게 도착해 새 내용을 덮지 않게 합니다.
    const mine = ++request.current
    ;(setlistId ? loadSetlist(setlistId) : loadSong(songId!))
      .then((list) => {
        if (mine !== request.current) return
        setEntries(list)
        setError('')
      })
      .catch((e) => mine === request.current && setError(errorText(e)))
  }, [setlistId, songId])
  useEffect(load, [load])
  useLive(load)

  // 곡 하나를 열면 그 곡의 악보는 안 넘겨 본 쪽까지 저장해 둡니다. (콘티는 콘티 화면에서 저장)
  useEffect(() => {
    if (!setlistId) entries?.forEach((e) => e.charts.forEach((c) => c.pages.forEach((p) => void keepFile(p))))
  }, [entries, setlistId])

  // 주소의 startId는 콘티에서는 곡 항목, 곡 화면에서는 악보입니다.
  const chartOf = (entry: Entry): Chart | undefined =>
    entry.charts.find((c) => c.id === picked[entry.id]) ??
    entry.charts.find((c) => !setlistId && c.id === startId) ??
    entry.charts.find((c) => c.key === entry.key) ??
    entry.charts.find((c) => startKey(c.key) === startKey(entry.key)) ??
    entry.charts[0]

  const countOf = (entry: Entry): number | undefined => {
    const chart = chartOf(entry)
    if (!chart) return 1
    return chart.kind === 'image' ? chart.pages.length : counts[chart.id]
  }

  const found = entries?.findIndex((e) => e.id === (place?.id ?? startId)) ?? -1
  // 보던 곡이 콘티에서 빠지면 첫 곡이 아니라 같은 순번의 곡을 보여 줍니다.
  const lastIndex = useRef(0)
  const index = found >= 0 ? found : Math.max(0, Math.min(lastIndex.current, (entries?.length ?? 1) - 1))
  const entry = entries?.[index]
  const count = entry ? countOf(entry) : undefined
  // 처음부터 어느 곡을 보는지 정해 둬야 순서가 바뀌어도 따라갑니다.
  useEffect(() => {
    if (!entry) return
    lastIndex.current = index
    if (place?.id !== entry.id) setPlace({ id: entry.id, page: 0 })
  }, [entry?.id, index])
  const wanted = place && entry && place.id === entry.id ? place.page : 0
  const page = count === undefined ? Math.max(0, wanted) : wanted < 0 ? count - 1 : Math.min(wanted, count - 1)

  // 지금 곡과 앞뒤 곡의 PDF 쪽 수를 알아 두고, 첫 쪽 파일을 미리 받습니다.
  const near = entries ? [entries[index - 1], entries[index], entries[index + 1]].flatMap((e) => (e ? [chartOf(e)] : [])) : []
  const nearIds = near.map((c) => c?.id).join()
  const notesOf = useNotes(userId, near.flatMap((c) => (c ? [c.id] : [])))
  useEffect(() => {
    keepPdfs(near.flatMap((c) => (c?.kind === 'pdf' ? [c.pages[0]] : [])))
    for (const chart of near) {
      if (!chart) continue
      if (chart.kind === 'image') chartFile(chart.pages[0]).catch(() => undefined)
      else
        pdfDoc(chart.pages[0])
          .then((doc) => setCounts((c) => ({ ...c, [chart.id]: doc.numPages })))
          .catch(() => setCounts((c) => ({ ...c, [chart.id]: c[chart.id] ?? 1 })))
    }
  }, [nearIds])

  const onPages = useCallback((id: string, pages: number) => {
    setCounts((c) => (c[id] === pages ? c : { ...c, [id]: pages }))
  }, [])

  // 다른 쪽으로 가면 되돌리기와 쓰던 글자는 버립니다.
  const spotKey = `${entry?.id}:${page}:${entry && chartOf(entry)?.id}`
  useEffect(() => {
    setUndo([])
    setTyping(null)
    setWord('')
    setStroke((strokeRef.current = null))
  }, [spotKey])

  const back = setlistId ? `/setlist/${setlistId}` : `/songs/${songId}`
  const close = (
    <button type="button" className="icon-btn" onClick={() => leave(back)} aria-label="악보 닫기">
      <Icon name="close" size={24} />
    </button>
  )

  if (!entry || !entries) {
    return (
      <div className="viewer">
        <div className="viewer-top">
          <div className="viewer-head">{close}</div>
          <div className="viewer-note">
            {error ? (
              <Notice>{error}</Notice>
            ) : (
              <p className="muted">{entries ? '콘티에 넣은 곡이 없어요.' : '악보를 불러오는 중이에요'}</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  const chart = chartOf(entry)

  function slideAt(e: Entry, p: number): Slide {
    const c = chartOf(e)
    if (!c) {
      return {
        id: `${e.id}:none`,
        node: <p className="sheet-state">아직 올린 악보가 없어요.</p>,
      }
    }
    const total = countOf(e)
    const at = p < 0 ? (total ?? 1) - 1 : p
    const overlay = (ratio: number) => {
      const erased = new Set(stroke?.erased.map((x) => x.id))
      const shapes = (notesOf?.(c.id, at) ?? []).filter((x) => !erased.has(x.id)).map((x) => x.data)
      if (stroke?.shape && stroke.chartId === c.id && stroke.page === at) shapes.push(stroke.shape)
      return <NotesLayer shapes={shapes} ratio={ratio} />
    }
    return {
      id: `${e.id}:${c.id}:${at}`,
      node: <SheetPage key={c.id} chart={c} index={at} alt={`${e.title} ${c.key}키 악보 ${at + 1}쪽`} onPages={onPages} overlay={overlay} />,
    }
  }

  // 앞뒤 쪽. 곡의 끝에서는 이웃 곡으로 이어집니다.
  const prevPlace: { e: Entry; page: number } | null =
    page > 0
      ? { e: entry, page: page - 1 }
      : entries[index - 1] && countOf(entries[index - 1]) !== undefined
        ? { e: entries[index - 1], page: countOf(entries[index - 1])! - 1 }
        : null
  const nextPlace: { e: Entry; page: number } | null =
    count === undefined
      ? null
      : page < count - 1
        ? { e: entry, page: page + 1 }
        : entries[index + 1]
          ? { e: entries[index + 1], page: 0 }
          : null

  const newNote = (chartId: string, at: number, data: Shape): Note => ({
    id: newId(),
    chart_id: chartId,
    team_id: teamId,
    page: at,
    data,
  })
  const record = (step: Step) => setUndo((list) => [...list.slice(-49), step])
  const change = (next: Stroke | null) => setStroke((strokeRef.current = next))

  const draw: Draw = {
    start(at) {
      if (!chart || !notesOf) return
      const base = { chartId: chart.id, page, last: at, erased: [] as Note[], shape: null as Shape | null }
      if (tool === 'pen' || tool === 'hi') {
        base.shape = { t: tool, w: tool === 'pen' ? PEN_WIDTH : HI_WIDTH, p: extend([], at) }
      }
      if (tool === 'erase') base.erased = hit(notesOf(chart.id, page), at, at)
      change(base)
    },
    move(at) {
      const s = strokeRef.current
      if (!s || !notesOf) return
      if (s.shape && s.shape.t !== 'text') change({ ...s, last: at, shape: { ...s.shape, p: extend(s.shape.p, at) } })
      else if (tool === 'erase') {
        const more = hit(notesOf(s.chartId, s.page), s.last, at).filter((x) => !s.erased.some((y) => y.id === x.id))
        change({ ...s, last: at, erased: [...s.erased, ...more] })
      } else change({ ...s, last: at })
    },
    end() {
      const s = strokeRef.current
      if (!s) return
      change(null)
      if (s.shape) {
        const note = newNote(s.chartId, s.page, s.shape)
        void addNotes(userId, [note])
        record({ added: [note], removed: [] })
      } else if (tool === 'erase' && s.erased.length > 0) {
        void removeNotes(userId, s.erased)
        record({ added: [], removed: s.erased })
      } else if (tool === 'text') {
        // 입력창이 열린 채 다시 누르면 쓰던 글자는 두고 자리만 옮깁니다.
        setTyping({ chartId: s.chartId, page: s.page, at: s.last })
      }
    },
    cancel: () => change(null),
  }

  // 쓰던 글자가 있으면 넣고 입력창을 닫습니다.
  function commitText() {
    const text = word.trim()
    if (typing && text) {
      const { x, y } = typing.at
      const note = newNote(typing.chartId, typing.page, { t: 'text', x, y, s: TEXT_SIZE, v: text })
      void addNotes(userId, [note])
      record({ added: [note], removed: [] })
    }
    setTyping(null)
    setWord('')
  }

  function placeText(e: FormEvent) {
    e.preventDefault()
    commitText()
  }

  function undoLast() {
    const step = undo[undo.length - 1]
    if (!step) return
    if (step.added.length > 0) void removeNotes(userId, step.added)
    // 되살릴 때는 새 번호를 붙여, 아직 못 보낸 '지우기'에 걸리지 않게 합니다.
    const back = step.removed.map((x) => ({ ...x, id: newId() }))
    if (back.length > 0) void addNotes(userId, back)
    // 앞선 기록에 남은 옛 번호도 새 번호로 바꿔야 이어서 되돌릴 수 있습니다.
    const renamed = new Map(step.removed.map((x, i) => [x.id, back[i]]))
    setUndo(undo.slice(0, -1).map((s) => ({ ...s, added: s.added.map((x) => renamed.get(x.id) ?? x) })))
  }

  const turnPage = (step: 1 | -1) => {
    const to = step === 1 ? nextPlace : prevPlace
    if (to) setPlace({ id: to.e.id, page: to.page })
  }

  const goSong = (step: number) => {
    const e = entries[index + step]
    if (e) setPlace({ id: e.id, page: 0 })
  }

  const memos = [entry.memo, ...entry.form.map((s, i) => (s.memo ? `${i + 1}. ${s.t} ${s.memo}` : ''))].filter(Boolean)

  return (
    <div className="viewer">
      <div className={bars || tool ? 'fold' : 'fold shut'}>
        <div>
            <header className="viewer-top">
              <div className="viewer-head">
                {close}
                <h1 className="viewer-title">{entry.title}</h1>
                {chart && notesOf && !tool && (
                  <button type="button" className="viewer-write" onClick={() => setTool('pen')}>
                    <Icon name="pencil" size={20} />
                    필기
                  </button>
                )}
                <span className="keybox hi" aria-label={`연주 키 ${entry.key}`}>
                  {entry.key}
                </span>
              </div>
              {entry.form.length > 0 && <FormChips form={entry.form} />}
              {memos.length > 0 && <p className="viewer-memo">{memos.join(' / ')}</p>}
              {entry.charts.length > 1 && (
                <select
                  className="viewer-chart"
                  aria-label="볼 악보"
                  value={chart?.id}
                  onChange={(e) => {
                    setPicked((p) => ({ ...p, [entry.id]: e.target.value }))
                    setPlace({ id: entry.id, page: 0 })
                  }}
                >
                  {entry.charts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {chartLabel(c)}
                    </option>
                  ))}
                </select>
              )}
              {chart && startKey(chart.key) !== startKey(entry.key) && (
                <p className="viewer-warn">
                  {entry.key}키 악보가 없어 {chart.key}키 악보를 보여 드려요
                </p>
              )}
              {error && <Notice>{error}</Notice>}
            </header>
        </div>
      </div>

      {typing && (
        <form className="note-input" onSubmit={placeText}>
          <label htmlFor="note-word" className="sr-only">
            악보에 넣을 글자
          </label>
          <input id="note-word" autoFocus value={word} maxLength={40} onChange={(e) => setWord(e.target.value)} placeholder="악보에 넣을 글자" />
          <button type="submit" className="btn small">
            넣기
          </button>
          <button
            type="button"
            className="btn small ghost"
            onClick={() => {
              setTyping(null)
              setWord('')
            }}
          >
            취소
          </button>
        </form>
      )}

      <SheetStage
        draw={tool ? draw : undefined}
        current={slideAt(entry, page)}
        prev={prevPlace && slideAt(prevPlace.e, prevPlace.page)}
        next={nextPlace && slideAt(nextPlace.e, nextPlace.page)}
        onTurn={turnPage}
        onTap={() => !tool && setBars((v) => !v)}
      />

      {tool && (
        <div className="draw-bar">
          <div className="draw-row">
            <button type="button" className="draw-btn" disabled={!prevPlace} onClick={() => turnPage(-1)}>
              <Icon name="back" size={20} />
              이전 쪽
            </button>
            <button type="button" className="draw-btn" disabled={undo.length === 0} onClick={undoLast}>
              <Icon name="undo" size={20} />
              되돌리기
            </button>
            <button type="button" className="draw-btn" disabled={!nextPlace} onClick={() => turnPage(1)}>
              다음 쪽
              <Icon name="next" size={20} />
            </button>
          </div>
          <div className="draw-row" role="group" aria-label="필기 도구">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="draw-btn tool"
                aria-pressed={tool === t.id}
                onClick={() => {
                  commitText()
                  setTool(t.id)
                }}
              >
                <Icon name={t.icon} size={22} />
                {t.label}
              </button>
            ))}
            <button
              type="button"
              className="draw-btn tool done"
              onClick={() => {
                commitText()
                setTool(null)
                setBars(true)
              }}
            >
              <Icon name="check" size={22} />
              완료
            </button>
          </div>
        </div>
      )}

      <div className={bars && !tool ? 'fold' : 'fold shut'}>
        <div>
            <footer className="viewer-foot">
              {entries.length > 1 ? (
                <button type="button" className="viewer-song" disabled={index === 0} onClick={() => goSong(-1)}>
                  <Icon name="back" size={20} />
                  이전 곡
                </button>
              ) : (
                <span />
              )}
              <p className="viewer-count" role="status">
                <strong>{!chart || count === undefined ? '' : `${page + 1} / ${count}쪽`}</strong>
                {entries.length > 1 && <span>{`${entries.length}곡 중 ${index + 1}번째`}</span>}
              </p>
              {entries.length > 1 ? (
                <button type="button" className="viewer-song" disabled={index === entries.length - 1} onClick={() => goSong(1)}>
                  다음 곡
                  <Icon name="next" size={20} />
                </button>
              ) : (
                <span />
              )}
            </footer>
        </div>
      </div>
    </div>
  )
}
