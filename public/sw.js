// 앱 화면 코드와 PDF 도구를 설치할 때 모두 받아 두어, 인터넷이 없어도 앱이 열립니다.
// 보관본을 꺼낼 때는 Vary 헤더를 무시합니다. 안 그러면 미리 받은 코드 파일을 못 찾아 흰 화면이 됩니다.
// 악보 파일과 목록은 앱이 IndexedDB에 따로 저장합니다.
// 아래 두 줄은 빌드할 때 채워집니다(vite.config.ts).
const VERSION = 'dev'
const PRECACHE = []

const CACHE = `shell-${VERSION}`
const FONTS = 'fonts-v1'

self.addEventListener('install', (event) => {
  const fresh = (url) => new Request(url, { cache: 'no-cache' })
  // 화면 코드를 하나라도 못 받으면 설치를 그만두고 예전 것을 계속 씁니다.
  const needed = PRECACHE.filter((url) => !url.startsWith('./pdfjs/'))
  const extra = PRECACHE.filter((url) => url.startsWith('./pdfjs/'))
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        await cache.addAll(needed.map(fresh))
        await Promise.allSettled(extra.map((url) => cache.add(fresh(url))))
      })
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // 옛 화면을 띄운 채인 앱이 코드 파일을 마저 읽을 수 있게 바로 앞 것 하나는 남깁니다.
        const old = keys.filter((k) => k.startsWith('shell-') && k !== CACHE)
        return Promise.all(old.slice(0, -1).map((k) => caches.delete(k)))
      })
      .then(() => self.clients.claim()),
  )
})

function keep(name, req, res) {
  if (res.ok || res.type === 'opaque') {
    const copy = res.clone()
    caches.open(name).then((c) => c.put(req, copy))
  }
  return res
}

// 지금 버전의 보관본을 먼저 찾고, 없으면 앞 버전 것을 찾습니다.
const match = (req, options) =>
  caches
    .open(CACHE)
    .then((c) => c.match(req, { ignoreVary: true, ...options }))
    .then((hit) => hit || caches.match(req, { ignoreVary: true, ...options }))

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // 글꼴은 다른 주소에서 오지만 내용이 바뀌지 않아 받은 것을 계속 씁니다.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => keep(FONTS, req, res))))
    return
  }
  // 서버(Supabase) 요청은 건드리지 않습니다. 같은 주소의 파일만 다룹니다.
  if (url.origin !== self.location.origin) return
  // 새 버전 확인 요청은 보관하지 않고 서버로 바로 보냅니다.
  if (url.searchParams.has('check')) return

  // 첫 화면과 연결 정보는 항상 최신을 먼저 받고, 인터넷이 없거나 느릴 때만 보관본을 씁니다.
  const page = req.mode === 'navigate'
  if (page || url.pathname.endsWith('/config.json')) {
    // 첫 화면은 설치 때 코드와 함께 받은 것만 씁니다. 따로 덮어쓰면 코드 파일과 짝이 어긋날 수 있습니다.
    const saved = () => (page ? match('./') : match(req, { ignoreSearch: true }))
    // 브라우저가 따로 보관한 옛 파일(10분)을 쓰지 않고 서버에 다시 묻습니다.
    const network = fetch(req, { cache: 'no-cache' }).then((res) => (page ? res : keep(CACHE, req, res)))
    const slow = new Promise((resolve) => setTimeout(resolve, 3000)).then(saved)
    event.respondWith(
      Promise.race([network, slow.then((hit) => hit || network)]).catch(() => saved().then((hit) => hit || Response.error())),
    )
    return
  }

  // 나머지 파일은 보관본이 있으면 바로 씁니다. 코드 파일은 이름에 내용 표시가 있어 낡지 않습니다.
  event.respondWith(match(req).then((hit) => hit || fetch(req).then((res) => keep(CACHE, req, res))))
})
