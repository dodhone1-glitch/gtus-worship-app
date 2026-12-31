import { KEYS } from '../lib/types'

const MAX_KEYS = 3

// 전조가 있는 곡은 키를 'C-D'처럼 순서대로 이어 적습니다.
export default function KeyPicker({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (next: string) => void
}) {
  const keys = value.split('-')
  return (
    <div className="keypicker">
      {keys.map((k, i) => (
        <select
          key={i}
          id={i === 0 ? id : undefined}
          aria-label={i === 0 ? label : `${label}, ${i}번째 전조`}
          value={k}
          onChange={(e) => onChange(keys.map((x, j) => (j === i ? e.target.value : x)).join('-'))}
        >
          {KEYS.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ))}
      {keys.length < MAX_KEYS && (
        <button type="button" className="text-link" onClick={() => {
          // 같은 키가 겹치지 않도록 반음 위를 먼저 넣어 둡니다.
          const next = KEYS[(KEYS.indexOf(keys[keys.length - 1]) + 1) % KEYS.length]
          onChange([...keys, next].join('-'))
        }}>
          전조 추가
        </button>
      )}
      {keys.length > 1 && (
        <button type="button" className="text-link" onClick={() => onChange(keys.slice(0, -1).join('-'))}>
          전조 빼기
        </button>
      )}
    </div>
  )
}
