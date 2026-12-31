import { useEffect, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { PARTS } from '../lib/types'
import { FormChips, Notice, PillGroup, toggleIn } from '../components/ui'

// 초대 링크(#/join/코드)로 들어오면 참여 화면, 아니면 새 팀 만들기 화면입니다.
export default function Join({ code, onDone }: { code?: string; onDone: () => Promise<void> }) {
  const [invitedTeam, setInvitedTeam] = useState<string | null>(null)
  const [badCode, setBadCode] = useState(false)
  const [teamName, setTeamName] = useState('')
  const [name, setName] = useState('')
  const [parts, setParts] = useState<string[]>([])
  const [codeInput, setCodeInput] = useState('')
  const [showCode, setShowCode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setInvitedTeam(null)
    setBadCode(false)
    if (!code) return
    let cancelled = false
    db()
      .rpc('team_name_for_invite', { code })
      .then(({ data, error: rpcError }) => {
        if (cancelled) return
        if (rpcError || !data) setBadCode(true)
        else setInvitedTeam(String(data))
      })
    return () => {
      cancelled = true
    }
  }, [code])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!name.trim()) {
      setError('이름을 적어 주세요.')
      return
    }
    if (!code && !teamName.trim()) {
      setError('팀 이름을 적어 주세요.')
      return
    }
    setBusy(true)
    try {
      const sb = db()
      const { data: sessionData } = await sb.auth.getSession()
      if (!sessionData.session) {
        const { error: signInError } = await sb.auth.signInAnonymously()
        if (signInError) throw signInError
      }
      const { error: rpcError } = code
        ? await sb.rpc('join_team', { code, my_name: name, my_parts: parts })
        : await sb.rpc('create_team', { team_name: teamName, my_name: name, my_parts: parts })
      if (rpcError) throw rpcError
      await onDone()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  const joining = Boolean(code)
  const heading = joining
    ? invitedTeam
      ? `${invitedTeam}에 초대받았어요`
      : badCode
        ? '초대 링크를 확인해 주세요'
        : '초대받은 팀을 찾는 중이에요'
    : '우리 팀을 만들어요'

  return (
    <form className="screen join" onSubmit={submit}>
      <div aria-hidden="true">
        <FormChips form={['I', 'V1', 'C', 'B', 'O'].map((t) => ({ t, memo: '' }))} />
      </div>

      <div className="stack-sm">
        <h1>{heading}</h1>
        <p className="muted">
          {joining
            ? badCode
              ? '링크가 잘렸거나 바뀌었을 수 있어요. 인도자에게 초대 링크를 다시 받아 주세요.'
              : '이름과 파트만 정하면 우리 팀 곡과 악보를 바로 볼 수 있어요.'
            : '팀을 만들면 인도자가 돼요. 만든 뒤에 초대 링크로 팀원을 부를 수 있어요.'}
        </p>
      </div>

      {!joining && (
        <div className="field">
          <label htmlFor="team-name">팀 이름</label>
          <input
            id="team-name"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="예: 우리교회 찬양팀"
            maxLength={60}
          />
        </div>
      )}

      <div className="field">
        <label htmlFor="my-name">이름</label>
        <input
          id="my-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="팀에서 부르는 이름"
          autoComplete="name"
          maxLength={30}
        />
      </div>

      <div className="field">
        <div className="label-row">
          <span id="parts-label" className="label">
            파트
          </span>
          <span className="hint">여러 개 고를 수 있어요</span>
        </div>
        <PillGroup
          options={PARTS}
          selected={parts}
          onToggle={(p) => setParts((cur) => toggleIn(cur, p))}
          labelId="parts-label"
        />
      </div>

      {error && <Notice>{error}</Notice>}

      <div className="bottom-actions">
        <button className="btn big" type="submit" disabled={busy || (joining && badCode)}>
          {busy ? '잠시만요' : joining ? '팀에 참여하기' : '팀 만들기'}
        </button>

        {joining ? (
          <a className="text-link" href="#/">
            초대 없이 새 팀 만들기
          </a>
        ) : showCode ? (
          <div className="code-row">
            <label htmlFor="invite-code" className="sr-only">
              초대 코드
            </label>
            <input
              id="invite-code"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.trim())}
              placeholder="초대 코드"
            />
            <button
              type="button"
              className="btn ghost"
              disabled={!codeInput}
              onClick={() => go(`/join/${codeInput}`)}
            >
              확인
            </button>
          </div>
        ) : (
          <button type="button" className="text-link" onClick={() => setShowCode(true)}>
            초대 코드가 있어요
          </button>
        )}
      </div>
    </form>
  )
}
