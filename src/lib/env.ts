// 어디에서 앱을 열었는지 확인합니다. 로그인은 브라우저마다 따로라서, 참여하기 전에 알맞은 곳을 안내해야 합니다.
export const inKakao = () => /KAKAOTALK/i.test(navigator.userAgent)

export const isAndroid = () => /Android/i.test(navigator.userAgent)

// 아이패드는 자기를 Mac이라고 알려서 터치 개수로 가려냅니다.
export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export const isHomeApp = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

// 카카오톡이 제공하는 주소로, 지금 화면을 휴대폰의 브라우저에서 다시 엽니다.
export function openOutsideKakao() {
  window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(window.location.href)}`
}

// 초대 코드만 넣어도, 초대 링크나 받은 글을 통째로 붙여 넣어도 코드를 찾습니다.
export function inviteCodeFrom(text: string): string {
  const link = text.match(/join\/([A-Za-z0-9]+)/)
  return (link ? link[1] : text.replace(/\s/g, '')).toLowerCase()
}
