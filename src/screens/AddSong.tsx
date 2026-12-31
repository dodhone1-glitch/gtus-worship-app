import { useEffect, useRef, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { mustChange } from '../lib/setlists'
import { go } from '../lib/route'
import { setFlash, uploadDraft, type Draft } from '../lib/charts'
import { BASE_TAGS, METERS, type Membership, type Song } from '../lib/types'
import { Icon, Notice, PillGroup, toggleIn } from '../components/ui'
import KeyPicker from '../components/KeyPicker'
import VideoCard from '../components/VideoCard'
import ChartPicker from '../components/ChartPicker'

// songId가 있으면 이미 등록한 곡의 정보를 고칩니다. 악보는 곡 화면에서 올립니다.
export default function AddSong({ me, songId }: { me: Membership; songId?: string }) {
  const [title, setTitle] = useState('')
  const [originalKey, setOriginalKey] = useState('G')
  const [tempo, setTempo] = useState('')
  const [meter, setMeter] = useState('4/4')
  const [tags, setTags] = useState<string[]>([])
  const [tagOptions, setTagOptions] = useState<string[]>(BASE_TAGS)
  const [newTag, setNewTag] = useState('')
  const [credit, setCredit] = useState('')
  const [video, setVideo] = useState('')
  const [videoTeam, setVideoTeam] = useState('')
  // 화면을 열 때의 값. 바꾼 칸만 저장해서 다른 사람이 고친 칸을 덮지 않습니다.
  const before = useRef<Record<string, unknown> | null>(null)
  const [ready, setReady] = useState(!songId)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!songId) return
    db()
      .from('songs')
      .select('title, original_key, tempo, meter, tags, credit, video_url, video_team')
      .eq('id', songId)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (queryError || !data) {
          setError(queryError ? errorText(queryError) : '곡을 찾지 못했어요. 지워졌을 수 있어요.')
          return
        }
        const song = data as Song
        before.current = { ...song }
        setTitle(song.title)
        setOriginalKey(song.original_key)
        setTempo(song.tempo === null ? '' : String(song.tempo))
        setMeter(song.meter)
        setTags(song.tags)
        setTagOptions([...new Set([...BASE_TAGS, ...song.tags])])
        setCredit(song.credit)
        setVideo(song.video_url)
        setVideoTeam(song.video_team)
        setReady(true)
      })
  }, [songId])

  const closeLink = (
    <a className="icon-btn" href={songId ? `#/songs/${songId}` : '#/songs'} aria-label="닫기">
      <Icon name="close" size={24} />
    </a>
  )

  if (me.role !== 'leader') {
    return (
      <main className="screen">
        <div className="topbar">{closeLink}</div>
        <h1>{songId ? '곡 정보 수정' : '곡 등록'}</h1>
        <Notice kind="info">곡 등록과 수정은 인도자만 할 수 있어요.</Notice>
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
    if (busy || !ready) return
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

    const values = {
      title: title.trim(),
      original_key: originalKey,
      tempo: tempoNumber,
      meter,
      tags,
      credit: credit.trim(),
      video_url: video.trim(),
      video_team: videoTeam.trim(),
    }

    if (songId) {
      const changed = Object.fromEntries(
        Object.entries(values).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before.current?.[k])),
      )
      if (Object.keys(changed).length === 0) {
        go(`/songs/${songId}`)
        return
      }
      setBusy('곡 정보를 저장하는 중이에요')
      try {
        mustChange(await db().from('songs').update(changed).eq('id', songId).select('id'))
        go(`/songs/${songId}`)
      } catch (err) {
        setBusy('')
        setError(errorText(err))
      }
      return
    }

    let newId = ''
    try {
      setBusy('곡 정보를 저장하는 중이에요')
      const { data, error: insertError } = await db()
        .from('songs')
        .insert({ ...values, team_id: me.teamId, created_by: me.userId })
        .select('id')
        .single()
      if (insertError) throw insertError
      newId = (data as { id: string }).id

      const total = drafts.reduce((n, d) => n + d.files.length, 0)
      let started = 0
      for (const draft of drafts) {
        await uploadDraft(me.teamId, newId, draft, () => {
          started += 1
          setBusy(`악보를 올리는 중이에요 (${started}/${total})`)
        })
      }
      go(`/songs/${newId}`)
    } catch (err) {
      if (newId) {
        // 곡은 이미 저장됐으므로 같은 곡이 두 번 생기지 않게 곡 화면으로 옮겨 거기서 다시 올리게 합니다.
        setFlash(`곡 정보는 저장됐지만 악보를 올리다 멈췄어요. 아래에서 악보를 다시 올려 주세요. (${errorText(err)})`)
        go(`/songs/${newId}`)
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
        <button className="btn small" type="submit" disabled={Boolean(busy) || !ready}>
          곡 저장
        </button>
      </div>
      <h1>{songId ? '곡 정보 수정' : '곡 등록'}</h1>
      <fieldset className="plain" disabled={!ready}>

      <div className="field">
        <label htmlFor="title">제목</label>
        <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="곡 제목" maxLength={120} />
      </div>

      <div className="field">
          <label htmlFor="key">원키</label>
          <KeyPicker id="key" label="원키" value={originalKey} onChange={setOriginalKey} />
      </div>

      <div className="grid-2">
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

      {!songId && (
      <section className="stack-sm">
        <h2>악보 파일</h2>
        <ChartPicker drafts={drafts} defaultKey={originalKey} onChange={setDrafts} onError={setError} />
        <p className="hint">키가 다른 악보를 더 올려 두면 콘티에서 골라 쓸 수 있어요.</p>
      </section>
      )}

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

      <div className="field">
        <label htmlFor="video-team">영상의 찬양팀</label>
        <input id="video-team" value={videoTeam} onChange={(e) => setVideoTeam(e.target.value)} placeholder="예: 마커스워십" maxLength={60} />
      </div>
      <VideoCard url={video.trim()} team={videoTeam.trim()} />
      </fieldset>

      {busy && <Notice kind="info">{busy}</Notice>}
      {error && <Notice>{error}</Notice>}

      <button className="btn big" type="submit" disabled={Boolean(busy) || !ready}>
        {busy ? '저장하는 중이에요' : '곡 저장'}
      </button>
    </form>
  )
}
