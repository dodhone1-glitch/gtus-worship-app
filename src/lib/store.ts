// 휴대폰에 남겨 두는 저장소(IndexedDB). files는 악보 파일, data는 마지막으로 받은 목록입니다.
// 저장이 막힌 환경에서는 조용히 건너뜁니다.
type Name = 'files' | 'data'

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('gtus-offline', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('files')
      req.result.createObjectStore('data')
    }
    req.onsuccess = () => {
      // iOS는 뒤에 둔 앱의 연결을 끊을 수 있어, 끊기면 다음에 다시 엽니다.
      req.result.onclose = () => (opening = null)
      resolve(req.result)
    }
    req.onerror = () => reject(req.error)
    // 열기가 끝나지 않는 일이 있어도 화면이 멈추지 않게 합니다.
    window.setTimeout(() => reject(new Error('indexedDB timeout')), 3000)
  })
  opening.catch(() => (opening = null))
  return opening
}

// iOS는 뒤에 있던 앱의 저장소 연결을 알리지 않고 끊기도 해서, 실패하면 다시 열어 한 번 더 합니다.
async function use<T>(work: (db: IDBDatabase) => Promise<T>): Promise<T> {
  try {
    return await work(await open())
  } catch {
    opening = null
    return work(await open())
  }
}

export async function read<T>(name: Name, key: string): Promise<T | undefined> {
  try {
    return await use(
      (db) =>
        new Promise<T | undefined>((resolve, reject) => {
          const req = db.transaction(name).objectStore(name).get(key)
          req.onsuccess = () => resolve(req.result as T | undefined)
          req.onerror = () => reject(req.error)
        }),
    )
  } catch {
    return undefined
  }
}

export async function write(name: Name, key: string, value: unknown): Promise<boolean> {
  try {
    await use(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite')
          tx.objectStore(name).put(value, key)
          tx.oncomplete = () => resolve()
          tx.onerror = tx.onabort = () => reject(tx.error)
        }),
    )
    return true
  } catch {
    return false
  }
}

// 읽고 고쳐 쓰는 일을 한 번에 해서, 다른 탭이 그사이 쓴 것을 덮지 않습니다. 실패하면 undefined.
export async function update<T>(name: Name, key: string, change: (value: T | undefined) => T): Promise<T | undefined> {
  try {
    return await use(
      (db) =>
        new Promise<T>((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite')
          const store = tx.objectStore(name)
          let next: T
          const req = store.get(key)
          req.onsuccess = () => {
            next = change(req.result as T | undefined)
            store.put(next, key)
          }
          tx.oncomplete = () => resolve(next)
          tx.onerror = tx.onabort = () => reject(tx.error)
        }),
    )
  } catch {
    return undefined
  }
}

// 팀에서 빠지면 저장해 둔 악보와 목록을 지웁니다. 필기와 '내 정보'는 남깁니다.
export async function forgetTeam(): Promise<void> {
  try {
    await use(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(['files', 'data'], 'readwrite')
          tx.objectStore('files').clear()
          const data = tx.objectStore('data')
          const req = data.getAllKeys()
          req.onsuccess = () =>
            req.result.filter((k) => k !== 'me' && !String(k).startsWith('notes:')).forEach((k) => data.delete(k))
          tx.oncomplete = () => resolve()
          tx.onerror = tx.onabort = () => reject(tx.error)
        }),
    )
  } catch {
    /* 저장이 막힌 환경에는 지울 것도 없습니다 */
  }
}
