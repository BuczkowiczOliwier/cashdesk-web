import { useState } from 'react'
import type { Client, ProjectPaymentStatus } from '../domain/model'
import { PAYMENT_STATUS_TITLE, PHASES, PHASE_TITLE, nextPhase } from '../domain/model'
import { isoDay, parseIsoDay } from '../lib/dates'
import { capitalize, format } from '../lib/format'
import { addTask, canSetPaymentStatus, deadlineStatus, paymentStatus, removeTask, setDeadline, setPaymentStatus, setPhase, toggleTask } from '../services/engagement'
import { useStore } from '../store/store'
import { Tinted } from '../ui/Badges'
import { Icon } from '../ui/Icon'

/** Five segments „Brief / materiały → … → Opublikowana”; one click sets the phase. */
export function PhaseBar({ client, onPublished }: { client: Client; onPublished?: () => void }) {
  const current = client.projectPhase ?? 'brief'
  const index = PHASES.indexOf(current)
  const next = nextPhase(current)
  const set = (phase: typeof current) => {
    const published = useStore.getState().updateClient(client.id, (c) => setPhase(c, phase))
    if (published) onPublished?.()
  }
  return (
    <div>
      <div className="row" style={{ marginBottom: 6 }}>
        <span style={{ color: 'var(--stage-progress)', fontWeight: 600 }} className="row"><Icon name="hammer" size={14} />{PHASE_TITLE[current]}</span>
        <span className="small muted mono">{index + 1} / {PHASES.length}</span>
        <span className="spacer" />
        {next && <button className="chip" style={{ color: 'var(--brand-text)' }} onClick={() => set(next)} title={`Następny etap: ${PHASE_TITLE[next]}`}>{PHASE_TITLE[next]} <Icon name="arrow" size={11} /></button>}
      </div>
      <div className="segments">
        {PHASES.map((phase, i) => (
          <button key={phase} className="segment" title={PHASE_TITLE[phase]} aria-label={PHASE_TITLE[phase]} onClick={() => set(phase)}
            style={{ background: i <= index ? 'var(--stage-progress)' : undefined }} />
        ))}
      </div>
    </div>
  )
}

const STATUS_COLOR: Record<ProjectPaymentStatus, string> = { waiting: 'var(--today)', deposit: 'var(--upcoming)', paidInFull: 'var(--paid)' }

/** „Czeka / Zaliczka / Zapłacone w całości” – reads and writes the payment plan. */
export function PaymentStatusSelect({ client }: { client: Client }) {
  const status = paymentStatus(client)
  const enabled = canSetPaymentStatus(client)
  return (
    <select className="field" style={{ width: 'auto', padding: '3px 8px', fontSize: 12, fontWeight: 600, color: STATUS_COLOR[status] }}
      value={status} disabled={!enabled} title={enabled ? 'Status płatności – zmienia wpłaty w planie płatności' : 'Najpierw wpisz kwotę projektu'}
      onChange={(e) => useStore.getState().updateClient(client.id, (c) => setPaymentStatus(c, e.target.value as ProjectPaymentStatus))}>
      {(Object.keys(PAYMENT_STATUS_TITLE) as ProjectPaymentStatus[]).map((s) => <option key={s} value={s}>{PAYMENT_STATUS_TITLE[s]}</option>)}
    </select>
  )
}

/** Deadline: red when overdue, orange when less than 3 days are left. */
export function DeadlineBadge({ date }: { date: Date | null }) {
  const status = deadlineStatus(date)
  if (!date) return <Tinted text="Bez terminu" color="var(--upcoming)" icon="flag" />
  const color = status === 'overdue' ? 'var(--overdue)' : status === 'soon' ? 'var(--today)' : 'var(--upcoming)'
  return <Tinted text={`Termin: ${format.relativeDay(date)}`} color={color} icon="flag" title={`${capitalize(format.longDate(date))} · ${format.daysDistance(date)}`} />
}

export function DeadlineInput({ client }: { client: Client }) {
  return (
    <input type="date" className="field mono" style={{ width: 150, padding: '3px 8px' }} aria-label="Termin oddania"
      value={client.projectDeadline ? isoDay(client.projectDeadline) : ''}
      onChange={(e) => useStore.getState().updateClient(client.id, (c) => setDeadline(c, parseIsoDay(e.target.value)))} />
  )
}

export function Checklist({ client }: { client: Client }) {
  const [text, setText] = useState('')
  const update = useStore((s) => s.updateClient)
  return (
    <div className="stack" style={{ gap: 4 }}>
      {client.projectTasks.map((task) => (
        <div key={task.id} className="row">
          <button className="btn ghost icon-only" style={{ color: task.isDone ? 'var(--paid)' : 'var(--secondary)' }} onClick={() => update(client.id, (c) => toggleTask(c, task.id))} aria-label={task.isDone ? 'Oznacz jako niezrobione' : 'Oznacz jako zrobione'}>
            <Icon name={task.isDone ? 'check' : 'circle'} />
          </button>
          <span style={{ textDecoration: task.isDone ? 'line-through' : undefined, color: task.isDone ? 'var(--secondary)' : undefined }}>{task.title}</span>
          <span className="spacer" />
          <button className="btn ghost icon-only faint" onClick={() => update(client.id, (c) => removeTask(c, task.id))} aria-label="Usuń zadanie"><Icon name="trash" size={13} /></button>
        </div>
      ))}
      <form className="row" onSubmit={(e) => { e.preventDefault(); update(client.id, (c) => addTask(c, text)); setText('') }}>
        <Icon name="plus" size={14} style={{ color: 'var(--secondary)' }} />
        <input className="field" style={{ border: 'none', background: 'transparent', boxShadow: 'none', padding: 4 }} placeholder="Dodaj zadanie" value={text} onChange={(e) => setText(e.target.value)} />
      </form>
    </div>
  )
}

export const checklistProgress = (client: Client) => `${client.projectTasks.filter((t) => t.isDone).length} / ${client.projectTasks.length}`
