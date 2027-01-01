import { db } from './supabase'
import { cached } from './offline'
import type { Section } from './form'
import type { SheetRef, Video } from './types'

export type Setlist = { id: string; service_date: string; title: string; note: string }

export type SetlistItem = {
  id: string
  setlist_id: string
  song_id: string
  position: number
  key: string
  memo: string
  // 인도가 고른 참고 영상 주소. 고르지 않았으면 빈 글자.
  video: string
  // 비어 있으면(null) 곡의 기본 송폼을 따릅니다.
  form: Section[] | null
  // 보여 주기로 고른 악보. 비어 있으면(null) 연주 키에 맞는 악보를 모두 보여 줍니다.
  sheets?: SheetRef[] | null
  songs: {
    title: string
    original_key: string
    default_form: Section[]
    meter?: string
    credit?: string
    videos: Video[]
    charts: { id: string; key: string }[]
  }
}

const SETLIST_COLS = 'id, service_date, title, note'
const ITEM_COLS = 'id, setlist_id, song_id, position, key, memo, video, form, sheets, songs(title, original_key, default_form, meter, credit, videos, charts(id, key))'

// 새 날짜부터 늘어놓은 콘티 목록
export function listSetlists(teamId: string): Promise<Setlist[]> {
  return cached(`setlists:${teamId}`, async () => {
    const { data, error } = await db()
      .from('setlists')
      .select(SETLIST_COLS)
      .eq('team_id', teamId)
      .order('service_date', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) throw error
    return data as Setlist[]
  })
}

export function listItems(setlistId: string): Promise<SetlistItem[]> {
  return cached(`items:${setlistId}`, async () => {
    const { data, error } = await db()
      .from('setlist_items')
      .select(ITEM_COLS)
      .eq('setlist_id', setlistId)
      .order('position')
      .order('created_at')
    if (error) throw error
    return data as unknown as SetlistItem[]
  })
}

// 콘티 맨 뒤에 곡을 넣습니다. 순서 번호와 연주 키(원키)는 서버가 정합니다.
export async function addSongs(setlistId: string, songIds: string[]): Promise<void> {
  const { error } = await db().rpc('add_setlist_songs', { sid: setlistId, song_ids: songIds })
  if (error) throw error
}

// 시작 키의 악보가 없으면 true. 전조 곡('C-D')은 시작 키가 같으면 있는 것으로 봅니다.
// (악보를 하나도 안 올린 곡은 따로 알리지 않습니다)
export function missingChart(item: SetlistItem): boolean {
  // 보여 줄 악보를 골라 두었으면 알릴 것이 없습니다.
  if (item.sheets?.some((s) => item.songs.charts.some((c) => c.id === s.c))) return false
  return item.songs.charts.length > 0 && !item.songs.charts.some((c) => c.key.split('-')[0] === item.key.split('-')[0])
}

// 고른 악보 가운데 이번 시작 키의 악보가 하나도 없으면 true.
export function pickedOtherKey(key: string, sheets: SheetRef[], charts: { id: string; key: string }[]): boolean {
  const picked = charts.filter((c) => sheets.some((s) => s.c === c.id))
  return picked.length > 0 && !picked.some((c) => c.key.split('-')[0] === key.split('-')[0])
}

// 권한이 없으면 서버는 오류 없이 0건으로 끝냅니다. 바뀐 것이 없으면 실패로 알립니다.
export function mustChange(result: { data: unknown[] | null; error: unknown }): void {
  if (result.error) throw result.error
  if (!result.data || result.data.length === 0) throw new Error('setlist changed')
}

// 오늘 날짜를 기기 시간 기준의 YYYY-MM-DD로 돌려줍니다.
export function today(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 처음 보여 줄 콘티: 오늘 이후 가장 가까운 날짜, 없으면 가장 최근에 지난 것
export function currentSetlist(list: Setlist[]): Setlist | undefined {
  const now = today()
  const upcoming = list.filter((s) => s.service_date >= now)
  return upcoming.length > 0 ? upcoming[upcoming.length - 1] : list[0]
}

export function dateLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const day = '일월화수목금토'.charAt(new Date(y, m - 1, d).getDay())
  const year = y === new Date().getFullYear() ? '' : `${y}년 `
  return `${year}${m}월 ${d}일 (${day})`
}
