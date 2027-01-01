import { useEffect, useRef, useState } from 'react'

export const MIN_BPM = 40
export const MAX_BPM = 220
export const clampBpm = (n: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(n)))

// 박자 '6/8' → 한 마디 6박. 모르면 4박.
export const beatsOf = (meter?: string) => Number(meter?.split('/')[0]) || 4
// 6/8과 12/8은 점4분음표를 한 박으로 세므로, BPM 하나에 8분음표 셋을 냅니다.
export const clicksPerBeat = (meter?: string) => (/^(6|9|12)\/8$/.test(meter ?? '') ? 3 : 1)
// 화면이 잠깐 멈춰도 소리가 끊기지 않게 이만큼 앞서 예약합니다.
const AHEAD = 0.4
// 첫 박은 세게, 6/8과 12/8은 셋마다 한 번 더 짚습니다.
const accentOf = (beat: number, beats: number) => (beat === 0 ? 1568 : beats >= 6 && beat % 3 === 0 ? 1175 : 880)

// 화면 타이머는 흔들려서, 소리는 오디오 시계에 조금 미리 예약합니다.
export function useMetronome(bpm: number, beats: number, split: number) {
  const [running, setRunning] = useState(false)
  const [beat, setBeat] = useState(-1)
  const audio = useRef<AudioContext | null>(null)
  const speed = useRef(bpm)
  speed.current = bpm

  function close() {
    audio.current?.close().catch(() => undefined)
    audio.current = null
  }

  // 아이폰은 누른 순간에 소리를 열어야 해서, 버튼에서 바로 부릅니다.
  function start() {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    // 아이폰의 무음 스위치가 켜져 있어도 들리게 합니다(지원하는 버전만).
    if (session) session.type = 'playback'
    // 아이폰은 잠금이나 전화 뒤에 쓰던 소리 장치가 멈춰 있을 수 있어, 시작할 때마다 새로 엽니다.
    close()
    audio.current = new AudioContext()
    audio.current.resume().catch(() => undefined)
    setRunning(true)
  }

  useEffect(() => {
    const ctx = audio.current
    if (!running || !ctx) return
    const out = ctx.createGain()
    out.connect(ctx.destination)
    let next = ctx.currentTime + 0.05
    let count = 0
    const waiting: number[] = []
    const step = () => 60 / speed.current / split
    const tick = () => {
      // 늦었으면 지난 박은 건너뛰되, 박의 자리는 그대로 둡니다.
      while (next < ctx.currentTime) {
        next += step()
        count += 1
      }
      while (next < ctx.currentTime + AHEAD) {
        const at = count % beats
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.frequency.value = accentOf(at, beats)
        gain.gain.setValueAtTime(0.6, next)
        gain.gain.exponentialRampToValueAtTime(0.001, next + 0.05)
        osc.connect(gain).connect(out)
        osc.start(next)
        osc.stop(next + 0.06)
        waiting.push(window.setTimeout(() => setBeat(at), (next - ctx.currentTime) * 1000))
        if (waiting.length > 16) waiting.shift()
        next += step()
        count += 1
      }
    }
    tick()
    const timer = window.setInterval(tick, 25)
    // 다른 앱에 가거나 화면을 잠그면 멈춥니다. 돌아와서 '시작'을 누르면 됩니다.
    const hidden = () => document.hidden && setRunning(false)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', hidden)
      waiting.forEach((t) => window.clearTimeout(t))
      // 미리 예약해 둔 소리까지 바로 끊습니다.
      out.disconnect()
      setBeat(-1)
    }
  }, [running, beats, split])

  useEffect(() => close, [])

  return { running, beat, start, stop: () => setRunning(false) }
}
