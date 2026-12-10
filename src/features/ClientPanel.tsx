import { useState } from 'react'
import type { ActivityType, Client, LeadSource } from '../domain/model'
import { ACTIVITY_TITLE, SOURCES, SOURCE_TITLE, STAGES, STAGE_INFO, USER_ACTIVITY_TYPES, paidAmount, paymentsTotal, sortedActivities, sortedPayments, weightedValue } from '../domain/model'
import { addDays, isoDay, parseIsoDay, startOfDay, daysBetween } from '../lib/dates'
import { capitalize, format } from '../lib/format'
import { addActivity, applyPackage, completeNextStep, deleteActivity, isNextStepOverdue, setNextStep, touchIfStale } from '../services/clients'
import { addPayment, deletePayment, isPaymentOverdue, setPaid } from '../services/payments'
import { useClient, useStore } from '../store/store'
import { Avatar, EngagementBadge, StageBadge, Tinted } from '../ui/Badges'
import { Section } from '../ui/Common'
import { Icon, type IconName } from '../ui/Icon'
import { DeadlineBadge, PaymentStatusSelect, PhaseBar } from './EngagementControls'

export const websiteURL = (address: string) => {
  const value = address.trim()
  if (!value) return null
  return /:\/\//.test(value) ? value : `https://${value}`
}
export const telURL = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`

/** Client card shown on the right of every list. */
export function ClientPanel({ clientID }: { clientID: string }) {
  const client = useClient(clientID)
  if (!client) return null
  return (
    <aside className="inspector stack" aria-label="Karta klienta">
      <Header client={client} />
      <QuickActions client={client} />
      <StageBar client={client} />
      <EngagementSection client={client} />
      <NextStep client={client} />
      <History client={client} />
      <Details client={client} />
      <Payments client={client} />
    </aside>
  )
}

/** Writes a field and marks the client as edited (at most once a minute). */
const edit = (id: string, recipe: (c: Client) => void) =>
  useStore.getState().updateClient(id, (c) => { recipe(c); touchIfStale(c) })

function Header({ client }: { client: Client }) {
  const close = () => useStore.getState().setUI({ selectedClientID: null })
  const details = [client.industry, client.city].filter((s) => s.trim())
  return (
    <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
      <Avatar name={client.company} size={52} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <input className="field" aria-label="Nazwa firmy" value={client.company} onChange={(e) => edit(client.id, (c) => { c.company = e.target.value })}
          style={{ fontSize: 20, fontWeight: 800, border: 'none', background: 'transparent', padding: 0, boxShadow: 'none' }} />
        {details.length > 0 && <div className="muted">{details.join(' · ')}</div>}
        <div className="row wrap" style={{ marginTop: 6 }}>
          <EngagementBadge engagement={client.engagement} />
          <span className="mono" style={{ fontWeight: 700, color: client.value > 0 ? 'var(--brand-text)' : 'var(--secondary)' }}>{client.value > 0 ? format.currency(client.value) : 'Bez wyceny'}</span>
          {client.packageName && <span className="chip" style={{ cursor: 'default' }}>{client.packageName}</span>}
        </div>
      </div>
      <button className="btn ghost icon-only" onClick={close} aria-label="Zamknij kartę klienta" title="Zamknij (Esc)"><Icon name="close" /></button>
    </div>
  )
}

function QuickActions({ client }: { client: Client }) {
  const site = websiteURL(client.website)
  const remove = () => {
    if (window.confirm(`Usunąć „${client.company}”? Historia kontaktu i płatności też zostaną usunięte.`)) useStore.getState().deleteClient(client.id)
  }
  const action = (icon: IconName, title: string, props: { href?: string; onClick?: () => void; disabled?: boolean; danger?: boolean }) => {
    const style = { flex: 1, flexDirection: 'column' as const, gap: 4, fontSize: 11, fontWeight: 600, padding: '8px 4px', color: props.danger ? 'var(--overdue)' : undefined }
    if (props.href && !props.disabled) return <a className="btn" style={{ ...style, textDecoration: 'none', color: 'var(--text)' }} href={props.href} target={props.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer"><Icon name={icon} />{title}</a>
    return <button className="btn" style={style} disabled={props.disabled} onClick={props.onClick}><Icon name={icon} />{title}</button>
  }
  return (
    <div className="row">
      {action('phone', 'Zadzwoń', { href: telURL(client.phone), disabled: !client.phone.trim() })}
      {action('mail', 'E-mail', { href: `mailto:${client.email.trim()}`, disabled: !client.email.trim() })}
      {action('globe', 'Strona', { href: site ?? undefined, disabled: !site })}
      {action('text', 'Szablon', { onClick: () => useStore.getState().setUI({ templateFor: client.id }) })}
      {action('trash', 'Usuń', { onClick: remove, danger: true })}
    </div>
  )
}

function StageBar({ client }: { client: Client }) {
  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}>
        <span className="small muted" style={{ fontWeight: 600 }}>Etap</span><span className="spacer" />
        <StageBadge stage={client.stage} />
        <span className="small muted">szansa {format.percent(STAGE_INFO[client.stage].probability)}</span>
      </div>
      <div className="segments">
        {STAGES.map((stage) => {
          const current = stage === client.stage
          const reached = client.reachedStages.includes(stage)
          return (
            <button key={stage} className={`segment ${current ? 'current' : ''}`} title={STAGE_INFO[stage].title} aria-label={`Zmień etap na ${STAGE_INFO[stage].title}`}
              style={{ background: current ? STAGE_INFO[stage].color : reached ? `color-mix(in srgb, ${STAGE_INFO[stage].color} 30%, transparent)` : undefined, alignSelf: 'center' }}
              onClick={() => useStore.getState().requestStage(client.id, stage)} />
          )
        })}
      </div>
    </div>
  )
}

function EngagementSection({ client }: { client: Client }) {
  const move = useStore((s) => s.requestMove)
  const e = client.engagement
  return (
    <Section title="Współpraca" icon={e === 'care' ? 'shield' : e === 'realization' ? 'hammer' : 'people'} accessory={<EngagementBadge engagement={e} />}>
      <div className="stack" style={{ gap: 10 }}>
        {e === 'prospect' && (client.stage === 'offer' || client.stage === 'negotiation'
          ? <button className="btn brand" style={{ justifyContent: 'center' }} onClick={() => move(client.id, 'realization')}><Icon name="trophy" />Wygrany → Rozpocznij realizację</button>
          : <span className="muted">Potencjalny klient – jest w lejku i w kolejce dzwonienia.</span>)}
        {e === 'realization' && <>
          <PhaseBar client={client} onPublished={() => move(client.id, 'care')} />
          <div className="row"><DeadlineBadge date={client.projectDeadline} /><span className="spacer" /><PaymentStatusSelect client={client} /></div>
        </>}
        {e === 'care' && <div className="row">
          <strong className="mono">{client.careMonthlyFee > 0 ? `${format.currency(client.careMonthlyFee)} / mies.` : 'Bez abonamentu'}</strong>
          {client.careStartDate && <span className="small muted">od {format.mediumDate(client.careStartDate)}</span>}
        </div>}
        <div className="row wrap">
          {e !== 'realization' && <button className="chip" onClick={() => move(client.id, 'realization')}><Icon name="hammer" size={12} />Przenieś do Realizacji</button>}
          {e !== 'care' && <button className="chip" onClick={() => move(client.id, 'care')}><Icon name="shield" size={12} />Przenieś do Opieki…</button>}
          {e !== 'prospect' && <button className="chip" onClick={() => move(client.id, 'prospect')}><Icon name="undo" size={12} />Cofnij do potencjalnych</button>}
        </div>
      </div>
    </Section>
  )
}

const QUICK_DATES: [string, number][] = [['Dziś', 0], ['Jutro', 1], ['Za 3 dni', 3], ['Za tydzień', 7], ['Za 2 tyg.', 14]]

function NextStep({ client }: { client: Client }) {
  const overdue = isNextStepOverdue(client)
  const update = useStore((s) => s.updateClient)
  const setDate = (days: number) => update(client.id, (c) => setNextStep(c, c.nextAction.trim() || 'Follow-up', addDays(startOfDay(new Date()), days)))
  return (
    <Section title="Następny krok" icon={overdue ? 'x' : 'arrow'} highlight={overdue}
      accessory={client.nextDate && <span className="small" style={{ color: overdue ? 'var(--overdue)' : 'var(--secondary)' }}>{overdue ? `Zaległe – termin minął ${format.daysDistance(client.nextDate)}` : capitalize(format.longDate(client.nextDate))}</span>}>
      <div className="stack" style={{ gap: 8 }}>
        <input className="field" placeholder="Np. Zadzwonić w sprawie oferty" value={client.nextAction} onChange={(e) => edit(client.id, (c) => { c.nextAction = e.target.value })} />
        <div className="row">
          <input type="date" className="field mono" style={{ width: 160 }} aria-label="Termin" value={client.nextDate ? isoDay(client.nextDate) : ''}
            onChange={(e) => update(client.id, (c) => setNextStep(c, c.nextAction, parseIsoDay(e.target.value)))} />
          <span className="spacer" />
          <button className="btn brand" disabled={!client.nextAction.trim() && !client.nextDate}
            onClick={() => useStore.getState().applyOutcome(client.id, update(client.id, (c) => completeNextStep(c)))} title="Zapisz w historii i wyczyść następny krok">
            <Icon name="tick" />Zrobione
          </button>
        </div>
        <div className="row wrap">
          {QUICK_DATES.map(([title, days]) => {
            const active = client.nextDate && daysBetween(new Date(), client.nextDate) === days
            return <button key={title} className={`chip ${active ? 'active' : ''}`} onClick={() => setDate(days)}>{title}</button>
          })}
        </div>
      </div>
    </Section>
  )
}

const ACTIVITY_ICON: Record<ActivityType, IconName> = { note: 'note', call: 'phone', email: 'mail', meeting: 'people', offer: 'text', system: 'gear' }

function History({ client }: { client: Client }) {
  const [type, setType] = useState<ActivityType>('call')
  const [text, setText] = useState('')
  const [showAll, setShowAll] = useState(false)
  const activities = sortedActivities(client)
  const visible = showAll ? activities : activities.slice(0, 8)
  const save = () => {
    if (!text.trim()) return
    const outcome = useStore.getState().updateClient(client.id, (c) => addActivity(c, type, text).outcome)
    useStore.getState().applyOutcome(client.id, outcome)
    setText('')
  }
  return (
    <Section title="Historia kontaktu" icon="clock" accessory={<span className="small muted mono">{activities.length}</span>}>
      <div className="stack" style={{ gap: 8 }}>
        <div className="row wrap" role="radiogroup" aria-label="Typ wpisu">
          {USER_ACTIVITY_TYPES.map((t) => (
            <button key={t} className={`chip ${type === t ? 'active' : ''}`} onClick={() => setType(t)} role="radio" aria-checked={type === t}>
              <Icon name={ACTIVITY_ICON[t]} size={12} />{ACTIVITY_TITLE[t]}
            </button>
          ))}
        </div>
        <textarea className="field" style={{ minHeight: 60 }} placeholder={type === 'call' ? 'Jak poszła rozmowa?' : type === 'email' ? 'O czym był e-mail?' : type === 'meeting' ? 'Ustalenia ze spotkania…' : type === 'offer' ? 'Co zawierała oferta?' : 'Notatka…'}
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() } }} />
        <div className="row"><span className="spacer" /><button className="btn brand" disabled={!text.trim()} onClick={save} title="Zapisz wpis (⌘⏎ / Ctrl+Enter)">Zapisz <span className="small" style={{ opacity: 0.7 }}>⌘⏎</span></button></div>
        {activities.length === 0 && <span className="muted">Brak wpisów. Zapisz pierwszy telefon, e-mail lub notatkę.</span>}
        <div>
          {visible.map((a) => (
            <div key={a.id} className="timeline-item">
              <span className={`timeline-icon ${a.type === 'system' ? 'system' : ''}`}><Icon name={ACTIVITY_ICON[a.type]} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row small">
                  <strong className="muted">{a.type === 'system' ? 'System' : ACTIVITY_TITLE[a.type]}</strong><span className="spacer" />
                  <span className="muted mono">{format.relativeDateTime(a.date)}</span>
                  <button className="btn ghost icon-only faint" style={{ padding: 2 }} aria-label="Usuń wpis" title="Usuń wpis"
                    onClick={() => { if (window.confirm('Usunąć ten wpis z historii?')) useStore.getState().updateClient(client.id, (c) => deleteActivity(c, a.id)) }}>
                    <Icon name="trash" size={12} />
                  </button>
                </div>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: a.type === 'system' ? 12 : 13, color: a.type === 'system' ? 'var(--secondary)' : undefined }}>{a.text}</div>
              </div>
            </div>
          ))}
        </div>
        {activities.length > 8 && <button className="btn ghost" onClick={() => setShowAll(!showAll)}>{showAll ? 'Pokaż mniej' : `Pokaż wszystkie (${activities.length})`}</button>}
      </div>
    </Section>
  )
}

function Details({ client }: { client: Client }) {
  const packages = useStore((s) => s.db.packages)
  const field = (label: string, key: 'person' | 'phone' | 'email' | 'website' | 'address' | 'city' | 'industry' | 'mapsURL', placeholder: string) => (
    <>
      <span>{label}</span>
      <input className="field" placeholder={placeholder} value={client[key]} onChange={(e) => edit(client.id, (c) => { c[key] = e.target.value })} />
    </>
  )
  return (
    <Section title="Dane" icon="note">
      <div className="form-grid">
        {field('Osoba', 'person', 'Imię i nazwisko')}
        {field('Telefon', 'phone', '+48 600 000 000')}
        {field('E-mail', 'email', 'biuro@firma.pl')}
        {field('Strona', 'website', 'firma.pl')}
        {field('Adres', 'address', 'ul. Długa 5, 35-001 Rzeszów')}
        {field('Miasto', 'city', 'Rzeszów')}
        {field('Branża', 'industry', 'np. Piekarnia')}
        {field('Mapa', 'mapsURL', 'Link do Map Google / Apple')}
        <span>Źródło</span>
        <select className="field" value={client.source} onChange={(e) => edit(client.id, (c) => { c.source = e.target.value as LeadSource })}>
          {SOURCES.map((s) => <option key={s} value={s}>{SOURCE_TITLE[s]}</option>)}
        </select>
        <span>Pakiet</span>
        <select className="field" value={client.packageName ?? ''} title="Wybór pakietu ustawia wartość oferty"
          onChange={(e) => useStore.getState().updateClient(client.id, (c) => applyPackage(c, packages.find((p) => p.name === e.target.value) ?? null))}>
          <option value="">Bez pakietu</option>
          {packages.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
        <span>Wartość</span>
        <div className="row"><input className="field mono" type="number" min={0} step={100} value={client.value} onChange={(e) => edit(client.id, (c) => { c.value = Math.max(0, Number(e.target.value) || 0) })} style={{ textAlign: 'right' }} /><span className="muted">zł</span></div>
        <span>Szansa</span>
        <span className="muted mono" style={{ textAlign: 'left' }}>{format.percent(STAGE_INFO[client.stage].probability)} · realnie {format.currency(weightedValue(client))}</span>
      </div>
      <label className="lbl" style={{ marginTop: 12 }}>Notatki</label>
      <textarea className="field" placeholder="Co jest nie tak z obecną stroną – argumenty sprzedażowe" value={client.notes} onChange={(e) => edit(client.id, (c) => { c.notes = e.target.value })} />
      <label className="lbl" style={{ marginTop: 12 }}>Argumenty dla tego klienta (tryb dzwonienia)</label>
      <textarea className="field" placeholder="Np. brak wersji na telefon, konkurencja ma rezerwacje online" value={client.salesPitch} onChange={(e) => edit(client.id, (c) => { c.salesPitch = e.target.value })} />
    </Section>
  )
}

function Payments({ client }: { client: Client }) {
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState(isoDay(new Date()))
  const update = useStore((s) => s.updateClient)
  const payments = sortedPayments(client)
  const total = paymentsTotal(client)
  const add = () => {
    const value = Number(amount.replace(',', '.'))
    const date = parseIsoDay(due)
    if (!value || !date) return
    update(client.id, (c) => addPayment(c, label, value, date))
    setLabel(''); setAmount('')
  }
  return (
    <Section title="Płatności" icon="bank" accessory={total > 0 && <span className="small mono muted">{format.currency(paidAmount(client))} z {format.currency(total)}</span>}>
      <div className="stack" style={{ gap: 6 }}>
        {payments.length === 0 && <span className="muted">Brak płatności. Plan 50/50 powstaje sam, gdy klient przejdzie do „W realizacji”.</span>}
        {payments.map((p) => {
          const overdue = isPaymentOverdue(p)
          return (
            <div key={p.id} className="row">
              <input type="checkbox" checked={p.isPaid} aria-label={`Zapłacone: ${p.label}`} onChange={(e) => update(client.id, (c) => setPaid(c, p.id, e.target.checked))} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="truncate" style={{ fontWeight: 500 }}>{p.label}</div>
                <div className="small muted">{p.isPaid && p.paidAt ? `Zapłacono ${format.shortDate(p.paidAt)}` : `Termin ${format.shortDate(p.dueDate)}`}</div>
              </div>
              {overdue && <Tinted text="Po terminie" color="var(--overdue)" icon="x" />}
              <span className="mono" style={{ fontWeight: 600 }}>{format.currency(p.amount)}</span>
              <button className="btn ghost icon-only faint" aria-label="Usuń płatność" onClick={() => { if (window.confirm(`Usunąć płatność „${p.label}”?`)) update(client.id, (c) => deletePayment(c, p.id)) }}><Icon name="trash" size={13} /></button>
            </div>
          )
        })}
        <form className="row" onSubmit={(e) => { e.preventDefault(); add() }} style={{ marginTop: 6 }}>
          <input className="field" placeholder="Opis" value={label} onChange={(e) => setLabel(e.target.value)} />
          <input className="field mono" placeholder="Kwota" style={{ width: 90 }} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input type="date" className="field mono" style={{ width: 140 }} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Termin płatności" />
          <button className="btn" type="submit" aria-label="Dodaj płatność"><Icon name="plus" /></button>
        </form>
      </div>
    </Section>
  )
}

