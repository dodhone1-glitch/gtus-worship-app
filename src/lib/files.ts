import { db } from './supabase'
import { read, write } from './store'

// 한 번 받은 악보 파일은 휴대폰에 저장해 두고 다시 씁니다. 파일 이름이 올릴 때마다 새로 붙어서 낡지 않습니다.
// 서명 주소와 달리 시간이 지나도 만료되지 않아, 예배 중간에 악보가 끊기지 않습니다.
const memory = new Map<string, Promise<Blob>>()

async function download(path: string): Promise<Blob> {
  if (!navigator.onLine) throw new Error('Failed to fetch')
  const { data, error } = await db().storage.from('charts').download(path)
  if (error) throw error
  return data
}

export function chartFile(path: string): Promise<Blob> {
  let hit = memory.get(path)
  if (!hit) {
    hit = read<Blob>('files', path).then(async (saved) => {
      if (saved) return saved
      const blob = await download(path)
      void write('files', path, blob)
      return blob
    })
    hit.catch(() => memory.delete(path))
    memory.set(path, hit)
  }
  return hit
}

// 화면에 띄우지 않고 휴대폰에만 저장합니다. 저장하지 못하면 false.
export async function keepFile(path: string): Promise<boolean> {
  try {
    if (await read<Blob>('files', path)) return true
    return await write('files', path, await download(path))
  } catch {
    return false
  }
}
