import type { Note, Shape } from './notes'

export type Tool = 'pen' | 'hi' | 'text' | 'erase'
export type Point = { x: number; y: number }

export const PEN_WIDTH = 0.004
export const HI_WIDTH = 0.03
export const TEXT_SIZE = 0.06
const ERASE_REACH = 0.018
const MAX_NUMBERS = 3000

const round = (n: number) => Math.round(n * 10000) / 10000

// 점을 하나 잇습니다. 너무 가까운 점은 버려 저장 크기를 줄입니다.
export function extend(p: number[], at: Point): number[] {
  const n = p.length
  if (n >= MAX_NUMBERS || (n && Math.hypot(at.x - p[n - 2], at.y - p[n - 1]) < 0.0025)) return p
  return [...p, round(at.x), round(at.y)]
}

function fromSegment(at: Point, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const k = Math.max(0, Math.min(1, ((at.x - ax) * dx + (at.y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(at.x - ax - k * dx, at.y - ay - k * dy)
}

function touches(shape: Shape, at: Point): boolean {
  if (shape.t === 'text') {
    // 글자 폭은 대략 글자 크기의 0.8배로 봅니다.
    const width = shape.v.length * shape.s * 0.8
    return (
      at.x > shape.x - ERASE_REACH &&
      at.x < shape.x + width + ERASE_REACH &&
      at.y > shape.y - shape.s - ERASE_REACH &&
      at.y < shape.y + ERASE_REACH + shape.s * 0.2
    )
  }
  const { p, w } = shape
  for (let i = 0; i < p.length; i += 2) {
    const j = Math.min(i + 2, p.length - 2)
    if (fromSegment(at, p[i], p[i + 1], p[j], p[j + 1]) < ERASE_REACH + w / 2) return true
  }
  return false
}

// 지우개가 지나간 구간에 닿은 필기
export function hit(notes: Note[], from: Point, to: Point): Note[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / ERASE_REACH))
  return notes.filter((note) => {
    for (let i = 0; i <= steps; i++) {
      if (touches(note.data, { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })) return true
    }
    return false
  })
}
