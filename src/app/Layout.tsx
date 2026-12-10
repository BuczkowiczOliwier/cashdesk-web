import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import type { Engagement } from '../domain/model'
import { isOpen } from '../domain/model'
import { plural } from '../lib/plural'
import { countIn } from '../services/engagement'
import { isEmptyCard, parseMapsCard } from '../services/mapsParser'
import { contactsToday } from '../services/metrics'
import { todoSections } from '../services/tasks'
import { useStore } from '../store/store'
import { Icon, type IconName } from '../ui/Icon'
import { Ring } from '../ui/Common'
import { ClientPanel } from '../features/ClientPanel'
import { Dialogs } from '../features/Dialogs'

export const DRAG_TYPE = 'text/x-cashdesk-client'

/** Reads the clipboard (button) or a paste event and opens the Maps preview. */
export function importFromText(text: string) {
  const card = parseMapsCard(text)
  const store = useStore.getState()
  if (isEmptyCard(card)) store.showToast('W schowku nie ma danych firmy')
  else store.setUI({ mapsImport: { card } })
}

export async function importFromClipboard() {
  try {
    importFromText(await navigator.clipboard.readText())
  } catch {
    useStore.getState().showToast('Przeglądarka nie dała dostępu do schowka – naciśnij ⌘V / Ctrl+V')
  }
}

const isTextTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export function Layout() {
  const selected = useStore((s) => s.ui.selectedClientID)

  // ⌘V / Ctrl+V outside text fields = new client from the clipboard; in fields it pastes as usual.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTextTarget(e.target) || document.querySelector('.backdrop')) return
      const text = e.clipboardData?.getData('text/plain') ?? ''
      e.preventDefault()
      importFromText(text)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  return (
    <div className="app">
      <Sidebar />
      <div className={`main ${selected ? 'with-inspector' : ''}`}>
        <div className="layout">
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <Outlet />
          </div>
          {selected && <ClientPanel key={selected} clientID={selected} />}
        </div>
      </div>
      <Dialogs />
    </div>
  )
}

function Sidebar() {
  const clients = useStore((s) => s.db.clients)
  const templates = useStore((s) => s.db.templates)
  const goal = useStore((s) => s.db.settings.dailyGoal)
  const sections = todoSections(clients)
  const done = contactsToday(clients)
  const count = (n: number) => (n > 0 ? n : null)

  return (
    <nav className="sidebar" aria-label="Nawigacja">
      <div className="logo"><span className="logo-mark" />CashDesk</div>
      <NavItem to="/" icon="grid" title="Pulpit" alert={sections.overdue.length || null} count={count(sections.today.length)} />
      <NavItem to="/lejek" icon="columns" title="Lejek" count={count(clients.filter((c) => isOpen(c.stage)).length)} />
      <NavItem to="/klienci" icon="people" title="Klienci" count={count(clients.length)} />
      <NavItem to="/statystyki" icon="chart" title="Statystyki" />
      <NavItem to="/szablony" icon="text" title="Szablony" count={count(templates.length)} />
      <div className="nav-head">Moi klienci</div>
      <NavItem to="/realizacje" icon="hammer" title="Realizacje" count={count(countIn(clients, 'realization'))} dropTo="realization" />
      <NavItem to="/opieka" icon="shield" title="Opieka" count={count(countIn(clients, 'care'))} dropTo="care" />
      <div className="nav-head" />
      <NavItem to="/ustawienia" icon="gear" title="Ustawienia" />
      <div className="goal" title="Telefony, e-maile, spotkania i oferty zapisane dziś w historii klientów">
        <Ring progress={done / Math.max(goal, 1)} />
        <div>
          <div className="mono" style={{ fontWeight: 700 }}>{done} / {goal} {plural.contacts(goal)}</div>
          <div className="small" style={{ color: done >= goal ? 'var(--brand-text)' : 'var(--secondary)' }}>{done >= goal ? 'Cel na dziś osiągnięty!' : 'Dzisiejszy cel'}</div>
        </div>
      </div>
    </nav>
  )
}

function NavItem({ to, icon, title, count, alert, dropTo }: { to: string; icon: IconName; title: string; count?: number | null; alert?: number | null; dropTo?: Engagement }) {
  const [isTarget, setTarget] = useState(false)
  const dropProps = dropTo ? {
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setTarget(true) } },
    onDragLeave: () => setTarget(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setTarget(false)
      const id = e.dataTransfer.getData(DRAG_TYPE)
      if (id) useStore.getState().requestMove(id, dropTo)
    },
  } : {}
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''} ${isTarget ? 'drop' : ''}`} {...dropProps}>
      <Icon name={icon} />
      <span>{title}</span>
      {alert ? <span className="nav-count alert">{alert}</span> : <span className="nav-count">{count ?? ''}</span>}
    </NavLink>
  )
}

/** Page frame: title bar with the common actions and the scrolling content. */
export function Page({ title, subtitle, actions, children, padded = true }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode; padded?: boolean }) {
  const navigate = useNavigate()
  return (
    <>
      <header className="topbar">
        <h1>{title}</h1>
        {subtitle && <span className="sub">{subtitle}</span>}
        <span className="spacer" />
        {actions}
        <button className="btn" onClick={() => navigate('/dzwonienie')} title="Tryb dzwonienia – dzisiejsza kolejka telefonów">
          <Icon name="phoneBack" /><span className="label">Dzwonienie</span>
        </button>
        <button className="btn" onClick={() => void importFromClipboard()} title="Skopiuj wizytówkę z Map i naciśnij ⌘V / Ctrl+V">
          <Icon name="clipboard" /><span className="label">Ze schowka</span>
        </button>
        <button className="btn brand" onClick={() => useStore.getState().setUI({ quickAdd: { stage: 'new' } })} title="Nowy klient">
          <Icon name="plus" /><span className="label">Nowy klient</span>
        </button>
      </header>
      <div className="content" style={padded ? undefined : { padding: 0 }}>{children}</div>
    </>
  )
}
