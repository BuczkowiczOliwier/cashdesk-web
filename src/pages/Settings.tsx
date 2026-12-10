import { useRef, useState } from 'react'
import { Page } from '../app/Layout'
import type { Settings } from '../domain/model'
import { newId } from '../lib/format'
import { plural } from '../lib/plural'
import { BackupError, exportBackup, parseBackup } from '../services/backup'
import { clientsCSV } from '../services/csv'
import { DEFAULT_CALL_SCRIPT } from '../services/defaults'
import { generateSampleClients } from '../services/sampleData'
import { useStore } from '../store/store'
import { Icon } from '../ui/Icon'

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SettingsPage() {
  const db = useStore((s) => s.db)
  const mutate = useStore((s) => s.mutate)
  const fileInput = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)
  const set = (patch: Partial<Settings>) => mutate((d) => { Object.assign(d.settings, patch) })
  const today = new Date().toISOString().slice(0, 10)

  const importFile = async (file: File) => {
    try {
      const result = parseBackup(await file.text())
      if (!window.confirm(`Zastąpić obecne dane kopią? (${plural.clients(result.summary.clients)}). Tej operacji nie można cofnąć.`)) return
      mutate((d) => { d.clients = result.clients; if (result.templates.length) d.templates = result.templates; if (result.packages.length) d.packages = result.packages })
      const s = result.summary
      setMessage(`Wczytano: ${plural.clients(s.clients)}, ${s.activities} wpisów historii, ${s.payments} płatności.` + (s.skippedAttachments ? ` Pominięto załączniki (${s.skippedAttachments}) – wersja webowa ich nie obsługuje.` : ''))
    } catch (error) {
      setMessage(error instanceof BackupError ? error.message : 'Nie udało się wczytać pliku.')
    }
  }

  return (
    <Page title="Ustawienia">
      <div className="stack" style={{ gap: 16, maxWidth: 760 }}>
        <div className="card stack">
          <h3>Ty</h3>
          <div className="form-grid" style={{ gridTemplateColumns: '170px 1fr' }}>
            <span>Imię i nazwisko</span><input className="field" placeholder="np. Jan Kowalski" value={db.settings.ownerName} onChange={(e) => set({ ownerName: e.target.value })} />
            <span>Dzienny cel kontaktów</span><input className="field mono" type="number" min={1} max={100} style={{ width: 100 }} value={db.settings.dailyGoal} onChange={(e) => set({ dailyGoal: Math.max(1, Number(e.target.value) || 1) })} />
            <span>Motyw</span>
            <div className="row">
              {(['system', 'light', 'dark'] as const).map((t) => <button key={t} className={`chip ${db.settings.theme === t ? 'active' : ''}`} onClick={() => set({ theme: t })}>{t === 'system' ? 'Systemowy' : t === 'light' ? 'Jasny' : 'Ciemny'}</button>)}
            </div>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Imię trafia do szablonów jako zmienna {'{moje_imie}'}.</p>
        </div>

        <div className="card stack">
          <h3>Dzwonienie</h3>
          <label className="lbl">Skrypt i argumenty sprzedażowe (widoczne na każdej karcie)</label>
          <textarea className="field" style={{ minHeight: 150 }} value={db.settings.callScript} onChange={(e) => set({ callScript: e.target.value })} />
          <div className="row"><span className="small muted">Działa zmienna {'{moje_imie}'}.</span><span className="spacer" /><button className="btn" onClick={() => set({ callScript: DEFAULT_CALL_SCRIPT })}>Przywróć domyślne</button></div>
          <label className="lbl">Szablon oferty po „Zainteresowany”</label>
          <select className="field" value={db.settings.callOfferTemplateID} onChange={(e) => set({ callOfferTemplateID: e.target.value })}>
            <option value="">Pierwszy szablon „Oferta”</option>
            {db.templates.map((t) => <option key={t.id} value={t.id}>{t.name || 'Bez nazwy'}</option>)}
          </select>
        </div>

        <div className="card stack">
          <h3>Pakiety</h3>
          {[...db.packages].sort((a, b) => a.sortOrder - b.sortOrder).map((p) => (
            <div key={p.id} className="row">
              <input className="field" value={p.name} aria-label="Nazwa pakietu" onChange={(e) => mutate((d) => { const x = d.packages.find((y) => y.id === p.id); if (x) x.name = e.target.value })} />
              <input className="field mono" type="number" min={0} step={100} style={{ width: 120, textAlign: 'right' }} aria-label="Cena" value={p.price} onChange={(e) => mutate((d) => { const x = d.packages.find((y) => y.id === p.id); if (x) x.price = Math.max(0, Number(e.target.value) || 0) })} />
              <span className="muted">zł</span>
              <button className="btn ghost icon-only" aria-label="Usuń pakiet" onClick={() => mutate((d) => { d.packages = d.packages.filter((y) => y.id !== p.id) })}><Icon name="trash" size={14} /></button>
            </div>
          ))}
          <button className="chip" style={{ alignSelf: 'flex-start' }} onClick={() => mutate((d) => { d.packages.push({ id: newId(), name: 'Nowy pakiet', price: 0, sortOrder: d.packages.length }) })}><Icon name="plus" size={12} />Dodaj pakiet</button>
        </div>

        <div className="card stack">
          <h3>Dane</h3>
          <p className="small muted" style={{ margin: 0 }}>Dane są zapisane tylko w tej przeglądarce (IndexedDB). Rób kopie – plik JSON jest zgodny z wersją CashDesk na Maca, więc możesz przenosić dane w obie strony.</p>
          <div className="row wrap">
            <button className="btn brand" onClick={() => download(`CashDesk-${today}.json`, exportBackup(db), 'application/json')}><Icon name="download" />Eksportuj kopię (JSON)</button>
            <button className="btn" onClick={() => fileInput.current?.click()}><Icon name="upload" />Importuj kopię…</button>
            <button className="btn" onClick={() => download(`CashDesk-klienci-${today}.csv`, clientsCSV(db.clients), 'text/csv;charset=utf-8')}><Icon name="download" />CSV dla Excela</button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
          </div>
          {message && <div className="section small">{message}</div>}
          <div className="row wrap" style={{ marginTop: 6 }}>
            <button className="btn" onClick={() => { mutate((d) => { d.clients.push(...generateSampleClients()) }); setMessage('Dodano przykładowe dane (fikcyjne firmy).') }}><Icon name="sparkles" />Wczytaj przykładowe dane</button>
            <button className="btn danger" onClick={() => { if (window.confirm(`Usunąć wszystkich klientów (${db.clients.length})? Tej operacji nie można cofnąć.`)) { mutate((d) => { d.clients = [] }); useStore.getState().setUI({ selectedClientID: null }) } }}><Icon name="trash" />Usuń wszystkich klientów</button>
          </div>
        </div>
      </div>
    </Page>
  )
}
