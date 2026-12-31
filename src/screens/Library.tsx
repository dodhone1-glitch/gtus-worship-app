import { useEffect, useMemo, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import type { Membership, Song } from '../lib/types'
import { Icon, Notice } from '../components/ui'

export default function Library({ me }: { me: Membership }) {
  const [songs, setSongs] = useState<Song[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('전체')
  const isLeader = me.role === 'leader'

  useEffect(() => {
    let cancelled = false
    db()
      .from('songs')
      .select('id, team_id, title, original_key, tempo, meter, tags, credit, video_url, video_team, default_form, charts(id, key, kind, pages)')
      .eq('team_id', me.teamId)
      .order('title')
      .then(({ data, error: queryError }) => {
        if (cancelled) return
        if (queryError) setError(errorText(queryError))
        else setSongs(data as unknown as Song[])
      })
    return () => {
      cancelled = true
    }
  }, [me.teamId])

  const tags = useMemo(() => {
    const set = new Set<string>()
    songs?.forEach((s) => s.tags.forEach((t) => set.add(t)))
    return ['전체', ...Array.from(set).sort()]
  }, [songs])

  const shown = (songs ?? []).filter(
    (s) => (tag === '전체' || s.tags.includes(tag)) && (!query.trim() || s.title.includes(query.trim())),
  )

  return (
    <main className="screen">
      <header className="title-row">
        <h1>우리 팀 곡</h1>
        {isLeader && (
          <a className="btn small" href="#/songs/new">
            <Icon name="plus" size={18} />곡 등록
          </a>
        )}
      </header>

      <div className="search">
        <Icon name="search" size={20} />
        <label htmlFor="song-search" className="sr-only">
          곡 제목 검색
        </label>
        <input
          id="song-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="제목으로 찾기"
        />
      </div>

      {tags.length > 1 && (
        <div className="pills scroll" role="group" aria-label="태그로 거르기">
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              className={t === tag ? 'pill on' : 'pill'}
              aria-pressed={t === tag}
              onClick={() => setTag(t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {error && <Notice>{error}</Notice>}

      {songs === null && !error && <p className="muted">곡 목록을 불러오는 중이에요</p>}

      {songs !== null && songs.length === 0 && (
        <div className="empty">
          <p>아직 등록된 곡이 없어요.</p>
          {isLeader ? (
            <a className="btn" href="#/songs/new">
              첫 곡 등록하기
            </a>
          ) : (
            <p className="muted">인도자가 곡을 등록하면 여기에 보여요.</p>
          )}
        </div>
      )}

      {songs !== null && songs.length > 0 && shown.length === 0 && (
        <p className="muted">조건에 맞는 곡이 없어요.</p>
      )}

      <ul className="rows">
        {shown.map((s) => {
          const keys = Array.from(new Set((s.charts ?? []).map((c) => c.key)))
          return (
            <li key={s.id}>
              <a className="row" href={`#/songs/${s.id}`}>
                <span className="keybox">{s.original_key}</span>
                <span className="row-main">
                  <span className="row-title">{s.title}</span>
                  <span className="row-sub">
                    {keys.length > 0 ? `악보 ${s.charts?.length}개 (${keys.join(', ')})` : '악보 없음'}
                  </span>
                </span>
                {s.tempo !== null && <span className="row-side">템포 {s.tempo}</span>}
              </a>
            </li>
          )
        })}
      </ul>
    </main>
  )
}
