import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// 서버 주소와 공개 키는 public/config.json에서 읽습니다.
// 코드를 다시 빌드하지 않고 그 파일만 고쳐서 연결 대상을 바꿀 수 있습니다.
type Config = { supabaseUrl: string; supabaseKey: string }

let client: SupabaseClient | null = null

export async function loadClient(): Promise<SupabaseClient | null> {
  if (client) return client
  const res = await fetch('./config.json', { cache: 'no-store' })
  if (!res.ok) return null
  const cfg = (await res.json()) as Partial<Config>
  if (!cfg.supabaseUrl || !cfg.supabaseKey) return null
  client = createClient(cfg.supabaseUrl, cfg.supabaseKey)
  return client
}

export function db(): SupabaseClient {
  if (!client) throw new Error('서버 연결 정보가 아직 없어요.')
  return client
}

export function errorText(e: unknown): string {
  const raw =
    e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  if (/anonymous sign-?ins are disabled/i.test(raw)) {
    return '서버에서 이름만으로 참여하는 기능이 꺼져 있어요. 관리자에게 알려 주세요.'
  }
  if (/invalid invite code/i.test(raw)) return '초대 코드가 맞지 않아요. 링크를 다시 확인해 주세요.'
  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'
  }
  if (/row-level security|permission denied/i.test(raw)) return '이 작업은 인도자만 할 수 있어요.'
  if (/setlist changed/i.test(raw)) return '그사이 다른 곳에서 바뀌었어요. 화면을 확인하고 다시 해 주세요.'
  if (/form changed/i.test(raw)) return '그사이 다른 곳에서 송폼이 바뀌었어요. 뒤로 갔다가 다시 열어 주세요.'
  if (/violates foreign key.*setlist_items/i.test(raw)) {
    return '콘티에 들어 있는 곡은 지울 수 없어요. 먼저 그 콘티에서 곡을 빼 주세요.'
  }
  return raw
}
