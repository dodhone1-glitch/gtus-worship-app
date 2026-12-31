import { useCallback, useEffect, useState } from 'react'
import { db, errorText, loadClient } from './lib/supabase'
import { go, useRoute } from './lib/route'
import type { Membership, Role } from './lib/types'
import { Notice, TabBar } from './components/ui'
import Join from './screens/Join'
import Library from './screens/Library'
import AddSong from './screens/AddSong'
import SongDetail from './screens/SongDetail'
import Team from './screens/Team'

type Boot = 'loading' | 'no-config' | 'ready' | 'error'

type MemberRow = {
  team_id: string
  name: string
  parts: string[]
  role: Role
  teams: { name: string; invite_code: string } | { name: string; invite_code: string }[] | null
}

export default function App() {
  const [boot, setBoot] = useState<Boot>('loading')
  const [membership, setMembership] = useState<Membership | null>(null)
  const [error, setError] = useState('')
  const route = useRoute()

  // 로그인 상태와 내가 속한 팀을 서버에서 다시 읽습니다.
  const refresh = useCallback(async () => {
    const sb = db()
    const { data: sessionData } = await sb.auth.getSession()
    const user = sessionData.session?.user
    if (!user) {
      setMembership(null)
      return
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
    if (!row || !team) {
      setMembership(null)
      return
    }
    setMembership({
      teamId: row.team_id,
      teamName: team.name,
      inviteCode: team.invite_code,
      userId: user.id,
      myName: row.name,
      parts: row.parts,
      role: row.role,
    })
  }, [])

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

  if (!membership) {
    const code = route[0] === 'join' ? route[1] : undefined
    return (
      <div className="app">
        <Join
          code={code}
          onDone={async () => {
            await refresh()
            go('/songs')
          }}
        />
      </div>
    )
  }

  const [section, arg] = route
  let screen
  let tab: 'setlist' | 'songs' | 'team' | null = null

  if (section === 'songs' && arg === 'new') {
    screen = <AddSong me={membership} />
  } else if (section === 'songs' && arg) {
    screen = <SongDetail me={membership} songId={arg} />
  } else if (section === 'team') {
    screen = <Team me={membership} onChanged={refresh} />
    tab = 'team'
  } else if (section === 'setlist') {
    screen = (
      <main className="screen">
        <h1>콘티</h1>
        <div className="empty">
          <p>콘티 만들기는 다음 단계에서 열려요.</p>
          <p className="muted">먼저 곡 탭에서 우리 팀 곡과 악보를 등록해 두세요.</p>
          <a className="btn" href="#/songs">
            곡 탭으로 가기
          </a>
        </div>
      </main>
    )
    tab = 'setlist'
  } else {
    screen = <Library me={membership} />
    tab = 'songs'
  }

  return (
    <div className="app">
      {screen}
      {tab && <TabBar current={tab} />}
    </div>
  )
}
