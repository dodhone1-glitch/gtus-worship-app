import { useEffect, useState } from 'react'
import { chartsForSongs } from './charts'
import { keepFile } from './files'
import { pullNotes } from './notes'
import { listItems, listSetlists, today, type SetlistItem } from './setlists'

export type SaveState = { done: number; total: number; finished: boolean }

// 콘티에 든 곡의 악보를 모두 휴대폰에 저장합니다.
async function saveItems(userId: string, items: SetlistItem[], onStep?: (state: SaveState) => void): Promise<void> {
  if (items.length === 0) return
  const charts = await chartsForSongs(items.map((x) => x.song_id))
  const paths = charts.flatMap((c) => c.pages)
  // 내 필기도 함께 받아 둡니다.
  void pullNotes(userId, charts.map((c) => c.id))
  let done = 0
  onStep?.({ done, total: paths.length, finished: false })
  for (const path of paths) {
    if (await keepFile(path)) onStep?.({ done: ++done, total: paths.length, finished: false })
  }
  onStep?.({ done, total: paths.length, finished: true })
}

// 보고 있는 콘티를 저장하고, 다른 다가오는 콘티도 조용히 저장해 둡니다.
export function useSaveSetlist(teamId: string, userId: string, items: SetlistItem[] | null): SaveState | null {
  const [state, setState] = useState<SaveState | null>(null)
  const [again, setAgain] = useState(0)
  // 곡이나 악보가 달라졌을 때만 다시 저장합니다.
  const what = items ? items.map((x) => `${x.song_id}:${x.songs.charts.map((c) => c.id).join()}`).join('|') : ''

  useEffect(() => {
    // 연결이 돌아오거나 앱을 다시 볼 때, 못 받은 악보를 이어서 저장합니다.
    const retry = () => document.visibilityState === 'visible' && setAgain((n) => n + 1)
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', retry)
    return () => {
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
    }
  }, [])

  useEffect(() => {
    if (!items || !what || !navigator.onLine) return
    let gone = false
    // 브라우저가 공간이 모자랄 때 저장해 둔 악보를 함부로 지우지 않게 요청합니다.
    void navigator.storage?.persist?.().catch(() => undefined)
    saveItems(userId, items, (s) => !gone && setState(s))
      .then(async () => {
        const upcoming = (await listSetlists(teamId)).filter((s) => s.service_date >= today()).reverse()
        for (const setlist of upcoming.slice(0, 3)) {
          if (gone) return
          await saveItems(userId, await listItems(setlist.id))
        }
      })
      .catch(() => undefined) // 끊기면 다시 연결됐을 때 이어서 저장합니다.
    return () => {
      gone = true
    }
  }, [teamId, what, again])

  return what ? state : null
}
