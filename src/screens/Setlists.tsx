import { useCallback, useEffect, useState } from 'react'
import { errorText } from '../lib/supabase'
import { useLive } from '../lib/live'
import { dateLabel, listSetlists, today, type Setlist } from '../lib/setlists'
import { canEditSetlist, type Membership } from '../lib/types'
import { Icon, Notice } from '../components/ui'

export default function Setlists({ me }: { me: Membership }) {
  const [list, setList] = useState<Setlist[] | null>(null)
  const [error, setError] = useState('')
  const canEdit = canEditSetlist(me)

  const load = useCallback(() => {
    listSetlists(me.teamId)
      .then((rows) => {
        setList(rows)
        setError('')
      })
      .catch((e) => setError(errorText(e)))
  }, [me.teamId])
  useEffect(load, [load])
  useLive(load)

  const now = today()
  const groups = [
    { label: '다가오는 콘티', items: (list ?? []).filter((s) => s.service_date >= now).reverse() },
    { label: '지난 콘티', items: (list ?? []).filter((s) => s.service_date < now) },
  ].filter((g) => g.items.length > 0)

  return (
    <main className="screen">
      <div className="topbar">
        <a className="icon-btn" href="#/setlist" aria-label="이번 콘티로 돌아가기">
          <Icon name="back" size={24} />
        </a>
        {canEdit && (
          <a className="btn small" href="#/setlist/new">
            <Icon name="plus" size={18} />새 콘티
          </a>
        )}
      </div>
      <h1>콘티 전체</h1>
      {error && <Notice>{error}</Notice>}
      {list === null && !error && <p className="muted">콘티를 불러오는 중이에요</p>}
      {list?.length === 0 && <p className="muted">아직 만든 콘티가 없어요.</p>}
      {groups.map((g) => (
        <section key={g.label} className="stack-sm">
          <h2>{g.label}</h2>
          <ul className="rows">
            {g.items.map((s) => (
              <li key={s.id}>
                <a className="row" href={`#/setlist/${s.id}`}>
                  <span className="row-main">
                    <span className="row-title">{dateLabel(s.service_date)}</span>
                    {s.title && <span className="row-sub">{s.title}</span>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}
