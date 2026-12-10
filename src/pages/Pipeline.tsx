import { useState, type DragEvent } from 'react'
import { DRAG_TYPE, Page } from '../app/Layout'
import type { Client, PipelineStage } from '../domain/model'
import { LOST_REASON_TITLE, STAGE_INFO, isOpen, subtitle } from '../domain/model'
import { format } from '../lib/format'
import { paymentProgress, paymentProgressTitle, pipelineColumns } from '../services/pipeline'
import { useStore } from '../store/store'
import { Avatar, DateBadge, EngagementBadge, Tinted } from '../ui/Badges'
import { Icon } from '../ui/Icon'

export function PipelinePage() {
  const clients = useStore((s) => s.db.clients)
  const openCount = clients.filter((c) => isOpen(c.stage))
  return (
    <Page title="Lejek" subtitle={`${openCount.length} otwartych · ${format.currency(openCount.reduce((s, c) => s + c.value, 0))}`}>
      <div className="board">
        {pipelineColumns(clients).map((column) => <Column key={column.stage} stage={column.stage} clients={column.clients} total={column.totalValue} />)}
      </div>
    </Page>
  )
}

function Column({ stage, clients, total }: { stage: PipelineStage; clients: Client[]; total: number }) {
  const [target, setTarget] = useState(false)
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setTarget(false)
    const id = e.dataTransfer.getData(DRAG_TYPE)
    if (id) useStore.getState().requestStage(id, stage)
  }
  return (
    <div className={`column ${target ? 'drop' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setTarget(true) } }} onDragLeave={() => setTarget(false)} onDrop={onDrop}>
      <div style={{ padding: '0 4px' }}>
        <div className="row" style={{ fontWeight: 700 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: STAGE_INFO[stage].color }} />{STAGE_INFO[stage].title}
          <span className="chip mono" style={{ cursor: 'default', padding: '0 7px' }}>{clients.length}</span>
        </div>
        <div className="small muted mono">{format.currency(total)}</div>
      </div>
      <div className="stack" style={{ gap: 8, overflowY: 'auto', flex: 1 }}>
        {clients.map((c) => <Card key={c.id} client={c} />)}
        {clients.length === 0 && <div className="small faint" style={{ textAlign: 'center', padding: 24, border: '1px dashed var(--border)', borderRadius: 10 }}>{target ? 'Upuść tutaj' : 'Przeciągnij kartę tutaj'}</div>}
      </div>
      {isOpen(stage) && <button className="chip" style={{ justifyContent: 'flex-start' }} onClick={() => useStore.getState().setUI({ quickAdd: { stage } })}><Icon name="plus" size={12} />Dodaj</button>}
    </div>
  )
}

function Card({ client }: { client: Client }) {
  const selected = useStore((s) => s.ui.selectedClientID === client.id)
  const progress = paymentProgress(client)
  return (
    <div className={`pcard ${selected ? 'selected' : ''}`} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, client.id); e.dataTransfer.effectAllowed = 'move' }}
      onClick={() => useStore.getState().setUI({ selectedClientID: client.id })} title={client.nextAction ? `Następny krok: ${client.nextAction}` : client.company}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <Avatar name={client.company} size={26} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, lineHeight: 1.25 }}>{client.company}</div>
          {subtitle(client) && <div className="small muted truncate">{subtitle(client)}</div>}
          <div style={{ marginTop: 3 }}><EngagementBadge engagement={client.engagement} /></div>
        </div>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <span className="mono" style={{ fontWeight: 600, color: client.value > 0 ? undefined : 'var(--secondary)' }}>{client.value > 0 ? format.currency(client.value) : '—'}</span>
        <span className="spacer" />
        {client.stage === 'inProgress' || client.stage === 'done'
          ? <Tinted text={paymentProgressTitle(progress)} color={progress.kind === 'paid' ? 'var(--paid)' : progress.kind === 'noPlan' ? 'var(--upcoming)' : 'var(--today)'} icon="bank" />
          : client.stage === 'lost'
            ? client.lostReason && <Tinted text={LOST_REASON_TITLE[client.lostReason]} color="var(--stage-lost)" />
            : client.nextDate ? <DateBadge date={client.nextDate} /> : <Tinted text="Brak kroku" color="var(--upcoming)" icon="calendar" />}
      </div>
    </div>
  )
}
