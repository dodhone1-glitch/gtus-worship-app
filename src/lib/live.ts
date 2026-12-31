import { useEffect, useRef } from 'react'
import { db } from './supabase'
import { FRESH } from './offline'

const TABLES = ['setlists', 'setlist_items', 'songs', 'charts']

// 다른 사람이 콘티나 곡을 바꾸면 reload를 다시 부릅니다.
// 휴대폰은 화면이 꺼지면 연결이 끊기므로, 다시 보일 때와 다시 연결됐을 때도 읽습니다.
export function useLive(reload: () => void): void {
  const latest = useRef(reload)
  latest.current = reload

  useEffect(() => {
    let timer = 0
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => latest.current(), 250)
    }
    const sb = db()
    let channel = sb.channel(`live-${crypto.randomUUID()}`, { config: { postgres_changes_options: { wait: true } } })
    for (const table of TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    }
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') soon()
    })
    const onVisible = () => {
      if (document.visibilityState === 'visible') soon()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', soon)
    window.addEventListener(FRESH, soon)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', soon)
      window.removeEventListener(FRESH, soon)
      void sb.removeChannel(channel)
    }
  }, [])
}
