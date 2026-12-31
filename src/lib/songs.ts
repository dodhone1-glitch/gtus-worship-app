import { db } from './supabase'
import { cached } from './offline'
import type { Song } from './types'

const SONG_COLS = 'id, team_id, title, original_key, meter, tags, credit, videos, default_form'

export function getSong(songId: string): Promise<Song> {
  return cached(`song:${songId}`, async () => {
    const { data, error } = await db().from('songs').select(SONG_COLS).eq('id', songId).maybeSingle()
    if (error) throw error
    if (!data) throw new Error('곡을 찾지 못했어요. 지워졌을 수 있어요.')
    return data as Song
  })
}

export function listSongs(teamId: string): Promise<Song[]> {
  return cached(`songs:${teamId}`, async () => {
    const { data, error } = await db()
      .from('songs')
      .select(`${SONG_COLS}, charts(id, key, kind, pages)`)
      .eq('team_id', teamId)
      .order('title')
    if (error) throw error
    return data as unknown as Song[]
  })
}
