import { useState } from 'react'
import { Page } from '../app/Layout'
import type { Client } from '../domain/model'
import { daysBetween, isoDay, parseIsoDay } from '../lib/dates'
import { format } from '../lib/format'
import { plural } from '../lib/plural'
import { touchIfStale } from '../services/clients'
import { RENEWAL_REMINDER_DAYS, careClients, careSummary, recordCareUpdate } from '../services/engagement'
import { useStore } from '../store/store'
import { Avatar, DateBadge } from '../ui/Badges'
import { Empty, KPI } from '../ui/Common'
import { Icon } from '../ui/Icon'
import { websiteURL } from '../features/ClientPanel'

export function CarePage() {
  const clients = useStore((s) => s.db.clients)
  const care = careClients(clients)
  const summary = careSummary(clients)
  return (
    <Page title="Opieka" subtitle={plural.clients(care.length)}>
      {care.length === 0
        ? <Empty icon="shield" title="Nikt nie jest jeszcze w Opiece" message="Po publikacji strony przenieś klienta do Opieki – zapiszesz abonament i przypomnienia o odnowieniu domeny i hostingu." />
        : <div className="stack" style={{ gap: 16, maxWidth: 1100 }}>
          <div className="kpis">
            <KPI title="Klienci w opiece" value={String(summary.clientCount)} icon="shield" caption="strony w stałej opiece" />
            <KPI title="Przychód miesięczny" value={format.currency(summary.monthlyRevenue)} icon="cycle" highlight caption={`rocznie ${format.currency(summary.monthlyRevenue * 12)}`} />
            <div className="card">
              <div className="kpi-title row muted small" style={{ fontWeight: 500, marginBottom: 6 }}><Icon name="calendar" size={14} />Najbliższe odnowienia</div>
              {summary.upcomingRenewals.length === 0 && <span className="faint small">Brak zaplanowanych odnowień</span>}
              {summary.upcomingRenewals.slice(0, 3).map((r) => (
                <div key={r.clientID + r.kind} className="row small" style={{ marginTop: 6 }}>
                  <Icon name={r.kind === 'domain' ? 'globe' : 'server'} size={13} /><span className="truncate">{r.company}</span><span className="spacer" /><DateBadge date={r.date} />
                </div>
              ))}
            </div>
          </div>
          {care.map((c) => <CareRow key={c.id} client={c} />)}
        </div>}
    </Page>
  )
}

const edit = (id: string, recipe: (c: Client) => void) => useStore.getState().updateClient(id, (c) => { recipe(c); touchIfStale(c) })

function DateField({ value, onChange, label }: { value: Date | null; onChange: (d: Date | null) => void; label: string }) {
  const soon = value && daysBetween(new Date(), value) >= 0 && daysBetween(new Date(), value) <= RENEWAL_REMINDER_DAYS
  return (
    <div className="row">
      <input type="date" className="field mono" aria-label={label} value={value ? isoDay(value) : ''} onChange={(e) => onChange(parseIsoDay(e.target.value))} />
      {soon && <span title={`Odnowienie za mniej niż ${RENEWAL_REMINDER_DAYS} dni`} style={{ color: 'var(--today)' }}><Icon name="clock" /></span>}
    </div>
  )
}

function CareRow({ client }: { client: Client }) {
  const [note, setNote] = useState('')
  const site = websiteURL(client.publishedURL)
  const save = () => { useStore.getState().updateClient(client.id, (c) => recordCareUpdate(c, note)); setNote('') }
  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row">
        <Avatar name={client.company} size={34} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15, cursor: 'pointer' }} onClick={() => useStore.getState().setUI({ selectedClientID: client.id })}>{client.company}</div>
          {site ? <a className="small row" href={site} target="_blank" rel="noreferrer"><Icon name="globe" size={12} />{client.publishedURL}</a> : <span className="small faint">Brak adresu strony</span>}
        </div>
        <span className="spacer" />
        <div style={{ textAlign: 'right' }}>
          <div className="mono" style={{ fontWeight: 800, color: client.careMonthlyFee > 0 ? 'var(--brand-text)' : 'var(--secondary)' }}>{client.careMonthlyFee > 0 ? `${format.currency(client.careMonthlyFee)} / mies.` : 'Bez abonamentu'}</div>
          {client.careStartDate && <div className="small muted mono">od {format.mediumDate(client.careStartDate)}</div>}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 90px 1fr', gap: '8px 12px', alignItems: 'center' }} className="small">
        <span className="muted" style={{ textAlign: 'right' }}>Strona</span>
        <input className="field" placeholder="firma.pl" value={client.publishedURL} onChange={(e) => edit(client.id, (c) => { c.publishedURL = e.target.value })} />
        <span className="muted" style={{ textAlign: 'right' }}>Abonament</span>
        <div className="row"><input className="field mono" type="number" min={0} value={client.careMonthlyFee} onChange={(e) => edit(client.id, (c) => { c.careMonthlyFee = Math.max(0, Number(e.target.value) || 0) })} style={{ textAlign: 'right' }} /><span className="muted">zł / mies.</span></div>
        <span className="muted" style={{ textAlign: 'right' }}>Domena</span>
        <DateField label="Odnowienie domeny" value={client.domainRenewal} onChange={(d) => edit(client.id, (c) => { c.domainRenewal = d })} />
        <span className="muted" style={{ textAlign: 'right' }}>Hosting</span>
        <DateField label="Odnowienie hostingu" value={client.hostingRenewal} onChange={(d) => edit(client.id, (c) => { c.hostingRenewal = d })} />
        <span className="muted" style={{ textAlign: 'right' }}>Ostatnio</span>
        <span className="mono muted">{client.lastCareUpdate ? `${format.relativeDay(client.lastCareUpdate)} · ${format.daysDistance(client.lastCareUpdate)}` : 'Brak aktualizacji'}</span>
        <span className="muted" style={{ textAlign: 'right' }}>Start</span>
        <DateField label="Start opieki" value={client.careStartDate} onChange={(d) => edit(client.id, (c) => { c.careStartDate = d })} />
      </div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); save() }}>
        <input className="field" placeholder="Co zrobione? np. aktualizacja cennika" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn soft" type="submit" title="Zapisuje datę aktualizacji i wpis w historii">Zapisz aktualizację</button>
      </form>
      <textarea className="field" style={{ minHeight: 60 }} placeholder="Notatki „co zrobione” – zakres opieki, dostępy, ustalenia" value={client.careNotes} onChange={(e) => edit(client.id, (c) => { c.careNotes = e.target.value })} />
    </div>
  )
}
