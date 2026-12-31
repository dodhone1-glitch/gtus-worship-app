import { useState } from 'react'
import { isAndroid, isHomeApp, isIOS, openOutsideKakao } from '../lib/env'
import type { Role } from '../lib/types'

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  return (
    <>
      <button
        type="button"
        className={primary ? 'btn big' : 'btn ghost'}
        onClick={() =>
          navigator.clipboard
            ?.writeText(text)
            .then(() => setState('done'))
            .catch(() => setState('failed')) ?? setState('failed')
        }
      >
        {state === 'done' ? '복사했어요' : label}
      </button>
      {state === 'failed' && (
        <p className="hint" role="status">
          복사하지 못했어요. 아래 글자를 길게 눌러 복사해 주세요.
          <span className="invite-url block">{text}</span>
        </p>
      )}
    </>
  )
}

// 카카오톡 안에서 열었을 때
export function KakaoGuide() {
  const ios = isIOS()
  const browser = ios ? 'Safari' : '브라우저'
  return (
    <section className="card-box">
      <h2>{browser}에서 열어 주세요</h2>
      <p className="muted">카카오톡 안에서 참여하면, 나중에 홈 화면 앱이나 브라우저에서 다시 참여해야 해요.</p>
      <button type="button" className="btn big" onClick={openOutsideKakao}>
        {browser}로 열기
      </button>
      <p className="hint">
        {ios
          ? '버튼이 안 되면 화면의 공유 버튼을 누르고 Safari를 골라 주세요.'
          : '버튼이 안 되면 화면의 메뉴에서 ‘다른 브라우저로 열기’를 눌러 주세요.'}
      </p>
      <CopyButton text={window.location.href} label="링크 복사" />
    </section>
  )
}

// 아이폰 브라우저: 홈 화면 앱은 로그인이 따로라서, 참여하기 전에 먼저 추가합니다.
export function IosHomeGuide({ code }: { code: string }) {
  return (
    <section className="card-box">
      <h2>홈 화면에 먼저 추가해 주세요</h2>
      <p className="muted">홈 화면 앱은 Safari와 로그인이 따로라, 거기에서 한 번만 참여하면 돼요.</p>
      <ol className="steps">
        <li>아래 초대 코드를 복사해요</li>
        <li>공유 버튼을 누르고 ‘홈 화면에 추가’를 골라요</li>
        <li>홈 화면의 ‘Gtus Worship’을 열어요</li>
        <li>초대 코드를 붙여 넣고 참여해요</li>
      </ol>
      <p className="code-big">{code}</p>
      <CopyButton text={code} label="초대 코드 복사" primary />
    </section>
  )
}

// 이미 참여한 사람이 브라우저로 쓰고 있을 때, 팀 화면에 보여 줍니다.
export function HomeAppCard({ role, code }: { role: Role; code: string }) {
  if (isHomeApp()) return null
  if (isAndroid()) {
    return (
      <section className="card-box">
        <h2>앱 아이콘 만들기</h2>
        <p className="muted">
          휴대폰의 앱들이 있는 첫 화면에 아이콘을 만들면, 눌러서 바로 열 수 있어요. 지금 쓰는 브라우저에서 그대로 해
          주세요.
        </p>
        <h3 className="label">Chrome</h3>
        <ol className="steps">
          <li>오른쪽 위 ⋮ 누르기</li>
          <li>‘홈 화면에 추가’ 누르기</li>
          <li>‘설치’ 누르기</li>
        </ol>
        <h3 className="label">삼성 인터넷</h3>
        <ol className="steps">
          <li>아래 ≡ 누르기</li>
          <li>‘현재 페이지 추가’ 누르기</li>
          <li>‘홈 화면’ 누르기</li>
        </ol>
      </section>
    )
  }
  if (!isIOS()) return null
  return (
    <section className="card-box">
      <h2>앱 아이콘 만들기</h2>
      <p className="muted">
        휴대폰의 앱들이 있는 첫 화면에 아이콘을 만들면, 눌러서 바로 열 수 있어요. Safari에서 그대로 해 주세요.
      </p>
      <ol className="steps">
        <li>공유 버튼 누르기 (안 보이면 주소창 옆 ··· 안에 있어요)</li>
        <li>‘홈 화면에 추가’ 누르기</li>
        <li>‘추가’ 누르기</li>
      </ol>
      <p className="muted">
        아이콘으로 처음 열면 다시 참여해야 할 수 있어요. 아래 초대 코드를 복사해 두세요. 여기에서 쓴 내 필기는 옮겨지지
        않아요.
      </p>
      <p className="muted">
        {role === 'leader'
          ? '다시 참여했다면, 여기 Safari의 팀 탭에서 새 이름에게 리더를 넘기고 아이콘 앱에서 예전 이름을 내보내 주세요.'
          : '다시 참여해서 팀원 목록에 내 이름이 두 개가 되면 리더에게 알려 주세요.'}
      </p>
      <p className="code-big">{code}</p>
      <CopyButton text={code} label="초대 코드 복사" />
    </section>
  )
}
