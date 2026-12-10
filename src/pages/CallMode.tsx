import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { CallOutcome, Client, LostReason } from '../domain/model'
import { ACTIVITY_TITLE, CALL_OUTCOMES, CALL_OUTCOME_INFO, NOT_INTERESTED_REASONS, callReasonTitle, sortedActivities } from '../domain/model'
import { isoDateTimeLocal, parseDateTimeLocal } from '../lib/dates'
import { format } from '../lib/format'
import { plural } from '../lib/plural'
import { buildQueue, reasonLabel, session as S, startSession, type CallSession, type QueueReason } from '../services/callQueue'
import { CALLBACK_PRESETS, callBack, interested, noAnswer, notInterested, presetDate, undoOutcome, type CallUndoToken } from '../services/callOutcome'
import { touchIfStale } from '../services/clients'
import { DEFAULT_TEMPLATES } from '../services/defaults'
import { compose, contextFor, mailtoURL, renderTemplate, SUBJECT_TEMPLATE } from '../services/templates'
import { useStore } from '../store/store'
import { Avatar, StageBadge, Tinted } from '../ui/Badges'
import { Empty, Modal } from '../ui/Common'
import { Icon, type IconName } from '../ui/Icon'
import { telURL, websiteURL } from '../features/ClientPanel'

const OUTCOME_COLOR: Record<CallOutcome, string> = { noAnswer: 'var(--upcoming)', callBack: 'var(--today)', interested: 'var(--paid)', notInterested: 'var(--stage-lost)' }
const OUTCOME_ICON: Record<CallOutcome, IconName> = { noAnswer: 'phoneOff', callBack: 'phoneBack', interested: 'thumb', notInterested: 'x' }

interface UndoToast { id: number; company: string; outcome: CallOutcome }
let toastID = 0

/** Today's calling queue, one company at a time. Keys: 1–4 outcome, ⌘Z / Ctrl+Z undo, Esc leaves a field. */
export function CallModePage() {
  const navigate = useNavigate()
  const clients = useStore((s) => s.db.clients)
  const [queue] = useState(() => buildQueue(useStore.getState().db.clients))
  const [session, setSession] = useState<CallSession>(() => startSession(queue.map((e) => e.clientID)))
  const [reasons] = useState(() => new Map(queue.map((e) => [e.clientID, e.reason])))
  const [note, setNote] = useState('')
  const [panel, setPanel] = useState<'callBack' | 'notInterested' | null>(null)
  const [emailFor, setEmailFor] = useState<string | null>(null)
  const [toast, setToast] = useState<UndoToast | null>(null)
  const [summary, setSummary] = useState(false)
  const [forward, setForward] = useState(true)
  const [showQueue, setShowQueue] = useState(false)

  const currentID = S.current(session)
  const client = clients.find((c) => c.id === currentID) ?? null

  // A client deleted during the session leaves the queue.
  useEffect(() => { if (currentID && !client) setSession((s) => S.remove(s, currentID)) }, [currentID, client])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast((t) => (t?.id === toast.id ? null : t)), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  const commit = useCallback((outcome: CallOutcome, token: CallUndoToken | undefined, company: string) => {
    if (!token) return
    setForward(true)
    setSession((s) => S.record(s, outcome, token))
    setNote('')
    setPanel(null)
    setToast({ id: ++toastID, company, outcome })
  }, [])

  const update = useStore((s) => s.updateClient)

  const sendOffer = useCallback((target: Client) => {
    const { templates, settings } = useStore.getState().db
    const template = templates.find((t) => t.id === settings.callOfferTemplateID) ?? templates.find((t) => t.kind === 'offer')
    const message = template
      ? compose(template, target, settings.ownerName, settings.signature)
      : { recipient: target.email.trim(), subject: renderTemplate(SUBJECT_TEMPLATE, contextFor(target, settings.ownerName)), body: renderTemplate(DEFAULT_TEMPLATES[2][2], contextFor(target, settings.ownerName)) }
    window.location.href = mailtoURL(message)
    commit('interested', update(target.id, (c) => interested(c, template?.name ?? 'Oferta', note)), target.company)
  }, [commit, note, update])

  const trigger = useCallback((outcome: CallOutcome) => {
    if (!client) return
    if (outcome === 'noAnswer') commit('noAnswer', update(client.id, (c) => noAnswer(c, note)), client.company)
    else if (outcome === 'interested') { if (client.email.trim()) sendOffer(client); else setEmailFor(client.id) }
    else setPanel(outcome)
  }, [client, commit, note, sendOffer, update])

  const undo = useCallback(() => {
    const { session: next, result } = S.undoLast(session)
    if (!result) return
    update(result.clientID, (c) => undoOutcome(c, result.undo))
    setForward(false)
    setSession(next)
    setToast(null)
    setSummary(false)
  }, [session, update])

  // Keyboard: digits pick the outcome (not while typing), ⌘Z undoes while the toast is visible, Esc leaves a field.
  const handlers = useRef({ trigger, undo, toast, panel, emailFor, summary })
  handlers.current = { trigger, undo, toast, panel, emailFor, summary }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = handlers.current
      const target = e.target as HTMLElement
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      if (typing) { if (e.key === 'Escape') target.blur(); return }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && h.toast) { e.preventDefault(); h.undo(); return }
      if (e.metaKey || e.ctrlKey || e.altKey || h.panel || h.emailFor || h.summary) return
      const outcome = CALL_OUTCOMES.find((o) => CALL_OUTCOME_INFO[o].key === e.key)
      if (outcome) { e.preventDefault(); h.trigger(outcome) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const close = () => navigate(-1)
  const total = S.total(session)
  const emailClient = clients.find((c) => c.id === emailFor)

  return (
    <div className="call">
      {total > 0 && (
        <header className="call-top">
          <Icon name="phoneBack" size={22} style={{ color: 'var(--brand)' }} />
          <div>
            <div className="row"><strong className="mono" style={{ fontSize: 19 }}>{S.position(session)} / {total}</strong><span className="muted">dzisiejsza kolejka</span></div>
            <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${S.progress(session) * 100}%` }} /></div>
          </div>
          <span className="spacer" />
          <div style={{ position: 'relative' }}>
            <button className="btn" onClick={() => setShowQueue(!showQueue)}><Icon name="list" />Kolejka</button>
            {showQueue && <QueueList session={session} clients={clients} reasons={reasons} onClose={() => setShowQueue(false)} />}
          </div>
          <button className="btn" disabled={session.pending.length < 2} onClick={() => { setForward(true); setNote(''); setSession((s) => S.skip(s)) }} title="Zostaw tę firmę na koniec kolejki"><Icon name="forward" />Pomiń</button>
          <button className="btn" onClick={() => (session.results.length ? setSummary(true) : close())}><Icon name="stop" />Zakończ</button>
        </header>
      )}
      <div className="call-body">
        {total === 0
          ? <Empty icon="tick" title="Na dziś wszystko obdzwonione 🎉" message="Nie ma zaplanowanych oddzwonień, zaległych kontaktów ani nowych firm „Do kontaktu”. Dodaj klientów (np. ⌘V z Map) albo wróć jutro." action={<button className="btn brand" onClick={close}>Zamknij</button>} />
          : summary || S.isFinished(session)
            ? <Summary session={session} finished={S.isFinished(session)} onBack={() => setSummary(false)} onClose={close} />
            : client && <CallCard key={client.id} client={client} reason={reasons.get(client.id)} note={note} setNote={setNote} forward={forward} />}
      </div>
      {client && !summary && !S.isFinished(session) && (
        <div className="outcomes">
          {CALL_OUTCOMES.map((o) => (
            <button key={o} className="outcome" style={{ color: OUTCOME_COLOR[o], borderColor: `color-mix(in srgb, ${OUTCOME_COLOR[o]} 35%, transparent)`, background: `color-mix(in srgb, ${OUTCOME_COLOR[o]} 9%, transparent)` }} onClick={() => trigger(o)}>
              <span className="row"><Icon name={OUTCOME_ICON[o]} size={20} />{CALL_OUTCOME_INFO[o].title}</span>
              <span className="hint"><span className="key mono" style={{ background: `color-mix(in srgb, ${OUTCOME_COLOR[o]} 18%, transparent)`, color: OUTCOME_COLOR[o] }}>{CALL_OUTCOME_INFO[o].key}</span>{CALL_OUTCOME_INFO[o].hint}</span>
            </button>
          ))}
          {panel === 'callBack' && <CallbackPanel onCancel={() => setPanel(null)} onConfirm={(date, text) => commit('callBack', update(client.id, (c) => callBack(c, date, [text, note].filter((s) => s.trim()).join('\n'))), client.company)} />}
          {panel === 'notInterested' && <NotInterestedPanel onCancel={() => setPanel(null)} onConfirm={(reason, detail) => commit('notInterested', update(client.id, (c) => notInterested(c, reason, detail, note)), client.company)} />}
        </div>
      )}
      {toast && (
        <div className="toast" role="status" style={{ bottom: 130 }}>
          <Icon name={OUTCOME_ICON[toast.outcome]} style={{ color: 'var(--brand-text)' }} />{CALL_OUTCOME_INFO[toast.outcome].title} · {toast.company}
          <button className="btn soft" onClick={undo}>Cofnij <span className="small" style={{ opacity: 0.7 }}>⌘Z</span></button>
        </div>
      )}
      {emailClient && <EmailPrompt client={emailClient} onCancel={() => setEmailFor(null)} onSave={(email) => {
        update(emailClient.id, (c) => { c.email = email })
        setEmailFor(null)
        sendOffer({ ...emailClient, email })
      }} />}
    </div>
  )
}

function CallCard({ client, reason, note, setNote, forward }: { client: Client; reason?: QueueReason; note: string; setNote: (s: string) => void; forward: boolean }) {
  const settings = useStore((s) => s.db.settings)
  const update = useStore((s) => s.updateClient)
  const [copied, setCopied] = useState(false)
  const edit = (recipe: (c: Client) => void) => update(client.id, (c) => { recipe(c); touchIfStale(c) })
  const site = websiteURL(client.website)
  const reasonColor = reason?.kind === 'callback' ? 'var(--today)' : reason?.kind === 'new' ? 'var(--brand-text)' : 'var(--upcoming)'
  return (
    <div className={`call-card ${forward ? 'forward' : 'back'}`}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
        <Avatar name={client.company} size={56} />
        <div>
          <h1 style={{ margin: 0, fontSize: 30, letterSpacing: '-0.02em' }}>{client.company}</h1>
          <div className="muted" style={{ fontSize: 16 }}>{[client.industry, client.city].filter(Boolean).join(' · ')}</div>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <StageBadge stage={client.stage} />
            {reason && <Tinted text={reasonLabel(reason)} color={reasonColor} icon={reason.kind === 'callback' ? 'phoneBack' : reason.kind === 'new' ? 'sparkles' : 'calendar'} />}
            {client.callAttempts > 0 && <Tinted text={`Próba ${client.callAttempts + 1}`} color="var(--upcoming)" icon="cycle" title={`Nieodebrane połączenia: ${client.callAttempts}`} />}
          </div>
        </div>
      </div>

      <div className="phone-block">
        {client.phone.trim()
          ? <>
            <a className="phone-number" href={telURL(client.phone)} title="Zadzwoń (telefon / FaceTime / aplikacja do połączeń)" style={{ textDecoration: 'none' }}>{client.phone}</a>
            <span className="spacer" />
            <a className="btn brand" style={{ fontSize: 16, padding: '10px 18px', textDecoration: 'none' }} href={telURL(client.phone)}><Icon name="phone" />Zadzwoń</a>
            <button className="btn soft" style={{ fontSize: 16, padding: '10px 16px' }} onClick={() => { void navigator.clipboard.writeText(client.phone); setCopied(true); setTimeout(() => setCopied(false), 1500) }}><Icon name={copied ? 'tick' : 'copy'} />{copied ? 'Skopiowano' : 'Kopiuj'}</button>
          </>
          : <input className="field" style={{ fontSize: 20, maxWidth: 420 }} placeholder="Brak numeru – wpisz, np. 600 100 200" value={client.phone} onChange={(e) => edit((c) => { c.phone = e.target.value })} />}
      </div>

      <div className="row wrap" style={{ gap: 18 }}>
        {site ? <a className="row" href={site} target="_blank" rel="noreferrer"><Icon name="globe" />{client.website}</a> : <span className="row" style={{ color: 'var(--today)' }} title="Brak strony – dobry argument do rozmowy"><Icon name="globe" />Brak strony www</span>}
        {client.address && <span className="row muted"><Icon name="pin" />{client.address}</span>}
        {client.mapsURL && <a className="row" href={client.mapsURL} target="_blank" rel="noreferrer"><Icon name="map" />Mapa</a>}
        {client.email && <span className="row muted"><Icon name="mail" />{client.email}</span>}
      </div>

      <div className="grid2" style={{ gap: 24 }}>
        <div className="stack">
          <div><label className="lbl"><Icon name="bubble" size={13} />Notatka z tej rozmowy</label>
            <textarea className="field" style={{ minHeight: 60 }} placeholder="Co ustaliliście? Trafi do historii po wybraniu wyniku." value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div><label className="lbl"><Icon name="note" size={13} />Notatki o firmie</label>
            <textarea className="field" value={client.notes} onChange={(e) => edit((c) => { c.notes = e.target.value })} /></div>
          {client.activities.length > 0 && <div>
            <label className="lbl"><Icon name="clock" size={13} />Ostatnie wpisy</label>
            {sortedActivities(client).slice(0, 3).map((a) => (
              <div key={a.id} style={{ marginBottom: 8 }}>
                <div className="small muted mono">{format.relativeDateTime(a.date)} · {a.type === 'system' ? 'System' : ACTIVITY_TITLE[a.type]}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{a.text}</div>
              </div>
            ))}
          </div>}
        </div>
        <div className="stack">
          <div><label className="lbl"><Icon name="bulb" size={13} />Argumenty sprzedażowe</label>
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>{renderTemplate(settings.callScript, contextFor(client, settings.ownerName || '[Twoje imię]'))}</div></div>
          <div><label className="lbl"><Icon name="target" size={13} />Dla tej firmy</label>
            <textarea className="field" placeholder="Argumenty tylko dla tego klienta, np. brak wersji na telefon" value={client.salesPitch} onChange={(e) => edit((c) => { c.salesPitch = e.target.value })} /></div>
        </div>
      </div>
    </div>
  )
}

function CallbackPanel({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (date: Date, note: string) => void }) {
  const [custom, setCustom] = useState(isoDateTimeLocal(presetDate('tomorrow10') ?? new Date()))
  const [text, setText] = useState('')
  return (
    <div className="popover" style={{ left: '27%', bottom: 'calc(100% + 8px)', width: 360 }}>
      <div style={{ fontWeight: 700, marginBottom: 10 }}>Kiedy oddzwonić?</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {CALLBACK_PRESETS.map((p) => {
          const date = presetDate(p.id)
          return (
            <button key={p.id} className="btn" style={{ flexDirection: 'column', gap: 1 }} disabled={!date} onClick={() => date && onConfirm(date, text)}>
              <strong>{p.title}</strong><span className="small muted mono">{date ? format.relativeDateTime(date) : 'już po 16:00'}</span>
            </button>
          )
        })}
      </div>
      <div className="row" style={{ marginTop: 12 }}><span className="small">Własny termin</span><span className="spacer" /><input type="datetime-local" className="field mono" style={{ width: 210 }} value={custom} onChange={(e) => setCustom(e.target.value)} /></div>
      <input className="field" style={{ marginTop: 8 }} placeholder="Krótka notatka (opcjonalnie)" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      <div className="modal-actions" style={{ marginTop: 10 }}>
        <button className="btn" onClick={onCancel}>Anuluj</button>
        <button className="btn brand" onClick={() => { const d = parseDateTimeLocal(custom); if (d) onConfirm(d, text) }}>Zaplanuj</button>
      </div>
      <div className="small muted">Przypomnienie zobaczysz w kolejce i w „Do zrobienia”.</div>
    </div>
  )
}

function NotInterestedPanel({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (reason: LostReason, detail: string) => void }) {
  const [other, setOther] = useState(false)
  const [detail, setDetail] = useState('')
  return (
    <div className="popover" style={{ right: 24, bottom: 'calc(100% + 8px)', width: 300 }}>
      <div style={{ fontWeight: 700, marginBottom: 10 }}>Dlaczego nie?</div>
      <div className="stack" style={{ gap: 4 }}>
        {NOT_INTERESTED_REASONS.map((r) => (
          <button key={r} className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => (r === 'other' ? setOther(true) : onConfirm(r, ''))}>{callReasonTitle(r)}</button>
        ))}
      </div>
      {other && <form onSubmit={(e) => { e.preventDefault(); onConfirm('other', detail) }} style={{ marginTop: 8 }}>
        <input className="field" autoFocus placeholder="Powód, np. zamyka firmę" value={detail} onChange={(e) => setDetail(e.target.value)} />
        <div className="modal-actions" style={{ marginTop: 8 }}><button type="button" className="btn" onClick={onCancel}>Anuluj</button><button className="btn" style={{ background: 'var(--stage-lost)', color: '#fff' }}>Oznacz jako przegrany</button></div>
      </form>}
      {!other && <div className="modal-actions" style={{ marginTop: 8 }}><button className="btn" onClick={onCancel}>Anuluj</button></div>}
    </div>
  )
}

function QueueList({ session, clients, reasons, onClose }: { session: CallSession; clients: Client[]; reasons: Map<string, QueueReason>; onClose: () => void }) {
  const name = (id: string) => clients.find((c) => c.id === id)?.company ?? '—'
  return (
    <div className="popover" style={{ right: 0, top: 'calc(100% + 6px)', width: 340, maxHeight: 400, overflow: 'auto' }} onMouseLeave={onClose}>
      {session.results.map((r, i) => (
        <div key={i} className="row small" style={{ padding: '5px 4px', color: 'var(--secondary)' }}>
          <Icon name={OUTCOME_ICON[r.outcome]} size={14} /><span style={{ textDecoration: 'line-through' }} className="truncate">{name(r.clientID)}</span><span className="spacer" />{CALL_OUTCOME_INFO[r.outcome].title}
        </div>
      ))}
      {session.pending.map((id, i) => (
        <div key={id} className="row small" style={{ padding: '5px 4px', background: i === 0 ? 'var(--brand-soft)' : undefined, borderRadius: 6 }}>
          <Icon name={i === 0 ? 'phone' : 'circle'} size={14} />
          <div style={{ minWidth: 0 }}><div className="truncate" style={{ fontWeight: i === 0 ? 700 : 500 }}>{name(id)}</div><div className="muted">{reasons.get(id) ? reasonLabel(reasons.get(id)!) : ''}</div></div>
        </div>
      ))}
    </div>
  )
}

function Summary({ session, finished, onBack, onClose }: { session: CallSession; finished: boolean; onBack: () => void; onClose: () => void }) {
  const s = S.summary(session)
  const tile = (title: string, count: number, o: CallOutcome) => (
    <div className="card" style={{ flex: 1, textAlign: 'center' }}>
      <Icon name={OUTCOME_ICON[o]} size={24} style={{ color: OUTCOME_COLOR[o] }} />
      <div className="mono" style={{ fontSize: 34, fontWeight: 800 }}>{count}</div><div className="muted">{title}</div>
    </div>
  )
  return (
    <div style={{ maxWidth: 760, margin: '40px auto', textAlign: 'center' }} className="stack">
      <Icon name={finished ? 'check' : 'flag'} size={48} style={{ color: 'var(--brand)', margin: '0 auto' }} />
      <h1 style={{ margin: 0 }}>{finished ? 'Kolejka obdzwoniona!' : 'Podsumowanie sesji'}</h1>
      <div className="muted mono" style={{ fontSize: 18 }}>{plural.calls(s.calls)}</div>
      <div className="row" style={{ gap: 14 }}>
        {tile('Zainteresowani', s.interested, 'interested')}{tile('Do oddzwonienia', s.callBack, 'callBack')}{tile('Nie odebrali', s.noAnswer, 'noAnswer')}{tile('Przegrani', s.notInterested, 'notInterested')}
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        {!finished && <button className="btn" onClick={onBack}>Wróć do kolejki</button>}
        <button className="btn brand" onClick={onClose}>Zamknij</button>
      </div>
    </div>
  )
}

function EmailPrompt({ client, onCancel, onSave }: { client: Client; onCancel: () => void; onSave: (email: string) => void }) {
  const [email, setEmail] = useState('')
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  return (
    <Modal onClose={onCancel} width={420}>
      <form onSubmit={(e) => { e.preventDefault(); if (valid) onSave(email.trim()) }}>
        <h2 className="row"><Icon name="mail" />Na jaki adres wysłać ofertę?</h2>
        <p className="muted">{client.company}</p>
        <input className="field" type="email" autoFocus placeholder="biuro@firma.pl" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="modal-actions"><button type="button" className="btn" onClick={onCancel}>Anuluj</button><button className="btn brand" disabled={!valid}>Zapisz i wyślij ofertę</button></div>
      </form>
    </Modal>
  )
}
