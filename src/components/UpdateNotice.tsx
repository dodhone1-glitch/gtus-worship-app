import { useEffect, useState } from 'react'

// 지금 화면이 불러온 코드 파일 이름. 배포할 때마다 이름이 달라집니다.
const current = document.querySelector('script[type="module"][src*="assets/"]')?.getAttribute('src')

async function hasNewVersion(): Promise<boolean> {
  if (!current) return false
  const res = await fetch(`./?check=${Date.now()}`, { cache: 'no-store' })
  if (!res.ok) return false
  const html = await res.text()
  return html.includes('assets/') && !html.includes(current)
}

// 홈 화면 앱은 다시 열어도 멈춘 화면을 이어 보여 주므로, 새 버전이 있으면 알려 줍니다.
export default function UpdateNotice() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      hasNewVersion()
        .then((yes) => yes && setReady(true))
        .catch(() => undefined) // 인터넷이 없으면 다음에 다시 확인합니다.
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])

  if (!ready) return null
  return (
    <div className="update" role="status">
      <span>새 버전이 있어요</span>
      <button type="button" className="btn small" onClick={() => window.location.reload()}>
        새로 불러오기
      </button>
    </div>
  )
}
