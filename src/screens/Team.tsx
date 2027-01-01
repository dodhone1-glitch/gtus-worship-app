import { useEffect, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { PARTS, type Membership, type Role } from '../lib/types'
import { Icon, Notice, PillGroup, toggleIn } from '../components/ui'
import { HomeAppCard } from '../components/InstallGuide'
import KakaoCard from '../components/KakaoCard'
import MemberEditor from '../components/MemberEditor'

type Member = { user_id: string; name: string; parts: string[]; role: Role }

export default function Team({ me, onChanged }: { me: Membership; onChanged: () => Promise<void> }) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(me.myName)
  const [parts, setParts] = useState<string[]>(me.parts)
  const [saving, setSaving] = useState(false)
  // 리더가 펼쳐 고치는 팀원
  const [openId, setOpenId] = useState('')
  const [renew, setRenew] = useState<'' | 'confirm' | 'busy' | 'done'>('')

  // 새로 만든 직후에는 저장해 둔 '내 정보'가 옛 코드일 수 있어, 서버가 돌려준 코드를 씁니다.
  const [newCode, setNewCode] = useState('')
  const inviteCode = newCode || me.inviteCode
  const inviteUrl = `${window.location.origin}${window.location.pathname}#/join/${inviteCode}`

  async function loadMembers() {
    const { data, error: queryError } = await db()
      .from('team_members')
      .select('user_id, name, parts, role')
      .eq('team_id', me.teamId)
      .order('joined_at')
    if (queryError) throw queryError
    setMembers(data as Member[])
  }

  useEffect(() => {
    loadMembers().catch((e) => setError(errorText(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.teamId])

  async function share() {
    const text = `${me.teamName}에 초대합니다. 링크를 눌러 이름과 파트만 정하면 들어올 수 있어요.`
    if (navigator.share) {
      // 휴대폰에서는 공유 창이 떠서 카카오톡을 고를 수 있습니다.
      await navigator.share({ title: me.teamName, text, url: inviteUrl }).catch(() => undefined)
    } else {
      await copy()
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
    } catch {
      setError('링크를 복사하지 못했어요. 아래 주소를 길게 눌러 복사해 주세요.')
    }
  }

  // 내보낸 사람이나 팀 밖으로 전해진 링크가 더는 통하지 않게 합니다.
  async function renewLink() {
    setRenew('busy')
    setError('')
    try {
      const { data, error: rpcError } = await db().rpc('reset_invite_code', { t: me.teamId })
      if (rpcError) throw rpcError
      setNewCode(data as string)
      setCopied(false)
      setRenew('done')
      void onChanged().catch(() => undefined)
    } catch (err) {
      setError(errorText(err))
      setRenew('')
    }
  }

  async function saveMe(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setError('이름을 적어 주세요.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { error: updateError } = await db()
        .from('team_members')
        .update({ name: name.trim(), parts })
        .eq('team_id', me.teamId)
        .eq('user_id', me.userId)
      if (updateError) throw updateError
      await onChanged()
      await loadMembers()
      setEditing(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="screen">
      <header className="title-row">
        <div className="stack-xs">
          <h1>{me.teamName}</h1>
          {members && <p className="muted">팀원 {members.length}명</p>}
        </div>
        <button
          type="button"
          className="icon-btn card"
          aria-label="내 이름과 파트 수정"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
        >
          <Icon name="pencil" />
        </button>
      </header>

      {error && <Notice>{error}</Notice>}

      {editing && (
        <form className="card-box" onSubmit={saveMe}>
          <h2>내 정보</h2>
          <div className="field">
            <label htmlFor="edit-name">이름</label>
            <input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} />
          </div>
          <div className="field">
            <span id="edit-parts" className="label">
              파트
            </span>
            <PillGroup
              options={PARTS}
              selected={parts}
              onToggle={(p) => setParts((cur) => toggleIn(cur, p))}
              labelId="edit-parts"
            />
          </div>
          <button className="btn" type="submit" disabled={saving}>
            {saving ? '저장하는 중이에요' : '내 정보 저장'}
          </button>
        </form>
      )}

      <section className="card-box">
        <h2>팀원 초대</h2>
        <p className="muted">링크를 받은 사람은 이름과 파트만 정하면 바로 들어올 수 있어요.</p>
        <div className="btn-row">
          <button type="button" className="btn grow" onClick={share}>
            초대 링크 보내기
          </button>
          <button type="button" className="btn ghost" onClick={copy}>
            {copied ? '복사했어요' : '링크 복사'}
          </button>
        </div>
        <p className="invite-url">{inviteUrl}</p>
        {me.role === 'leader' &&
          (renew === 'confirm' || renew === 'busy' ? (
            <>
              <p className="hint">지금 링크와 코드는 못 쓰게 돼요. 이미 들어온 팀원은 그대로예요.</p>
              <div className="btn-row">
                <button type="button" className="btn ghost" disabled={renew === 'busy'} onClick={() => setRenew('')}>
                  취소
                </button>
                <button type="button" className="btn grow" disabled={renew === 'busy'} onClick={renewLink}>
                  새로 만들기
                </button>
              </div>
            </>
          ) : renew === 'done' ? (
            <p className="hint" role="status">새 링크를 만들었어요. 팀원을 부를 때는 이 링크를 보내 주세요.</p>
          ) : (
            <button type="button" className="text-link" onClick={() => setRenew('confirm')}>
              초대 링크 새로 만들기
            </button>
          ))}
      </section>

      <section className="stack-sm">
        <h2>팀원</h2>
        {members === null && !error && <p className="muted">팀원을 불러오는 중이에요</p>}
        <ul className="members">
          {members?.map((m) => (
            <li key={m.user_id}>
              <div className="member-line">
                <span className="avatar" aria-hidden="true">
                  {m.name.charAt(0)}
                </span>
                <span className="row-main">
                  <span className="row-title">{m.name}</span>
                  <span className="row-sub">{m.parts.length > 0 ? m.parts.join(', ') : '파트 미정'}</span>
                </span>
                {m.role === 'leader' && <span className="badge ink">리더</span>}
                {m.user_id === me.userId && <span className="badge hi">나</span>}
                {me.role === 'leader' && m.user_id !== me.userId && (
                  <button
                    type="button"
                    className="text-link"
                    aria-expanded={openId === m.user_id}
                    aria-label={`${m.name} 정보 수정`}
                    onClick={() => setOpenId((cur) => (cur === m.user_id ? '' : m.user_id))}
                  >
                    {openId === m.user_id ? '닫기' : '수정'}
                  </button>
                )}
              </div>
              {openId === m.user_id && (
                <MemberEditor
                  teamId={me.teamId}
                  member={m}
                  onDone={async () => {
                    await loadMembers()
                    setOpenId('')
                  }}
                  onHandedOver={async () => {
                    await onChanged()
                    await loadMembers()
                    setOpenId('')
                  }}
                />
              )}
            </li>
          ))}
        </ul>
        <p className="hint">곡과 악보는 누구나, 콘티는 파트가 ‘인도’인 팀원이 고칠 수 있어요.</p>
      </section>

      <KakaoCard />

      <HomeAppCard role={me.role} code={inviteCode} />
    </main>
  )
}
