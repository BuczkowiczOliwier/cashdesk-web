import { get, set } from 'idb-keyval'
import { produce } from 'immer'
import { create } from 'zustand'
import type { Client, Database, Engagement, LostReason, PipelineStage } from '../domain/model'
import type { StageChangeOutcome } from '../services/clients'
import { changeStage } from '../services/clients'
import { emptyDatabase } from '../services/defaults'
import { moveTo, moveToCare } from '../services/engagement'
import type { MapsCard } from '../services/mapsParser'

const STORAGE_KEY = 'cashdesk-db-v1'

export interface Toast { id: number; text: string }
export interface Celebration { id: number; company: string; value: number; createdPayments: number }

interface UIState {
  selectedClientID: string | null
  quickAdd: { stage: PipelineStage } | null
  mapsImport: { card: MapsCard } | null
  lostReasonFor: string | null
  careMoveFor: string | null
  templateFor: string | null
  toast: Toast | null
  celebration: Celebration | null
  search: string
}

interface AppStore {
  db: Database
  loaded: boolean
  ui: UIState
  load: () => Promise<void>
  /** Every change of the data goes through here (immer recipe); it is saved to IndexedDB. */
  mutate: (recipe: (db: Database) => void) => void
  updateClient: <T>(id: string, recipe: (client: Client) => T) => T | undefined
  setUI: (patch: Partial<UIState>) => void
  showToast: (text: string) => void
  // Actions with UI side effects (celebration, dialogs)
  requestStage: (clientID: string, stage: PipelineStage) => void
  confirmLost: (clientID: string, reason: LostReason) => void
  requestMove: (clientID: string, engagement: Engagement) => void
  confirmCareMove: (clientID: string, fee: number | null, start: Date | null) => void
  applyOutcome: (clientID: string, outcome: StageChangeOutcome | undefined) => void
  deleteClient: (clientID: string) => void
}

let toastCounter = 0

export const useStore = create<AppStore>()((setState, getState) => ({
  db: emptyDatabase(),
  loaded: false,
  ui: { selectedClientID: null, quickAdd: null, mapsImport: null, lostReasonFor: null, careMoveFor: null, templateFor: null, toast: null, celebration: null, search: '' },

  async load() {
    try {
      const saved = await get<Database>(STORAGE_KEY)
      if (saved) setState({ db: { ...emptyDatabase(), ...saved, settings: { ...emptyDatabase().settings, ...saved.settings } } })
    } catch {
      // Private mode or blocked storage: the app still works, data lives until the tab closes.
    }
    setState({ loaded: true })
  },

  mutate(recipe) {
    setState({ db: produce(getState().db, recipe) })
  },

  updateClient(id, recipe) {
    let result: ReturnType<typeof recipe> | undefined
    getState().mutate((db) => {
      const client = db.clients.find((c) => c.id === id)
      if (client) result = recipe(client)
    })
    return result
  },

  setUI(patch) {
    setState({ ui: { ...getState().ui, ...patch } })
  },

  showToast(text) {
    getState().setUI({ toast: { id: ++toastCounter, text } })
  },

  applyOutcome(clientID, outcome) {
    if (!outcome?.isFirstWin) return
    const client = getState().db.clients.find((c) => c.id === clientID)
    if (client) getState().setUI({ celebration: { id: ++toastCounter, company: client.company, value: client.value, createdPayments: outcome.createdPayments } })
  },

  requestStage(clientID, stage) {
    const client = getState().db.clients.find((c) => c.id === clientID)
    if (!client || client.stage === stage) return
    if (stage === 'lost') { getState().setUI({ lostReasonFor: clientID }); return }
    getState().applyOutcome(clientID, getState().updateClient(clientID, (c) => changeStage(c, stage)))
  },

  confirmLost(clientID, reason) {
    getState().updateClient(clientID, (c) => changeStage(c, 'lost', reason))
    getState().setUI({ lostReasonFor: null })
  },

  requestMove(clientID, engagement) {
    const client = getState().db.clients.find((c) => c.id === clientID)
    if (!client || client.engagement === engagement) return
    if (engagement === 'care') { getState().setUI({ careMoveFor: clientID }); return }
    getState().applyOutcome(clientID, getState().updateClient(clientID, (c) => moveTo(c, engagement)))
  },

  confirmCareMove(clientID, fee, start) {
    getState().applyOutcome(clientID, getState().updateClient(clientID, (c) => moveToCare(c, fee, start)))
    getState().setUI({ careMoveFor: null })
  },

  deleteClient(clientID) {
    getState().mutate((db) => { db.clients = db.clients.filter((c) => c.id !== clientID) })
    const ui = getState().ui
    if (ui.selectedClientID === clientID) getState().setUI({ selectedClientID: null })
  },
}))

// Save to IndexedDB shortly after every change (a burst of keystrokes is written once).
let saveTimer: ReturnType<typeof setTimeout> | undefined
let unsaved = false
const flush = () => {
  clearTimeout(saveTimer)
  if (!unsaved) return
  unsaved = false
  set(STORAGE_KEY, useStore.getState().db).catch(() => undefined)
}
useStore.subscribe((state, previous) => {
  if (!state.loaded || state.db === previous.db) return
  unsaved = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, 250)
})
// Leaving or hiding the tab saves at once, so the last keystrokes are never lost.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

export const useClients = () => useStore((s) => s.db.clients)
export const useClient = (id: string | null) => useStore((s) => (id ? s.db.clients.find((c) => c.id === id) ?? null : null))
