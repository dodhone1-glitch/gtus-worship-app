// 송폼: 곡이 진행되는 구간 순서입니다. 구간마다 메모를 붙일 수 있습니다.
export type Section = { t: string; memo: string }

export const SECTIONS = ['I', 'V1', 'V2', 'V3', 'V4', 'PC', 'C', 'PoC', 'B', '간주', '키업', '기도', 'O']
export const SECTION_NAMES: Record<string, string> = {
  I: '전주',
  PC: '프리코러스',
  C: '후렴',
  PoC: '포스트코러스',
  B: '브릿지',
  O: '후주',
}

export function sectionName(t: string): string {
  if (/^V\d+$/.test(t)) return `${t.slice(1)}절`
  return SECTION_NAMES[t] ?? t
}
