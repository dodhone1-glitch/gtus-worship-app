// pdf.js가 쓰는 Promise.withResolvers는 iOS 17.4부터 있어서, 그 전 아이폰을 위해 채워 둡니다.
const P = Promise as unknown as { withResolvers?: () => unknown }
P.withResolvers ??= function () {
  let resolve!: (value: unknown) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
export {}
