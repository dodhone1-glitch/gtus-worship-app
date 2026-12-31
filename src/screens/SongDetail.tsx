import { useCallback, useEffect, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { loadCharts, takeFlash } from '../lib/charts'
import { addSongs, currentSetlist, dateLabel, listSetlists, today, type Setlist } from '../lib/setlists'
import type { Chart, Membership, Song } from '../lib/types'
import { FormChips, Icon, Notice } from '../components/ui'
import ChartList from '../components/ChartList'
import VideoCard from '../components/VideoCard'

type Loaded = { song: Song; charts: Chart[]; urls: Record<string, string> }

export default function SongDetail({ me, songId }: { me: Membership; songId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [flash] = useState(takeFlash)
  const [confirm, setConfirm] = useState('') // 'song'이면 곡 지우기 확인
  const [viewing, setViewing] = useState<Chart | null>(null)
  const isLeader = me.role === 'leader'
  // 다가오는 콘티가 있으면 여기서 바로 넣습니다.
  const [next, setNext] = useState<Setlist | null>(null)
  const [added, setAdded] = useState(false)

  useEffect(() => {
    if (!isLeader) return
    listSetlists(me.teamId)
      .then((list) => {
        const found = currentSetlist(list)
        setNext(found && found.service_date >= today() ? found : null)
      })
      .catch((e) => setError(errorText(e)))
  }, [isLeader, me.teamId])

  async function addToNext() {
    if (!loaded || !next || added) return
    setAdded(true)
    try {
      await addSongs(next.id, [loaded.song.id])
    } catch (e) {
      setAdded(false)
      setError(errorText(e))
    }
  }

  const load = useCallback(async () => {
    const sb = db()
    const { data, error: songError } = await sb
      .from('songs')
      .select('id, team_id, title, original_key, meter, tags, credit, videos, default_form')
      .eq('id', songId)
      .maybeSingle()
    if (songError) throw songError
    if (!data) throw new Error('곡을 찾지 못했어요. 지워졌을 수 있어요.')
    const { charts, urls } = await loadCharts(songId)
    setLoaded({ song: data as Song, charts, urls })
  }, [songId])

  useEffect(() => {
    load().catch((e) => setError(errorText(e)))
  }, [load])

  async function removeSong() {
    if (!loaded) return
    setError('')
    try {
      const sb = db()
      const paths = loaded.charts.flatMap((c) => c.pages)
      // 곡 기록을 먼저 지웁니다. 콘티에 쓰인 곡이라 거절되면 악보 파일은 그대로 남아야 합니다.
      const { data: gone, error: rowError } = await sb.from('songs').delete().eq('id', songId).select('id')
      if (rowError) throw rowError
      if (!gone || gone.length === 0) throw new Error('row-level security')
      if (paths.length > 0) await sb.storage.from('charts').remove(paths)
      go('/songs')
    } catch (e) {
      setError(errorText(e))
    }
  }

  if (!loaded) {
    return (
      <main className="screen">
        <div className="topbar">
          <a className="icon-btn" href="#/songs" aria-label="곡 목록으로 돌아가기">
            <Icon name="back" size={24} />
          </a>
        </div>
        {error ? <Notice>{error}</Notice> : <p className="muted">곡을 불러오는 중이에요</p>}
      </main>
    )
  }

  const { song, charts, urls } = loaded

  return (
    <main className="screen">
      <div className="topbar">
        <a className="icon-btn" href="#/songs" aria-label="곡 목록으로 돌아가기">
          <Icon name="back" size={24} />
        </a>
        {isLeader &&
          (confirm === 'song' ? (
            <span className="confirm">
              <button type="button" className="text-link" onClick={() => setConfirm('')}>
                취소
              </button>
              <button type="button" className="btn small danger" onClick={removeSong}>
                곡과 악보 모두 지우기
              </button>
            </span>
          ) : (
            <button type="button" className="text-link danger" onClick={() => setConfirm('song')}>
              곡 지우기
            </button>
          ))}
      </div>

      <div className="stack-sm">
        <div className="title-row center-y">
          <h1>{song.title}</h1>
          {isLeader && (
            <a className="text-link" href={`#/songs/${songId}/edit`}>
              곡 정보 수정
            </a>
          )}
        </div>
        {song.tags.length > 0 && <p className="muted">{song.tags.join(', ')}</p>}
      </div>

      {flash && <Notice>{flash}</Notice>}
      {error && <Notice>{error}</Notice>}

      <dl className="grid-2 meta">
        <div>
          <dt>원키</dt>
          <dd>{song.original_key}</dd>
        </div>
        <div>
          <dt>박자</dt>
          <dd>{song.meter}</dd>
        </div>
      </dl>

      <section className="stack-sm">
        <h2>악보</h2>
        {charts.length === 0 && (
          <p className="muted">아직 올린 악보가 없어요.{isLeader && ' 곡 정보 수정에서 올릴 수 있어요.'}</p>
        )}
        <ChartList charts={charts} urls={urls} onView={setViewing} />
      </section>

      <section className="stack-sm">
        <div className="title-row center-y">
          <h2>기본 송폼</h2>
          {isLeader && (
            <a className="text-link" href={`#/songs/${songId}/form`}>
              송폼 편집
            </a>
          )}
        </div>
        {song.default_form.length > 0 ? (
          <FormChips form={song.default_form} />
        ) : (
          <p className="muted">아직 정한 송폼이 없어요.</p>
        )}
        <ul className="memos">
          {song.default_form.map(
            (s, i) =>
              s.memo && (
                <li key={i}>
                  <strong>
                    {i + 1}. {s.t}
                  </strong>
                  <span>{s.memo}</span>
                </li>
              ),
          )}
        </ul>
      </section>

      {song.videos.length > 0 && (
        <section className="stack-sm">
          <h2>참고 영상</h2>
          {song.videos.map((v, i) => (
            <VideoCard key={`${i}-${v.url}`} url={v.url} team={v.team} />
          ))}
        </section>
      )}

      {song.credit && (
        <section className="stack-sm">
          <h2>저작권 표기</h2>
          <p className="muted">{song.credit}</p>
        </section>
      )}

      {isLeader && (
        <div className="bottom-actions">
          {!next ? (
            <a className="btn big" href="#/setlist/new">
              새 콘티 만들기
            </a>
          ) : added ? (
            <a className="btn big ghost" href={`#/setlist/${next.id}`}>
              콘티에 넣었어요, 보러 가기
            </a>
          ) : (
            <button type="button" className="btn big" onClick={addToNext}>
              {dateLabel(next.service_date)} 콘티에 추가
            </button>
          )}
        </div>
      )}

      {viewing && (
        <div className="viewer" role="dialog" aria-modal="true" aria-label={`${song.title} 악보`}>
          <div className="viewer-bar">
            <button type="button" className="icon-btn light" onClick={() => setViewing(null)} aria-label="악보 닫기">
              <Icon name="close" size={24} />
            </button>
            <span className="viewer-title">{song.title}</span>
            <span className="keybox hi">{viewing.key}</span>
          </div>
          <div className="viewer-pages">
            {viewing.pages.map((p, i) => (
              <img key={p} src={urls[p]} alt={`${song.title} 악보 ${i + 1}쪽`} />
            ))}
          </div>
        </div>
      )}
    </main>
  )
}
