import { Page } from '../app/Layout'
import { generateSampleClients } from '../services/sampleData'
import { capitalize, format } from '../lib/format'
import { plural } from '../lib/plural'
import { completeNextStep, snooze } from '../services/clients'
import { dashboardMetrics, greeting, monthlyRevenue, overduePayments, recentActivities } from '../services/metrics'
import { BUCKET_TITLE, dueCount, todoSections, type Bucket, type TodoItem } from '../services/tasks'
import { useStore } from '../store/store'
import { DateBadge, EngagementBadge, StageBadge } from '../ui/Badges'
import { Empty, KPI } from '../ui/Common'
import { Icon } from '../ui/Icon'
import { RevenueBars } from './Statistics'

export function DashboardPage() {
  const clients = useStore((s) => s.db.clients)
  const name = useStore((s) => s.db.settings.ownerName)
  if (clients.length === 0) return <Page title="Pulpit"><Welcome /></Page>

  const now = new Date()
  const m = dashboardMetrics(clients, now)
  const sections = todoSections(clients, now)
  const due = dueCount(sections)
  const overdue = overduePayments(clients, now)
  const open = (id: string) => useStore.getState().setUI({ selectedClientID: id })

  return (
    <Page title="Pulpit">
      <div className="stack" style={{ gap: 20 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 26, letterSpacing: '-0.02em' }}>{greeting(now.getHours(), name)} 👋</h2>
          <div className="muted">{capitalize(format.longDate(now))} · {due === 0 ? 'na dziś wszystko zrobione ✨' : `masz ${plural.tasks(due)} na dziś`}</div>
        </div>
        {overdue.length > 0 && (
          <div className="section highlight row" style={{ cursor: 'pointer' }} onClick={() => open(overdue[0].client.id)}>
            <Icon name="bank" style={{ color: 'var(--overdue)' }} />
            <strong>Zaległe płatności: {overdue.length}</strong>
            <span className="mono muted">na {format.currency(m.overduePaymentsTotal)}</span>
            <span className="spacer" /><span className="small" style={{ color: 'var(--overdue)' }}>Pokaż klienta →</span>
          </div>
        )}
        <div className="kpis">
          <KPI title="Zarobione w tym miesiącu" value={format.currency(m.earnedThisMonth)} icon="bank" highlight
            caption={m.monthOverMonthChange !== null ? <span style={{ color: m.monthOverMonthChange >= 0 ? 'var(--paid)' : 'var(--overdue)', fontWeight: 600 }}>{format.signedPercent(m.monthOverMonthChange)} vs poprzedni miesiąc</span> : 'brak danych z poprzedniego miesiąca'} />
          <KPI title="Możesz zarobić" value={format.currency(m.weightedForecast)} icon="target" caption={`realnie z ${format.currency(m.pipelineValue)} w lejku`} />
          <KPI title="Aktywni klienci" value={String(m.activeClients)} icon="people" caption={m.conversionRate !== null ? `konwersja ${format.percent(m.conversionRate)}` : undefined} />
          <KPI title="Do zapłaty" value={format.currency(m.unpaidTotal)} icon="clock" caption={m.overduePaymentsCount ? `${m.overduePaymentsCount} po terminie` : 'wszystko w terminie'} />
        </div>
        <div className="grid2">
          <div className="card">
            <h3>Do zrobienia</h3>
            {sections.overdue.length + sections.today.length + sections.thisWeek.length === 0
              ? <p className="muted">Brak zaplanowanych kroków na najbliższy tydzień.</p>
              : (['overdue', 'today', 'thisWeek'] as Bucket[]).map((bucket) => sections[bucket].length > 0 && (
                <div key={bucket} style={{ marginBottom: 10 }}>
                  <div className="small" style={{ fontWeight: 700, color: bucket === 'overdue' ? 'var(--overdue)' : bucket === 'today' ? 'var(--today)' : 'var(--secondary)', margin: '6px 0' }}>{BUCKET_TITLE[bucket]} · {sections[bucket].length}</div>
                  {sections[bucket].map((item) => <TodoRow key={item.clientID} item={item} />)}
                </div>
              ))}
          </div>
          <div className="stack" style={{ gap: 16 }}>
            <div className="card">
              <h3>Przychód – 6 miesięcy</h3>
              <RevenueBars data={monthlyRevenue(clients, 6, now)} />
            </div>
            <div className="card">
              <h3>Ostatnia aktywność</h3>
              {recentActivities(clients).map(({ client, activity }) => (
                <div key={activity.id} className="row" style={{ padding: '6px 0', cursor: 'pointer' }} onClick={() => open(client.id)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="truncate" style={{ fontWeight: 500 }}>{activity.text.split('\n')[0]}</div>
                    <div className="small muted">{client.company}</div>
                  </div>
                  <span className="small muted mono">{format.relativeDateTime(activity.date)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Page>
  )
}

function TodoRow({ item }: { item: TodoItem }) {
  const client = useStore((s) => s.db.clients.find((c) => c.id === item.clientID))
  const update = useStore((s) => s.updateClient)
  if (!client) return null
  return (
    <div className="row" style={{ padding: '7px 4px', borderTop: '1px solid var(--border)' }}>
      <button className="btn ghost icon-only" title="Zrobione – zapisz w historii" aria-label={`Oznacz jako zrobione: ${item.action}`}
        onClick={() => useStore.getState().applyOutcome(client.id, update(client.id, (c) => completeNextStep(c)))}><Icon name="circle" /></button>
      <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => useStore.getState().setUI({ selectedClientID: client.id })}>
        <div className="truncate" style={{ fontWeight: 600 }}>{item.action}</div>
        <div className="row small muted"><span className="truncate">{item.company}</span><StageBadge stage={item.stage} /><EngagementBadge engagement={client.engagement} /></div>
      </div>
      <button className="chip" onClick={() => update(client.id, (c) => snooze(c, 1))} title="Przesuń na jutro">+1 dzień</button>
      <DateBadge date={item.date} />
    </div>
  )
}

function Welcome() {
  const load = () => useStore.getState().mutate((db) => { db.clients.push(...generateSampleClients()) })
  return (
    <Empty icon="sparkles" title="Witaj w CashDesk"
      message="To Twój CRM do sprzedaży stron: lejek, telefony, oferty, realizacje i opieka. Dodaj pierwszą firmę albo wczytaj przykładowe dane, żeby zobaczyć, jak to działa. Dane zostają w tej przeglądarce."
      action={<div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn brand" onClick={() => useStore.getState().setUI({ quickAdd: { stage: 'new' } })}><Icon name="plus" />Dodaj pierwszego klienta</button>
        <button className="btn" onClick={load}><Icon name="sparkles" />Wczytaj przykładowe dane</button>
      </div>} />
  )
}

