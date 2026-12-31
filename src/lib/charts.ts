import { db } from './supabase'
import { shrinkImage } from './image'

// 올리기 전 화면에 보이는 악보 한 벌: 같은 키의 사진 여러 장 또는 PDF 한 개
export type Draft = { id: string; kind: 'image' | 'pdf'; key: string; files: File[] }

export const MAX_PDF_MB = 20

// 악보 한 벌을 저장 공간에 올리고 목록(charts)에 기록합니다.
// 파일 경로는 "팀ID/곡ID/파일이름"이라서 권한 규칙이 팀 단위로 걸립니다.
export async function uploadDraft(
  teamId: string,
  songId: string,
  draft: Draft,
  onFileStart: () => void,
): Promise<void> {
  const sb = db()
  const isPdf = draft.kind === 'pdf'
  const pages: string[] = []
  for (const file of draft.files) {
    onFileStart()
    const body = isPdf ? file : await shrinkImage(file)
    const path = `${teamId}/${songId}/${crypto.randomUUID()}.${isPdf ? 'pdf' : 'jpg'}`
    const { error } = await sb.storage
      .from('charts')
      .upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' })
    if (error) throw error
    pages.push(path)
  }
  const { error } = await sb
    .from('charts')
    .insert({ song_id: songId, team_id: teamId, key: draft.key, kind: draft.kind, pages })
  if (error) throw error
}

// 화면을 옮긴 직후 한 번만 보여 줄 안내 문구
const FLASH_KEY = 'flash'
export function setFlash(text: string): void {
  try {
    sessionStorage.setItem(FLASH_KEY, text)
  } catch {
    /* 저장이 막힌 환경에서는 안내를 생략 */
  }
}
export function takeFlash(): string {
  try {
    const text = sessionStorage.getItem(FLASH_KEY) ?? ''
    sessionStorage.removeItem(FLASH_KEY)
    return text
  } catch {
    return ''
  }
}
