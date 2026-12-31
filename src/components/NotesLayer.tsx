import { memo } from 'react'
import type { Shape } from '../lib/notes'

// 쪽 너비를 1000으로 둔 좌표에 그립니다.
const U = 1000

function path(p: number[]): string {
  let d = `M${p[0] * U} ${p[1] * U}`
  // 점 하나만 찍은 것도 보이게 아주 짧은 선을 긋습니다.
  if (p.length === 2) return `${d}l0.1 0`
  for (let i = 2; i < p.length; i += 2) d += `L${p[i] * U} ${p[i + 1] * U}`
  return d
}

// 저장된 획은 바뀌지 않으므로, 새 획을 그리는 동안 다시 계산하지 않습니다.
const Mark = memo(function Mark({ s }: { s: Shape }) {
  if (s.t === 'text') {
    return (
      <text x={s.x * U} y={s.y * U} fontSize={s.s * U}>
        {s.v}
      </text>
    )
  }
  return <path d={path(s.p)} strokeWidth={s.w * U} />
})

// 형광펜은 글씨가 비치도록 곱하기로 겹치고, 펜과 글자는 그 위에 빨간색으로 올립니다.
export default function NotesLayer({ shapes, ratio }: { shapes: Shape[]; ratio: number }) {
  const box = `0 0 ${U} ${U / ratio}`
  return (
    <>
      <svg className="notes hi" viewBox={box} aria-hidden="true">
        {shapes.map((s, i) => s.t === 'hi' && <Mark key={i} s={s} />)}
      </svg>
      <svg className="notes" viewBox={box} aria-hidden="true">
        {shapes.map((s, i) => s.t !== 'hi' && <Mark key={i} s={s} />)}
      </svg>
    </>
  )
}
