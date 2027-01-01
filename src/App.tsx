import { useCallback, useEffect, useState } from 'react'
import { db, errorText, loadClient } from './lib/supabase'
import { go, useRoute } from './lib/route'
import { cached, isOfflineError, useFresh } from './lib/offline'
import { forgetTeam } from './lib/store'
import type { Membership, Role } from './lib/types'
import { Notice, TabBar } from './components/ui'
import Join from './screens/Join'
import { KakaoSignIn } from './components/KakaoSignIn'
import { inKakao } from './lib/env'
import { KakaoGuide } from './components/InstallGuide'
import Library from './screens/Library'
import AddSong from './screens/AddSong'
import SongDetail from './screens/SongDetail'
import Team from './screens/Team'
import SetlistScreen from './screens/Setlist'
import Setlists from './screens/Setlists'
import SetlistForm from './screens/SetlistForm'
import SetlistPrint from './screens/SetlistPrint'
import AddToSetlist from './screens/AddToSetlist'
import SetlistItemScreen from './screens/SetlistItem'
import SongForm from './screens/SongForm'
import Viewer from './screens/Viewer'

type Boot = 'loading' | 'no-config' | 'ready' | 'error'

type MemberRow = {
  team_id: string
  name: string
  parts: string[]
  role: Role
  teams: { name: string; invite_code: string } | { name: string; invite_code: string }[] | null
}

async function fetchMembership(): Promise<Membership | null> {
  const sb = db()
  const { data: sessionData, error: sessionError } = await sb.auth.getSession()
  const user = sessionData.session?.user
  if (!user) {
    // 연결이 끊겨 로그인 갱신에 실패한 것은 '나간 것'이 아닙니다.
    if (sessionError && isOfflineError(sessionError)) throw sessionError
    return null
  }
  const { data, error: queryError } = await sb
    .from('team_members')
    .select('team_id, name, parts, role, teams(name, invite_code)')
    .eq('user_id', user.id)
    .order('joined_at')
    .limit(1)
  if (queryError) throw queryError
  const row = (data as unknown as MemberRow[])[0]
  const team = row && (Array.isArray(row.teams) ? row.teams[0] : row.teams)
  // 로그인은 그대로인데 서버가 '팀 없음'이라고 답하면, 내보내졌거나 나간 것입니다.
  if (!row || !team) {
    await forgetTeam()
    return null
  }
  return {
    teamId: row.team_id,
    teamName: team.name,
    inviteCode: team.invite_code,
    userId: user.id,
    myName: row.name,
    parts: row.parts,
    role: row.role,
  }
}

export default function App() {
  const [boot, setBoot] = useState<Boot>('loading')
  const [membership, setMembership] = useState<Membership | null>(null)
  const [error, setError] = useState('')
  const route = useRoute()

  // 로그인 상태와 내가 속한 팀을 서버에서 다시 읽습니다.
  const refresh = useCallback(async () => {
    // 인터넷이 없으면 마지막으로 확인한 내 정보로 들어갑니다.
    setMembership(await cached('me', fetchMembership))
  }, [])

  useFresh(() => void refresh().catch(() => undefined))

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const client = await loadClient()
        if (cancelled) return
        if (!client) {
          setBoot('no-config')
          return
        }
        await refresh()
        if (!cancelled) setBoot('ready')
      } catch (e) {
        if (!cancelled) {
          setError(errorText(e))
          setBoot('error')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refresh])

  if (boot === 'loading') {
    return (
      <div className="app">
        <main className="screen center">
          <p className="muted">불러오는 중이에요</p>
        </main>
      </div>
    )
  }

  if (boot === 'no-config') {
    return (
      <div className="app">
        <main className="screen center">
          <h1>서버 연결이 아직 없어요</h1>
          <p className="muted">
            앱은 준비됐지만 데이터를 저장할 서버 주소가 비어 있어요. config.json 파일에 Supabase 프로젝트 주소와
            공개 키를 넣으면 바로 시작할 수 있어요.
          </p>
        </main>
      </div>
    )
  }

  if (boot === 'error') {
    return (
      <div className="app">
        <main className="screen center">
          <h1>앱을 열지 못했어요</h1>
          <Notice>{error}</Notice>
          <button className="btn" onClick={() => window.location.reload()}>
            다시 시도
          </button>
        </main>
      </div>
    )
  }

  if (!membership && (route[0] === 'setlist' || route[0] === 'view')) {
    return (
      <div className="app">
        <main className="screen center">
          <h1>팀에 먼저 참여해 주세요</h1>
          <p className="muted">
            리더에게 받은 초대 링크를 누르면 참여할 수 있어요. 이미 참여했다면 처음 참여한 브라우저나 홈 화면의 앱에서
            열어 주세요.
          </p>
          {inKakao() && <KakaoGuide />}
          <KakaoSignIn />
          <a className="btn ghost" href="#/join">
            초대 코드 입력하기
          </a>
        </main>
      </div>
    )
  }

  if (!membership) {
    const code = route[0] === 'join' ? route[1] : undefined
    return (
      <div className="app">
        <Join
          code={code}
          onDone={async () => {
            await refresh()
            go('/setlist')
          }}
        />
      </div>
    )
  }

  const [section, arg, sub, itemId, leaf] = route
  let screen
  let tab: 'setlist' | 'songs' | 'team' | null = null

  if (section === 'view' && arg === 'setlist' && sub) {
    screen = <Viewer key={sub} userId={membership.userId} teamId={membership.teamId} isLeader={membership.role === 'leader'} setlistId={sub} startId={itemId} />
  } else if (section === 'view' && arg === 'song' && sub) {
    screen = <Viewer key={sub} userId={membership.userId} teamId={membership.teamId} isLeader={membership.role === 'leader'} songId={sub} startId={itemId} />
  } else if (section === 'songs' && arg === 'new') {
    screen = <AddSong me={membership} />
  } else if (section === 'songs' && arg && sub === 'edit') {
    screen = <AddSong key={arg} me={membership} songId={arg} />
  } else if (section === 'songs' && arg && sub === 'form') {
    screen = <SongForm key={arg} me={membership} songId={arg} />
  } else if (section === 'songs' && arg) {
    screen = <SongDetail key={arg} me={membership} songId={arg} />
  } else if (section === 'team') {
    screen = <Team me={membership} onChanged={refresh} />
    tab = 'team'
  } else if (section === 'setlist' && arg === 'list') {
    screen = <Setlists me={membership} />
    tab = 'setlist'
  } else if (section === 'setlist' && arg === 'new') {
    screen = <SetlistForm me={membership} />
  } else if (section === 'setlist' && arg && sub === 'print') {
    screen = <SetlistPrint key={arg} me={membership} setlistId={arg} />
  } else if (section === 'setlist' && arg && sub === 'edit') {
    screen = <SetlistForm key={arg} me={membership} setlistId={arg} />
  } else if (section === 'setlist' && arg && sub === 'add') {
    screen = <AddToSetlist key={arg} me={membership} setlistId={arg} />
  } else if (section === 'setlist' && arg && sub === 'item' && itemId && leaf === 'form') {
    screen = <SongForm key={itemId} me={membership} setlistId={arg} itemId={itemId} />
  } else if (section === 'setlist' && arg && sub === 'item' && itemId) {
    screen = <SetlistItemScreen key={itemId} me={membership} setlistId={arg} itemId={itemId} />
  } else if (section === 'songs' || section === 'join') {
    screen = <Library me={membership} />
    tab = 'songs'
  } else {
    // 앱을 열면 이번 콘티가 먼저 보입니다.
    screen = <SetlistScreen key={arg ?? 'current'} me={membership} setlistId={section === 'setlist' ? arg : undefined} />
    tab = 'setlist'
  }

  return (
    <div className="app">
      {screen}
      {tab && <TabBar current={tab} />}
    </div>
  )
}
