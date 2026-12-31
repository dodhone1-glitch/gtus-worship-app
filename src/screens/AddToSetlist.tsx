import { useEffect, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { addSongs } from '../lib/setlists'
import type { Membership } from '../lib/types'
import { Icon, Notice } from '../components/ui'

type Choice = { id: string; title: string; original_key: string; tempo: number | null }

export default function AddToSetlist({ me, setlistId }: { me: Membership; setlistId: string }) {
  const [songs, setSongs] = useState<Choice[] | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    db()
      .from('songs')
      .select('id, title, original_key, tempo')
      .eq('team_id', me.teamId)
      .order('title')
      .then(({ data, error: queryError }) => {
        if (queryError) setError(errorText(queryError))
        else setSongs(data as Choice[])
      })
  }, [me.teamId])

  async function save() {
    if (busy || !songs) return
    setBusy(true)
    setError('')
    try {
      // 누른 순서대로 콘티에 들어갑니다.
      await addSongs(setlistId, picked)
      go(`/setlist/${setlistId}`)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const shown = (songs ?? []).filter((s) => !query.trim() || s.title.includes(query.trim()))

  return (
    <main className="screen">
      <div className="topbar">
        <a className="icon-btn" href={`#/setlist/${setlistId}`} aria-label="콘티로 돌아가기">
          <Icon name="close" size={24} />
        </a>
      </div>
      <h1>콘티에 곡 추가</h1>

      <div className="search">
        <Icon name="search" size={20} />
        <label htmlFor="pick-search" className="sr-only">
          곡 제목 검색
        </label>
        <input id="pick-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목으로 찾기" />
      </div>

      {error && <Notice>{error}</Notice>}
      {songs === null && !error && <p className="muted">곡 목록을 불러오는 중이에요</p>}
      {songs?.length === 0 && (
        <div className="empty">
          <p>먼저 곡을 등록해 주세요.</p>
          <a className="btn" href="#/songs/new">
            곡 등록하기
          </a>
        </div>
      )}

      <ul className="rows">
        {shown.map((s) => {
          const n = picked.indexOf(s.id) + 1
          return (
            <li key={s.id}>
              <button
                type="button"
                className={n ? 'row pick on' : 'row pick'}
                aria-pressed={n > 0}
                onClick={() => setPicked((cur) => (cur.includes(s.id) ? cur.filter((x) => x !== s.id) : [...cur, s.id]))}
              >
                <span className="keybox">{s.original_key}</span>
                <span className="row-main">
                  <span className="row-title">{s.title}</span>
                  {s.tempo !== null && <span className="row-sub">템포 {s.tempo}</span>}
                </span>
                {n > 0 && <span className="badge ink">{n}번째</span>}
              </button>
            </li>
          )
        })}
      </ul>

      <div className="bottom-actions">
        <button type="button" className="btn big" disabled={busy || picked.length === 0} onClick={save}>
          {picked.length > 0 ? `${picked.length}곡 넣기` : '넣을 곡을 골라 주세요'}
        </button>
      </div>
    </main>
  )
}
