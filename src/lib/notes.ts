import { useEffect, useState } from 'react'
import { db } from './supabase'
import { read, update } from './store'
import { newId } from './id'

// 좌표는 쪽 너비를 1로 둔 비율이라 화면 크기가 달라도 같은 자리에 보입니다.
// c는 고른 색(#rrggbb). 없으면 내 필기는 빨강, 팀 필기는 파랑입니다.
export type Shape =
  | { t: 'pen' | 'hi'; w: number; p: number[]; c?: string }
  | { t: 'text'; x: number; y: number; s: number; v: string; c?: string }
// shared면 팀 필기(파란 펜), 아니면 내 필기(빨간 펜)
export type Note = { id: string; chart_id: string; team_id: string; page: number; data: Shape; shared: boolean }

// 휴대폰에 먼저 저장하고, 연결될 때 서버에 보냅니다. add와 del은 아직 못 보낸 것입니다.
type ChartNotes = { rows: Note[]; add: string[]; del: string[] }
type Book = Record<string, ChartNotes>

// 화면이 보는 사본. 원본은 IndexedDB이고, 고칠 때마다 원본을 읽어 고쳐 씁니다.
const books = new Map<string, Book>()
// 저장하지 못한 고침. 다음에 저장이 될 때 다시 적용합니다.
const unsaved = new Map<string, ((all: Book) => void)[]>()
const listeners = new Set<() => void>()
// 받는 도중에 지워졌다는 소식이 온 필기. 뒤늦게 온 답에서 뺍니다.
const erased = new Set<string>()
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('gtus-notes')
// 서버와 주고받는 일은 순서가 섞이지 않게 하나씩 합니다.
let queue: Promise<unknown> = Promise.resolve()
let timer = 0

const of = (all: Book, chartId: string) => (all[chartId] ??= { rows: [], add: [], del: [] })
const tell = () => listeners.forEach((f) => f())

async function mutate(userId: string, work: (all: Book) => void): Promise<Book> {
  // 저장을 기다리지 않고 화면에 먼저 반영합니다(고치는 일은 두 번 해도 같은 결과입니다).
  const shown = books.get(userId)
  if (shown) {
    work(shown)
    tell()
  }
  const waiting = unsaved.get(userId) ?? []
  const next = await update<Book>('data', `notes:${userId}`, (saved) => {
    const all = saved ?? {}
    waiting.forEach((f) => f(all))
    work(all)
    return all
  })
  let all = next
  if (all) {
    unsaved.delete(userId)
    tabs?.postMessage(userId)
  } else {
    all = shown ?? {}
    if (!shown) work(all)
    unsaved.set(userId, [...waiting, work])
  }
  books.set(userId, all)
  tell()
  return all
}

async function reload(userId: string): Promise<void> {
  const saved = await read<Book>('data', `notes:${userId}`)
  if (saved) books.set(userId, saved)
  else if (!books.has(userId)) books.set(userId, {})
  tell()
}
if (tabs) tabs.onmessage = (e) => void reload(e.data as string)

function later(userId: string): void {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void syncNotes(userId), 800)
}

// 지우기와 남기기를 한 번에 저장합니다. 글자를 옮길 때 중간에 사라져 보이거나 잃지 않습니다.
export async function swapNotes(userId: string, remove: Note[], add: Note[]): Promise<void> {
  await mutate(userId, (all) => {
    for (const note of remove) {
      const chart = of(all, note.chart_id)
      chart.rows = chart.rows.filter((x) => x.id !== note.id)
      chart.add = chart.add.filter((id) => id !== note.id)
      if (!chart.del.includes(note.id)) chart.del.push(note.id)
    }
    for (const note of add) {
      const chart = of(all, note.chart_id)
      if (chart.rows.some((x) => x.id === note.id)) continue
      chart.rows = [...chart.rows, note]
      chart.add.push(note.id)
    }
  })
  later(userId)
}

export const addNotes = (userId: string, notes: Note[]) => swapNotes(userId, [], notes)
export const removeNotes = (userId: string, notes: Note[]) => swapNotes(userId, notes, [])

// 여러 탭이 동시에 주고받지 않게 잠급니다(지원하는 기기에서).
function exclusive(work: () => Promise<void>): Promise<unknown> {
  const locked = async (): Promise<void> => {
    if (navigator.locks) await navigator.locks.request('gtus-notes', work)
    else await work()
  }
  queue = queue.then(locked).catch(() => undefined)
  return queue
}

async function send(userId: string): Promise<void> {
  const all = await mutate(userId, () => undefined)
  let more = false
  for (const [chartId, chart] of Object.entries(all)) {
    if (!navigator.onLine) return
    if (chart.add.length > 0) {
      // 팀 필기가 거절돼도 내 필기까지 막히지 않게 나눠 보냅니다.
      const pending = chart.rows.filter((x) => chart.add.includes(x.id))
      const shared = Boolean(pending[0]?.shared)
      const batch = pending.filter((x) => Boolean(x.shared) === shared).slice(0, 100)
      const ids = batch.map((x) => x.id)
      const rows = batch.map((x) => ({ ...x, shared, user_id: userId }))
      const { error } = await db().from('annotations').upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
      // 악보가 지워졌거나(23503) 이제 리더가 아니면 보낼 수 없으니 버립니다.
      const refused = error?.code === '23503' || (shared && error?.code === '42501' && /row-level security/.test(error.message))
      if (error && !refused) continue
      more ||= chart.add.length > ids.length
      await mutate(userId, (book) => {
        const c = of(book, chartId)
        if (refused) c.rows = c.rows.filter((x) => !ids.includes(x.id))
        c.add = c.add.filter((id) => !ids.includes(id))
      })
    }
    if (chart.del.length > 0) {
      const ids = chart.del.slice(0, 100)
      // 내 필기는 바로 지우고, 팀 필기는 리더만 쓸 수 있는 함수로 지웁니다.
      const { error } = await db().from('annotations').delete().in('id', ids)
      if (error) continue
      if ((await db().rpc('delete_team_notes', { ids })).error) continue
      more ||= chart.del.length > ids.length
      await mutate(userId, (book) => {
        const c = of(book, chartId)
        c.del = c.del.filter((id) => !ids.includes(id))
      })
    }
  }
  if (more) later(userId)
}

export function syncNotes(userId: string): Promise<unknown> {
  return exclusive(() => send(userId))
}

// 한 번에 1000줄까지만 오므로 나눠서 끝까지 받습니다. 실패하면 null.
async function fetchChart(chartId: string): Promise<Note[] | null> {
  const rows: Note[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('annotations')
      .select('id, chart_id, team_id, page, data, shared')
      .eq('chart_id', chartId)
      .order('created_at')
      .order('id')
      .range(from, from + 999)
    if (error) return null
    rows.push(...(data as Note[]))
    if (data.length < 1000) return rows
  }
}

// 서버의 내 필기를 받아 옵니다(다른 기기에서 적은 것 포함). 못 보낸 것은 그대로 둡니다.
// 모두 새로 받았으면 true. 하나라도 못 받았으면(오프라인 포함) false.
export function pullNotes(userId: string, chartIds: string[]): Promise<boolean> {
  let got = 0
  return exclusive(async () => {
    for (const id of chartIds) {
      if (!navigator.onLine) return
      const server = await fetchChart(id)
      if (!server) continue
      got += 1
      await mutate(userId, (all) => {
        const chart = of(all, id)
        const mine = chart.rows.filter((x) => chart.add.includes(x.id))
        chart.rows = [...server.filter((x) => !erased.has(x.id) && !chart.del.includes(x.id) && !chart.add.includes(x.id)), ...mine]
      })
    }
  }).then(() => got === chartIds.length)
}

// 화면에 보일 필기. 아직 읽는 중이면 null.
export function useNotes(userId: string, chartIds: string[]): ((chartId: string, page: number) => Note[]) | null {
  const [, setTurn] = useState(0)
  const key = chartIds.join()

  useEffect(() => {
    const again = () => setTurn((n) => n + 1)
    listeners.add(again)
    void reload(userId)
    const retry = () => void syncNotes(userId)
    window.addEventListener('online', retry)
    document.addEventListener('visibilitychange', retry)
    retry()
    return () => {
      listeners.delete(again)
      window.removeEventListener('online', retry)
      document.removeEventListener('visibilitychange', retry)
    }
  }, [userId])

  useEffect(() => {
    if (key) void pullNotes(userId, key.split(','))
  }, [userId, key])

  // 리더가 팀 필기를 적거나 지우면 다시 받습니다.
  useEffect(() => {
    if (!key) return
    const ids = key.split(',')
    let wait = 0
    const soon = () => {
      window.clearTimeout(wait)
      wait = window.setTimeout(() => void pullNotes(userId, ids), 250)
    }
    const sb = db()
    const table = { schema: 'public', table: 'annotations' }
    const channel = sb
      .channel(`notes-${newId()}`, { config: { postgres_changes_options: { wait: true } } })
      .on('postgres_changes', { event: 'INSERT', ...table, filter: 'shared=eq.true' }, (e) => {
        if (ids.includes(e.new.chart_id) && e.new.user_id !== userId) soon()
      })
      // 지운 소식에는 번호만 옵니다. 여기 있는 팀 필기일 때만 다시 받습니다.
      .on('postgres_changes', { event: 'DELETE', ...table }, (e) => {
        erased.add(e.old.id)
        const all = books.get(userId)
        if (ids.some((id) => all?.[id]?.rows.some((x) => x.shared && x.id === e.old.id))) soon()
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') soon()
      })
    const onVisible = () => {
      if (document.visibilityState === 'visible') soon()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', soon)
    return () => {
      window.clearTimeout(wait)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', soon)
      void sb.removeChannel(channel)
    }
  }, [userId, key])

  const all = books.get(userId)
  return all ? (chartId, page) => all[chartId]?.rows.filter((x) => x.page === page) ?? [] : null
}
