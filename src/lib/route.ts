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

export function go(path: string): void {
  window.location.hash = path
}
