import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import UpdateNotice from './components/UpdateNotice'
import OfflineNotice from './components/OfflineNotice'
import './styles.css'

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
