import { useState } from 'react'
import { Page } from '../app/Layout'
import type { Client } from '../domain/model'
import { subtitle } from '../domain/model'
import { format } from '../lib/format'
import { plural } from '../lib/plural'
import { deadlineStatus, realizationClients, wonProspects } from '../services/engagement'
import { useStore } from '../store/store'
import { Avatar } from '../ui/Badges'
import { Empty } from '../ui/Common'
import { Icon } from '../ui/Icon'
import { Checklist, DeadlineBadge, DeadlineInput, PaymentStatusSelect, PhaseBar, checklistProgress } from '../features/EngagementControls'

export function RealizationsPage() {
  const clients = useStore((s) => s.db.clients)
  const [published, setPublished] = useState<string | null>(null)
  const projects = realizationClients(clients)
  const waiting = wonProspects(clients)
  const publishedClient = clients.find((c) => c.id === published)
  return (
    <Page title="Realizacje" subtitle={plural.clients(projects.length)}>
      {projects.length === 0 && waiting.length === 0
        ? <Empty icon="hammer" title="Brak stron w realizacji" message="Gdy klient się zgodzi, kliknij „Wygrany → Rozpocznij realizację” w jego karcie albo przeciągnij go na „Realizacje” w menu." />
        : <div className="stack" style={{ gap: 14, maxWidth: 1000 }}>
          {waiting.length > 0 && (
            <div className="section row" style={{ borderColor: 'var(--stage-progress)' }}>
              <Icon name="download" style={{ color: 'var(--stage-progress)' }} />
              <div style={{ flex: 1 }}><strong>{plural.clients(waiting.length)} z etapem „W realizacji” w lejku</strong><div className="small muted">{waiting.map((c) => c.company).join(', ')}</div></div>
              <button className="btn soft" onClick={() => waiting.forEach((c) => useStore.getState().requestMove(c.id, 'realization'))}>Przenieś do Realizacji</button>
            </div>
          )}
          {projects.map((c) => <ProjectRow key={c.id} client={c} onPublished={() => setPublished(c.id)} />)}
        </div>}
      {publishedClient && (
        <div className="backdrop" onMouseDown={() => setPublished(null)}>
          <div className="modal" style={{ width: 420 }} onMouseDown={(e) => e.stopPropagation()}>
            <h2>Przenieść klienta do Opieki?</h2>
            <p className="muted">Strona „{publishedClient.company}” jest opublikowana. W Opiece zapiszesz abonament i odnowienia domeny i hostingu.</p>
            <div className="modal-actions">
              <button className="btn" onClick={() => setPublished(null)}>Nie teraz</button>
              <button className="btn brand" onClick={() => { useStore.getState().requestMove(publishedClient.id, 'care'); setPublished(null) }}>Przenieś do Opieki…</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  )
}

function ProjectRow({ client, onPublished }: { client: Client; onPublished: () => void }) {
  const [showTasks, setShowTasks] = useState(false)
  const status = deadlineStatus(client.projectDeadline)
  const border = status === 'overdue' ? 'var(--overdue)' : status === 'soon' ? 'var(--today)' : undefined
  return (
    <div className="card stack" style={{ gap: 12, borderColor: border, borderWidth: border ? 1.5 : 1 }}>
      <div className="row">
        <Avatar name={client.company} size={34} />
        <div style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => useStore.getState().setUI({ selectedClientID: client.id })}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{client.company}</div>
          {subtitle(client) && <div className="small muted">{subtitle(client)}</div>}
        </div>
        <span className="spacer" />
        <span className="mono" style={{ fontWeight: 700, color: client.value > 0 ? 'var(--brand-text)' : 'var(--secondary)' }}>{client.value > 0 ? format.currency(client.value) : 'Bez kwoty'}</span>
        <PaymentStatusSelect client={client} />
      </div>
      <PhaseBar client={client} onPublished={onPublished} />
      <div className="row wrap">
        <DeadlineBadge date={client.projectDeadline} />
        <DeadlineInput client={client} />
        <span className="spacer" />
        <button className="chip" onClick={() => setShowTasks(!showTasks)}><Icon name="check" size={12} />Zadania {checklistProgress(client)}</button>
      </div>
      {showTasks && <Checklist client={client} />}
    </div>
  )
}
