import { Fragment, type ReactNode } from 'react'
import type { Section } from '../lib/form'

type IconName =
  | 'list' | 'note' | 'team' | 'plus' | 'back' | 'close' | 'search'
  | 'calendar' | 'camera' | 'image' | 'pdf' | 'pencil' | 'video' | 'next' | 'marker' | 'text' | 'eraser' | 'undo' | 'check' | 'metronome'

const PATHS: Record<IconName, ReactNode> = {
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  note: (
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.9c1.7.8 2.7 2.5 3 5.1" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  next: <path d="M9 5l7 7-7 7" />,
  marker: <path d="M9 14l-2 4h4l1.5-1.5M9 14l8-10 4 3.5-8.5 9zM4 21h16" />,
  text: <path d="M5 7V5h14v2M12 5v14M9 19h6" />,
  eraser: <path d="M8 19l-4.5-4.5L14 4l6 6-9 9zM9 9l6 6M8 19h12" />,
  undo: <path d="M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  metronome: <path d="M7 21l3-17h4l3 17zM8.5 15h7M12 15l6-9" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 16l5-5 4 4 3-3 6 6" />
    </>
  ),
  pdf: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6" />,
  pencil: <path d="M4 20l4-1L19 8l-3-3L5 16l-1 4zM14 7l3 3" />,
  video: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M10 9l5 3-5 3z" />
    </>
  ),
}

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  )
}

// 여러 개를 켜고 끄는 알약 모양 버튼 묶음 (파트, 태그)
export function PillGroup({
  options,
  selected,
  onToggle,
  labelId,
}: {
  options: string[]
  selected: string[]
  onToggle: (value: string) => void
  labelId: string
}) {
  return (
    <div className="pills" role="group" aria-labelledby={labelId}>
      {options.map((o) => {
        const on = selected.includes(o)
        return (
          <button
            key={o}
            type="button"
            className={on ? 'pill on' : 'pill'}
            aria-pressed={on}
            onClick={() => onToggle(o)}
          >
            {o}
          </button>
        )
      })}
    </div>
  )
}

export function toggleIn(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

// 송폼 칸: 절은 흰 칸, 후렴은 노란 칸, 브릿지는 남색 칸, 그 밖은 회색 칸
export function formKind(section: string): 'verse' | 'chorus' | 'bridge' | 'pre' | 'post' | 'etc' {
  if (section === 'PC') return 'pre'
  if (section === 'PoC') return 'post'
  const k = section.charAt(0)
  if (k === 'V') return 'verse'
  if (k === 'C') return 'chorus'
  if (k === 'B') return 'bridge'
  return 'etc'
}

export function FormChips({ form, size = 'md' }: { form: Section[]; size?: 'sm' | 'md' }) {
  return (
    <div className={`formchips ${size}`}>
      {form.map((s, i) => {
        const chip = <span className={`formchip ${formKind(s.t)}`}>{s.t}</span>
        // 작은 칸(목록)에는 번호를 붙이지 않습니다.
        return size === 'sm' ? (
          <Fragment key={i}>{chip}</Fragment>
        ) : (
          <span key={i} className="numbered">
            {chip}
            <span className="chipnum">{i + 1}</span>
          </span>
        )
      })}
    </div>
  )
}

export function TabBar({ current }: { current: 'setlist' | 'songs' | 'team' }) {
  const tabs = [
    { id: 'setlist', label: '콘티', icon: 'list' as const },
    { id: 'songs', label: '곡', icon: 'note' as const },
    { id: 'team', label: '팀', icon: 'team' as const },
  ]
  return (
    <nav className="tabbar" aria-label="주요 메뉴">
      {tabs.map((t) => (
        <a
          key={t.id}
          href={`#/${t.id}`}
          className={t.id === current ? 'tab on' : 'tab'}
          aria-current={t.id === current ? 'page' : undefined}
        >
          <Icon name={t.icon} />
          {t.label}
        </a>
      ))}
    </nav>
  )
}

export function Notice({ kind = 'error', children }: { kind?: 'error' | 'info'; children: ReactNode }) {
  return (
    <p className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  )
}
