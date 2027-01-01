// 필기 색. 펜 색은 글자에도 씁니다.
export type Ink = 'pen' | 'hi'

export const COLORS: Record<Ink, { value: string; name: string }[]> = {
  pen: [
    { value: '#c92a1e', name: '빨강' },
    { value: '#2b4bd8', name: '파랑' },
    { value: '#15803d', name: '초록' },
    { value: '#c2410c', name: '주황' },
    { value: '#7c3aed', name: '보라' },
    { value: '#17233f', name: '검정' },
  ],
  hi: [
    { value: '#ffe14a', name: '노랑' },
    { value: '#a9bbfa', name: '파랑' },
    { value: '#a7f3a0', name: '초록' },
    { value: '#ffc48a', name: '주황' },
    { value: '#f9b4dc', name: '분홍' },
    { value: '#dcc2ff', name: '보라' },
  ],
}

// 색을 고르지 않았을 때: 내 필기는 빨강과 노랑, 팀 필기는 파랑과 연파랑
export const defaultColor = (ink: Ink, team: boolean) => COLORS[ink][team ? 1 : 0].value

// 저장된 값이 색 모양일 때만 씁니다.
export const safeColor = (c: unknown): string | undefined =>
  typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined

// 직접 고른 진한 색을 형광펜에 그대로 쓰면 악보가 가려져 흰색을 섞습니다. 옅은 색은 그대로 둡니다.
export const lighten = (hex: string) => {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  if (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] >= 160) return hex
  return `#${rgb.map((v) => Math.round((v + 255) / 2).toString(16).padStart(2, '0')).join('')}`
}

const KEY = 'note-colors'
export type Picked = Partial<Record<`${'mine' | 'team'}-${Ink}`, string>>

export function savedColors(): Picked {
  try {
    const saved = (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, unknown>
    return Object.fromEntries(Object.entries(saved).filter(([, c]) => safeColor(c))) as Picked
  } catch {
    return {}
  }
}

export function keepColors(picked: Picked): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(picked))
  } catch {
    /* 저장이 막혀 있으면 이번에만 씁니다 */
  }
}
