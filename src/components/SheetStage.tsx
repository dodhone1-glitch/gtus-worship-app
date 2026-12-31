import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

export type Slide = { id: string; node: ReactNode }
type Zoom = { s: number; x: number; y: number }
type Point = { x: number; y: number }

const NONE: Zoom = { s: 1, x: 0, y: 0 }
const MAX_ZOOM = 4
const SLIDE_MS = 180

// 악보를 넘기고 확대하는 영역. 옆으로 밀면 넘기고, 두 손가락으로 벌리거나 두 번 누르면 확대합니다.
export default function SheetStage({
  prev,
  current,
  next,
  onTurn,
  onTap,
}: {
  prev: Slide | null
  current: Slide
  next: Slide | null
  onTurn: (step: 1 | -1) => void
  onTap: () => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  // 화면이 다시 그려지기 전에 손을 떼도 최신 값을 읽도록 ref에도 함께 둡니다.
  const [zoom, showZoom] = useState<Zoom>(NONE)
  const [drag, showDrag] = useState(0)
  const zoomRef = useRef(NONE)
  const dragRef = useRef(0)
  const setZoom = (z: Zoom) => showZoom((zoomRef.current = z))
  const setDrag = (d: number) => showDrag((dragRef.current = d))
  const [sliding, setSliding] = useState(false)
  const points = useRef(new Map<number, Point>())
  const gesture = useRef({ start: { x: 0, y: 0 }, at: 0, zoom: NONE, span: 0, mid: { x: 0, y: 0 }, moved: false })
  const tap = useRef({ timer: 0, at: 0 })
  const turning = useRef(0)

  // 다른 쪽으로 바뀌면 확대를 풉니다.
  useEffect(() => setZoom(NONE), [current.id])
  useEffect(
    () => () => {
      window.clearTimeout(tap.current.timer)
      window.clearTimeout(turning.current)
    },
    [],
  )

  function turn(step: 1 | -1) {
    if (turning.current || !(step === 1 ? next : prev) || !stage.current) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setSliding(!still)
    setDrag(still ? 0 : -step * stage.current.clientWidth)
    turning.current = window.setTimeout(
      () => {
        turning.current = 0
        setSliding(false)
        setDrag(0)
        onTurn(step)
      },
      still ? 0 : SLIDE_MS,
    )
  }

  // 키보드와 블루투스 페이지 넘김 페달
  const keys = useRef((_: KeyboardEvent) => {})
  keys.current = (e) => {
    if (e.target instanceof HTMLSelectElement) return
    if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1)
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1)
    else if (e.key === 'Enter' && e.target === stage.current) onTap()
    else return
    e.preventDefault()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 화면 가운데를 0으로 하는 좌표
  function at(e: PointerEvent): Point {
    const box = stage.current!.getBoundingClientRect()
    return { x: e.clientX - box.left - box.width / 2, y: e.clientY - box.top - box.height / 2 }
  }

  // 확대한 악보가 화면 밖으로 완전히 밀려나지 않게 합니다.
  function clamp(z: Zoom): Zoom {
    const sheet = stage.current?.querySelector<HTMLElement>('.slide.now .sheet:not([hidden])')
    if (!sheet || z.s <= 1) return NONE
    const mx = Math.max(0, (sheet.offsetWidth * z.s - stage.current!.clientWidth) / 2)
    const my = Math.max(0, (sheet.offsetHeight * z.s - stage.current!.clientHeight) / 2)
    return { s: z.s, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) }
  }

  // 손가락 수가 바뀔 때마다 기준점을 다시 잡습니다.
  function rebase() {
    const [a, b] = [...points.current.values()]
    if (!a) return
    const g = gesture.current
    g.zoom = zoomRef.current
    g.start = a
    if (b) {
      g.span = Math.hypot(a.x - b.x, a.y - b.y)
      g.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      g.moved = true
      setDrag(0)
    }
  }

  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button') || turning.current || points.current.size >= 2) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (points.current.size === 0) {
      gesture.current.moved = false
      gesture.current.at = e.timeStamp
    }
    points.current.set(e.pointerId, at(e))
    rebase()
  }

  function move(e: PointerEvent) {
    if (!points.current.has(e.pointerId)) return
    points.current.set(e.pointerId, at(e))
    const [a, b] = [...points.current.values()]
    const g = gesture.current
    if (b) {
      const s = Math.min(MAX_ZOOM, Math.max(1, (g.zoom.s * Math.hypot(a.x - b.x, a.y - b.y)) / (g.span || 1)))
      const k = s / g.zoom.s
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      setZoom(clamp({ s, x: mid.x - (g.mid.x - g.zoom.x) * k, y: mid.y - (g.mid.y - g.zoom.y) * k }))
      return
    }
    const dx = a.x - g.start.x
    const dy = a.y - g.start.y
    if (Math.hypot(dx, dy) > 10) g.moved = true
    if (!g.moved) return
    if (g.zoom.s > 1) setZoom(clamp({ s: g.zoom.s, x: g.zoom.x + dx, y: g.zoom.y + dy }))
    // 더 넘길 쪽이 없으면 조금만 따라옵니다.
    else setDrag((dx > 0 ? prev : next) ? dx : dx / 4)
  }

  function up(e: PointerEvent, cancelled = false) {
    if (!points.current.delete(e.pointerId)) return
    if (points.current.size > 0) return rebase()
    const g = gesture.current
    // 살짝 스친 두 손가락 때문에 넘기기가 막히지 않게, 거의 1배면 원래대로 돌립니다.
    if (zoomRef.current.s > 1 && zoomRef.current.s < 1.15) setZoom(NONE)
    if (g.moved) {
      const drag = dragRef.current
      if (zoomRef.current.s > 1 || drag === 0) return
      const width = stage.current!.clientWidth
      const quick = e.timeStamp - g.at < 300 && Math.abs(drag) > 30
      const step = drag < 0 ? 1 : -1
      if (!cancelled && (quick || Math.abs(drag) > width / 4) && (step === 1 ? next : prev)) turn(step)
      else {
        setSliding(true)
        setDrag(0)
        window.setTimeout(() => setSliding(false), SLIDE_MS)
      }
      return
    }
    if (cancelled) return
    // 한 번 누르면 위아래 막대, 두 번 누르면 확대
    window.clearTimeout(tap.current.timer)
    if (e.timeStamp - tap.current.at < 280) {
      tap.current.at = 0
      const p = at(e)
      setZoom(zoomRef.current.s > 1 ? NONE : clamp({ s: 2.2, x: p.x * -1.2, y: p.y * -1.2 }))
    } else {
      tap.current.at = e.timeStamp
      tap.current.timer = window.setTimeout(onTap, 280)
    }
  }

  const slides = [
    prev && { ...prev, offset: -1 },
    { ...current, offset: 0 },
    next && { ...next, offset: 1 },
  ]

  return (
    <div
      ref={stage}
      className="stage"
      tabIndex={0}
      aria-label="악보. 좌우 화살표로 넘기고, 엔터로 위아래 막대를 켜고 끕니다"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
    >
      {slides.map(
        (slide) =>
          slide && (
            <div
              key={slide.id}
              className={slide.offset === 0 ? 'slide now' : 'slide'}
              aria-hidden={slide.offset !== 0}
              style={{
                transform: `translateX(calc(${slide.offset * 100}% + ${drag}px))`,
                transition: sliding ? `transform ${SLIDE_MS}ms ease-out` : 'none',
              }}
            >
              <div
                className="zoom"
                style={slide.offset === 0 ? { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` } : undefined}
              >
                {slide.node}
              </div>
            </div>
          ),
      )}
    </div>
  )
}
