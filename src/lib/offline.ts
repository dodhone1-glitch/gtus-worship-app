import { useEffect, useRef } from 'react'
import { read, write } from './store'

// 연결이 잡혀 있지만 느릴 때, 이만큼 기다린 뒤에는 저장해 둔 것을 먼저 보여 줍니다.
const SLOW_MS = 3000
// 한 번 느렸으면 이 시간 동안은 기다리지 않고 저장해 둔 것부터 보여 줍니다.
const SLOW_MEMORY_MS = 60000
// 늦게 도착한 새 내용을 화면에 알리는 신호
export const FRESH = 'fresh-data'

let slowUntil = 0
const asked = new Map<string, number>()
const written = new Map<string, number>()
let turn = 0

export function isOfflineError(e: unknown): boolean {
  const { name = '', message = '' } = (e ?? {}) as { name?: string; message?: string }
  return (
    name === 'AuthRetryableFetchError' || /failed to fetch|networkerror|load failed|network (request|connection)/i.test(message)
  )
}

// 고치는 화면은 옛 값을 채운 채 저장하면 남의 수정을 덮을 수 있어, 느려도 새 값을 기다립니다.
const editing = () => /\/(edit|add|new|form)$/.test(window.location.hash)

// 서버에서 받은 것을 저장해 두고, 받지 못하면 저장해 둔 것을 돌려줍니다.
export async function cached<T>(key: string, run: () => Promise<T>): Promise<T> {
  const hit = await read<{ value: T }>('data', key)
  const saved = hit && hit.value !== null ? hit : undefined
  if (!navigator.onLine) {
    if (saved) return saved.value
    // 로그인 갱신을 30초 가까이 기다리지 않고 바로 알립니다.
    throw new Error('Failed to fetch')
  }
  const mine = ++turn
  asked.set(key, mine)
  const fresh = run().then((value) => {
    // 늦게 끝난 옛 요청이 새 내용을 덮지 않게 합니다.
    if (mine > (written.get(key) ?? 0)) {
      written.set(key, mine)
      void write('data', key, { value })
    }
    return value
  })
  if (!saved) return fresh

  // 서버 오류나 로그인 갱신 실패에도 저장해 둔 것을 씁니다. '없어졌다'는 답만 그대로 알립니다.
  const orSaved = (e: unknown): T => {
    if (String((e as { message?: string })?.message).includes('찾지 못했어요')) throw e
    return saved.value
  }
  const settled = fresh.catch(orSaved)
  if (editing()) return settled

  let timer = 0
  let late = false
  const slow = new Promise<T>((resolve) => {
    const wait = Date.now() < slowUntil ? 0 : SLOW_MS
    timer = window.setTimeout(() => {
      late = true
      if (wait) slowUntil = Date.now() + SLOW_MEMORY_MS
      resolve(saved.value)
    }, wait)
  })
  const first = await Promise.race([settled, slow])
  window.clearTimeout(timer)
  if (late) {
    fresh
      .then((value) => {
        // 달라진 것이 있을 때만 알려야 다시 읽기가 끝없이 돌지 않습니다.
        if (asked.get(key) === mine && JSON.stringify(value) !== JSON.stringify(saved.value)) {
          window.dispatchEvent(new Event(FRESH))
        }
      })
      .catch(() => undefined)
  }
  return first
}

export function useFresh(reload: () => void): void {
  const latest = useRef(reload)
  latest.current = reload
  useEffect(() => {
    const again = () => latest.current()
    window.addEventListener(FRESH, again)
    return () => window.removeEventListener(FRESH, again)
  }, [])
}
