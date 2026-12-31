// 유튜브 주소에서 영상 ID를 찾습니다. 유튜브가 아니면 null.
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^(www|m|music)\./, '')
    const path = u.pathname.split('/').filter(Boolean)
    let id: string | null | undefined
    if (host === 'youtu.be') id = path[0]
    else if (host === 'youtube.com') {
      id = u.searchParams.get('v') ?? (['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : null)
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}

export function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim())
}

// 링크에 적힌 시작 시각(t=90, t=1m30s)을 초로 바꿉니다. 없으면 0.
export function youtubeStart(url: string): number {
  try {
    const u = new URL(url)
    const t = u.searchParams.get('t') ?? u.searchParams.get('start') ?? ''
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t)
    return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  } catch {
    return 0
  }
}
