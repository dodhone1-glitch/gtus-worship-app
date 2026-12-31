import { db } from './supabase'

// 한 번 받은 악보 파일은 앱을 닫기 전까지 메모리에 두고 다시 씁니다.
// 서명 주소와 달리 시간이 지나도 만료되지 않아, 예배 중간에 악보가 끊기지 않습니다.
const cache = new Map<string, Promise<Blob>>()

export function chartFile(path: string): Promise<Blob> {
  let hit = cache.get(path)
  if (!hit) {
    hit = db()
      .storage.from('charts')
      .download(path)
      .then(({ data, error }) => {
        if (error) throw error
        return data
      })
    hit.catch(() => cache.delete(path))
    cache.set(path, hit)
  }
  return hit
}
