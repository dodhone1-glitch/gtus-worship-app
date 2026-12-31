import type { Note, Shape } from './notes'

export type Tool = 'pen' | 'hi' | 'text' | 'erase'
export type Point = { x: number; y: number }

export const PEN_WIDTH = 0.004
export const HI_WIDTH = 0.03
export const TEXT_SIZE = 0.06
export const MIN_TEXT = 0.03
export const MAX_TEXT = 0.2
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

type Text = Extract<Shape, { t: 'text' }>
let ruler: CanvasRenderingContext2D | null = null

// 글자의 폭(쪽 너비를 1로 둔 비율)
export function textWidth(shape: Text): number {
  ruler ??= document.createElement('canvas').getContext('2d')
  if (!ruler) return shape.v.length * shape.s * 0.8
  ruler.font = '100px "Nanum Pen Script", cursive'
  return (ruler.measureText(shape.v).width / 100) * shape.s
}

export function textBox(shape: Text) {
  return { left: shape.x, right: shape.x + textWidth(shape), top: shape.y - shape.s * 0.8, bottom: shape.y + shape.s * 0.25 }
}

export function inText(shape: Text, at: Point, reach: number): boolean {
  const box = textBox(shape)
  return at.x > box.left - reach && at.x < box.right + reach && at.y > box.top - reach && at.y < box.bottom + reach
}

// 글자가 쪽 밖으로 나가지 않게 합니다. bottom은 쪽 너비를 1로 둔 쪽의 높이입니다.
export function fitted(shape: Text, bottom: number): Text {
  const x = Math.max(0, Math.min(1 - textWidth(shape), shape.x))
  const y = Math.max(shape.s * 0.8, Math.min(bottom - shape.s * 0.25, shape.y))
  return { ...shape, x: round(x), y: round(y) }
}

export function moved(shape: Text, from: Point, to: Point, bottom: number): Text {
  return fitted({ ...shape, x: shape.x + to.x - from.x, y: shape.y + to.y - from.y }, bottom)
}

// 크기를 바꿉니다. 오른쪽에 자리가 모자라면 왼쪽으로 밀립니다.
export function sized(shape: Text, scale: number, bottom: number): Text {
  const widest = (shape.s * 1) / (textWidth(shape) || 1)
  const s = Math.max(MIN_TEXT, Math.min(MAX_TEXT, Math.max(MIN_TEXT, widest), shape.s * scale))
  return fitted({ ...shape, s: round(s) }, bottom)
}

export const HANDLE = 0.032

// 크기 손잡이는 글자 오른쪽 아래 바깥에 두되, 누를 수 있게 쪽 안에 남깁니다.
export function handleAt(shape: Text, bottom: number): Point {
  const box = textBox(shape)
  return { x: Math.min(1 - HANDLE, box.right + HANDLE), y: Math.min(bottom - HANDLE, box.bottom + HANDLE) }
}

function touches(shape: Shape, at: Point): boolean {
  if (shape.t === 'text') return inText(shape, at, ERASE_REACH)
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
