import { useEffect, useState } from 'react'

export default function OfflineNotice() {
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    window.addEventListener('online', change)
    window.addEventListener('offline', change)
    return () => {
      window.removeEventListener('online', change)
      window.removeEventListener('offline', change)
    }
  }, [])

  if (online) return null
  return (
    <p className="offline" role="status">
      인터넷 연결이 없어 저장해 둔 내용을 보여 드려요
    </p>
  )
}
