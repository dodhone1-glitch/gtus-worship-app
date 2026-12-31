import { useEffect, useState } from 'react'
import { errorText } from '../lib/supabase'
import { kakaoMessage, kakaoState, kakaoResult, linkKakao, useKakaoEnabled } from '../lib/kakao'
import { inKakao } from '../lib/env'
import { Notice } from './ui'

// '팀' 탭: 내 계정에 카카오를 연결합니다.
export default function KakaoCard() {
  const enabled = useKakaoEnabled()
  const [state, setState] = useState<'none' | 'linked' | 'unverified' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const result = kakaoResult()

  useEffect(() => {
    if (!enabled) return
    // 다른 브라우저에서 연결을 마치고 돌아올 수 있어, 화면이 다시 보이면 새로 확인합니다.
    const check = () => {
      if (document.visibilityState !== 'visible') return
      setBusy(false)
      kakaoState().then(setState).catch(() => undefined)
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [enabled])

  // 연결돼 있는지 모르는 동안(인터넷 없음 포함)에는 보여 주지 않습니다.
  if (!enabled || state === null) return null

  if (state === 'unverified') {
    return (
      <section className="card-box">
        <h2>카카오 이메일 인증이 필요해요</h2>
        <p className="muted">
          지금은 새 휴대폰에서 카카오로 들어올 수 없어요. 카카오에서 이메일 인증을 마친 뒤 리더에게 알려 주세요.
        </p>
      </section>
    )
  }

  if (state === 'linked') {
    return (
      <section className="card-box">
        <h2>카카오 연결됨</h2>
        <p className="muted">휴대폰을 바꿔도 첫 화면의 ‘카카오로 들어오기’로 돌아올 수 있어요.</p>
      </section>
    )
  }

  return (
    <section className="card-box">
      <h2>카카오 연결</h2>
      <p className="muted">연결해 두면 휴대폰을 바꿔도 내 이름과 필기를 그대로 쓸 수 있어요.</p>
      {inKakao() && (
        <p className="muted">연결한 뒤 다른 브라우저에서는 새로 참여하지 말고 ‘카카오로 들어오기’를 눌러 주세요.</p>
      )}
      {result && result.status !== 'ok' && <Notice>{kakaoMessage(result)}</Notice>}
      {error && <Notice>{error}</Notice>}
      <button
        type="button"
        className="btn ghost"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          setError('')
          linkKakao().catch((e) => {
            setError(errorText(e))
            setBusy(false)
          })
        }}
      >
        카카오 연결하기
      </button>
      <p className="hint">연결하면 카카오 이메일이 로그인 정보로 저장돼요.</p>
    </section>
  )
}
