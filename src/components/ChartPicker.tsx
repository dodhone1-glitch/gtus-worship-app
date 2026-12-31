import { useRef, type ChangeEvent } from 'react'
import { KEYS } from '../lib/types'
import { MAX_PDF_MB, type Draft } from '../lib/charts'
import { Icon } from './ui'

// 악보를 고르는 세 가지 방법(사진 찍기, 앨범, PDF)과 고른 악보 목록
export default function ChartPicker({
  drafts,
  defaultKey,
  onChange,
  onError,
}: {
  drafts: Draft[]
  defaultKey: string
  onChange: (next: Draft[]) => void
  onError: (text: string) => void
}) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const albumRef = useRef<HTMLInputElement>(null)
  const pdfRef = useRef<HTMLInputElement>(null)

  function addFiles(kind: 'image' | 'pdf') {
    return (e: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? [])
      e.target.value = ''
      if (files.length === 0) return
      if (kind === 'pdf' && files[0].size > MAX_PDF_MB * 1024 * 1024) {
        onError(`PDF는 ${MAX_PDF_MB}MB까지 올릴 수 있어요.`)
        return
      }
      onError('')
      onChange([
        ...drafts,
        { id: crypto.randomUUID(), kind, key: defaultKey, files: kind === 'pdf' ? [files[0]] : files },
      ])
    }
  }

  return (
    <>
      <div className="grid-3">
        <button type="button" className="upload" onClick={() => cameraRef.current?.click()}>
          <Icon name="camera" />
          사진 찍기
        </button>
        <button type="button" className="upload" onClick={() => albumRef.current?.click()}>
          <Icon name="image" />
          앨범에서 고르기
        </button>
        <button type="button" className="upload" onClick={() => pdfRef.current?.click()}>
          <Icon name="pdf" />
          PDF 파일
        </button>
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={addFiles('image')} />
      <input ref={albumRef} type="file" accept="image/*" multiple hidden onChange={addFiles('image')} />
      <input ref={pdfRef} type="file" accept="application/pdf" hidden onChange={addFiles('pdf')} />

      {drafts.map((d) => (
        <div className="draft" key={d.id}>
          <span className="row-main">
            <span className="row-title">{d.kind === 'pdf' ? d.files[0].name : `사진 ${d.files.length}장`}</span>
            <label className="row-sub" htmlFor={`key-${d.id}`}>
              이 악보의 키
            </label>
          </span>
          <select
            id={`key-${d.id}`}
            value={d.key}
            onChange={(e) => onChange(drafts.map((x) => (x.id === d.id ? { ...x, key: e.target.value } : x)))}
          >
            {KEYS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <button
            type="button"
            className="icon-btn"
            aria-label="이 악보 빼기"
            onClick={() => onChange(drafts.filter((x) => x.id !== d.id))}
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      ))}
    </>
  )
}
