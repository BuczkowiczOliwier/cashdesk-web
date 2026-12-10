import { useState } from 'react'
import { Page } from '../app/Layout'
import { SOURCE_TITLE, STAGE_INFO } from '../domain/model'
import { format } from '../lib/format'
import { dailyActivity, funnel, lostReasons, monthlyRevenue, packagesSold, sources, statisticsSummary, type MonthlyRevenue } from '../services/metrics'
import { useStore } from '../store/store'
import { Empty, KPI } from '../ui/Common'

/** Vertical bars with month labels; the current month is highlighted. */
export function RevenueBars({ data, height = 180 }: { data: MonthlyRevenue[]; height?: number }) {
  const max = Math.max(...data.map((d) => d.amount), 1)
  const total = data.reduce((s, d) => s + d.amount, 0)
  return (
    <div>
      <div className="small muted mono" style={{ marginBottom: 10 }}>razem {format.currency(total)}</div>
      <div className="bars" style={{ height, gap: data.length > 12 ? 3 : 8 }}>
        {data.map((d, i) => (
          <div key={d.month.getTime()} className="bar-col" title={`${format.monthLong(d.month)}: ${format.currency(d.amount)}`}>
            <div className={`bar ${i === data.length - 1 ? 'current' : ''}`} style={{ height: `${(d.amount / max) * 100}%` }} />
            {(data.length <= 12 || i % 3 === 0) && <span className="bar-label">{format.monthShort(d.month)}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

function HBars({ items }: { items: { label: string; value: number; color?: string; suffix?: string }[] }) {
  const max = Math.max(...items.map((i) => i.value), 1)
  return (
    <div className="stack" style={{ gap: 7 }}>
      {items.map((i) => (
        <div key={i.label} className="row small">
          <span style={{ width: 130 }} className="truncate muted">{i.label}</span>
          <div className="hbar"><div style={{ width: `${(i.value / max) * 100}%`, background: i.color ?? 'var(--brand)' }} /></div>
          <span className="mono" style={{ width: 90, textAlign: 'right', fontWeight: 600 }}>{i.suffix ?? i.value}</span>
        </div>
      ))}
    </div>
  )
}

export function StatisticsPage() {
  const clients = useStore((s) => s.db.clients)
  const goal = useStore((s) => s.db.settings.dailyGoal)
  const [months, setMonths] = useState(12)
  if (clients.length === 0) return <Page title="Statystyki"><Empty icon="chart" title="Brak danych" message="Statystyki pojawią się, gdy dodasz klientów." /></Page>
  const s = statisticsSummary(clients)
  const activity = dailyActivity(clients, 14)
  const maxActivity = Math.max(goal, ...activity.map((a) => a.count), 1)
  return (
    <Page title="Statystyki">
      <div className="stack" style={{ gap: 18 }}>
        <div className="kpis">
          <KPI title="Zarobione w tym roku" value={format.currency(s.earnedThisYear)} icon="bank" highlight caption={`łącznie ${format.currency(s.earnedTotal)}`} />
          <KPI title="Konwersja" value={s.conversionRate !== null ? format.percent(s.conversionRate) : '—'} icon="target" caption={`${s.wonCount} wygranych · ${s.lostCount} przegranych`} />
          <KPI title="Średnia wartość" value={s.averageDealValue !== null ? format.currency(s.averageDealValue) : '—'} icon="chart" caption={s.averageDaysToWin !== null ? `średnio ${Math.round(s.averageDaysToWin)} dni do wygranej` : undefined} />
          <KPI title="Klienci" value={String(s.clientCount)} icon="people" caption={`${s.newThisMonth} nowych w tym miesiącu`} />
        </div>
        <div className="card">
          <div className="row" style={{ marginBottom: 6 }}>
            <h3 style={{ margin: 0 }}>Przychód</h3><span className="spacer" />
            {[6, 12, 24].map((m) => <button key={m} className={`chip ${months === m ? 'active' : ''}`} onClick={() => setMonths(m)}>{m} mies.</button>)}
          </div>
          <RevenueBars data={monthlyRevenue(clients, months)} height={200} />
        </div>
        <div className="grid2">
          <div className="card">
            <h3>Lejek konwersji</h3>
            <HBars items={funnel(clients).map((f) => ({ label: STAGE_INFO[f.stage].title, value: f.count, color: STAGE_INFO[f.stage].color, suffix: `${f.count} · ${format.percent(f.rate)}` }))} />
          </div>
          <div className="card">
            <h3>Najlepsze źródła</h3>
            <HBars items={sources(clients).map((x) => ({ label: SOURCE_TITLE[x.source], value: x.wonValue, suffix: format.currency(x.wonValue) }))} />
          </div>
          <div className="card">
            <h3>Aktywność – 14 dni</h3>
            <div className="bars" style={{ height: 140, gap: 4, position: 'relative' }}>
              <div style={{ position: 'absolute', left: 0, right: 0, bottom: `calc(${(goal / maxActivity) * 100}% - 0px)`, borderTop: '1.5px dashed var(--today)' }} title={`Cel: ${goal}`} />
              {activity.map((a, i) => (
                <div key={a.day.getTime()} className="bar-col" title={`${format.shortDate(a.day)}: ${a.count}`}>
                  <div className={`bar ${i === activity.length - 1 ? 'current' : ''}`} style={{ height: `${(a.count / maxActivity) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>Kontakty dziennie · przerywana linia = dzienny cel ({goal})</div>
          </div>
          <div className="card">
            <h3>Powody przegranych i sprzedane pakiety</h3>
            <HBars items={lostReasons(clients).map((x) => ({ label: x.label, value: x.count, color: 'var(--stage-lost)' }))} />
            <div style={{ height: 14 }} />
            <HBars items={packagesSold(clients).map((x) => ({ label: x.label, value: x.count, color: 'var(--stage-done)' }))} />
          </div>
        </div>
      </div>
    </Page>
  )
}
