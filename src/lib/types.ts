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
export const KEYS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export const METERS = ['4/4', '3/4', '6/8', '12/8']
export const BASE_TAGS = ['빠른 곡', '느린 곡', '감사', '성찬']
