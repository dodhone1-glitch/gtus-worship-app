import { useCallback, useEffect, useRef, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { useLive } from '../lib/live'
import { useSaveSetlist } from '../lib/save'
import { currentSetlist, dateLabel, listItems, listSetlists, mustChange, today, type Setlist, type SetlistItem } from '../lib/setlists'
import { canEditSetlist, type Membership } from '../lib/types'
import { FormChips, Icon, Notice } from '../components/ui'

type Loaded = { setlist: Setlist | null; items: SetlistItem[] }

// 이전 화면과 달라진 점을 한 줄로 알려 줍니다.
function describeChange(before: Loaded, after: Loaded): string {
  if (!before.setlist || before.setlist.id !== after.setlist?.id) return ''
  for (const [i, item] of after.items.entries()) {
    const old = before.items.find((x) => x.id === item.id)
    if (old && old.key !== item.key) return `방금 ${i + 1}번 곡 키가 ${old.key}에서 ${item.key}로 바뀌었어요.`
  }
  const shape = (l: Loaded) =>
    JSON.stringify([l.setlist, l.items.map((x) => [x.id, x.memo, x.video, x.form ?? x.songs.default_form, x.songs.title, x.sheets ?? null])])
  return shape(before) === shape(after) ? '' : '방금 콘티가 바뀌었어요.'
}

export default function SetlistScreen({ me, setlistId }: { me: Membership; setlistId?: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [removing, setRemoving] = useState('')
  const [changed, setChanged] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shared, setShared] = useState(false)
  const previous = useRef<Loaded | null>(null)
  const request = useRef(0)
  const canEdit = canEditSetlist(me)

  const load = useCallback(async () => {
    const mine = ++request.current
    try {
      const list = await listSetlists(me.teamId)
      const setlist = (setlistId ? list.find((s) => s.id === setlistId) : currentSetlist(list)) ?? null
      if (setlistId && !setlist) throw new Error('콘티를 찾지 못했어요. 지워졌을 수 있어요.')
      const items = setlist ? await listItems(setlist.id) : []
      if (mine !== request.current) return
      const next = { setlist, items }
      // 인도는 자기가 바꾼 것이라 알림을 띄우지 않습니다.
      if (!canEdit && previous.current) {
        const text = describeChange(previous.current, next)
        if (text) setChanged(text)
      }
      previous.current = next
      setLoaded(next)
      setError('')
    } catch (e) {
      if (mine === request.current) setError(errorText(e))
    }
  }, [me.teamId, setlistId, canEdit])

  useEffect(() => {
    void load()
  }, [load])
  useLive(load)

  // 이번 콘티와 다가오는 콘티의 악보는 인터넷 없이 열 수 있게 미리 저장합니다.
  const keep = loaded?.setlist && (!setlistId || loaded.setlist.service_date >= today())
  const saving = useSaveSetlist(me.teamId, me.userId, keep ? loaded.items : null)

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setActionError('')
    try {
      await work()
    } catch (e) {
      setActionError(errorText(e))
    }
    await load()
    setBusy(false)
  }

  function move(index: number, step: number) {
    if (!loaded?.setlist) return
    const ids = loaded.items.map((x) => x.id)
    ;[ids[index], ids[index + step]] = [ids[index + step], ids[index]]
    const setlist = loaded.setlist.id
    void run(async () => {
      const { error: orderError } = await db().rpc('reorder_setlist', { sid: setlist, ids })
      if (orderError) throw orderError
    })
  }

  async function share() {
    if (!loaded?.setlist) return
    const { setlist, items } = loaded
    const lines = items.map((x, i) => `${i + 1}. ${x.songs.title} (${x.key})`)
    const text = [`${dateLabel(setlist.service_date)} ${setlist.title}`.trim(), ...lines].join('\n')
    const url = `${window.location.origin}${window.location.pathname}#/setlist/${setlist.id}`
    try {
      if (navigator.share) await navigator.share({ text, url })
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`)
        setShared(true)
      }
    } catch (e) {
      // 공유 창을 그냥 닫은 경우는 오류가 아닙니다.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setActionError('콘티를 공유하지 못했어요.')
    }
  }

  const setlist = loaded?.setlist

  return (
    <main className="screen">
      <header className="title-row">
        <div className="stack-xs">
          <h1>{setlist ? dateLabel(setlist.service_date) : '콘티'}</h1>
          {setlist?.title && <p className="muted">{setlist.title}</p>}
        </div>
        <a className="icon-btn card" href="#/setlist/list" aria-label="콘티 전체 보기">
          <Icon name="calendar" />
        </a>
      </header>

      {changed && <Notice kind="info">{changed}</Notice>}
      {error && <Notice>{error}</Notice>}
      {actionError && <Notice>{actionError}</Notice>}
      {!loaded && !error && <p className="muted">콘티를 불러오는 중이에요</p>}

      {loaded && !setlist && (
        <div className="empty">
          <p>아직 만든 콘티가 없어요.</p>
          {canEdit ? (
            <a className="btn" href="#/setlist/new">
              첫 콘티 만들기
            </a>
          ) : (
            <p className="muted">
              파트가 ‘인도’인 팀원이 콘티를 만들면 여기에 보여요. 내 파트는 ‘팀’ 탭에서 고를 수 있어요.
            </p>
          )}
        </div>
      )}

      {setlist && (
        <>
          {setlist.note && <p className="setlist-note">{setlist.note}</p>}
          {loaded.items.length === 0 && <p className="muted">아직 넣은 곡이 없어요.</p>}
          {loaded.items.length > 0 && (
            <a className="btn big" href={`#/view/setlist/${setlist.id}`}>
              <Icon name="note" size={20} />
              악보 보기
            </a>
          )}
          {saving && saving.total > 0 && (
            <p className="hint" role="status">
              {!saving.finished
                ? `악보를 저장하는 중이에요 (${saving.done}/${saving.total})`
                : saving.done === saving.total
                  ? '악보를 저장했어요. 인터넷이 없어도 열 수 있어요.'
                  : '악보를 다 저장하지 못했어요. 앱을 다시 열면 이어서 저장해요.'}
            </p>
          )}
          <ol className="rows">
            {loaded.items.map((item, i) => {
              const form = item.form ?? item.songs.default_form
              return (
                <li key={item.id} className="setitem">
                  <a className="row" href={`#/setlist/${setlist.id}/item/${item.id}`}>
                    <span className="order">{i + 1}</span>
                    <span className="row-main setitem-main">
                      <span className="row-title">{item.songs.title}</span>
                      {form.length > 0 && <FormChips form={form} size="sm" />}
                      {item.memo && <span className="row-sub">{item.memo}</span>}
                    </span>
                    <span className="setitem-side">
                      <span className="setitem-key">{item.key}</span>
                      {item.key !== item.songs.original_key && (
                        <span className="row-side">원키 {item.songs.original_key}</span>
                      )}
                    </span>
                  </a>
                  {editing && (
                    <div className="setitem-tools">
                      <button type="button" className="text-link" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                        위로
                      </button>
                      <button
                        type="button"
                        className="text-link"
                        disabled={busy || i === loaded.items.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        아래로
                      </button>
                      <button
                        type="button"
                        className="text-link danger"
                        disabled={busy}
                        onClick={() =>
                          removing !== item.id ? setRemoving(item.id) :
                          void run(async () =>
                            mustChange(await db().from('setlist_items').delete().eq('id', item.id).select('id')),
                          )
                        }
                      >
                        {removing === item.id ? '정말 빼기' : '콘티에서 빼기'}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>

          {canEdit && (
            <>
              <a className="add-row" href={`#/setlist/${setlist.id}/add`}>
                <Icon name="plus" size={18} />곡 추가
              </a>
              <div className="btn-row">
                {loaded.items.length > 0 && (
                  <button type="button" className="btn ghost" aria-pressed={editing} onClick={() => {
                    setRemoving('')
                    setEditing((v) => !v)
                  }}>
                    {editing ? '순서 편집 끝' : '순서 편집'}
                  </button>
                )}
                <button type="button" className="btn ghost" onClick={() => go(`/setlist/${setlist.id}/edit`)}>
                  날짜와 제목 수정
                </button>
              </div>
            </>
          )}
          <div className="btn-row">
            <button type="button" className="btn ghost" onClick={share}>
              {shared ? '복사했어요' : '콘티 공유'}
            </button>
            {loaded.items.length > 0 && (
              <button type="button" className="btn ghost" onClick={() => go(`/setlist/${setlist.id}/print`)}>
                인쇄·PDF
              </button>
            )}
          </div>
        </>
      )}
    </main>
  )
}
