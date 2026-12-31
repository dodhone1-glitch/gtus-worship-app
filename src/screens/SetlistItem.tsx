import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { useLive } from '../lib/live'
import { listItems, missingChart, mustChange, type SetlistItem } from '../lib/setlists'
import { sectionName } from '../lib/form'
import { KEYS, type Membership } from '../lib/types'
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
  const [busy, setBusy] = useState(false)
  // 고치기 시작할 때의 값. 그사이 다른 사람이 바꿨으면 덮어쓰지 않습니다.
  const [start, setStart] = useState<{ key: string; memo: string } | null>(null)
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
          .update({ key: key ?? before.key, memo: (memo ?? before.memo).trim() })
          .eq('id', item.id)
          .eq('key', before.key)
          .eq('memo', before.memo)
          .select('id'),
      )
      go(`/setlist/${setlistId}`)
    } catch (err) {
      setSaveError(errorText(err))
      setKey(null)
      setMemo(null)
      setStart(null)
      setBusy(false)
      load()
    }
  }

  function begin() {
    if (item && !start) setStart({ key: item.key, memo: item.memo })
  }

  const form = item ? (item.form ?? item.songs.default_form) : []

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
              {item.songs.tempo !== null && `, 템포 ${item.songs.tempo}`}
            </p>
          </div>

          {isLeader ? (
            <>
              <div className="field">
                <label htmlFor="item-key">이번 연주 키</label>
                <select id="item-key" value={key ?? item.key} onChange={(e) => {
                    begin()
                    setKey(e.target.value)
                  }}>
                  {KEYS.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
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
              <button className="btn" type="submit" disabled={busy || (key === null && memo === null)}>
                키와 메모 저장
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
                        {i + 1}. {sectionName(s.t)}
                      </strong>
                      <span>{s.memo}</span>
                    </li>
                  ),
              )}
            </ul>
          </section>

          <a className="btn ghost" href={`#/songs/${item.song_id}`}>
            악보 보러 가기
          </a>
        </>
      )}
    </form>
  )
}
