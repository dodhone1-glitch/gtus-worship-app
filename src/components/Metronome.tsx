import { useRef, useState } from 'react'
import { beatsOf, clampBpm, clicksPerBeat, MAX_BPM, MIN_BPM, useMetronome } from '../lib/metronome'

const DEFAULT_BPM = 80

function savedBpm(songId: string): number {
  try {
    return clampBpm(Number(localStorage.getItem(`bpm:${songId}`)) || DEFAULT_BPM)
  } catch {
    return DEFAULT_BPM
  }
}

// 악보 위의 메트로놈. 곡마다 맞춘 빠르기는 이 휴대폰에만 남습니다.
export default function Metronome({ songId, meter }: { songId: string; meter?: string }) {
  const [bpm, setBpm] = useState(() => savedBpm(songId))
  const beats = beatsOf(meter)
  const { running, beat, start, stop } = useMetronome(bpm, beats, clicksPerBeat(meter))
  const taps = useRef<number[]>([])

  function change(value: number) {
    const next = clampBpm(value)
    setBpm(next)
    try {
      localStorage.setItem(`bpm:${songId}`, String(next))
    } catch {
      /* 저장이 막혀 있으면 이번에만 씁니다 */
    }
  }

  // 박에 맞춰 두 번 이상 누르면 그 빠르기가 됩니다.
  function tap() {
    const now = performance.now()
    const last = taps.current[taps.current.length - 1]
    taps.current = last && now - last < 2000 ? [...taps.current.slice(-4), now] : [now]
    const list = taps.current
    if (list.length > 1) change(60000 / ((list[list.length - 1] - list[0]) / (list.length - 1)))
  }

  return (
    <div className="metro" role="group" aria-label="메트로놈">
      <div className="metro-row">
        <button type="button" className="metro-step" onClick={() => change(bpm - 1)} disabled={bpm <= MIN_BPM} aria-label="1 느리게">
          −
        </button>
        <p className="metro-bpm">
          <strong>{bpm}</strong>
          <span>BPM</span>
        </p>
        <button type="button" className="metro-step" onClick={() => change(bpm + 1)} disabled={bpm >= MAX_BPM} aria-label="1 빠르게">
          +
        </button>
        <button type="button" className="btn small ghost" onPointerDown={tap} onKeyDown={(e) => !e.repeat && (e.key === 'Enter' || e.key === ' ') && tap()}>
          박 두드리기
        </button>
        <button type="button" className="btn small metro-play" onClick={running ? stop : start}>
          {running ? '멈춤' : '시작'}
        </button>
      </div>
      <div className="metro-beats" aria-hidden="true">
        {Array.from({ length: beats }, (_, i) => (
          <span key={i} className={i === beat ? 'on' : undefined} />
        ))}
      </div>
    </div>
  )
}
