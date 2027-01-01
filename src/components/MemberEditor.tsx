import { useState } from 'react'
import { db, errorText } from '../lib/supabase'
import { mustChange } from '../lib/setlists'
import { PARTS } from '../lib/types'
import { Notice, PillGroup, toggleIn } from './ui'

type Props = {
  teamId: string
  member: { user_id: string; name: string; parts: string[] }
  onDone: () => Promise<void>
  // 리더를 넘긴 뒤에는 내 권한도 다시 읽어야 합니다.
  onHandedOver: () => Promise<void>
}

// 리더가 팀원의 파트를 고치거나, 리더를 넘기거나, 팀에서 내보냅니다. 리더 자신에게는 열리지 않습니다.
export default function MemberEditor({ teamId, member, onDone, onHandedOver }: Props) {
  const [parts, setParts] = useState(member.parts)
  const [confirm, setConfirm] = useState<'' | 'leader' | 'remove'>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const labelId = `parts-${member.user_id}`

  async function run(work: () => Promise<void>, after = onDone) {
    setBusy(true)
    setError('')
    try {
      await work()
      await after()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const save = () =>
    run(async () => {
      const { error: rpcError } = await db().rpc('set_member_parts', { t: teamId, member: member.user_id, new_parts: parts })
      if (rpcError) throw rpcError
    })

  const handOver = () =>
    run(async () => {
      const { error: rpcError } = await db().rpc('transfer_leader', { t: teamId, member: member.user_id })
      if (rpcError) throw rpcError
    }, onHandedOver)

  const remove = () =>
    run(async () =>
      mustChange(await db().from('team_members').delete().eq('team_id', teamId).eq('user_id', member.user_id).select('user_id')),
    )

  return (
    <div className="member-editor">
      <span id={labelId} className="label">
        {member.name}의 파트
      </span>
      <PillGroup options={PARTS} selected={parts} onToggle={(p) => setParts((cur) => toggleIn(cur, p))} labelId={labelId} />
      {error && <Notice>{error}</Notice>}
      <button type="button" className={confirm ? 'btn ghost' : 'btn'} disabled={busy} onClick={save}>
        파트 저장
      </button>
      {confirm === '' && (
        <div className="btn-row member-actions">
          <button type="button" className="text-link" onClick={() => setConfirm('leader')}>
            리더 넘기기
          </button>
          <button type="button" className="text-link danger" onClick={() => setConfirm('remove')}>
            팀에서 내보내기
          </button>
        </div>
      )}
      {confirm !== '' && (
        <>
          <p className="hint">
            {confirm === 'leader'
              ? `${member.name}에게 넘기면 나는 팀원이 돼요. 되돌리려면 새 리더가 다시 넘겨야 해요.`
              : `${member.name}: 내보내도 지금 초대 링크를 알면 다시 들어올 수 있어요. 막으려면 내보낸 뒤 초대 링크를 새로 만들어 주세요.`}
          </p>
          <div className="btn-row">
            <button type="button" className="btn ghost" onClick={() => setConfirm('')}>
              취소
            </button>
            <button
              type="button"
              className={confirm === 'remove' ? 'btn danger grow' : 'btn grow'}
              disabled={busy}
              onClick={confirm === 'leader' ? handOver : remove}
            >
              {confirm === 'leader' ? '리더 넘기기' : '내보내기'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
