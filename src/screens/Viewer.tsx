import { useCallback, useEffect, useRef, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { leave } from '../lib/route'
import { useLive } from '../lib/live'
import { useWakeLock } from '../lib/wake'
import { keepPdfs, pdfDoc } from '../lib/pdf'
import { chartFile } from '../lib/files'
import { listItems } from '../lib/setlists'
import type { Section } from '../lib/form'
import type { Chart } from '../lib/types'
import { FormChips, Icon, Notice } from '../components/ui'
import { chartLabel } from '../components/ChartList'
import SheetPage from '../components/SheetPage'
import SheetStage, { type Slide } from '../components/SheetStage'

// 뷰어에서 넘겨 보는 곡 하나
type Entry = { id: string; songId: string; title: string; key: string; memo: string; form: Section[]; charts: Chart[] }
// page가 -1이면 '마지막 쪽' (PDF는 열어 봐야 쪽 수를 압니다)
type Place = { id: string; page: number }

const CHART_COLS = 'id, song_id, key, kind, pages'
const startKey = (key: string) => key.split('-')[0]

async function loadSetlist(setlistId: string): Promise<Entry[]> {
  const items = await listItems(setlistId)
  if (items.length === 0) return []
  const { data, error } = await db()
    .from('charts')
    .select(CHART_COLS)
    .in('song_id', items.map((x) => x.song_id))
    .order('created_at')
  if (error) throw error
  return items.map((x) => ({
    id: x.id,
    songId: x.song_id,
    title: x.songs.title,
    key: x.key,
    memo: x.memo,
    form: x.form ?? x.songs.default_form,
    charts: (data as Chart[]).filter((c) => c.song_id === x.song_id),
  }))
}

async function loadSong(songId: string): Promise<Entry[]> {
  const sb = db()
  const [song, charts] = await Promise.all([
    sb.from('songs').select('title, original_key, default_form').eq('id', songId).maybeSingle(),
    sb.from('charts').select(CHART_COLS).eq('song_id', songId).order('created_at'),
  ])
  if (song.error) throw song.error
  if (charts.error) throw charts.error
  if (!song.data) throw new Error('곡을 찾지 못했어요. 지워졌을 수 있어요.')
  return [
    {
      id: songId,
      songId,
      title: song.data.title,
      key: song.data.original_key,
      memo: '',
      form: song.data.default_form as Section[],
      charts: charts.data as Chart[],
    },
  ]
}

export default function Viewer({ setlistId, songId, startId }: { setlistId?: string; songId?: string; startId?: string }) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  // 곡마다 손으로 고른 악보
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [bars, setBars] = useState(true)
  useWakeLock()

  const load = useCallback(() => {
    ;(setlistId ? loadSetlist(setlistId) : loadSong(songId!))
      .then((list) => {
        setEntries(list)
        setError('')
      })
      .catch((e) => setError(errorText(e)))
  }, [setlistId, songId])
  useEffect(load, [load])
  useLive(load)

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
    return {
      id: `${e.id}:${c.id}:${at}`,
      node: <SheetPage key={c.id} chart={c} index={at} alt={`${e.title} ${c.key}키 악보 ${at + 1}쪽`} onPages={onPages} />,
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

  const goSong = (step: number) => {
    const e = entries[index + step]
    if (e) setPlace({ id: e.id, page: 0 })
  }

  const memos = [entry.memo, ...entry.form.map((s, i) => (s.memo ? `${i + 1}. ${s.t} ${s.memo}` : ''))].filter(Boolean)

  return (
    <div className="viewer">
      <div className={bars ? 'fold' : 'fold shut'}>
        <div>
            <header className="viewer-top">
              <div className="viewer-head">
                {close}
                <h1 className="viewer-title">{entry.title}</h1>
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

      <SheetStage
        current={slideAt(entry, page)}
        prev={prevPlace && slideAt(prevPlace.e, prevPlace.page)}
        next={nextPlace && slideAt(nextPlace.e, nextPlace.page)}
        onTurn={(step) => {
          const to = step === 1 ? nextPlace : prevPlace
          if (to) setPlace({ id: to.e.id, page: to.page })
        }}
        onTap={() => setBars((v) => !v)}
      />

      <div className={bars ? 'fold' : 'fold shut'}>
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
