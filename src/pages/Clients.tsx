import { useState } from 'react'
import { DRAG_TYPE, Page } from '../app/Layout'
import type { Client } from '../domain/model'
import { SOURCE_TITLE, STAGE_INFO, stageOrder, subtitle } from '../domain/model'
import { format } from '../lib/format'
import { plural } from '../lib/plural'
import { ALL_FILTERS, applyQuery, countFor, filterID, filterTitle, type ClientFilter } from '../services/query'
import { useStore } from '../store/store'
import { Avatar, DateBadge, EngagementBadge, StageBadge } from '../ui/Badges'
import { Empty } from '../ui/Common'

type SortKey = 'company' | 'stage' | 'source' | 'value' | 'next' | 'updated'
const SORTERS: Record<SortKey, (a: Client, b: Client) => number> = {
  company: (a, b) => a.company.localeCompare(b.company, 'pl'),
  stage: (a, b) => stageOrder(a.stage) - stageOrder(b.stage),
  source: (a, b) => SOURCE_TITLE[a.source].localeCompare(SOURCE_TITLE[b.source], 'pl'),
  value: (a, b) => a.value - b.value,
  next: (a, b) => (a.nextDate?.getTime() ?? Infinity) - (b.nextDate?.getTime() ?? Infinity),
  updated: (a, b) => a.updatedAt.getTime() - b.updatedAt.getTime(),
}

export function ClientsPage() {
  const clients = useStore((s) => s.db.clients)
  const selected = useStore((s) => s.ui.selectedClientID)
  const search = useStore((s) => s.ui.search)
  const [filter, setFilter] = useState<ClientFilter>({ kind: 'active' })
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'updated', asc: false })
  const visible = applyQuery(clients, filter, search).sort((a, b) => SORTERS[sort.key](a, b) * (sort.asc ? 1 : -1))
  const header = (key: SortKey, title: string, align?: 'right') => (
    <th onClick={() => setSort({ key, asc: sort.key === key ? !sort.asc : true })} style={{ textAlign: align }} aria-sort={sort.key === key ? (sort.asc ? 'ascending' : 'descending') : undefined}>
      {title}{sort.key === key ? (sort.asc ? ' ↑' : ' ↓') : ''}
    </th>
  )
  return (
    <Page title="Klienci" subtitle={plural.clients(visible.length)}
      actions={<input className="field search" type="search" placeholder="Firma, osoba, miasto, telefon…" value={search} onChange={(e) => useStore.getState().setUI({ search: e.target.value })} aria-label="Szukaj klientów" />}>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        {ALL_FILTERS.map((f) => (
          <button key={filterID(f)} className={`chip ${filterID(f) === filterID(filter) ? 'active' : ''}`} onClick={() => setFilter(f)}>
            {f.kind === 'stage' && <span style={{ width: 7, height: 7, borderRadius: '50%', background: STAGE_INFO[f.stage].color }} />}
            {filterTitle(f)} <span className="mono">{countFor(clients, f)}</span>
          </button>
        ))}
      </div>
      {clients.length === 0
        ? <Empty icon="people" title="Nie masz jeszcze klientów" message="Dodaj firmę, do której chcesz się odezwać, albo wklej wizytówkę z Map (⌘V / Ctrl+V)." />
        : visible.length === 0
          ? <Empty icon="search" title="Brak wyników" message={search ? `Nic nie pasuje do „${search}”.` : `Żaden klient nie pasuje do filtra „${filterTitle(filter)}”.`} />
          : (
            <table className="clients">
              <thead><tr>{header('company', 'Firma')}{header('stage', 'Etap')}{header('source', 'Źródło')}{header('value', 'Wartość', 'right')}{header('next', 'Następny krok')}{header('updated', 'Ostatnia zmiana')}</tr></thead>
              <tbody>
                {visible.map((c) => (
                  <tr key={c.id} className={selected === c.id ? 'selected' : ''} draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, c.id)} onClick={() => useStore.getState().setUI({ selectedClientID: c.id })}>
                    <td><div className="row"><Avatar name={c.company} size={26} /><div style={{ minWidth: 0 }}><div className="row"><strong className="truncate">{c.company}</strong><EngagementBadge engagement={c.engagement} /></div>{subtitle(c) && <div className="small muted truncate">{subtitle(c)}</div>}</div></div></td>
                    <td className="nowrap"><StageBadge stage={c.stage} /></td>
                    <td className="muted nowrap">{SOURCE_TITLE[c.source]}</td>
                    <td className="mono nowrap" style={{ textAlign: 'right', color: c.value > 0 ? undefined : 'var(--tertiary)' }}>{c.value > 0 ? format.currency(c.value) : '—'}</td>
                    <td>{c.nextDate ? <div className="row"><span className="truncate" style={{ maxWidth: 220 }}>{c.nextAction || 'Następny krok'}</span><DateBadge date={c.nextDate} /></div> : <span className="faint">Brak zaplanowanego kroku</span>}</td>
                    <td className="muted nowrap" title={format.mediumDate(c.updatedAt)}>{format.relativeDay(c.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
    </Page>
  )
}

