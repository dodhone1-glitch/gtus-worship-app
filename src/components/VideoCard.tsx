import { isWebUrl, youtubeId } from '../lib/video'
import { Icon } from './ui'

// 참고 영상: 유튜브는 썸네일을 먼저 보여 주고, 아래에 어느 찬양팀 영상인지 적습니다.
export default function VideoCard({ url, team }: { url: string; team: string }) {
  if (!isWebUrl(url)) return null
  const id = youtubeId(url)
  return (
    <a className="video-card" href={url} target="_blank" rel="noreferrer">
      {id && <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />}
      <span className="video-caption">
        <Icon name="video" size={20} />
        {team || '영상 열기'}
      </span>
    </a>
  )
}
