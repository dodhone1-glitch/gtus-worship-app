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
import type { Chart, SheetRef } from '../lib/types'
import { FormChips, Icon, Notice } from '../components/ui'
import { chartLabel } from '../components/ChartList'
import SheetPage from '../components/SheetPage'
import SheetStage, { type Draw, type Slide } from '../components/SheetStage'
import Metronome from '../components/Metronome'
import ColorRow from '../components/ColorRow'
import NotesLayer from '../components/NotesLayer'
import { addNotes, removeNotes, swapNotes, useNotes, type Note, type Shape } from '../lib/notes'
import { extend, fitted, handleAt, hit, inText, moved, sized, HANDLE, HI_WIDTH, PEN_WIDTH, TEXT_SIZE, type Point, type Tool } from '../lib/draw'
import { newId } from '../lib/id'
import { defaultColor, keepColors, savedColors, type Ink } from '../lib/colors'
import { defaultChart, pickedSheets, type Sheet } from '../lib/sheets'

// 뷰어에서 넘겨 보는 곡 하나
type Entry = { id: string; songId: string; title: string; key: string; memo: string; form: Section[]; charts: Chart[]; sheets: SheetRef[]; meter?: string }
// page가 -1이면 '마지막 쪽' (PDF는 열어 봐야 쪽 수를 압니다)
type Place = { id: string; page: number }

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
    sheets: x.sheets ?? [],
    meter: x.songs.meter,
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
      sheets: [],
      meter: song.meter,
    },
  ]
}

type Props = { userId: string; teamId: string; isLeader: boolean; setlistId?: string; songId?: string; startId?: string }
// 그리는 중인 획이나 지우개. 시작한 쪽을 기억합니다.
type Stroke = { chartId: string; page: number; shape: Shape | null; last: Point; erased: Note[]; edit?: Edit }
// 고른 글자를 옮기거나(move) 크기를 바꾸는(size) 중
type Edit = { note: Note; mode: 'move' | 'size'; from: Point; px: number; changed: boolean }
// 되돌리기 한 번에 해당하는 일
type Step = { added: Note[]; removed: Note[] }
type TextShape = Extract<Shape, { t: 'text' }>

const TOOLS: { id: Tool; label: string; icon: 'pencil' | 'marker' | 'text' | 'eraser' }[] = [
  { id: 'pen', label: '펜', icon: 'pencil' },
  { id: 'hi', label: '형광펜', icon: 'marker' },
  { id: 'text', label: '글자', icon: 'text' },
  { id: 'erase', label: '지우개', icon: 'eraser' },
]

export default function Viewer({ userId, teamId, isLeader, setlistId, songId, startId }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  // 곡마다 손으로 고른 악보
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [bars, setBars] = useState(true)
  const [metro, setMetro] = useState(false)
  // 필기 모드면 고른 도구, 아니면 null
  const [tool, setTool] = useState<Tool | null>(null)
  const [stroke, setStroke] = useState<Stroke | null>(null)
  const strokeRef = useRef<Stroke | null>(null)
  const [undo, setUndo] = useState<Step[]>([])
  const [typing, setTyping] = useState<{ chartId: string; page: number; at: Point } | null>(null)
  const [word, setWord] = useState('')
  // 지금 쓰는 쪽. 팀 필기는 리더만 고릅니다.
  const [team, setTeam] = useState(false)
  // 내 필기와 팀 필기의 색을 따로 기억합니다.
  const [colors, setColors] = useState(savedColors)
  const [focusId, setFocusId] = useState<string | null>(null)
  // 쪽마다의 높이(너비를 1로 둔 값). 글자가 쪽 밖으로 나가지 않게 할 때 씁니다.
  const bottoms = useRef(new Map<string, number>())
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
    defaultChart(entry.charts, entry.key)

  // 골라 둔 악보가 하나도 안 남으면 기본대로 보여 줍니다.
  const chosenSheets = (entry: Entry): Sheet[] => pickedSheets(entry.charts, entry.sheets)
  const sheetAt = (entry: Entry, at: number): Sheet | undefined => {
    const picks = chosenSheets(entry)
    if (picks.length > 0) return picks[at]
    const chart = chartOf(entry)
    return chart && { chart, index: at }
  }
  const chartsOf = (entry: Entry): Chart[] => {
    const picks = chosenSheets(entry)
    if (picks.length > 0) return [...new Set(picks.map((s) => s.chart))]
    const chart = chartOf(entry)
    return chart ? [chart] : []
  }

  const countOf = (entry: Entry): number | undefined => {
    const picks = chosenSheets(entry).length
    if (picks > 0) return picks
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
  const near = entries ? [entries[index - 1], entries[index], entries[index + 1]].flatMap((e) => (e ? chartsOf(e) : [])) : []
  const nearIds = near.map((c) => c.id).join()
  // 필기는 콘티에서만 보고 씁니다. 곡 탭에서 연 악보에는 보이지 않습니다.
  const loaded = useNotes(userId, setlistId ? near.map((c) => c.id) : [])
  const notesOf = setlistId ? loaded : null
  useEffect(() => {
    keepPdfs(near.flatMap((c) => (c.kind === 'pdf' ? [c.pages[0]] : [])))
    for (const chart of near) {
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
  const here = entry && sheetAt(entry, page)
  const spotKey = `${entry?.id}:${here?.chart.id}:${here?.index}`
  useEffect(() => {
    setUndo([])
    setTyping(null)
    setWord('')
    setFocusId(null)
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

  const chart = here?.chart
  // 필기는 악보 안의 쪽 번호에 붙습니다.
  const leaf = here?.index ?? 0

  function slideAt(e: Entry, p: number): Slide {
    const place = p < 0 ? (countOf(e) ?? 1) - 1 : p
    const sheet = sheetAt(e, place)
    if (!sheet) {
      return {
        id: `${e.id}:none`,
        node: <p className="sheet-state">아직 올린 악보가 없어요.</p>,
      }
    }
    const { chart: c, index: at } = sheet
    const overlay = (ratio: number) => {
      bottoms.current.set(`${c.id}:${at}`, 1 / ratio)
      const hidden = new Set(stroke?.erased.map((x) => x.id))
      if (stroke?.edit) hidden.add(stroke.edit.note.id)
      const notes = (notesOf?.(c.id, at) ?? []).filter((x) => !hidden.has(x.id))
      const items = notes.map((x) => ({ data: x.data, shared: Boolean(x.shared) }))
      const drawing = stroke?.chartId === c.id && stroke.page === at ? stroke : null
      if (drawing?.shape) items.push({ data: drawing.shape, shared: team })
      const selected = drawing?.edit ? drawing.shape! : notes.find((x) => x.id === focusId)?.data
      return <NotesLayer items={items} ratio={ratio} selected={tool === 'text' ? selected : undefined} />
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

  const newNote = (chartId: string, at: number, data: Shape, shared: boolean): Note => ({
    id: newId(),
    chart_id: chartId,
    team_id: teamId,
    page: at,
    data,
    shared,
  })
  const record = (step: Step) => setUndo((list) => [...list.slice(-49), step])
  const change = (next: Stroke | null) => setStroke((strokeRef.current = next))
  // 지우개와 글자 고르기는 지금 고른 쪽(내 필기 또는 팀 필기)에만 닿습니다.
  const editable = (chartId: string, at: number) => (notesOf?.(chartId, at) ?? []).filter((x) => Boolean(x.shared) === team)
  const chosen = chart && tool === 'text' ? editable(chart.id, leaf).find((x) => x.id === focusId) : undefined

  // 글자는 펜 색을 씁니다.
  const ink: Ink = tool === 'hi' ? 'hi' : 'pen'
  const slot = `${team ? 'team' : 'mine'}-${ink}` as const
  const color = colors[slot] ?? defaultColor(ink, team)

  function pickColor(next: string) {
    const picked = { ...colors, [slot]: next }
    setColors(picked)
    keepColors(picked)
    // 글자를 골라 둔 상태면 그 글자의 색도 바꿉니다.
    if (chosen && chosen.data.t === 'text' && next !== (chosen.data.c ?? defaultColor('pen', team))) replace(chosen, { ...chosen.data, c: next })
  }

  const bottomOf = (chartId: string, at: number) => bottoms.current.get(`${chartId}:${at}`) ?? 1.5

  function add(note: Note) {
    void addNotes(userId, [note])
    record({ added: [note], removed: [] })
  }

  // 옮기거나 크기를 바꾼 글자는 옛것을 지우고 새로 남깁니다.
  function replace(old: Note, data: Shape) {
    const note = newNote(old.chart_id, old.page, data, Boolean(old.shared))
    void swapNotes(userId, [old], [note])
    record({ added: [note], removed: [old] })
    setFocusId(note.id)
  }

  const draw: Draw = {
    finger: tool === 'text',
    start(at, px) {
      if (!chart || !notesOf) return
      const base: Stroke = { chartId: chart.id, page: leaf, last: at, erased: [], shape: null }
      if (tool === 'pen' || tool === 'hi') {
        base.shape = { t: tool, w: tool === 'pen' ? PEN_WIDTH : HI_WIDTH, p: extend([], at), c: color }
      }
      if (tool === 'erase') base.erased = hit(editable(chart.id, leaf), at, at)
      if (tool === 'text' && !typing) {
        // 글자 위를 잡으면 옮기기, 바깥의 손잡이를 잡으면 크기
        const texts = [...editable(chart.id, leaf)].reverse()
        const on = (reach: number) => texts.find((x) => x.data.t === 'text' && inText(x.data, at, reach))
        const handle = chosen?.data.t === 'text' ? handleAt(chosen.data, bottomOf(chart.id, leaf)) : null
        const onHandle = !on(0) && handle && Math.hypot(at.x - handle.x, at.y - handle.y) < Math.max(24 * px, HANDLE)
        const note = onHandle ? chosen : on(0) ?? on(8 * px)
        if (note) {
          base.shape = note.data
          base.edit = { note, mode: onHandle ? 'size' : 'move', from: at, px, changed: false }
          setFocusId(note.id)
        }
      }
      change(base)
    },
    move(at) {
      const s = strokeRef.current
      if (!s || !notesOf) return
      if (s.edit) {
        const { note, mode, from, px } = s.edit
        const start = note.data
        // 누르다가 살짝 흔들린 것은 옮긴 것으로 보지 않습니다.
        if (start.t !== 'text' || (!s.edit.changed && Math.hypot(at.x - from.x, at.y - from.y) < 4 * px)) return
        const bottom = bottomOf(s.chartId, s.page)
        const shape =
          mode === 'move'
            ? moved(start, from, at, bottom)
            : sized(start, Math.max(0, at.x - start.x) / Math.max(HANDLE, from.x - start.x), bottom)
        change({ ...s, last: at, shape, edit: { ...s.edit, changed: true } })
      } else if (s.shape && s.shape.t !== 'text') change({ ...s, last: at, shape: { ...s.shape, p: extend(s.shape.p, at) } })
      else if (tool === 'erase') {
        const more = hit(editable(s.chartId, s.page), s.last, at).filter((x) => !s.erased.some((y) => y.id === x.id))
        change({ ...s, last: at, erased: [...s.erased, ...more] })
      } else change({ ...s, last: at })
    },
    end() {
      const s = strokeRef.current
      if (!s) return
      change(null)
      if (s.edit) {
        if (s.edit.changed && s.shape) replace(s.edit.note, s.shape)
      } else if (s.shape) {
        add(newNote(s.chartId, s.page, s.shape, team))
      } else if (tool === 'erase' && s.erased.length > 0) {
        void removeNotes(userId, s.erased)
        record({ added: [], removed: s.erased })
      } else if (tool === 'text') {
        // 고른 글자가 있으면 빈 곳은 고르기를 풀기만 합니다.
        if (chosen && !typing) setFocusId(null)
        // 입력창이 열린 채 다시 누르면 쓰던 글자는 두고 자리만 옮깁니다.
        else setTyping({ chartId: s.chartId, page: s.page, at: s.last })
      }
    },
    cancel: () => change(null),
  }

  // 쓰던 글자가 있으면 넣고 입력창을 닫습니다. 넣은 글자는 바로 고른 상태가 됩니다.
  function commitText() {
    const text = word.trim()
    if (typing && text) {
      const { x, y } = typing.at
      const shape = fitted({ t: 'text', x, y, s: TEXT_SIZE, v: text, c: color }, bottomOf(typing.chartId, typing.page))
      const note = newNote(typing.chartId, typing.page, shape, team)
      add(note)
      setFocusId(note.id)
    }
    setTyping(null)
    setWord('')
  }

  function placeText(e: FormEvent) {
    e.preventDefault()
    commitText()
  }

  function removeChosen() {
    if (!chosen) return
    void removeNotes(userId, [chosen])
    record({ added: [], removed: [chosen] })
    setFocusId(null)
  }

  function undoLast() {
    const step = undo[undo.length - 1]
    if (!step) return
    setFocusId(null)
    // 되살릴 때는 새 번호를 붙여, 아직 못 보낸 '지우기'에 걸리지 않게 합니다.
    const back = step.removed.map((x) => ({ ...x, id: newId() }))
    void swapNotes(userId, step.added, back)
    // 앞선 기록에 남은 옛 번호도 새 번호로 바꿔야 이어서 되돌릴 수 있습니다.
    const renamed = new Map(step.removed.map((x, i) => [x.id, back[i]]))
    const rename = (x: Note) => renamed.get(x.id) ?? x
    setUndo(undo.slice(0, -1).map((s) => ({ added: s.added.map(rename), removed: s.removed.map(rename) })))
  }

  const turnPage = (step: 1 | -1) => {
    const to = step === 1 ? nextPlace : prevPlace
    if (to) setPlace({ id: to.e.id, page: to.page })
  }

  const memos = [entry.memo, ...entry.form.map((s, i) => (s.memo ? `${i + 1}. ${s.t} ${s.memo}` : ''))].filter(Boolean)

  return (
    <div className="viewer">
      <div className={tool ? 'fold fold-top writing' : bars ? 'fold fold-top' : 'fold fold-top shut'}>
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
                <button type="button" className="icon-btn" aria-label="메트로놈" aria-pressed={metro} onClick={() => setMetro((m) => !m)}>
                  <Icon name="metronome" />
                </button>
                <span className="keybox hi" aria-label={`연주 키 ${entry.key}`}>
                  {entry.key}
                </span>
              </div>
              {metro && <Metronome key={entry.songId} songId={entry.songId} meter={entry.meter} />}
              {entry.form.length > 0 && <FormChips form={entry.form} />}
              {memos.length > 0 && <p className="viewer-memo">{memos.join(' / ')}</p>}
              {entry.charts.length > 1 && chosenSheets(entry).length === 0 && (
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
          {isLeader && (
            <div className="draw-row" role="group" aria-label="누구의 필기">
              {[false, true].map((shared) => (
                <button
                  key={String(shared)}
                  type="button"
                  className={shared ? 'draw-btn layer team' : 'draw-btn layer'}
                  aria-pressed={team === shared}
                  onClick={() => {
                    commitText()
                    setFocusId(null)
                    setTeam(shared)
                  }}
                >
                  <span className="dot" aria-hidden="true" />
                  {shared ? '팀 필기' : '내 필기'}
                </button>
              ))}
            </div>
          )}
          {tool !== 'erase' && (
            <ColorRow ink={ink} color={chosen?.data.t === 'text' ? (chosen.data.c ?? defaultColor('pen', team)) : color} onPick={pickColor} />
          )}
          {chosen?.data.t === 'text' ? (
            <div className="draw-row" role="group" aria-label="고른 글자">
              <button type="button" className="draw-btn" onClick={() => replace(chosen, sized(chosen.data as TextShape, 1 / 1.25, bottomOf(chosen.chart_id, chosen.page)))}>
                작게
              </button>
              <button type="button" className="draw-btn" onClick={() => replace(chosen, sized(chosen.data as TextShape, 1.25, bottomOf(chosen.chart_id, chosen.page)))}>
                크게
              </button>
              <button type="button" className="draw-btn" onClick={removeChosen}>
                지우기
              </button>
              <button type="button" className="draw-btn" disabled={undo.length === 0} onClick={undoLast}>
                <Icon name="undo" size={20} />
                되돌리기
              </button>
            </div>
          ) : (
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
          )}
          <div className="draw-row" role="group" aria-label="필기 도구">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                className="draw-btn tool"
                aria-pressed={tool === t.id}
                onClick={() => {
                  commitText()
                  setFocusId(null)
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
                setFocusId(null)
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

      <div className={bars && !tool ? 'fold fold-foot' : 'fold fold-foot shut'}>
        <div>
            <footer className="viewer-foot">
              <button type="button" className="viewer-song" disabled={!prevPlace} onClick={() => turnPage(-1)}>
                <Icon name="back" size={20} />
                이전 쪽
              </button>
              <p className="viewer-count" role="status">
                <strong>{!chart || count === undefined ? '' : `${page + 1} / ${count}쪽`}</strong>
                {entries.length > 1 && <span>{`${entries.length}곡 중 ${index + 1}번째`}</span>}
              </p>
              <button type="button" className="viewer-song" disabled={!nextPlace} onClick={() => turnPage(1)}>
                다음 쪽
                <Icon name="next" size={20} />
              </button>
            </footer>
        </div>
      </div>
    </div>
  )
}
