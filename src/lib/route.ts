import { useEffect, useState } from 'react'

// 주소의 # 뒤쪽으로 화면을 구분합니다. 예: #/songs/new → ['songs', 'new']
function read(): string[] {
  return window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
}

export function useRoute(): string[] {
  const [parts, setParts] = useState<string[]>(read)
  useEffect(() => {
    const onChange = () => setParts(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return parts
}

// 앱 안에서 화면을 한 번이라도 옮겼는지. 닫기 단추가 '뒤로'를 써도 되는지 판단합니다.
let moved = false
window.addEventListener('hashchange', () => {
  moved = true
})

// 들어온 화면으로 돌아갑니다. 주소로 바로 열었으면 path로 갑니다.
export function leave(path: string): void {
  if (moved) window.history.back()
  else window.location.replace(`#${path}`)
}

export function go(path: string): void {
  window.location.hash = path
}
