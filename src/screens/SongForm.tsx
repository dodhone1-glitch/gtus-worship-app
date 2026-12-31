import { useCallback, useEffect, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { SECTIONS, sectionName, type Section } from '../lib/form'
import { canEditSetlist, type Membership } from '../lib/types'
import { formKind, Icon, Notice } from '../components/ui'

type Scope = 'base' | 'set'
type Source = {
  title: string
  key: string
  base: Section[]
  // 이 콘티만의 송폼. null이면 기본 송폼을 따릅니다.
  own: Section[] | null
}
type Draft = (Section & { id: number })[]

let nextId = 1
const toDraft = (form: Section[]): Draft => form.map((s) => ({ ...s, id: nextId++ }))
const toForm = (draft: Draft): Section[] => draft.map(({ t, memo }) => ({ t, memo: memo.trim() }))

// 보관해 둔 송폼. 그사이 서버 값이 바뀌었으면 버립니다.
function readKept(key: string, server: Section[]): Section[] | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { server: string; form: Section[] } | null
    return kept && kept.server === JSON.stringify(server) ? kept.form : null
  } catch {
    return null
  }
}

// 기본 송폼(곡 화면에서 열기)과 콘티 하나에서만 쓰는 송폼(콘티 화면에서 열기)을 고칩니다.
export default function SongForm({
  me,
  songId,
  setlistId,
  itemId,
}: {
  me: Membership
  songId?: string
  setlistId?: string
  itemId?: string
}) {
  const [source, setSource] = useState<Source | null>(null)
  const [scope, setScope] = useState<Scope>(itemId ? 'set' : 'base')
  const [draft, setDraft] = useState<Draft>([])
  const [songKeyId, setSongKeyId] = useState(songId ?? '')
  const [sel, setSel] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const back = itemId ? `/setlist/${setlistId}/item/${itemId}` : `/songs/${songId}`

  // 고치던 송폼은 이 창에 보관합니다. 휴대폰의 뒤로 가기는 막을 수 없기 때문입니다.
  const storeKey = useCallback((s: Scope) => `form:${s}:${itemId ?? songId}`, [itemId, songId])

  const load = useCallback(
    async (next: Scope) => {
      const sb = db()
      let id = songId ?? ''
      let own: Section[] | null = null
      let key = ''
      if (itemId) {
        const { data, error: itemError } = await sb
          .from('setlist_items')
          .select('song_id, key, form')
          .eq('id', itemId)
          .maybeSingle()
        if (itemError) throw itemError
        if (!data) throw new Error('콘티에서 빠진 곡이에요.')
        id = data.song_id
        own = data.form as Section[] | null
        key = data.key
      }
      const { data: song, error: songError } = await sb
        .from('songs')
        .select('title, original_key, default_form')
        .eq('id', id)
        .maybeSingle()
      if (songError) throw songError
      if (!song) throw new Error('곡을 찾지 못했어요. 지워졌을 수 있어요.')
      const loaded = { title: song.title, key: key || song.original_key, base: song.default_form as Section[], own }
      setSongKeyId(id)
      setSource(loaded)
      const server = next === 'set' ? (loaded.own ?? loaded.base) : loaded.base
      const kept = readKept(storeKey(next), server)
      setDraft(toDraft(kept ?? server))
      setSel(null)
      setDirty(kept !== null)
    },
    [songId, itemId, storeKey],
  )

  useEffect(() => {
    load(itemId ? 'set' : 'base').catch((e) => setError(errorText(e)))
  }, [load, itemId])

  useEffect(() => {
    if (!source || !dirty) return
    const server = scope === 'set' ? (source.own ?? source.base) : source.base
    sessionStorage.setItem(storeKey(scope), JSON.stringify({ server: JSON.stringify(server), form: toForm(draft) }))
  }, [draft, dirty, scope, source, storeKey])

  function discard() {
    sessionStorage.removeItem(storeKey(scope))
    go(back)
  }

  // 저장하지 않은 채 창을 닫거나 새로 고치면 물어봅니다.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function change(next: Draft) {
    setDraft(next)
    setDirty(true)
    setLeaving(false)
  }

  function switchScope(next: Scope) {
    if (next === scope || !source) return
    if (dirty) {
      setError('먼저 송폼을 저장하거나, 뒤로 가서 고친 내용을 버려 주세요.')
      return
    }
    setScope(next)
    setDraft(toDraft(next === 'set' ? (source.own ?? source.base) : source.base))
    setSel(null)
  }

  // 화면을 연 뒤에 다른 곳에서 바꾼 송폼은 덮어쓰지 않습니다.
  async function write(value: Section[] | null) {
    if (!source || busy) return
    setBusy(true)
    setError('')
    try {
      const sb = db()
      if (scope === 'base') {
        const { error: saveError } = await sb.rpc('save_default_form', {
          song: songKeyId,
          expected: source.base,
          value,
          item: itemId ?? null,
        })
        if (saveError) throw saveError
      } else {
        const { error: saveError } = await sb.rpc('save_item_form', { item: itemId!, expected: source.own, value })
        if (saveError) throw saveError
      }
      sessionStorage.removeItem(storeKey(scope))
      setDirty(false)
      go(back)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const index = draft.findIndex((s) => s.id === sel)
  const current = index >= 0 ? draft[index] : null

  function move(step: number) {
    const next = draft.slice()
    ;[next[index], next[index + step]] = [next[index + step], next[index]]
    change(next)
  }

  // 기본 송폼은 누구나, 콘티의 송폼은 '인도'만 고칩니다.
  if (itemId && !canEditSetlist(me)) {
    return (
      <main className="screen">
        <Notice kind="info">콘티의 송폼은 파트가 ‘인도’인 팀원만 고칠 수 있어요.</Notice>
        <a className="btn ghost" href={`#${back}`}>
          돌아가기
        </a>
      </main>
    )
  }

  return (
    <main className="screen">
      <div className="topbar">
        <button
          type="button"
          className="icon-btn"
          aria-label="돌아가기"
          onClick={() => (dirty && !leaving ? setLeaving(true) : go(back))}
        >
          <Icon name="back" size={24} />
        </button>
        {leaving ? (
          <button type="button" className="text-link danger" onClick={discard}>
            저장하지 않고 나가기
          </button>
        ) : (
          <button type="button" className="btn small" disabled={!source || busy || !dirty} onClick={() => write(toForm(draft))}>
            {busy ? '저장하는 중이에요' : '송폼 저장'}
          </button>
        )}
      </div>

      {error && <Notice>{error}</Notice>}
      {!source && !error && <p className="muted">송폼을 불러오는 중이에요</p>}

      {source && (
        <>
          <div className="stack-xs">
            <h1>송폼 편집</h1>
            <p className="muted">
              {source.title}, {source.key}키
            </p>
          </div>

          {itemId && (
            <div className="segment" role="group" aria-label="적용 범위">
              <button type="button" aria-pressed={scope === 'set'} onClick={() => switchScope('set')}>
                이 콘티만
              </button>
              <button type="button" aria-pressed={scope === 'base'} onClick={() => switchScope('base')}>
                기본 송폼
              </button>
            </div>
          )}

          {itemId && scope === 'base' && source.own !== null && (
            <p className="hint">기본 송폼을 저장하면 이 콘티도 기본 송폼을 따라요.</p>
          )}

          <section className="card-box" aria-label="곡 진행 순서">
            {draft.length === 0 && <p className="muted">아래에서 구간을 눌러 순서대로 추가하세요.</p>}
            <div className="formchips">
              {draft.map((s, i) => (
                <span key={s.id} className="numbered">
                <button
                  type="button"
                  className={`formchip ${formKind(s.t)}${s.id === sel ? ' selected' : ''}${s.memo ? ' noted' : ''}`}
                  aria-pressed={s.id === sel}
                  aria-label={s.memo ? `${sectionName(s.t)}, 메모 있음` : sectionName(s.t)}
                  onClick={() => setSel(s.id === sel ? null : s.id)}
                >
                  {s.t}
                </button>
                <span className="chipnum" aria-hidden="true">{i + 1}</span>
                </span>
              ))}
            </div>
            {current && (
              <div className="section-tools">
                <p className="label">
                  {index + 1}. {current.t}
                </p>
                <div className="grid-3">
                  <button type="button" className="btn small quiet" disabled={index === 0} onClick={() => move(-1)}>
                    앞으로
                  </button>
                  <button type="button" className="btn small quiet" disabled={index === draft.length - 1} onClick={() => move(1)}>
                    뒤로
                  </button>
                  <button
                    type="button"
                    className="btn small quiet remove"
                    onClick={() => {
                      change(draft.filter((s) => s.id !== current.id))
                      setSel(null)
                    }}
                  >
                    빼기
                  </button>
                </div>
                <div className="field">
                  <label htmlFor="section-memo">이 구간 메모</label>
                  <input
                    id="section-memo"
                    value={current.memo}
                    onChange={(e) => change(draft.map((s) => (s.id === current.id ? { ...s, memo: e.target.value } : s)))}
                    placeholder="예: 드럼 빠짐, 건반만"
                    maxLength={100}
                  />
                </div>
              </div>
            )}
          </section>

          <section className="stack-sm">
            <h2>구간 추가</h2>
            <div className="palette">
              {SECTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`formchip ${formKind(t)}`}
                  aria-label={`${sectionName(t)} 추가`}
                  disabled={draft.length >= 40}
                  onClick={() => {
                    const id = nextId++
                    change([...draft, { id, t, memo: '' }])
                    setSel(id)
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            <p className="hint">I 전주, V 절, PC 프리코러스, C 후렴, PoC 포스트코러스, B 브릿지, O 후주</p>
          </section>

          {scope === 'set' && source.own !== null && !dirty && (
            <button type="button" className="btn ghost" disabled={busy} onClick={() => write(null)}>
              기본 송폼으로 되돌리기
            </button>
          )}
        </>
      )}
    </main>
  )
}
