import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { db, serverConfig } from './supabase'
import { reset } from './route'
import { write } from './store'

// 카카오 로그인. '연결'은 지금 계정에 카카오를 붙이고(기존 팀원), '들어오기'는 붙여 둔 계정으로 돌아옵니다.
type Intent = { kind: 'link' | 'signin'; invite?: string; at: number }
export type KakaoResult = { kind: Intent['kind'] | null; status: 'ok' | 'cancel' | 'taken' | 'unverified' | 'expired' | 'elsewhere' | 'failed' }
type Return = { error: string | null; errorCode: string | null }

const KEY = 'kakao-intent'
let result: KakaoResult | null = null

export const kakaoResult = () => result

export function kakaoMessage({ kind, status }: KakaoResult): string {
  const what = kind === 'link' ? '카카오 연결' : '카카오 로그인'
  switch (status) {
    case 'ok':
      return kind === 'link' ? '카카오를 연결했어요' : '카카오로 들어왔어요'
    case 'cancel':
      return `${what}을 취소했어요`
    case 'taken':
      return '이 카카오는 다른 계정에 이미 연결돼 있어요. 처음 연결한 휴대폰에서 확인하거나 리더에게 알려 주세요.'
    case 'unverified':
      return '카카오 계정의 이메일이 인증되지 않았어요. 카카오에서 이메일 인증을 마친 뒤 다시 해 주세요.'
    case 'expired':
      return '시간이 지났어요. 다시 눌러 주세요'
    case 'elsewhere':
      return '처음 누른 곳과 다른 곳에서 열렸어요. 처음 누른 앱이나 브라우저로 돌아가 확인하고, 안 돼 있으면 다시 눌러 주세요.'
    default:
      return `${what}을 마치지 못했어요. 잠시 뒤 다시 해 주세요.`
  }
}

export function readKakaoReturn(): Return | null {
  const q = new URLSearchParams(window.location.search)
  if (!q.has('code') && !q.has('error')) return null
  return { error: q.get('error'), errorCode: q.get('error_code') }
}

function takeIntent(): Intent | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Intent | null
    localStorage.removeItem(KEY)
    return saved && Date.now() - saved.at < 10 * 60 * 1000 ? saved : null
  } catch {
    return null
  }
}

export async function hasKakao(client: SupabaseClient = db()): Promise<boolean> {
  const { data, error } = await client.auth.getUserIdentities()
  if (error) throw error
  return data.identities.some((i) => i.provider === 'kakao')
}

export async function finishKakaoReturn(client: SupabaseClient, back: Return): Promise<void> {
  const { error } = await client.auth.initialize()
  const intent = takeIntent()
  const code = back.errorCode ?? (error as { code?: string } | null)?.code ?? ''
  let status: KakaoResult['status'] = 'failed'
  if (code === 'identity_already_exists') status = 'taken'
  else if (code === 'email_not_confirmed' || code === 'provider_email_needs_verification') status = 'unverified'
  // 서버는 다른 거절도 access_denied로 보내서, 오류 코드가 없을 때만 '취소'입니다.
  else if (back.error === 'access_denied' && !code) status = 'cancel'
  // 서버는 연결해 놓고 오류를 돌려주는 경우가 있어, 실제로 붙었는지를 보고 판단합니다.
  else if (intent && (await hasKakao(client).catch(() => false))) status = 'ok'
  else if (/flow_state|bad_oauth_state/.test(code)) status = 'expired'
  else if (!intent && !back.error) status = 'elsewhere'
  result = { kind: intent?.kind ?? null, status }
  // 계정이 바뀌었을 수 있어, 저장해 둔 '내 정보'는 버립니다.
  if (intent?.kind === 'signin' && status === 'ok') await write('data', 'me', null)
  const hash = intent?.kind === 'link' ? '#/team' : intent?.invite ? `#/join/${intent.invite}` : '#/'
  reset(window.location.pathname + hash)
}

const home = () => window.location.origin + window.location.pathname

function remember(intent: Omit<Intent, 'at'>) {
  localStorage.setItem(KEY, JSON.stringify({ ...intent, at: Date.now() }))
}

// 연결은 됐어도 이메일이 인증되지 않으면 새 휴대폰에서 들어오기가 거절됩니다.
export async function kakaoState(): Promise<'none' | 'linked' | 'unverified'> {
  if (!(await hasKakao())) return 'none'
  const { data, error } = await db().auth.getUser()
  if (error) throw error
  const u = data.user
  return (u.email || u.new_email) && !u.email_confirmed_at ? 'unverified' : 'linked'
}

export async function linkKakao(): Promise<void> {
  remember({ kind: 'link' })
  const { error } = await db().auth.linkIdentity({ provider: 'kakao', options: { redirectTo: home() } })
  if (error) throw error
}

export async function signInKakao(invite?: string): Promise<void> {
  // 팀에 들어가 있는 계정 위에 덮어 로그인하면 이름만으로 만든 계정은 되찾을 수 없어, 먼저 확인합니다.
  const { data, error: sessionError } = await db().auth.getSession()
  if (sessionError) throw sessionError
  if (data.session) {
    const { data: rows, error } = await db()
      .from('team_members')
      .select('team_id')
      .eq('user_id', data.session.user.id)
      .limit(1)
    if (error) throw error
    if (rows.length > 0) {
      window.location.reload()
      return
    }
  }
  remember({ kind: 'signin', invite })
  const { error } = await db().auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: home() } })
  if (error) throw error
}

// 카카오로 먼저 들어와 생긴 빈 계정을 지우고 나갑니다. 그래야 원래 계정에 카카오를 연결할 수 있습니다.
export async function releaseEmptyAccount(): Promise<void> {
  const { error } = await db().rpc('release_empty_account')
  if (error) throw error
  await db().auth.signOut({ scope: 'local' })
  await write('data', 'me', null)
}

let enabled: Promise<boolean> | null = null

// 서버에서 카카오 로그인이 켜져 있을 때만 버튼을 보여 줍니다. 꺼 두면 배포 없이 버튼이 사라집니다.
export function useKakaoEnabled(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const cfg = serverConfig()
    if (!cfg) return
    enabled ??= fetch(`${cfg.supabaseUrl}/auth/v1/settings`, { headers: { apikey: cfg.supabaseKey } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s: { external?: { kakao?: boolean } }) => s.external?.kakao === true)
    let cancelled = false
    enabled.then((v) => !cancelled && setOn(v)).catch(() => (enabled = null))
    return () => {
      cancelled = true
    }
  }, [])
  return on
}
