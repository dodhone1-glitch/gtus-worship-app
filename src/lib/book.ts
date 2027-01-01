// 악보를 A3 가로 면에 배치하고, 면을 그림으로 그려 PDF 파일로 묶습니다.
// 휴대폰의 인쇄 창은 용지와 방향을 마음대로 정하지 못해서 파일을 직접 만듭니다.
import { formKind } from '../components/ui'
import type { Section } from './form'
import type { Shape } from './notes'

// A3 가로, 180dpi
const MM = 180 / 25.4
export const FACE_W = Math.round(420 * MM)
export const FACE_H = Math.round(297 * MM)
export const PER_FACE = 2
export const MAX_PER_FACE = 3

// 한 곡의 머리글: 같은 곡의 악보가 나란히 있으면 한 번만 씁니다.
export type SongHead = { itemId: string; no: number; title: string; key: string; originalKey: string; form: Section[]; memo: string; credit: string }
export type Placed = { head: SongHead; page: number; pages: number; image: HTMLImageElement; notes: Shape[] }

// 기본 배치: 콘티 순서대로 한 면에 2장. 2장 넘는 곡이 걸리면 3장까지 담아 곡이 덜 갈라지게 합니다.
export function autoFaces(leaves: { id: string; itemId: string }[]): string[][] {
  const all: string[][] = []
  leaves.forEach((leaf, i) => {
    if (i > 0 && leaves[i - 1].itemId === leaf.itemId) all[all.length - 1].push(leaf.id)
    else all.push([leaf.id])
  })
  // 한 면에 다 못 담는 곡은 고르게 나눕니다(4장은 2+2, 5장은 3+2).
  const songs = all.flatMap((song) => {
    const count = Math.ceil(song.length / MAX_PER_FACE)
    let from = 0
    return Array.from({ length: count }, (_, i) => {
      const size = Math.ceil((song.length - from) / (count - i))
      const part = { ids: song.slice(from, from + size), many: song.length > 1 }
      from += size
      return part
    })
  })
  const faces: string[][] = []
  let face: string[] = []
  let multi = false
  const close = () => {
    if (face.length > 0) faces.push(face)
    face = []
    multi = false
  }
  for (const { ids: song, many } of songs) {
    const room = multi || many ? MAX_PER_FACE : PER_FACE
    if (face.length > 0 && face.length + song.length > room) close()
    for (const id of song) {
      if (face.length === MAX_PER_FACE) close()
      face.push(id)
      multi ||= many
    }
    if (face.length >= (multi ? MAX_PER_FACE : PER_FACE)) close()
  }
  close()
  return faces
}

const FONT = "'IBM Plex Sans KR', system-ui, sans-serif"
const HAND = "'Nanum Pen Script', cursive"
const INK = '#17233f'
const SUB = '#566079'
const PEN = '#2b4bd8'
const CHIPS = { verse: '#ffffff', chorus: '#ffe14a', pre: '#fff6c2', post: '#fff6c2', bridge: INK, etc: '#e3e7ef' }

// 글꼴을 받아 두어야 그림에 같은 글씨가 나옵니다. 못 받으면 기기 글꼴로 그립니다.
export async function loadFonts(text: string, hand: string): Promise<void> {
  const wait = new Promise((done) => window.setTimeout(done, 4000))
  const all = Promise.all([
    document.fonts.load(`700 40px ${FONT}`, text || ' '),
    document.fonts.load(`500 40px ${FONT}`, text || ' '),
    document.fonts.load(`40px ${HAND}`, hand || ' '),
  ]).catch(() => undefined)
  await Promise.race([all, wait])
}

// 넘치면 뒤를 …로 줄입니다.
function clip(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text
  let cut = text
  while (cut && g.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
  return `${cut}…`
}

function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

function chips(g: CanvasRenderingContext2D, form: Section[], x: number, y: number, width: number) {
  if (form.length === 0) return
  const gap = 1 * MM
  // 한 줄에 안 들어가면 두 줄로 나눕니다.
  let rows = 1
  let per = form.length
  let w = Math.min(11 * MM, (width - gap * (per - 1)) / per)
  if (w < 7 * MM) {
    rows = 2
    per = Math.ceil(form.length / 2)
    w = Math.min(11 * MM, (width - gap * (per - 1)) / per)
  }
  const h = rows === 1 ? 8 * MM : 5.5 * MM
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  form.forEach((s, i) => {
    const kind = formKind(s.t)
    const cx = x + (i % per) * (w + gap)
    const cy = y + Math.floor(i / per) * (h + gap)
    box(g, cx, cy, w, h, 1.2 * MM)
    g.fillStyle = CHIPS[kind]
    g.fill()
    g.setLineDash(kind === 'post' ? [6, 4] : [])
    g.lineWidth = 2
    g.strokeStyle = kind === 'etc' ? CHIPS.etc : INK
    g.stroke()
    g.setLineDash([])
    g.fillStyle = kind === 'bridge' ? '#ffffff' : INK
    g.font = `700 ${Math.min(h * 0.55, w * 0.42)}px ${FONT}`
    g.fillText(s.t, cx + w / 2, cy + h / 2, w)
  })
  g.textAlign = 'left'
  g.textBaseline = 'alphabetic'
}

const HEAD_H = 30 * MM

function head(g: CanvasRenderingContext2D, song: SongHead, part: string, x: number, y: number, width: number) {
  g.fillStyle = INK
  g.font = `700 ${5.5 * MM}px ${FONT}`
  const key = `${song.key}키${song.key !== song.originalKey ? ` (원키 ${song.originalKey})` : ''}`
  const keyWidth = g.measureText(key).width
  g.textAlign = 'right'
  g.fillText(key, x + width, y + 5.5 * MM)
  g.textAlign = 'left'
  // 제목이 길어도 쪽 번호는 남깁니다.
  const room = width - keyWidth - 4 * MM - g.measureText(part).width
  g.fillText(`${clip(g, `${song.no}. ${song.title}`, room)}${part}`, x, y + 5.5 * MM)
  chips(g, song.form, x, y + 8 * MM, width)
  const memos = [song.memo, ...song.form.map((s, i) => (s.memo ? `${i + 1}. ${s.t} ${s.memo}` : ''))]
  g.fillStyle = SUB
  g.font = `500 ${3.4 * MM}px ${FONT}`
  // 메모는 두 줄까지, 저작권 표기는 잘리지 않게 따로 씁니다.
  const [first, rest] = wrap(g, memos.filter(Boolean).join(' / ').replace(/\s+/g, ' '), width)
  g.fillText(first, x, y + 20.5 * MM)
  g.fillText(clip(g, rest, width), x, y + 24.5 * MM)
  g.fillText(clip(g, song.credit, width), x, y + 28.5 * MM)
}

// 첫 줄에 들어가는 만큼과 나머지로 나눕니다.
function wrap(g: CanvasRenderingContext2D, text: string, width: number): [string, string] {
  if (g.measureText(text).width <= width) return [text, '']
  let end = text.length
  while (end > 1 && g.measureText(text.slice(0, end)).width > width) end--
  const space = text.lastIndexOf(' ', end)
  if (space > end * 0.6) end = space
  return [text.slice(0, end), text.slice(end).trim()]
}

// 팀 필기(파랑). 좌표는 쪽 너비를 1000으로 둔 값이고, 악보를 좁히면 필기도 같이 좁아집니다.
function draw(g: CanvasRenderingContext2D, notes: Shape[], x: number, y: number, w: number, h: number, ratio: number) {
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  g.translate(x, y)
  g.scale(w / 1000, h / (1000 / ratio))
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // 형광펜을 먼저 곱하기로 겹쳐 글씨가 비치게 합니다.
  for (const marker of [true, false]) {
    g.globalCompositeOperation = marker ? 'multiply' : 'source-over'
    for (const s of notes) {
      if ((s.t === 'hi') !== marker) continue
      if (s.t === 'text') {
        g.fillStyle = PEN
        g.font = `${s.s * 1000}px ${HAND}`
        g.fillText(s.v, s.x * 1000, s.y * 1000)
        continue
      }
      g.strokeStyle = marker ? '#a9bbfa' : PEN
      g.lineWidth = s.w * 1000
      g.beginPath()
      g.moveTo(s.p[0] * 1000, s.p[1] * 1000)
      if (s.p.length === 2) g.lineTo(s.p[0] * 1000 + 0.1, s.p[1] * 1000)
      for (let i = 2; i < s.p.length; i += 2) g.lineTo(s.p[i] * 1000, s.p[i + 1] * 1000)
      g.stroke()
    }
  }
  g.restore()
}

// 한 면을 그립니다.
export function drawFace(canvas: HTMLCanvasElement, sheets: Placed[], title: string, page: string) {
  canvas.width = FACE_W
  canvas.height = FACE_H
  const g = canvas.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, FACE_W, FACE_H)
  const edge = 8 * MM
  const gap = 5 * MM
  g.fillStyle = SUB
  g.font = `500 ${3.4 * MM}px ${FONT}`
  g.textAlign = 'right'
  g.fillText(page, FACE_W - edge, edge + 2.5 * MM)
  g.textAlign = 'left'
  g.fillText(clip(g, title.replace(/\s+/g, ' '), FACE_W - edge * 2 - 30 * MM), edge, edge + 2.5 * MM)

  const top = edge + 5 * MM
  const imageTop = top + HEAD_H
  const height = FACE_H - edge - imageTop
  const room = FACE_W - edge * 2 - gap * (sheets.length - 1)
  const ratios = sheets.map((s) => s.image.naturalWidth / s.image.naturalHeight || 0.7)
  const natural = ratios.reduce((sum, r) => sum + r * height, 0)
  // 3장일 때만 좌우를 좁혀 담습니다(70%까지). 그래도 넘치면 전체를 줄입니다.
  const least = sheets.length >= 3 ? 0.7 : 1
  const squeeze = Math.max(least, Math.min(1, room / natural))
  const shrink = Math.min(1, room / (natural * squeeze))
  const widths = ratios.map((r) => r * height * squeeze * shrink)
  const h = height * shrink

  let x = (FACE_W - widths.reduce((a, b) => a + b, 0) - gap * (sheets.length - 1)) / 2
  let i = 0
  while (i < sheets.length) {
    const first = sheets[i]
    let end = i + 1
    while (end < sheets.length && sheets[end].head.itemId === first.head.itemId) end++
    const group = sheets.slice(i, end)
    const width = widths.slice(i, end).reduce((a, b) => a + b, 0) + gap * (group.length - 1)
    // 곡의 악보가 여러 면에 나뉘면 몇 쪽인지 적습니다.
    const part = group.length < first.pages ? ` (${group.map((s) => s.page).join(', ')}/${first.pages}쪽)` : ''
    head(g, first.head, part, x, top, width)
    group.forEach((s, n) => {
      const w = widths[i + n]
      g.drawImage(s.image, x, imageTop, w, h)
      draw(g, s.notes, x, imageTop, w, h, ratios[i + n])
      g.strokeStyle = '#dce1ea'
      g.lineWidth = 2
      g.strokeRect(x, imageTop, w, h)
      x += w + gap
    })
    i = end
  }
}

// 면 그림(JPEG)들을 A3 가로 PDF 한 파일로 묶습니다.
export function makePdf(faces: Blob[]): Blob {
  const parts: (string | Blob)[] = []
  const offsets: number[] = []
  let length = 0
  const push = (part: string | Blob) => {
    parts.push(part)
    length += typeof part === 'string' ? part.length : part.size
  }
  const object = (body: () => void) => {
    offsets.push(length)
    push(`${offsets.length} 0 obj\n`)
    body()
    push('\nendobj\n')
  }
  const [w, h] = [1190.55, 841.89]
  push('%PDF-1.4\n')
  object(() => push('<< /Type /Catalog /Pages 2 0 R >>'))
  // 면마다 쪽, 내용, 그림 세 개를 씁니다.
  object(() => push(`<< /Type /Pages /Count ${faces.length} /Kids [${faces.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`))
  faces.forEach((face, i) => {
    const page = 3 + i * 3
    object(() =>
      push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`),
    )
    const content = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`
    object(() => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`))
    object(() => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${FACE_W} /Height ${FACE_H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${face.size} >>\nstream\n`,
      )
      push(face)
      push('\nendstream')
    })
  })
  const start = length
  const rows = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${rows}`)
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
