import type { Section } from './form'

export type Role = 'leader' | 'member'

export type Membership = {
  teamId: string
  teamName: string
  inviteCode: string
  userId: string
  myName: string
  parts: string[]
  role: Role
}

export type Chart = {
  id: string
  song_id: string
  key: string
  kind: 'image' | 'pdf'
  pages: string[]
}

export type Video = { url: string; team: string }

export const MAX_VIDEOS = 5

export type Song = {
  id: string
  team_id: string
  title: string
  original_key: string
  meter: string
  tags: string[]
  credit: string
  videos: Video[]
  default_form: Section[]
  charts?: Pick<Chart, 'id' | 'key' | 'kind' | 'pages'>[]
}

export const PARTS = ['인도', '보컬', '건반', '기타', '베이스', '드럼', '음향']
// 콘티는 파트에 '인도'를 고른 팀원이 만들고 고칩니다. 서버의 is_setlist_editor와 같은 규칙입니다.
export const canEditSetlist = (me: Membership) => me.parts.includes('인도')
export const KEYS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export const METERS = ['4/4', '3/4', '6/8', '12/8']
export const BASE_TAGS = ['빠른 곡', '느린 곡', '감사', '성찬']

// 콘티에서 보여 주기로 고른 악보 한 쪽 (c: 악보 ID, p: 쪽, 0부터)
export type SheetRef = { c: string; p: number }
