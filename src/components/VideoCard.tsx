import { useState } from 'react'
import { isWebUrl, youtubeId, youtubeStart } from '../lib/video'
import { Icon } from './ui'

// 참고 영상: 유튜브는 썸네일을 누르면 이 화면에서 바로 재생합니다. 다른 링크는 새 창으로 엽니다.
// 주소가 바뀌면 재생을 처음부터 해야 하므로 쓰는 쪽에서 key={url}을 줍니다.
export default function VideoCard({ url, team }: { url: string; team: string }) {
  const [playing, setPlaying] = useState(false)
  if (!isWebUrl(url)) return null
  const id = youtubeId(url)
  const name = team || '참고 영상'

  if (!id) {
    return (
      <a className="video-card" href={url} target="_blank" rel="noreferrer">
        <span className="video-caption">
          <Icon name="video" size={20} />
          {team || '영상 열기'}
        </span>
      </a>
    )
  }

  return (
    <div className="video-card">
      {playing ? (
        <iframe
          className="video-frame"
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&start=${youtubeStart(url)}`}
          title={`${name} 영상`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" className="video-play" onClick={() => setPlaying(true)} aria-label={`${name} 영상 재생`}>
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
          <span className="video-play-mark" aria-hidden="true" />
        </button>
      )}
      <span className="video-caption">
        <Icon name="video" size={20} />
        <span className="video-team">{name}</span>
        <a className="text-link" href={url} target="_blank" rel="noreferrer">
          유튜브에서 열기
        </a>
      </span>
    </div>
  )
}
