import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { useLive } from '../lib/live'
import { listItems, missingChart, mustChange, type SetlistItem } from '../lib/setlists'
import type { Membership } from '../lib/types'
import KeyPicker from '../components/KeyPicker'
import VideoCard from '../components/VideoCard'
import { FormChips, Icon, Notice } from '../components/ui'

export default function SetlistItemScreen({
  me,
  setlistId,
  itemId,
}: {
  me: Membership
  setlistId: string
  itemId: string
}) {
  const [item, setItem] = useState<SetlistItem | null>(null)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  // 인도자가 고치기 시작한 값. null이면 서버 값을 그대로 보여 줍니다.
  const [key, setKey] = useState<string | null>(null)
  const [memo, setMemo] = useState<string | null>(null)
  const [video, setVideo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 고치기 시작할 때의 값. 그사이 다른 사람이 바꿨으면 덮어쓰지 않습니다.
  const [start, setStart] = useState<{ key: string; memo: string; video: string } | null>(null)
  const isLeader = me.role === 'leader'
  const back = `#/setlist/${setlistId}`

  const load = useCallback(() => {
    listItems(setlistId)
      .then((items) => {
        const found = items.find((x) => x.id === itemId)
        setItem(found ?? null)
        setError(found ? '' : '콘티에서 빠진 곡이에요.')
      })
      .catch((e) => setError(errorText(e)))
  }, [setlistId, itemId])
  useEffect(load, [load])
  useLive(load)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!item || busy) return
    setBusy(true)
    setSaveError('')
    const before = start ?? item
    try {
      mustChange(
        await db()
          .from('setlist_items')
          .update({ key: key ?? before.key, memo: (memo ?? before.memo).trim(), video: video ?? before.video })
          .eq('id', item.id)
          .eq('key', before.key)
          .eq('memo', before.memo)
          .eq('video', before.video)
          .select('id'),
      )
      go(`/setlist/${setlistId}`)
    } catch (err) {
      setSaveError(errorText(err))
      setKey(null)
      setMemo(null)
      setVideo(null)
      setStart(null)
      setBusy(false)
      load()
    }
  }

  function begin() {
    if (item && !start) setStart({ key: item.key, memo: item.memo, video: item.video })
  }

  const form = item ? (item.form ?? item.songs.default_form) : []
  const videos = item?.songs.videos ?? []
  // 고른 영상이 곡에서 지워졌으면 보여 주지 않습니다.
  const picked = videos.find((v) => v.url === (video ?? item?.video))

  return (
    <form className="screen" onSubmit={save}>
      <div className="topbar">
        <a className="icon-btn" href={back} aria-label="콘티로 돌아가기">
          <Icon name="back" size={24} />
        </a>
      </div>
      {error && <Notice>{error}</Notice>}
      {saveError && <Notice>{saveError}</Notice>}
      {!item && !error && <p className="muted">곡을 불러오는 중이에요</p>}
      {item && (
        <>
          <div className="stack-xs">
            <h1>{item.songs.title}</h1>
            <p className="muted">
              원키 {item.songs.original_key}
            </p>
          </div>

          {isLeader ? (
            <>
              <div className="field">
                <label htmlFor="item-key">이번 연주 키</label>
                <KeyPicker
                  id="item-key"
                  label="이번 연주 키"
                  value={key ?? item.key}
                  onChange={(v) => {
                    begin()
                    setKey(v)
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="item-memo">이번 콘티 메모</label>
                <input
                  id="item-memo"
                  value={memo ?? item.memo}
                  onChange={(e) => {
                    begin()
                    setMemo(e.target.value)
                  }}
                  placeholder="예: 후렴 두 번 반복"
                  maxLength={300}
                />
              </div>
              <div className="field">
                <label htmlFor="item-video">참고 영상</label>
                {videos.length > 0 ? (
                  <select
                    id="item-video"
                    value={picked?.url ?? ''}
                    onChange={(e) => {
                      begin()
                      setVideo(e.target.value)
                    }}
                  >
                    <option value="">보여 주지 않기</option>
                    {videos.map((v, i) => (
                      <option key={i} value={v.url}>
                        영상 {i + 1}
                        {v.team && `, ${v.team}`}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="hint">
                    <a className="text-link" href={`#/songs/${item.song_id}/edit`}>
                      곡 정보 수정
                    </a>
                    에서 영상을 넣으면 여기서 고를 수 있어요.
                  </p>
                )}
              </div>
              {!picked && (video ?? item.video) && (
                <Notice kind="info">고른 영상이 곡 정보에서 바뀌었어요. 다시 골라 저장해 주세요.</Notice>
              )}
              <button className="btn" type="submit" disabled={busy || (key === null && memo === null && video === null)}>
                키, 메모, 영상 저장
              </button>
            </>
          ) : (
            <>
              <dl className="grid-3 meta">
                <div>
                  <dt>이번 키</dt>
                  <dd>{item.key}</dd>
                </div>
              </dl>
              {item.memo && <p className="setlist-note">{item.memo}</p>}
            </>
          )}

          {missingChart(item) && <Notice kind="info">{item.key}키 악보가 아직 없어요.</Notice>}

          <section className="stack-sm">
            <div className="title-row center-y">
              <h2>송폼</h2>
              {isLeader && (
                <a className="text-link" href={`#/setlist/${setlistId}/item/${item.id}/form`}>
                  송폼 편집
                </a>
              )}
            </div>
            {form.length > 0 ? <FormChips form={form} /> : <p className="muted">아직 정한 송폼이 없어요.</p>}
            <ul className="memos">
              {form.map(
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

          {picked && (
            <section className="stack-sm">
              <h2>참고 영상</h2>
              <VideoCard key={picked.url} url={picked.url} team={picked.team} />
            </section>
          )}

          <a className="btn" href={`#/view/setlist/${setlistId}/${item.id}`}>
            악보 보기
          </a>
          <a className="btn ghost" href={`#/songs/${item.song_id}`}>
            곡 정보 보기
          </a>
        </>
      )}
    </form>
  )
}
