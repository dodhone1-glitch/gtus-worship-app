import { useEffect } from 'react'

// 악보를 보는 동안 화면이 꺼지지 않게 합니다. 지원하지 않는 기기에서는 아무 일도 하지 않습니다.
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let closed = false
    let pending = false
    const request = async () => {
      if (pending || document.visibilityState !== 'visible' || (lock && !lock.released)) return
      pending = true
      try {
        const next = await navigator.wakeLock?.request('screen')
        if (!next) return
        if (closed) void next.release()
        else lock = next
      } catch {
        /* 절전 모드 등에서 거절되면 다음 터치 때 다시 시도 */
      } finally {
        pending = false
      }
    }
    void request()
    // 다른 앱에 다녀오면 풀리므로 다시 겁니다.
    document.addEventListener('visibilitychange', request)
    document.addEventListener('pointerup', request)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', request)
      document.removeEventListener('pointerup', request)
      void lock?.release()
    }
  }, [])
}
