import { useEffect, useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { kakaoMessage, kakaoResult, releaseEmptyAccount, signInKakao, useKakaoEnabled } from '../lib/kakao'
import { inKakao } from '../lib/env'
import { Notice } from './ui'

// 첫 화면: 카카오를 연결해 둔 팀원이 돌아오는 버튼
export function KakaoSignIn({ invite }: { invite?: string }) {
  const enabled = useKakaoEnabled()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const result = kakaoResult()

  useEffect(() => {
    // 카카오 화면에서 '뒤로'로 돌아오면 버튼을 다시 누를 수 있게 합니다.
    const back = () => setBusy(false)
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [])

  if (!enabled) return null
  const notice = result && result.status !== 'ok' && <Notice>{kakaoMessage(result)}</Notice>
  // 카카오톡 안에서는 브라우저로 열도록 먼저 안내하므로 버튼은 두지 않습니다.
  if (inKakao()) return notice || null

  return (
    <>
      {notice}
      {error && <Notice>{error}</Notice>}
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          setError('')
          signInKakao(invite).catch((e) => {
            setError(errorText(e))
            setBusy(false)
          })
        }}
      >
        카카오로 들어오기
      </button>
      <p className="hint center-text">전에 카카오를 연결한 팀원만 눌러 주세요</p>
    </>
  )
}

// 카카오로 로그인했는데 연결된 팀원이 없을 때. 팀원이 두 번 생기지 않게 먼저 묻습니다.
export function NoKakaoMember({ onNew }: { onNew: () => void }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  async function release() {
    setBusy(true)
    setError('')
    try {
      await releaseEmptyAccount()
      setDone(true)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <main className="screen join">
        <div className="stack-sm">
          <h1>원래 쓰던 곳에서 연결해 주세요</h1>
          <p className="muted">
            전에 참여한 휴대폰이나 브라우저에서 앱을 열고, 팀 탭의 ‘카카오 연결하기’를 눌러 주세요. 그 뒤에 여기에서
            ‘카카오로 들어오기’를 누르면 돼요.
          </p>
          <p className="muted">전에 쓰던 곳을 열 수 없으면 리더에게 알려 주세요.</p>
        </div>
        <div className="bottom-actions">
          <button type="button" className="btn big" onClick={() => window.location.reload()}>
            처음 화면으로
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="screen join">
      <div className="stack-sm">
        <h1>이 카카오에 연결된 팀원이 없어요</h1>
        <p className="muted">팀에 참여한 적이 있다면, 새로 참여하지 말고 아래 버튼을 눌러 주세요.</p>
      </div>
      {error && <Notice>{error}</Notice>}
      <div className="bottom-actions">
        <button type="button" className="btn big" disabled={busy} onClick={release}>
          전에 참여한 적이 있어요
        </button>
        <button type="button" className="btn ghost" disabled={busy} onClick={onNew}>
          처음 참여해요
        </button>
      </div>
    </main>
  )
}

// 지금 로그인이 카카오 계정인지 (팀이 없는 첫 화면에서만 씁니다)
export function useKakaoSession(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let cancelled = false
    db()
      .auth.getSession()
      .then(({ data }) => {
        const is = data.session?.user.identities?.some((i) => i.provider === 'kakao') ?? false
        if (!cancelled) setOn(is)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])
  return on
}
