import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import UpdateNotice from './components/UpdateNotice'
import OfflineNotice from './components/OfflineNotice'
import './styles.css'

// 아이콘 만들기 안내가 팀 탭에 있어, 그 화면 주소로 아이콘이 만들어지기도 합니다.
// 새로 열 때는 콘티부터 보여 줍니다(새로고침은 보던 화면 그대로).
const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
if (window.location.hash === '#/team' && entry?.type !== 'reload') {
  window.history.replaceState(null, '', '#/setlist')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UpdateNotice />
    <OfflineNotice />
    <App />
  </StrictMode>,
)

// 홈 화면에 설치했을 때 앱 껍데기를 빠르게 띄우기 위한 서비스 워커 (배포판에서만 등록)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => undefined)
  })
}
