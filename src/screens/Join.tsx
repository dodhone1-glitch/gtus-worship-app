import { useEffect, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { inKakao, inviteCodeFrom, isHomeApp, isIOS } from '../lib/env'
import { IosHomeGuide, KakaoGuide } from '../components/InstallGuide'
import { PARTS } from '../lib/types'
import { KakaoSignIn, NoKakaoMember, useKakaoSession } from '../components/KakaoSignIn'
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
  // 안내를 보고도 여기에서 참여하겠다고 한 경우
  const [stay, setStay] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const kakaoSession = useKakaoSession()
  const [newHere, setNewHere] = useState(false)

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

  function openCode() {
    const next = inviteCodeFrom(codeInput)
    if (next) go(`/join/${next}`)
  }

  const joining = Boolean(code)
  const heading = joining
    ? invitedTeam
      ? `${invitedTeam}에 초대받았어요`
      : badCode
        ? '초대 링크를 확인해 주세요'
        : '초대받은 팀을 찾는 중이에요'
    : '우리 팀을 만들어요'

  // 코드를 넣는 칸. 여기에서 엔터를 누르면 팀 만들기가 아니라 코드 확인이 되게 합니다.
  const codeField = (
    <input
      id="invite-code"
      value={codeInput}
      onChange={(e) => setCodeInput(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        openCode()
      }}
      placeholder="초대 코드"
      autoCapitalize="none"
      autoCorrect="off"
    />
  )

  // 참여 화면들의 맨 위 송폼 칸
  const mark = (
    <div aria-hidden="true">
      <FormChips form={['I', 'V1', 'C', 'B', 'O'].map((t) => ({ t, memo: '' }))} />
    </div>
  )

  if (kakaoSession && !newHere) return <NoKakaoMember onNew={() => setNewHere(true)} />

  // 참여하기 전에 알맞은 곳으로 안내합니다.
  const guide = stay || badCode ? null : inKakao() ? 'kakao' : joining && isIOS() && !isHomeApp() ? 'ios' : null

  if (guide) {
    return (
      <main className="screen join">
        {mark}
        <div className="stack-sm">
          <h1>{joining ? heading : '브라우저에서 시작해 주세요'}</h1>
        </div>
        {guide === 'kakao' ? <KakaoGuide /> : <IosHomeGuide code={code!} />}
        <div className="bottom-actions">
          <button type="button" className="text-link" onClick={() => setStay(true)}>
            {guide === 'kakao' ? '카카오톡 안에서 계속하기' : '추가하지 않고 여기에서 참여하기'}
          </button>
        </div>
      </main>
    )
  }

  // 홈 화면 앱을 처음 연 팀원은 팀을 만드는 것이 아니라 초대 코드를 넣어야 합니다.
  if (!joining && isHomeApp() && !showCreate) {
    return (
      <main className="screen join">
        {mark}
        <div className="stack-sm">
          <h1>초대 코드를 넣어 주세요</h1>
          <p className="muted">받은 초대 링크를 통째로 붙여 넣어도 돼요.</p>
        </div>
        <div className="field">
          <label htmlFor="invite-code">초대 코드</label>
          {codeField}
        </div>
        <div className="bottom-actions">
          <button type="button" className="btn big" disabled={!codeInput.trim()} onClick={openCode}>
            팀 찾기
          </button>
          {!kakaoSession && <KakaoSignIn />}
          <button type="button" className="text-link" onClick={() => setShowCreate(true)}>
            새 팀 만들기
          </button>
        </div>
      </main>
    )
  }

  return (
    <form className="screen join" onSubmit={submit}>
      {mark}

      <div className="stack-sm">
        <h1>{heading}</h1>
        <p className="muted">
          {joining
            ? badCode
              ? '링크가 잘렸거나 바뀌었을 수 있어요. 리더에게 초대 링크를 다시 받아 주세요.'
              : '이름과 파트만 정하면 우리 팀 곡과 악보를 바로 볼 수 있어요.'
            : '이미 팀이 있다면 리더에게 초대 링크를 받아 주세요. 팀을 새로 만들면 리더가 돼요.'}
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
        {!kakaoSession && <KakaoSignIn invite={code} />}

        {joining ? (
          <a className="text-link" href="#/">
            초대 없이 새 팀 만들기
          </a>
        ) : showCode ? (
          <div className="code-row">
            <label htmlFor="invite-code" className="sr-only">
              초대 코드
            </label>
            {codeField}
            <button
              type="button"
              className="btn ghost"
              disabled={!codeInput.trim()}
              onClick={openCode}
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
