import type { Chart, SheetRef } from './types'

// 화면에 넘겨 보는 한 쪽: 어느 악보의 몇 번째 쪽인지
export type Sheet = { chart: Chart; index: number }

const startKey = (key: string) => key.split('-')[0]

// 연주 키의 악보, 없으면 시작 키가 같은 악보, 그것도 없으면 첫 악보
export const defaultChart = (charts: Chart[], key: string): Chart | undefined =>
  charts.find((c) => c.key === key) ?? charts.find((c) => startKey(c.key) === startKey(key)) ?? charts[0]

// 콘티에서 골라 둔 악보. 그사이 지워진 것은 뺍니다.
export const pickedSheets = (charts: Chart[], picks: SheetRef[]): Sheet[] =>
  picks.flatMap((s) => {
    const chart = charts.find((c) => c.id === s.c)
    return chart && (chart.kind === 'pdf' || s.p < chart.pages.length) ? [{ chart, index: s.p }] : []
  })
