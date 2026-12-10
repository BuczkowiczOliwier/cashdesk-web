import { useState } from 'react'
import { Page } from '../app/Layout'
import type { TemplateKind } from '../domain/model'
import { TEMPLATE_KINDS, TEMPLATE_KIND_TITLE } from '../domain/model'
import { newId } from '../lib/format'
import { TEMPLATE_VARIABLES, renderTemplate } from '../services/templates'
import { useStore } from '../store/store'
import { Icon } from '../ui/Icon'

const PREVIEW = { person: 'Anna Nowak', company: 'Pizzeria Bella Napoli', website: 'bellanapoli.pl', city: 'Rzeszów', packageName: 'Strona firmowa', price: '3500 zł', myName: '' }

export function TemplatesPage() {
  const templates = useStore((s) => s.db.templates)
  const settings = useStore((s) => s.db.settings)
  const mutate = useStore((s) => s.mutate)
  const sorted = [...templates].sort((a, b) => a.sortOrder - b.sortOrder)
  const [selected, setSelected] = useState<string>(sorted[0]?.id ?? 'signature')
  const template = sorted.find((t) => t.id === selected)
  const edit = (patch: Partial<{ name: string; body: string; kind: TemplateKind }>) =>
    mutate((db) => { const t = db.templates.find((x) => x.id === selected); if (t) Object.assign(t, patch) })
  const add = () => {
    const id = newId()
    mutate((db) => { db.templates.push({ id, name: 'Nowy szablon', body: 'Dzień dobry {osoba},\n\n', kind: 'custom', sortOrder: db.templates.length }) })
    setSelected(id)
  }
  const remove = () => {
    if (!template || !window.confirm(`Usunąć szablon „${template.name}”?`)) return
    mutate((db) => { db.templates = db.templates.filter((t) => t.id !== template.id) })
    setSelected('signature')
  }
  return (
    <Page title="Szablony" subtitle="wiadomości ze zmiennymi i stopka e-mail">
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 18, alignItems: 'start' }}>
        <div className="card stack" style={{ gap: 2, padding: 8 }}>
          <button className={`nav-item ${selected === 'signature' ? 'active' : ''}`} style={{ border: 'none', background: selected === 'signature' ? undefined : 'transparent' }} onClick={() => setSelected('signature')}><Icon name="edit" />Stopka e-mail</button>
          <div className="nav-head">Szablony</div>
          {sorted.map((t) => (
            <button key={t.id} className={`nav-item ${t.id === selected ? 'active' : ''}`} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 0, border: 'none', background: t.id === selected ? undefined : 'transparent' }} onClick={() => setSelected(t.id)}>
              <span style={{ fontWeight: 600 }}>{t.name || 'Bez nazwy'}</span><span className="small muted">{TEMPLATE_KIND_TITLE[t.kind]}</span>
            </button>
          ))}
          <button className="chip" style={{ margin: 6 }} onClick={add}><Icon name="plus" size={12} />Nowy szablon</button>
        </div>
        {selected === 'signature' ? (
          <div className="card stack">
            <h3>Stopka e-mail</h3>
            <p className="muted small" style={{ margin: 0 }}>Dopisywana pod każdą wiadomością z szablonu (np. imię, telefon, strona).</p>
            <textarea className="field" style={{ minHeight: 160 }} placeholder={'Jan Kowalski\nStrony internetowe dla firm\ntel. 600 000 000 · jankowalski.pl'} value={settings.signature}
              onChange={(e) => mutate((db) => { db.settings.signature = e.target.value })} />
          </div>
        ) : template ? (
          <div className="card stack">
            <div className="row">
              <input className="field" style={{ fontWeight: 700, fontSize: 16 }} value={template.name} onChange={(e) => edit({ name: e.target.value })} aria-label="Nazwa szablonu" />
              <select className="field" style={{ width: 230 }} value={template.kind} onChange={(e) => edit({ kind: e.target.value as TemplateKind })} aria-label="Rodzaj">
                {TEMPLATE_KINDS.map((k) => <option key={k} value={k}>{TEMPLATE_KIND_TITLE[k]}</option>)}
              </select>
              <button className="btn danger icon-only" onClick={remove} aria-label="Usuń szablon"><Icon name="trash" /></button>
            </div>
            <div className="row wrap">
              <span className="small muted">Wstaw:</span>
              {TEMPLATE_VARIABLES.map((v) => <button key={v.token} className="chip" onClick={() => edit({ body: template.body + (template.body.endsWith(' ') || template.body.endsWith('\n') ? '' : ' ') + v.token })}>{v.title}</button>)}
            </div>
            <textarea className="field" style={{ minHeight: 300, fontFamily: 'inherit' }} value={template.body} onChange={(e) => edit({ body: e.target.value })} aria-label="Treść" />
            <div>
              <label className="lbl">Podgląd (przykładowa firma)</label>
              <div className="section" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5, background: 'var(--bg)' }}>{renderTemplate(template.body, { ...PREVIEW, myName: settings.ownerName })}</div>
            </div>
          </div>
        ) : null}
      </div>
    </Page>
  )
}
