import { useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { go } from '../lib/route'
import { setFlash, uploadDraft, type Draft } from '../lib/charts'
import { BASE_TAGS, KEYS, METERS, type Membership } from '../lib/types'
import { Icon, Notice, PillGroup, toggleIn } from '../components/ui'
import ChartPicker from '../components/ChartPicker'

export default function AddSong({ me }: { me: Membership }) {
  const [title, setTitle] = useState('')
  const [originalKey, setOriginalKey] = useState('G')
  const [tempo, setTempo] = useState('')
  const [meter, setMeter] = useState('4/4')
  const [tags, setTags] = useState<string[]>([])
  const [tagOptions, setTagOptions] = useState<string[]>(BASE_TAGS)
  const [newTag, setNewTag] = useState('')
  const [credit, setCredit] = useState('')
  const [video, setVideo] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const closeLink = (
    <a className="icon-btn" href="#/songs" aria-label="곡 목록으로 돌아가기">
      <Icon name="close" size={24} />
    </a>
  )

  if (me.role !== 'leader') {
    return (
      <main className="screen">
        <div className="topbar">{closeLink}</div>
        <h1>곡 등록</h1>
        <Notice kind="info">곡 등록은 인도자만 할 수 있어요.</Notice>
      </main>
    )
  }

  function addTag() {
    const t = newTag.trim()
    if (!t) return
    if (!tagOptions.includes(t)) setTagOptions((cur) => [...cur, t])
    if (!tags.includes(t)) setTags((cur) => [...cur, t])
    setNewTag('')
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!title.trim()) {
      setError('곡 제목을 적어 주세요.')
      return
    }
    const tempoNumber = tempo ? Number(tempo) : null
    if (tempoNumber !== null && (!Number.isInteger(tempoNumber) || tempoNumber < 20 || tempoNumber > 300)) {
      setError('템포는 20에서 300 사이 숫자로 적어 주세요.')
      return
    }

    let songId = ''
    try {
      setBusy('곡 정보를 저장하는 중이에요')
      const { data, error: insertError } = await db()
        .from('songs')
        .insert({
          team_id: me.teamId,
          title: title.trim(),
          original_key: originalKey,
          tempo: tempoNumber,
          meter,
          tags,
          credit: credit.trim(),
          video_url: video.trim(),
          created_by: me.userId,
        })
        .select('id')
        .single()
      if (insertError) throw insertError
      songId = (data as { id: string }).id

      const total = drafts.reduce((n, d) => n + d.files.length, 0)
      let started = 0
      for (const draft of drafts) {
        await uploadDraft(me.teamId, songId, draft, () => {
          started += 1
          setBusy(`악보를 올리는 중이에요 (${started}/${total})`)
        })
      }
      go(`/songs/${songId}`)
    } catch (err) {
      if (songId) {
        // 곡은 이미 저장됐으므로 같은 곡이 두 번 생기지 않게 곡 화면으로 옮겨 거기서 다시 올리게 합니다.
        setFlash(`곡 정보는 저장됐지만 악보를 올리다 멈췄어요. 아래에서 악보를 다시 올려 주세요. (${errorText(err)})`)
        go(`/songs/${songId}`)
      } else {
        setBusy('')
        setError(errorText(err))
      }
    }
  }

  return (
    <form className="screen" onSubmit={save}>
      <div className="topbar">
        {closeLink}
        <button className="btn small" type="submit" disabled={Boolean(busy)}>
          곡 저장
        </button>
      </div>
      <h1>곡 등록</h1>

      <div className="field">
        <label htmlFor="title">제목</label>
        <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="곡 제목" maxLength={120} />
      </div>

      <div className="grid-3">
        <div className="field">
          <label htmlFor="key">원키</label>
          <select id="key" value={originalKey} onChange={(e) => setOriginalKey(e.target.value)}>
            {KEYS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tempo">템포</label>
          <input
            id="tempo"
            type="number"
            inputMode="numeric"
            value={tempo}
            onChange={(e) => setTempo(e.target.value)}
            placeholder="72"
          />
        </div>
        <div className="field">
          <label htmlFor="meter">박자</label>
          <select id="meter" value={meter} onChange={(e) => setMeter(e.target.value)}>
            {METERS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      <section className="stack-sm">
        <h2>악보 파일</h2>
        <ChartPicker drafts={drafts} defaultKey={originalKey} onChange={setDrafts} onError={setError} />
        <p className="hint">키가 다른 악보를 더 올려 두면 콘티에서 골라 쓸 수 있어요.</p>
      </section>

      <div className="field">
        <span id="tags-label" className="label">
          태그
        </span>
        <PillGroup
          options={tagOptions}
          selected={tags}
          onToggle={(t) => setTags((cur) => toggleIn(cur, t))}
          labelId="tags-label"
        />
        <div className="code-row">
          <label htmlFor="new-tag" className="sr-only">
            새 태그
          </label>
          <input id="new-tag" value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="새 태그" maxLength={20} />
          <button type="button" className="btn ghost" onClick={addTag} disabled={!newTag.trim()}>
            태그 추가
          </button>
        </div>
      </div>

      <div className="field">
        <label htmlFor="credit">저작권 표기</label>
        <input id="credit" value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="작사, 작곡, 악보 출처" />
      </div>

      <div className="field">
        <label htmlFor="video">참고 영상</label>
        <input id="video" type="url" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="유튜브 링크" />
      </div>

      {busy && <Notice kind="info">{busy}</Notice>}
      {error && <Notice>{error}</Notice>}

      <button className="btn big" type="submit" disabled={Boolean(busy)}>
        {busy ? '저장하는 중이에요' : '곡 저장'}
      </button>
    </form>
  )
}
