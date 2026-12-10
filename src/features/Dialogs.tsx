import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Client, LostReason, PipelineStage } from '../domain/model'
import { LOST_REASONS, LOST_REASON_TITLE, SOURCES, SOURCE_TITLE, STAGE_INFO, TEMPLATE_KIND_TITLE } from '../domain/model'
import { isoDay, parseIsoDay } from '../lib/dates'
import { format } from '../lib/format'
import { createClient, type ClientDraft } from '../services/clients'
import { findDuplicates, needsLookup, normalizePhone, parseMapsURL, type MapsCard } from '../services/mapsParser'
import { compose, mailtoURL, recordSent, suggestedTemplate } from '../services/templates'
import { useStore } from '../store/store'
import { Avatar, StageBadge } from '../ui/Badges'
import { Modal } from '../ui/Common'
import { Icon, type IconName } from '../ui/Icon'

/** Every global dialog, toast and the first-win celebration. */
export function Dialogs() {
  const ui = useStore((s) => s.ui)
  const clients = useStore((s) => s.db.clients)
  const setUI = useStore((s) => s.setUI)
  const byID = (id: string | null) => (id ? clients.find((c) => c.id === id) : undefined)

  // Esc closes the client card when no dialog is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.backdrop') && useStore.getState().ui.selectedClientID) setUI({ selectedClientID: null })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setUI])

  const lost = byID(ui.lostReasonFor)
  const care = byID(ui.careMoveFor)
  const template = byID(ui.templateFor)
  return (
    <>
      {ui.quickAdd && <QuickAdd stage={ui.quickAdd.stage} onClose={() => setUI({ quickAdd: null })} />}
      {ui.mapsImport && <MapsImport card={ui.mapsImport.card} onClose={() => setUI({ mapsImport: null })} />}
      {lost && <LostReasonDialog client={lost} onClose={() => setUI({ lostReasonFor: null })} />}
      {care && <CareMoveDialog client={care} onClose={() => setUI({ careMoveFor: null })} />}
      {template && <TemplateDialog client={template} onClose={() => setUI({ templateFor: null })} />}
      <ToastView />
      <CelebrationView />
    </>
  )
}

function useAutoClear(key: 'toast' | 'celebration', id: number | undefined, ms: number) {
  useEffect(() => {
    if (id === undefined) return
    const timer = setTimeout(() => {
      const current = useStore.getState().ui[key]
      if (current?.id === id) useStore.getState().setUI({ [key]: null })
    }, ms)
    return () => clearTimeout(timer)
  }, [key, id, ms])
}

function ToastView() {
  const toast = useStore((s) => s.ui.toast)
  useAutoClear('toast', toast?.id, 3000)
  if (!toast) return null
  return <div className="toast" role="status"><Icon name="clipboard" />{toast.text}</div>
}

function CelebrationView() {
  const c = useStore((s) => s.ui.celebration)
  useAutoClear('celebration', c?.id, 6000)
  if (!c) return null
  return (
    <div className="celebration" role="status">
      <Icon name="party" size={30} style={{ color: 'var(--brand)' }} />
      <div>
        <strong>Gratulacje! Nowe zlecenie 🎉</strong>
        <div className="mono" style={{ fontWeight: 600 }}>{c.company} – {format.currency(c.value)}</div>
        {c.createdPayments > 0 && <div className="small muted">Utworzono plan płatności: zaliczka 50% (dziś) i płatność końcowa (za 3 tygodnie).</div>}
      </div>
      <button className="btn ghost icon-only" aria-label="Zamknij" onClick={() => useStore.getState().setUI({ celebration: null })}><Icon name="close" /></button>
    </div>
  )
}

function Field({ label, icon, children }: { label: string; icon?: IconName; children: ReactNode }) {
  return (
    <>
      <span className="row" style={{ justifyContent: 'flex-end' }}>{icon && <Icon name={icon} size={13} />}{label}</span>
      {children}
    </>
  )
}

function QuickAdd({ stage, onClose }: { stage: PipelineStage; onClose: () => void }) {
  const packages = useStore((s) => s.db.packages)
  const [draft, setDraft] = useState<ClientDraft>({ company: '', person: '', phone: '', email: '', city: '', source: 'googleMaps', nextAction: 'Pierwszy kontakt', nextDate: new Date(), stage })
  const [hasStep, setHasStep] = useState(true)
  const set = (patch: Partial<ClientDraft>) => setDraft({ ...draft, ...patch })
  const save = () => {
    if (!draft.company.trim()) return
    const client = createClient(hasStep ? draft : { ...draft, nextAction: '', nextDate: null })
    const store = useStore.getState()
    store.mutate((db) => { db.clients.push(client) })
    store.setUI({ quickAdd: null, selectedClientID: client.id })
  }
  return (
    <Modal onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="row" style={{ marginBottom: 16 }}>
          <Avatar name={draft.company || '?'} size={36} />
          <div><h2>Nowy klient</h2><div className="muted">{stage === 'new' ? 'Dodaj firmę do lejka' : `Etap: ${STAGE_INFO[stage].title}`}</div></div>
        </div>
        <div className="form-grid">
          <Field label="Firma"><input className="field" autoFocus placeholder="Nazwa firmy (wymagana)" value={draft.company} onChange={(e) => set({ company: e.target.value })} /></Field>
          <Field label="Osoba"><input className="field" placeholder="Imię i nazwisko" value={draft.person} onChange={(e) => set({ person: e.target.value })} /></Field>
          <Field label="Telefon"><input className="field" placeholder="+48 600 000 000" value={draft.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label="E-mail"><input className="field" type="email" placeholder="biuro@firma.pl" value={draft.email} onChange={(e) => set({ email: e.target.value })} /></Field>
          <Field label="Miasto"><input className="field" placeholder="Rzeszów" value={draft.city} onChange={(e) => set({ city: e.target.value })} /></Field>
          <Field label="Źródło">
            <select className="field" value={draft.source} onChange={(e) => set({ source: e.target.value as ClientDraft['source'] })}>
              {SOURCES.map((s) => <option key={s} value={s}>{SOURCE_TITLE[s]}</option>)}
            </select>
          </Field>
          <Field label="Pakiet">
            <select className="field" value={draft.packageName ?? ''} onChange={(e) => { const p = packages.find((x) => x.name === e.target.value); set({ packageName: p?.name ?? null, value: p?.price ?? 0 }) }}>
              <option value="">Bez pakietu</option>
              {packages.map((p) => <option key={p.id} value={p.name}>{p.name} – {format.currency(p.price)}</option>)}
            </select>
          </Field>
          <Field label="Pierwszy krok"><label className="row"><input type="checkbox" checked={hasStep} onChange={(e) => setHasStep(e.target.checked)} />Zaplanuj</label></Field>
          {hasStep && <>
            <Field label=""><input className="field" value={draft.nextAction} onChange={(e) => set({ nextAction: e.target.value })} /></Field>
            <Field label="Termin"><input type="date" className="field mono" value={draft.nextDate ? isoDay(draft.nextDate) : ''} onChange={(e) => set({ nextDate: parseIsoDay(e.target.value) })} /></Field>
          </>}
        </div>
        <div className="modal-actions">
          <span className="small faint">⏎ zapisuje · Esc zamyka</span><span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Anuluj</button>
          <button type="submit" className="btn brand" disabled={!draft.company.trim()}>Dodaj klienta</button>
        </div>
      </form>
    </Modal>
  )
}

/** Expands a short Google link through the Vercel function `/api/resolve-maps` (name from /place/…). */
async function lookUp(card: MapsCard): Promise<Partial<MapsCard>> {
  try {
    const response = await fetch(`/api/resolve-maps?url=${encodeURIComponent(card.mapsURL)}`)
    if (!response.ok) return {}
    const { url } = (await response.json()) as { url?: string }
    return url ? parseMapsURL(new URL(url)) : {}
  } catch {
    return {}
  }
}

function MapsImport({ card, onClose }: { card: MapsCard; onClose: () => void }) {
  const clients = useStore((s) => s.db.clients)
  const [draft, setDraft] = useState<MapsCard>(card)
  const [looking, setLooking] = useState(needsLookup(card))
  const duplicates = useMemo(() => findDuplicates(draft.name, draft.phone, clients), [draft.name, draft.phone, clients])

  useEffect(() => {
    if (!needsLookup(card)) return
    let active = true
    void lookUp(card).then((found) => {
      if (!active) return
      setLooking(false)
      setDraft((d) => ({ ...d, name: d.name || found.name || '', address: d.address || found.address || '', city: d.city || found.city || '' }))
    })
    return () => { active = false }
  }, [card])

  const save = () => {
    if (!draft.name.trim()) return
    const client = createClient({
      company: draft.name, phone: normalizePhone(draft.phone) ?? draft.phone, city: draft.city, website: draft.website,
      address: draft.address, mapsURL: draft.mapsURL, industry: draft.industry, source: draft.mapsURL.includes('apple.com') ? 'other' : 'googleMaps',
      nextAction: '', nextDate: null, historyNote: 'Dodano z Map',
    })
    const store = useStore.getState()
    store.mutate((db) => { db.clients.push(client) })
    store.setUI({ mapsImport: null, selectedClientID: client.id })
    store.showToast(`Dodano: ${client.company}`)
  }
  const open = (client: Client) => useStore.getState().setUI({ mapsImport: null, selectedClientID: client.id })
  const row = (label: string, key: keyof MapsCard, icon: IconName, placeholder: string) => (
    <Field label={label} icon={icon}>
      <div className="row">
        <input className="field" placeholder={placeholder} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
        <span title={card[key] ? 'Rozpoznane ze schowka' : 'Nie rozpoznano – uzupełnij ręcznie'} style={{ color: card[key] ? 'var(--paid)' : 'var(--tertiary)' }}><Icon name={card[key] ? 'check' : 'circle'} /></span>
      </div>
    </Field>
  )
  return (
    <Modal onClose={onClose} width={560}>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="row" style={{ marginBottom: 16 }}>
          <span className="kpi-icon" style={{ width: 40, height: 40, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--brand-soft)', color: 'var(--brand-text)' }}><Icon name="map" size={20} /></span>
          <div><h2>Nowy klient z Map</h2><div className="muted">{needsLookup(card) ? 'Z linku do mapy – sprawdź i uzupełnij dane' : 'Rozpoznane dane – popraw, jeśli trzeba'}</div></div>
          <span className="spacer" />{looking && <span className="small muted">Szukam danych…</span>}
        </div>
        <div className="form-grid" style={{ gridTemplateColumns: '100px 1fr' }}>
          {row('Nazwa', 'name', 'grid', 'Nazwa firmy (wymagana)')}
          {row('Adres', 'address', 'pin', 'ul. Długa 5, 35-001 Rzeszów')}
          {row('Miasto', 'city', 'grid', 'Rzeszów')}
          {row('Telefon', 'phone', 'phone', '+48 600 000 000')}
          {row('Strona', 'website', 'globe', 'Brak strony – świetny powód do telefonu')}
          {row('Branża', 'industry', 'target', 'np. Pizzeria')}
          {row('Mapa', 'mapsURL', 'map', 'Link do mapy')}
        </div>
        {duplicates.length > 0 && (
          <div className="section" style={{ marginTop: 14, borderColor: 'var(--today)', background: 'color-mix(in srgb, var(--today) 7%, var(--card))' }}>
            <div className="row" style={{ color: 'var(--today)', fontWeight: 600, marginBottom: 8 }}><Icon name="x" />Ten klient chyba już jest w CashDesk</div>
            {duplicates.slice(0, 3).map((c) => (
              <div key={c.id} className="row" style={{ marginTop: 4 }}>
                <Avatar name={c.company} size={22} />
                <div style={{ flex: 1, minWidth: 0 }}><div className="truncate" style={{ fontWeight: 500 }}>{c.company}</div><div className="small muted">{[c.phone, c.city].filter(Boolean).join(' · ')}</div></div>
                <StageBadge stage={c.stage} />
                <button type="button" className="btn" onClick={() => open(c)}>Otwórz istniejącego</button>
              </div>
            ))}
          </div>
        )}
        <div className="modal-actions">
          <span className="small faint">Status „Do kontaktu” · ⏎ dodaje · Esc zamyka</span><span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Anuluj</button>
          <button type="submit" className="btn brand" disabled={!draft.name.trim()}>{duplicates.length ? 'Dodaj mimo to' : 'Dodaj klienta'}</button>
        </div>
      </form>
    </Modal>
  )
}

function LostReasonDialog({ client, onClose }: { client: Client; onClose: () => void }) {
  const [reason, setReason] = useState<LostReason>('tooExpensive')
  return (
    <Modal onClose={onClose} width={440}>
      <div className="row" style={{ marginBottom: 14 }}>
        <Icon name="x" size={28} style={{ color: 'var(--stage-lost)' }} />
        <div><h2>Dlaczego nie wyszło?</h2><div className="muted truncate">{client.company}</div></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {LOST_REASONS.map((r) => (
          <button key={r} className={`btn ${reason === r ? 'soft' : ''}`} style={reason === r ? { color: 'var(--stage-lost)', background: 'color-mix(in srgb, var(--stage-lost) 10%, transparent)' } : undefined} onClick={() => setReason(r)}>{LOST_REASON_TITLE[r]}</button>
        ))}
      </div>
      <p className="small muted">Powód trafi do historii i statystyk – pomoże dopracować ofertę.</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Anuluj</button>
        <button className="btn" style={{ background: 'var(--stage-lost)', color: '#fff', borderColor: 'transparent' }} onClick={() => useStore.getState().confirmLost(client.id, reason)}>Oznacz jako przegrany</button>
      </div>
    </Modal>
  )
}

function CareMoveDialog({ client, onClose }: { client: Client; onClose: () => void }) {
  const [fee, setFee] = useState(String(client.careMonthlyFee || ''))
  const [start, setStart] = useState(isoDay(client.careStartDate ?? new Date()))
  const confirm = (withData: boolean) => useStore.getState().confirmCareMove(client.id, withData ? Number(fee.replace(',', '.')) || 0 : null, withData ? parseIsoDay(start) : null)
  return (
    <Modal onClose={onClose} width={440}>
      <div className="row" style={{ marginBottom: 14 }}>
        <Icon name="shield" size={28} style={{ color: 'var(--stage-done)' }} />
        <div><h2>Przenieś do Opieki</h2><div className="muted truncate">{client.company}</div></div>
      </div>
      <div className="form-grid" style={{ gridTemplateColumns: '150px 1fr' }}>
        <span>Abonament miesięczny</span>
        <div className="row"><input className="field mono" inputMode="decimal" autoFocus value={fee} onChange={(e) => setFee(e.target.value)} style={{ textAlign: 'right' }} /><span className="muted">zł</span></div>
        <span>Start opieki</span>
        <input type="date" className="field mono" value={start} onChange={(e) => setStart(e.target.value)} />
      </div>
      <p className="small muted">Możesz to pominąć i uzupełnić później w zakładce Opieka.</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Anuluj</button><span className="spacer" />
        <button className="btn" onClick={() => confirm(false)}>Pomiń</button>
        <button className="btn brand" onClick={() => confirm(true)}>Przenieś do Opieki</button>
      </div>
    </Modal>
  )
}

function TemplateDialog({ client, onClose }: { client: Client; onClose: () => void }) {
  const templates = useStore((s) => s.db.templates)
  const settings = useStore((s) => s.db.settings)
  const sorted = [...templates].sort((a, b) => a.sortOrder - b.sortOrder)
  const [selected, setSelected] = useState(suggestedTemplate(sorted, client)?.id ?? '')
  const [records, setRecords] = useState(true)
  const [copied, setCopied] = useState(false)
  const template = sorted.find((t) => t.id === selected)
  const message = template ? compose(template, client, settings.ownerName, settings.signature) : null
  const record = () => {
    if (!records || !template) return
    useStore.getState().applyOutcome(client.id, useStore.getState().updateClient(client.id, (c) => recordSent(template, c)))
  }
  const openMail = () => { if (!message) return; window.location.href = mailtoURL(message); record(); onClose() }
  const copy = async () => {
    if (!message) return
    await navigator.clipboard.writeText(`${message.subject}\n\n${message.body}`).catch(() => undefined)
    setCopied(true); record(); setTimeout(onClose, 700)
  }
  return (
    <Modal onClose={onClose} width={780}>
      <div className="row" style={{ marginBottom: 14 }}>
        <Avatar name={client.company} size={36} /><div><h2>Wiadomość z szablonu</h2><div className="muted">{client.company}</div></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 14, height: 360 }}>
        <div className="stack" style={{ gap: 2, overflow: 'auto', background: 'var(--subtle)', borderRadius: 8, padding: 4 }}>
          {sorted.map((t) => (
            <button key={t.id} className={`nav-item ${t.id === selected ? 'active' : ''}`} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 0, border: 'none', background: t.id === selected ? undefined : 'transparent' }} onClick={() => setSelected(t.id)}>
              <span style={{ fontWeight: 600 }}>{t.name || 'Bez nazwy'}</span><span className="small muted">{TEMPLATE_KIND_TITLE[t.kind]}</span>
            </button>
          ))}
        </div>
        <div className="section" style={{ overflow: 'auto' }}>
          {message && <>
            <div className="small"><span className="muted">Do:</span> {message.recipient || '—'}</div>
            <div className="small" style={{ fontWeight: 600, margin: '2px 0 8px' }}><span className="muted" style={{ fontWeight: 400 }}>Temat:</span> {message.subject}</div>
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{message.body}</div>
          </>}
        </div>
      </div>
      {!client.email.trim() && <p className="small" style={{ color: 'var(--today)' }}>Klient nie ma adresu e-mail – program pocztowy otworzy się bez odbiorcy.</p>}
      <div className="modal-actions">
        <label className="row small"><input type="checkbox" checked={records} onChange={(e) => setRecords(e.target.checked)} />Zapisz w historii i zaplanuj follow-up</label>
        <span className="spacer" />
        <button className="btn" onClick={onClose}>Anuluj</button>
        <button className="btn" disabled={!message} onClick={() => void copy()}>{copied ? 'Skopiowano ✓' : 'Kopiuj'}</button>
        <button className="btn brand" disabled={!message} onClick={openMail}>Otwórz w poczcie</button>
      </div>
    </Modal>
  )
}
