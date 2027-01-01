import { useEffect, useRef } from 'react'
import { COLORS, lighten, type Ink } from '../lib/colors'

// 필기 도구 위의 색 고르기. 마지막 칸에서는 아무 색이나 고를 수 있습니다.
export default function ColorRow({ ink, color, onPick }: { ink: Ink; color: string; onPick: (color: string) => void }) {
  const custom = useRef<HTMLInputElement>(null)
  const pick = useRef(onPick)
  pick.current = onPick
  const own = !COLORS[ink].some((c) => c.value === color)

  // 색 창에서 끌어 보는 동안이 아니라 다 고른 뒤에 한 번만 적용합니다(React의 onChange는 끌 때마다 옵니다).
  useEffect(() => {
    const input = custom.current
    if (!input) return
    const done = () => pick.current(ink === 'hi' ? lighten(input.value) : input.value)
    input.addEventListener('change', done)
    return () => input.removeEventListener('change', done)
  }, [ink])

  return (
    <div className="draw-row swatches" role="group" aria-label={ink === 'hi' ? '형광펜 색' : '펜과 글자 색'}>
      {COLORS[ink].map((c) => (
        <button key={c.value} type="button" className="swatch" aria-label={c.name} aria-pressed={color === c.value} onClick={() => onPick(c.value)}>
          <span style={{ background: c.value }} />
        </button>
      ))}
      <label className={own ? 'swatch on' : 'swatch'}>
        <span className="any" style={own ? { background: color } : undefined} />
        <span className="sr-only">다른 색 고르기</span>
        {/* 열기 직전에 지금 색을 맞춰 둬야, 전에 골랐던 색을 다시 골라도 적용됩니다. */}
        <input ref={custom} type="color" defaultValue={color} onClick={(e) => (e.currentTarget.value = color)} />
      </label>
    </div>
  )
}
