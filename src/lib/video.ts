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
