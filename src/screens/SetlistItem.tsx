import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { useLive } from '../lib/live'
import { listItems, missingChart, pickedOtherKey, type SetlistItem } from '../lib/setlists'
import { canEditSetlist, type Membership, type SheetRef } from '../lib/types'
import SheetPicker from '../components/SheetPicker'
import KeyPicker from '../components/KeyPicker'
import VideoCard from '../components/VideoCard'
import { FormChips, Icon, Notice } from '../components/ui'

type Base = Pick<SetlistItem, 'key' | 'memo' | 'video' | 'sheets'>
const same = (a: SheetRef[] | null, b: SheetRef[] | null) => JSON.stringify(a) === JSON.stringify(b)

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
  // 인도가 고치기 시작한 값. null이면 서버 값을 그대로 보여 줍니다.
  const [key, setKey] = useState<string | null>(null)
  const [memo, setMemo] = useState<string | null>(null)
  const [video, setVideo] = useState<string | null>(null)
  const [sheets, setSheets] = useState<SheetRef[] | null>(null)
  const [busy, setBusy] = useState(false)
  // 칸마다 고치기 시작할 때의 값. 그사이 다른 사람이 바꿨으면 덮어쓰지 않습니다.
  const [start, setStart] = useState<Partial<Base>>({})
  const canEdit = canEditSetlist(me)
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
    const before: Base = { key: item.key, memo: item.memo, video: item.video, sheets: item.sheets, ...start }
    // 바꾼 칸만 저장합니다. 손대지 않은 칸은 다른 사람이 바꿔도 겹치지 않습니다.
    const changed: { key?: string; memo?: string; video?: string; sheets?: SheetRef[] | null } = {}
    if (key !== null && key !== before.key) changed.key = key
    if (memo !== null && memo.trim() !== before.memo) changed.memo = memo.trim()
    if (video !== null && video !== before.video) changed.video = video
    // 모두 해제하면 비워서 기본대로 보여 줍니다.
    if (sheets && !same(sheets.length > 0 ? sheets : null, before.sheets ?? null)) changed.sheets = sheets.length > 0 ? sheets : null
    if (Object.keys(changed).length === 0) {
      go(`/setlist/${setlistId}`)
      return
    }
    try {
      let query = db().from('setlist_items').update(changed).eq('id', item.id)
      if (changed.key !== undefined) query = query.eq('key', before.key)
      if (changed.memo !== undefined) query = query.eq('memo', before.memo)
      if (changed.video !== undefined) query = query.eq('video', before.video)
      if (changed.sheets !== undefined)
        query = before.sheets ? query.eq('sheets', JSON.stringify(before.sheets)) : query.is('sheets', null)
      const { data, error: updateError } = await query.select('id')
      if (updateError) throw updateError
      if (data.length > 0) {
        go(`/setlist/${setlistId}`)
        return
      }
      // 거절됐으면 지금 서버 값을 새로 읽어, 무엇이 겹쳤는지 알려 줍니다.
      // 저장해 둔 옛 값이 아니라 지금 서버 값이 필요해서 직접 읽습니다.
      const { data: row, error: readError } = await db()
        .from('setlist_items')
        .select('key, memo, video, sheets')
        .eq('id', item.id)
        .maybeSingle()
      if (readError) throw readError
      if (!row) throw new Error('setlist changed')
      const latest = row as Base
      const clash = [
        changed.key !== undefined && latest.key !== before.key && `연주 키: ‘${latest.key}’`,
        changed.memo !== undefined && latest.memo !== before.memo && `메모: ‘${latest.memo || '비움'}’`,
        changed.video !== undefined && latest.video !== before.video && '참고 영상',
        changed.sheets !== undefined && !same(latest.sheets ?? null, before.sheets ?? null) && '보여 줄 악보',
      ].filter(Boolean)
      // 고쳤다가 되돌린 칸은 손대지 않은 것으로 돌려, 다음 저장에서 남의 값을 덮지 않게 합니다.
      if (changed.key === undefined) setKey(null)
      if (changed.memo === undefined) setMemo(null)
      if (changed.video === undefined) setVideo(null)
      if (changed.sheets === undefined) setSheets(null)
      setItem({ ...item, ...latest })
      setStart(latest)
      setSaveError(
        clash.length > 0
          ? `그사이 다른 사람이 바꾼 칸이 있어요. ${clash.join(', ')}. 내 내용은 그대로이고, 다시 저장하면 내 내용으로 바뀌어요.`
          : '저장하지 못했어요. 고칠 권한이 있는지 확인해 주세요. 적은 내용은 그대로예요.',
      )
    } catch (err) {
      setSaveError(`${errorText(err)} 적은 내용은 그대로예요.`)
    }
    setBusy(false)
  }

  function begin(field: keyof Base) {
    if (item) setStart((cur) => (field in cur ? cur : { ...cur, [field]: item[field] }))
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
      {!item && !error && <p className="muted">곡을 불러오는 중이에요</p>}
      {item && (
        <>
          <div className="stack-xs">
            <h1>{item.songs.title}</h1>
            <p className="muted">
              원키 {item.songs.original_key}
            </p>
          </div>

          {canEdit ? (
            <>
              <div className="field">
                <label htmlFor="item-key">이번 연주 키</label>
                <KeyPicker
                  id="item-key"
                  label="이번 연주 키"
                  value={key ?? item.key}
                  onChange={(v) => {
                    begin('key')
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
                    begin('memo')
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
                      begin('video')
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
              <SheetPicker
                songId={item.song_id}
                value={sheets ?? item.sheets ?? []}
                onChange={(next) => {
                  begin('sheets')
                  setSheets(next)
                }}
              />
              <button className="btn" type="submit" disabled={busy || (key === null && memo === null && video === null && sheets === null)}>
                키, 메모, 영상, 악보 저장
              </button>
              {saveError && <Notice>{saveError}</Notice>}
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
          {canEdit && pickedOtherKey(key ?? item.key, sheets ?? item.sheets ?? [], item.songs.charts) && (
            <Notice kind="info">고른 악보에 {(key ?? item.key).split('-')[0]}키 악보가 없어요. 보여 줄 악보를 확인해 주세요.</Notice>
          )}

          <section className="stack-sm">
            <div className="title-row center-y">
              <h2>송폼</h2>
              {canEdit && (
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
