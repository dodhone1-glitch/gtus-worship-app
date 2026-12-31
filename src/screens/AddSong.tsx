import { useEffect, useRef, useState, type FormEvent } from 'react'
import { db, errorText } from '../lib/supabase'
import { mustChange } from '../lib/setlists'
import { go } from '../lib/route'
import { deleteChart, loadCharts, setFlash, uploadDraft, type Draft, type SongCharts } from '../lib/charts'
import { BASE_TAGS, MAX_VIDEOS, METERS, type Chart, type Membership, type Song, type Video } from '../lib/types'
import { Icon, Notice, PillGroup, toggleIn } from '../components/ui'
import KeyPicker from '../components/KeyPicker'
import VideoCard from '../components/VideoCard'
import { isWebUrl } from '../lib/video'
import ChartList from '../components/ChartList'
import ChartPicker from '../components/ChartPicker'

// songId가 있으면 이미 등록한 곡의 정보를 고칩니다. 악보 올리기와 지우기도 이 화면에서만 합니다.
export default function AddSong({ me, songId }: { me: Membership; songId?: string }) {
  const [title, setTitle] = useState('')
  const [originalKey, setOriginalKey] = useState('G')
  const [meter, setMeter] = useState('4/4')
  const [tags, setTags] = useState<string[]>([])
  const [tagOptions, setTagOptions] = useState<string[]>(BASE_TAGS)
  const [newTag, setNewTag] = useState('')
  const [credit, setCredit] = useState('')
  const [videos, setVideos] = useState<Video[]>([{ url: '', team: '' }])
  // 화면을 열 때의 값. 바꾼 칸만 저장해서 다른 사람이 고친 칸을 덮지 않습니다.
  const before = useRef<Record<string, unknown> | null>(null)
  const [ready, setReady] = useState(!songId)
  const [saved, setSaved] = useState<SongCharts>({ charts: [], urls: {} })
  const [confirm, setConfirm] = useState('') // 지우려는 악보 id
  const [chartError, setChartError] = useState('') // 지우기 오류는 악보 바로 아래에 보입니다.
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!songId) return
    db()
      .from('songs')
      .select('title, original_key, meter, tags, credit, videos')
      .eq('id', songId)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (queryError || !data) {
          setError(queryError ? errorText(queryError) : '곡을 찾지 못했어요. 지워졌을 수 있어요.')
          return
        }
        const song = data as Song
        // 저장 때 비교할 수 있게 값 순서를 맞춥니다.
        const saved = song.videos.map((v) => ({ url: v.url, team: v.team }))
        before.current = { ...song, videos: saved }
        setTitle(song.title)
        setOriginalKey(song.original_key)
        setMeter(song.meter)
        setTags(song.tags)
        setTagOptions([...new Set([...BASE_TAGS, ...song.tags])])
        setCredit(song.credit)
        setVideos(saved.length > 0 ? saved : [{ url: '', team: '' }])
        setReady(true)
      })
  }, [songId])

  useEffect(() => {
    if (!songId) return
    loadCharts(songId)
      .then(setSaved)
      .catch((e) => setError(errorText(e)))
  }, [songId])

  async function removeChart(chart: Chart) {
    if (!songId) return
    setChartError('')
    try {
      await deleteChart(chart)
      setConfirm('')
      setSaved(await loadCharts(songId))
    } catch (e) {
      setChartError(errorText(e))
    }
  }

  // 올린 악보는 목록에서 빼서, 실패해 다시 저장해도 두 번 올라가지 않게 합니다.
  async function uploadDrafts(id: string) {
    const total = drafts.reduce((n, d) => n + d.files.length, 0)
    let started = 0
    for (const draft of drafts) {
      await uploadDraft(me.teamId, id, draft, () => {
        started += 1
        setBusy(`악보를 올리는 중이에요 (${started}/${total})`)
      })
      setDrafts((cur) => cur.filter((d) => d.id !== draft.id))
      // 중간에 멈춰도 올라간 악보가 보이도록 한 벌마다 다시 읽습니다.
      if (songId) await loadCharts(id).then(setSaved, () => undefined)
    }
  }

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

  function setVideo(index: number, patch: Partial<Video>) {
    setVideos((cur) => cur.map((v, i) => (i === index ? { ...v, ...patch } : v)))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy || !ready) return
    setError('')
    if (!title.trim()) {
      setError('곡 제목을 적어 주세요.')
      return
    }
    const filled = videos.map((v) => ({ url: v.url.trim(), team: v.team.trim() })).filter((v) => v.url || v.team)
    if (filled.some((v) => !isWebUrl(v.url))) {
      setError('참고 영상마다 http로 시작하는 링크를 넣어 주세요.')
      return
    }

    const values = {
      title: title.trim(),
      original_key: originalKey,
      meter,
      tags,
      credit: credit.trim(),
      videos: filled,
    }

    if (songId) {
      const changed = Object.fromEntries(
        Object.entries(values).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before.current?.[k])),
      )
      if (Object.keys(changed).length === 0 && drafts.length === 0) {
        go(`/songs/${songId}`)
        return
      }
      setBusy('곡 정보를 저장하는 중이에요')
      try {
        // 영상은 목록을 통째로 저장하므로, 그 사이 다른 사람이 고쳤으면 덮지 않습니다.
        if ('videos' in changed) {
          const { data, error: readError } = await db().from('songs').select('videos').eq('id', songId).maybeSingle()
          if (readError) throw readError
          const now = (data as Pick<Song, 'videos'> | null)?.videos.map((v) => ({ url: v.url, team: v.team }))
          if (now && JSON.stringify(now) !== JSON.stringify(before.current?.videos)) {
            setBusy('')
            setError('그 사이 다른 사람이 참고 영상을 고쳤어요. 적은 내용을 복사해 두고, 화면을 닫았다가 다시 열어 주세요.')
            return
          }
        }
        if (Object.keys(changed).length > 0) {
          mustChange(await db().from('songs').update(changed).eq('id', songId).select('id'))
          before.current = { ...before.current, ...changed }
        }
        await uploadDrafts(songId)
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

      await uploadDrafts(newId)
      go(`/songs/${newId}`)
    } catch (err) {
      if (newId) {
        // 곡은 이미 저장됐으므로 같은 곡이 두 번 생기지 않게 곡 화면으로 옮겨 거기서 다시 올리게 합니다.
        setFlash(`곡 정보는 저장됐지만 악보를 올리다 멈췄어요. 곡 정보 수정에서 악보를 다시 올려 주세요. (${errorText(err)})`)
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
      <fieldset className="plain" disabled={!ready || Boolean(busy)}>

      <div className="field">
        <label htmlFor="title">제목</label>
        <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="곡 제목" maxLength={120} />
      </div>

      <div className="field">
          <label htmlFor="key">원키</label>
          <KeyPicker id="key" label="원키" value={originalKey} onChange={setOriginalKey} />
      </div>

      <div className="field">
          <label htmlFor="meter">박자</label>
          <select id="meter" value={meter} onChange={(e) => setMeter(e.target.value)}>
            {METERS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
      </div>

      <section className="stack-sm">
        <h2>{songId ? '악보' : '악보 파일'}</h2>
        {songId && (
          <ChartList
            charts={saved.charts}
            urls={saved.urls}
            action={(c) =>
              confirm === c.id ? (
                <button type="button" className="text-link danger" onClick={() => removeChart(c)}>
                  정말 지우기
                </button>
              ) : (
                <button type="button" className="text-link" onClick={() => setConfirm(c.id)}>
                  지우기
                </button>
              )
            }
          />
        )}
        {confirm && <Notice kind="info">이 악보에 팀원들이 적은 필기도 함께 지워져요.</Notice>}
        {chartError && <Notice>{chartError}</Notice>}
        <ChartPicker drafts={drafts} defaultKey={originalKey} onChange={setDrafts} onError={setError} />
        <p className="hint">
          {songId
            ? '새로 고른 악보는 곡 저장을 누르면 올라가요. 지우기는 바로 적용돼요.'
            : '키가 다른 악보를 더 올려 두면 콘티에서 골라 쓸 수 있어요.'}
        </p>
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

      <section className="stack-sm">
        <h2>참고 영상</h2>
        {videos.map((v, i) => (
          <div key={i} className="stack-sm">
            <div className="field">
              <label htmlFor={`video-${i}`}>영상 {i + 1} 링크</label>
              <input id={`video-${i}`} type="url" value={v.url} onChange={(e) => setVideo(i, { url: e.target.value })} placeholder="유튜브 링크" maxLength={500} />
            </div>
            <div className="field">
              <label htmlFor={`video-team-${i}`}>영상 {i + 1}의 찬양팀</label>
              <input id={`video-team-${i}`} value={v.team} onChange={(e) => setVideo(i, { team: e.target.value })} placeholder="예: 마커스워십" maxLength={60} />
            </div>
            <VideoCard key={v.url.trim()} url={v.url.trim()} team={v.team.trim()} />
            {(videos.length > 1 || v.url || v.team) && (
              <button
                type="button"
                className="text-link"
                onClick={() => setVideos((cur) => (cur.length > 1 ? cur.filter((_, j) => j !== i) : [{ url: '', team: '' }]))}
              >
                영상 {i + 1} 빼기
              </button>
            )}
          </div>
        ))}
        {videos.length < MAX_VIDEOS && (
          <button type="button" className="btn ghost" onClick={() => setVideos((cur) => [...cur, { url: '', team: '' }])}>
            영상 추가
          </button>
        )}
      </section>
      </fieldset>

      {busy && <Notice kind="info">{busy}</Notice>}
      {error && <Notice>{error}</Notice>}

      <button className="btn big" type="submit" disabled={Boolean(busy) || !ready}>
        {busy ? '저장하는 중이에요' : '곡 저장'}
      </button>
    </form>
  )
}
