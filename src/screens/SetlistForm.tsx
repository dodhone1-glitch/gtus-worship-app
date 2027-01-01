import { useEffect, useRef, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { dateLabel, listSetlists, mustChange, today, type Setlist } from '../lib/setlists'
import { canEditSetlist, type Membership } from '../lib/types'
import { Icon, Notice } from '../components/ui'

// 다가오는 주일 (오늘이 주일이면 오늘)
function nextSunday(): string {
  const [y, m, d] = today().split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7))
  return date.toISOString().slice(0, 10)
}

type Values = { service_date: string; title: string; note: string }
const FIELDS = ['service_date', 'title', 'note'] as const
const LABELS = { service_date: '날짜', title: '예배 이름', note: '전체 메모' }

export default function SetlistForm({ me, setlistId }: { me: Membership; setlistId?: string }) {
  const [list, setList] = useState<Setlist[] | null>(null)
  const [date, setDate] = useState(nextSunday)
  const [title, setTitle] = useState('주일 예배')
  const [note, setNote] = useState('')
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  // 수정 화면은 기존 값을 읽기 전에 저장하면 기본값으로 덮이므로 막습니다.
  const [ready, setReady] = useState(!setlistId)
  // 화면에 불러온 값. 바꾼 칸만 저장하고, 그 칸을 그사이 다른 사람이 바꿨으면 덮지 않습니다.
  const before = useRef<Values | null>(null)

  useEffect(() => {
    listSetlists(me.teamId)
      .then((rows) => {
        setList(rows)
        const mine = rows.find((s) => s.id === setlistId)
        if (mine) {
          before.current = { service_date: mine.service_date, title: mine.title, note: mine.note }
          setDate(mine.service_date)
          setTitle(mine.title)
          setNote(mine.note)
          setReady(true)
        } else if (setlistId) {
          setError('콘티를 찾지 못했어요. 지워졌을 수 있어요.')
        }
      })
      .catch((e) => setError(errorText(e)))
  }, [me.teamId, setlistId])

  const back = setlistId ? `#/setlist/${setlistId}` : '#/setlist'

  if (!canEditSetlist(me)) {
    return (
      <main className="screen">
        <div className="topbar">
          <a className="icon-btn" href={back} aria-label="콘티로 돌아가기">
            <Icon name="back" size={24} />
          </a>
        </div>
        <Notice kind="info">콘티는 파트가 ‘인도’인 팀원만 만들고 고칠 수 있어요.</Notice>
      </main>
    )
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!date) {
      setError('날짜를 골라 주세요.')
      return
    }
    setBusy(true)
    setError('')
    const values = { service_date: date, title: title.trim(), note: note.trim() }
    try {
      const sb = db()
      let id = setlistId
      if (id) {
        const base = before.current!
        const changed = FIELDS.filter((f) => values[f] !== base[f])
        if (changed.length > 0) {
          let query = sb.from('setlists').update(Object.fromEntries(changed.map((f) => [f, values[f]]))).eq('id', id)
          for (const f of changed) query = query.eq(f, base[f])
          const { data, error: updateError } = await query.select('id')
          if (updateError) throw updateError
          if (data.length === 0) {
            await reconcile(id, base, values)
            return
          }
        }
      } else if (source) {
        const { data, error: copyError } = await sb.rpc('copy_setlist', {
          source,
          new_date: values.service_date,
          new_title: values.title,
          new_note: values.note,
        })
        if (copyError) throw copyError
        id = data as string
      } else {
        const { data, error: insertError } = await sb
          .from('setlists')
          .insert({ ...values, team_id: me.teamId, created_by: me.userId })
          .select('id')
          .single()
        if (insertError) throw insertError
        id = (data as { id: string }).id
      }
      go(`/setlist/${id}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  // 저장이 거절되면 지금 서버 값을 다시 읽습니다. 적던 내용은 남기고, 손대지 않은 칸만 새 값으로 바꿉니다.
  async function reconcile(id: string, base: Values, mine: Values) {
    const { data, error: readError } = await db()
      .from('setlists')
      .select('service_date, title, note')
      .eq('id', id)
      .maybeSingle()
    if (readError) throw readError
    if (!data) throw new Error('setlist changed')
    const now = data as Values
    const clash = FIELDS.filter((f) => mine[f] !== base[f] && now[f] !== base[f] && now[f] !== mine[f])
    // 겹친 칸이 없는데 거절됐다면 권한이 없어진 것입니다.
    if (clash.length === 0 && FIELDS.every((f) => now[f] === base[f])) throw new Error('permission denied')
    const set = { service_date: setDate, title: setTitle, note: setNote }
    for (const f of FIELDS) if (mine[f] === base[f]) set[f](now[f])
    before.current = now
    setError(
      clash.length > 0
        ? `그사이 다른 사람이 바꾼 칸이 있어요. ${clash.map((f) => `${LABELS[f]}: ‘${now[f] || '비움'}’`).join(', ')}. 적은 내용은 그대로이고, 다시 저장하면 내 내용으로 바뀌어요.`
        : '그사이 다른 사람이 다른 칸을 바꿨어요. 다시 저장해 주세요.',
    )
    setBusy(false)
  }

  async function remove() {
    try {
      mustChange(await db().from('setlists').delete().eq('id', setlistId!).select('id'))
      go('/setlist')
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <form className="screen" onSubmit={save}>
      <div className="topbar">
        <a className="icon-btn" href={back} aria-label="콘티로 돌아가기">
          <Icon name="close" size={24} />
        </a>
        {setlistId &&
          (confirm ? (
            <span className="confirm">
              <button type="button" className="text-link" onClick={() => setConfirm(false)}>
                취소
              </button>
              <button type="button" className="btn small danger" onClick={remove}>
                정말 지우기
              </button>
            </span>
          ) : (
            <button type="button" className="text-link danger" onClick={() => setConfirm(true)}>
              콘티 지우기
            </button>
          ))}
      </div>
      <h1>{setlistId ? '콘티 수정' : '새 콘티'}</h1>

      <fieldset className="plain" disabled={!ready}>
      <div className="field">
        <label htmlFor="date">날짜</label>
        <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="setlist-title">예배 이름</label>
        <input id="setlist-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
      </div>
      <div className="field">
        <label htmlFor="note">전체 메모</label>
        <input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="모이는 시간, 흐름" maxLength={300} />
      </div>

      {list?.some((s) => s.service_date === date && s.id !== setlistId) && (
        <p className="hint">이 날짜에는 이미 콘티가 있어요. 예배가 둘이면 그대로 만들어 주세요.</p>
      )}

      {!setlistId && list && list.length > 0 && (
        <div className="field">
          <label htmlFor="source">지난 콘티 복사</label>
          <select id="source" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">빈 콘티로 시작</option>
            {list.map((s) => (
              <option key={s.id} value={s.id}>
                {dateLabel(s.service_date)} {s.title}
              </option>
            ))}
          </select>
          <p className="hint">곡 순서, 연주 키, 메모, 송폼을 그대로 가져와요.</p>
        </div>
      )}

      </fieldset>

      {error && <Notice>{error}</Notice>}
      <button className="btn big" type="submit" disabled={busy || !ready}>
        {busy ? '저장하는 중이에요' : setlistId ? '콘티 저장' : '콘티 만들기'}
      </button>
    </form>
  )
}
