import { memo } from 'react'
import type { Shape } from '../lib/notes'
import { handleAt, textBox, HANDLE } from '../lib/draw'
import { safeColor } from '../lib/colors'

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
const Mark = memo(function Mark({ s, team }: { s: Shape; team: boolean }) {
  const name = team ? 'team' : undefined
  // 고른 색이 없으면 CSS의 기본색을 씁니다.
  const color = safeColor(s.c)
  if (s.t === 'text') {
    return (
      <text className={name} style={{ fill: color }} x={s.x * U} y={s.y * U} fontSize={s.s * U}>
        {s.v}
      </text>
    )
  }
  return <path className={name} style={{ stroke: color }} d={path(s.p)} strokeWidth={s.w * U} />
})

// 고른 글자의 테두리와 크기 조절 손잡이
function Selection({ s, bottom }: { s: Extract<Shape, { t: 'text' }>; bottom: number }) {
  const box = textBox(s)
  const handle = handleAt(s, bottom)
  return (
    <g className="pick">
      <rect x={box.left * U} y={box.top * U} width={(box.right - box.left) * U} height={(box.bottom - box.top) * U} />
      <circle cx={handle.x * U} cy={handle.y * U} r={HANDLE * U} />
    </g>
  )
}

export type Item = { data: Shape; shared: boolean }

// 형광펜은 글씨가 비치도록 곱하기로 겹치고, 펜과 글자는 그 위에 올립니다. 팀 필기는 파랑입니다.
export default function NotesLayer({ items, ratio, selected }: { items: Item[]; ratio: number; selected?: Shape }) {
  const view = `0 0 ${U} ${U / ratio}`
  return (
    <>
      <svg className="notes hi" viewBox={view} aria-hidden="true">
        {items.map((x, i) => x.data.t === 'hi' && <Mark key={i} s={x.data} team={x.shared} />)}
      </svg>
      <svg className="notes" viewBox={view} aria-hidden="true">
        {items.map((x, i) => x.data.t !== 'hi' && <Mark key={i} s={x.data} team={x.shared} />)}
        {selected?.t === 'text' && <Selection s={selected} bottom={1 / ratio} />}
      </svg>
    </>
  )
}
