import type { Chart } from './types'
import { db } from './supabase'
import { shrinkImage } from './image'
import { cached } from './offline'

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
  // 목록에 올리지 못한 파일은 치웁니다. 치우지 못해도 화면에는 보이지 않습니다.
  const discard = () => (pages.length > 0 ? sb.storage.from('charts').remove(pages).catch(() => undefined) : undefined)
  try {
    for (const file of draft.files) {
      onFileStart()
      // 서버는 보내는 파일 자체의 종류를 봅니다. PDF는 휴대폰이 종류를 비워 두는 일이 있어 다시 붙입니다.
      const body = isPdf ? new Blob([file], { type: 'application/pdf' }) : await shrinkImage(file)
      if (!isPdf && body.type !== 'image/jpeg') throw new Error('이 사진은 형식을 바꾸지 못했어요. 화면을 캡처하거나 JPG로 바꿔 올려 주세요.')
      const path = `${teamId}/${songId}/${crypto.randomUUID()}.${isPdf ? 'pdf' : 'jpg'}`
      const { error } = await sb.storage
        .from('charts')
        .upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' })
      if (error) throw error
      pages.push(path)
    }
  } catch (e) {
    await discard()
    throw e
  }
  const { error } = await sb
    .from('charts')
    .insert({ song_id: songId, team_id: teamId, key: draft.key, kind: draft.kind, pages })
  if (error) {
    // 서버가 거절한 것이 분명할 때만 치웁니다. 답만 못 받은 것이면 목록에 올라갔을 수 있습니다.
    if (error.code) await discard()
    throw error
  }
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

export type SongCharts = { charts: Chart[]; urls: Record<string, string> }

const CHART_COLS = 'id, song_id, key, kind, pages'

export function songCharts(songId: string): Promise<Chart[]> {
  return cached(`charts:song:${songId}`, async () => {
    const { data, error } = await db().from('charts').select(CHART_COLS).eq('song_id', songId).order('created_at')
    if (error) throw error
    return (data ?? []) as Chart[]
  })
}

export function chartsForSongs(songIds: string[]): Promise<Chart[]> {
  return cached(`charts:songs:${[...songIds].sort().join()}`, async () => {
    const { data, error } = await db().from('charts').select(CHART_COLS).in('song_id', songIds).order('created_at')
    if (error) throw error
    return (data ?? []) as Chart[]
  })
}

export async function loadCharts(songId: string): Promise<SongCharts> {
  const charts = await songCharts(songId)

  // 악보 저장 공간은 비공개라서, 한 시간 동안만 열리는 주소를 받아 화면에 씁니다.
  const paths = charts.flatMap((c) => c.pages)
  const urls: Record<string, string> = {}
  if (paths.length > 0 && navigator.onLine) {
    // 작은 그림 주소를 기다리느라 화면이 멈추지 않게, 3초 안에 못 받으면 그림 없이 보여 줍니다.
    const signed = await Promise.race([
      db()
        .storage.from('charts')
        .createSignedUrls(paths, 3600)
        .then(({ data }) => data)
        .catch(() => null),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3000)),
    ])
    signed?.forEach((s) => {
      if (s.path && s.signedUrl) urls[s.path] = s.signedUrl
    })
  }
  return { charts, urls }
}

// 목록을 먼저 지웁니다. 중간에 실패해도 열 수 없는 악보가 목록에 남지 않습니다.
export async function deleteChart(chart: Chart): Promise<void> {
  const sb = db()
  const { data, error: rowError } = await sb.from('charts').delete().eq('id', chart.id).select('id')
  if (rowError) throw rowError
  // 이미 지워졌거나 지울 수 없으면 파일은 건드리지 않습니다.
  if (data.length === 0) throw new Error('setlist changed')
  // 파일이 남아도 보이지 않고 저장 공간만 차지하므로, 실패를 알리지 않습니다.
  await sb.storage.from('charts').remove(chart.pages).catch(() => undefined)
}
