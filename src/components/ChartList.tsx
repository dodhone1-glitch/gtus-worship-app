import type { ReactNode } from 'react'
import type { Chart } from '../lib/types'
import { Icon } from './ui'

export const chartLabel = (c: Chart) => (c.kind === 'pdf' ? `${c.key}키, PDF` : `${c.key}키, ${c.pages.length}쪽`)

// 올려 둔 악보 목록. 곡 화면은 보기만, 곡 정보 수정 화면은 action으로 지우기 단추를 붙입니다.
export default function ChartList({
  charts,
  urls,
  onView,
  action,
}: {
  charts: Chart[]
  urls: Record<string, string>
  onView?: (chart: Chart) => void
  action?: (chart: Chart) => ReactNode
}) {
  return (
    <ul className="charts">
      {charts.map((c) => {
        const first = urls[c.pages[0]]
        const label = chartLabel(c)
        const picture = first ? <img src={first} alt="" loading="lazy" /> : <Icon name="image" size={32} />
        return (
          <li key={c.id}>
            {c.kind === 'pdf' && !onView ? (
              <a className="chart-thumb" href={first} target="_blank" rel="noreferrer" aria-label={`${label} 열기`}>
                <Icon name="pdf" size={32} />
              </a>
            ) : onView ? (
              <button type="button" className="chart-thumb" onClick={() => onView(c)} aria-label={`${label} 보기`}>
                {c.kind === 'pdf' ? <Icon name="pdf" size={32} /> : picture}
              </button>
            ) : (
              <span className="chart-thumb">{picture}</span>
            )}
            <span className="row-title">{label}</span>
            {action?.(c)}
          </li>
        )
      })}
    </ul>
  )
}
