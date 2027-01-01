import { useCallback, useEffect, useState } from 'react'
import { errorText } from '../lib/supabase'
import { useLive } from '../lib/live'
import { dateLabel, listItems, listSetlists, type Setlist, type SetlistItem } from '../lib/setlists'
import { inKakao, isIOS, openOutsideKakao } from '../lib/env'
import { sectionName } from '../lib/form'
import type { Membership } from '../lib/types'
import { formKind, Icon, Notice } from '../components/ui'
import PrintSheets from '../components/PrintSheets'

// '악보 PDF'는 A3 가로 파일을 직접 만들고, '콘티만'은 곡 순서·키·송폼·메모를 휴대폰에서 인쇄합니다. 휴대폰의 인쇄 창에서 'PDF로 저장'을 고를 수 있습니다.
export default function SetlistPrint({ me, setlistId }: { me: Membership; setlistId: string }) {
  const [loaded, setLoaded] = useState<{ setlist: Setlist; items: SetlistItem[] } | null>(null)
  const [error, setError] = useState('')
  const [withSheets, setWithSheets] = useState(true)
  // '콘티만'을 다녀와도 직접 고른 배치가 남게 여기에 둡니다.
  const [manual, setManual] = useState<string[][] | null>(null)
  // 카카오톡 안에서는 파일 저장도 인쇄도 안 됩니다.
  const include = withSheets && !inKakao() && Boolean(loaded?.items.length)

  const load = useCallback(async () => {
    try {
      const setlist = (await listSetlists(me.teamId)).find((s) => s.id === setlistId)
      if (!setlist) throw new Error('콘티를 찾지 못했어요. 지워졌을 수 있어요.')
      setLoaded({ setlist, items: await listItems(setlist.id) })
      setError('')
    } catch (e) {
      setError(errorText(e))
    }
  }, [me.teamId, setlistId])
  useEffect(() => {
    void load()
  }, [load])
  useLive(load)

  // 저장되는 PDF의 파일 이름은 화면 제목을 따라갑니다.
  const date = loaded ? dateLabel(loaded.setlist.service_date) : ''
  useEffect(() => {
    if (!date) return
    const before = document.title
    document.title = `${date} 콘티`
    return () => {
      document.title = before
    }
  }, [date])

  return (
    <main className="screen print-screen">
      <div className="topbar no-print">
        <a className="icon-btn" href={`#/setlist/${setlistId}`} aria-label="콘티로 돌아가기">
          <Icon name="back" />
        </a>
      </div>

      {error && (
        <div className="no-print">
          <Notice>{error}</Notice>
        </div>
      )}
      {!loaded && !error && <p className="muted">콘티를 불러오는 중이에요</p>}

      {loaded && (
        <>
          {!inKakao() && loaded.items.length > 0 && (
            <div className="segment no-print" role="group" aria-label="저장할 내용">
              <button type="button" aria-pressed={withSheets} onClick={() => setWithSheets(true)}>
                악보 PDF
              </button>
              <button type="button" aria-pressed={!withSheets} onClick={() => setWithSheets(false)}>
                콘티만
              </button>
            </div>
          )}
          {include && (
            <PrintSheets
              userId={me.userId}
              items={loaded.items}
              title={[date, me.teamName, loaded.setlist.title, loaded.setlist.note].filter(Boolean).join(' · ')}
              fileName={`콘티-${loaded.setlist.service_date}.pdf`}
              manual={manual}
              setManual={setManual}
            />
          )}

          {!include && (
            <>
          <article className="paper">
            <header className="paper-head">
              <h1>{date}</h1>
              <p>{[me.teamName, loaded.setlist.title].filter(Boolean).join(' · ')}</p>
            </header>
            {loaded.setlist.note && <p className="paper-note">{loaded.setlist.note}</p>}
            <ol className="paper-songs">
              {loaded.items.map((item, i) => {
                const form = item.form ?? item.songs.default_form
                const memos = form.flatMap((s, n) => (s.memo ? [`${n + 1}. ${sectionName(s.t)}: ${s.memo}`] : []))
                return (
                  <li key={item.id}>
                    <span className="paper-order">{i + 1}</span>
                    <div className="paper-song">
                      <div className="paper-title">
                        <h2>{item.songs.title}</h2>
                        <span className="paper-key">
                          {item.key}
                          {item.key !== item.songs.original_key && <small> 원키 {item.songs.original_key}</small>}
                        </span>
                      </div>
                      {form.length > 0 && (
                        <div className="formchips paper-form">
                          {form.map((s, n) => (
                            <span key={n} className={`formchip ${formKind(s.t)}`}>
                              {s.t}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.memo && <p>{item.memo}</p>}
                      {memos.map((m) => (
                        <p key={m} className="paper-memo">
                          {m}
                        </p>
                      ))}
                    </div>
                  </li>
                )
              })}
            </ol>
            {loaded.items.length === 0 && <p>아직 넣은 곡이 없어요.</p>}
          </article>

          <div className="bottom-actions no-print">
            {inKakao() ? (
              <>
                <p className="hint">카카오톡 안에서는 저장과 인쇄가 안 돼요. 브라우저에서 열어 주세요.</p>
                <button type="button" className="btn big" onClick={openOutsideKakao}>
                  브라우저로 열기
                </button>
              </>
            ) : (
              <>
                <p className="hint">
                  {isIOS()
                    ? '인쇄 화면에서 공유 버튼을 눌러 ‘파일에 저장’을 고르면 PDF로 남아요.'
                    : '인쇄 창에서 ‘PDF로 저장’을 고르면 파일로 남아요.'}{' '}
                  인쇄 창이 안 뜨면 브라우저에서 열어 주세요.
                </p>
                <button type="button" className="btn big" onClick={() => window.print()}>
                  인쇄
                </button>
              </>
            )}
          </div>
            </>
          )}
        </>
      )}
    </main>
  )
}
