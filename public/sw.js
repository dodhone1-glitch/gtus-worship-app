// 앱 껍데기(화면 코드, 글꼴, 아이콘)만 기기에 보관하는 단순한 서비스 워커입니다.
// 악보 파일을 기기에 보관해 인터넷 없이 여는 기능은 뷰어 단계에서 추가합니다.
const CACHE = 'shell-v2'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // 서버(Supabase) 요청은 건드리지 않습니다. 같은 주소의 파일만 다룹니다.
  if (url.origin !== self.location.origin) return
  // 새 버전 확인 요청은 보관하지 않고 서버로 바로 보냅니다.
  if (url.searchParams.has('check')) return

  // 첫 화면과 연결 정보는 항상 최신을 먼저 받고, 인터넷이 없을 때만 보관본을 씁니다.
  const freshFirst = req.mode === 'navigate' || url.pathname.endsWith('/config.json')
  if (freshFirst) {
    event.respondWith(
      // 브라우저가 따로 보관한 옛 파일(10분)을 쓰지 않고 서버에 다시 묻습니다.
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error())),
    )
    return
  }

  // 나머지 파일은 보관본을 바로 쓰고, 뒤에서 새 파일로 바꿔 둡니다.
  event.respondWith(
    caches.match(req).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
        .catch(() => hit || Response.error())
      return hit || network
    }),
  )
})
