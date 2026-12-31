// 휴대폰 사진은 한 장에 수 MB라서, 올리기 전에 긴 변 2000픽셀 JPEG으로 줄입니다.
// 악보 글씨는 충분히 읽히면서 저장 공간과 데이터 사용량이 크게 줄어듭니다.
export async function shrinkImage(file: File, maxSide = 2000, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? file), 'image/jpeg', quality)
  })
}
