import type { Activity, ActivityType, Client, LeadSource, LostReason, Package, PipelineStage } from '../domain/model'
import { FUNNEL, STAGE_INFO, LOST_REASON_TITLE, inferActivityType, isContact, isWon, stageOrder } from '../domain/model'
import { addDays, isSameDay, startOfDay } from '../lib/dates'
import { newId } from '../lib/format'
import { createDefaultPlanIfNeeded } from './payments'

export type Now = () => Date
export const systemNow: Now = () => new Date()

/** Data for a new client coming from the quick-add or Maps sheet. */
export interface ClientDraft {
  company: string
  person?: string
  phone?: string
  email?: string
  city?: string
  website?: string
  address?: string
  mapsURL?: string
  industry?: string
  source?: LeadSource
  packageName?: string | null
  value?: number
  stage?: PipelineStage
  nextAction?: string
  nextDate?: Date | null
  /** Text of the first history entry („Dodano z Map” for clients pasted from a map). */
  historyNote?: string
}

/** Result of a stage change, used by the UI to celebrate the first win. */
export interface StageChangeOutcome {
  didChange: boolean
  isFirstWin: boolean
  createdPayments: number
}

const noChange = (): StageChangeOutcome => ({ didChange: false, isFirstWin: false, createdPayments: 0 })

export function makeClient(fields: Partial<Client> & { company: string }, now: Date = new Date()): Client {
  const stage = fields.stage ?? 'new'
  return {
    id: newId(), person: '', phone: '', email: '', website: '', city: '', industry: '', source: 'other', stage,
    value: 0, notes: '', nextAction: '', nextDate: null, createdAt: now, updatedAt: now, wonAt: null, closedAt: null,
    lostReason: null, lostReasonNote: null, reachedStages: [stage], packageName: null, activities: [], payments: [],
    engagement: 'prospect', address: '', mapsURL: '', salesPitch: '', callAttempts: 0, callbackAt: null, lastCallAt: null,
    projectPhase: null, projectDeadline: null, projectTasks: [], careStartDate: null, careMonthlyFee: 0, publishedURL: '',
    domainRenewal: null, hostingRenewal: null, lastCareUpdate: null, careNotes: '',
    ...fields,
  }
}

export const makeActivity = (type: ActivityType, text: string, date: Date): Activity => ({ id: newId(), type, text, date })

export function touch(client: Client, now: Now = systemNow) {
  client.updatedAt = now()
}

/** Marks the client as edited, at most once a minute (typing would otherwise touch it on every key). */
export function touchIfStale(client: Client, now: Date = new Date()) {
  if (now.getTime() - client.updatedAt.getTime() > 60_000) client.updatedAt = now
}

export function createClient(draft: ClientDraft, now: Now = systemNow): Client {
  const date = now()
  const client = makeClient({
    company: draft.company.trim(), person: draft.person?.trim() ?? '', phone: draft.phone?.trim() ?? '',
    email: draft.email?.trim() ?? '', city: draft.city?.trim() ?? '', website: draft.website?.trim() ?? '',
    address: draft.address?.trim() ?? '', mapsURL: draft.mapsURL?.trim() ?? '', industry: draft.industry?.trim() ?? '',
    source: draft.source ?? 'googleMaps', value: draft.value ?? 0, packageName: draft.packageName ?? null,
    nextAction: draft.nextAction?.trim() ?? '', nextDate: draft.nextDate ? startOfDay(draft.nextDate) : null,
    createdAt: date, updatedAt: date,
  }, date)
  const note = draft.historyNote?.trim()
  client.activities.push(makeActivity('system', note || 'Dodano klienta', date))
  if (draft.stage && draft.stage !== 'new') changeStage(client, draft.stage, null, now)
  return client
}

/**
 * Moves the client to `stage` and applies every automatic rule: history entry, reached stages,
 * win date + default payment plan, close date and lost reason.
 */
export function changeStage(client: Client, stage: PipelineStage, lostReason: LostReason | null = null, now: Now = systemNow): StageChangeOutcome {
  const oldStage = client.stage
  if (oldStage === stage) {
    if (stage === 'lost' && lostReason && client.lostReason !== lostReason) {
      client.lostReason = lostReason
      touch(client, now)
    }
    return noChange()
  }
  const date = now()
  const outcome: StageChangeOutcome = { didChange: true, isFirstWin: false, createdPayments: 0 }
  client.stage = stage
  markReached(client, stage)

  if (stage === 'lost') {
    client.closedAt = date
    client.lostReason = lostReason ?? 'other'
  } else if (stage === 'done') {
    client.closedAt = date
    client.lostReason = null
  } else {
    client.closedAt = null
    client.lostReason = null
  }

  if (isWon(stage) && !client.wonAt) {
    client.wonAt = date
    outcome.isFirstWin = true
    outcome.createdPayments = createDefaultPlanIfNeeded(client, now)
  }
  // Moving back from a win keeps `wonAt`, so statistics stay true.

  let text = `Etap: ${STAGE_INFO[oldStage].title} → ${STAGE_INFO[stage].title}`
  if (stage === 'lost' && client.lostReason) text += ` · powód: ${LOST_REASON_TITLE[client.lostReason]}`
  client.activities.push(makeActivity('system', text, date))
  touch(client, now)
  return outcome
}

/** Every stage on the happy path up to `stage` counts as reached. */
function markReached(client: Client, stage: PipelineStage) {
  const add = (s: PipelineStage) => { if (!client.reachedStages.includes(s)) client.reachedStages.push(s) }
  if (stage === 'lost') { add('lost'); return }
  for (const funnelStage of FUNNEL) if (stageOrder(funnelStage) <= stageOrder(stage)) add(funnelStage)
}

/**
 * Adds a user entry to the history. The first real contact moves a new lead forward
 * („Do kontaktu” → „Skontaktowano”, or → „Oferta wysłana” for an offer).
 */
export function addActivity(client: Client, type: ActivityType, text: string, date: Date | null = null, now: Now = systemNow) {
  const activity = makeActivity(type, text.trim(), date ?? now())
  client.activities.push(activity)
  let outcome = noChange()
  if (client.stage === 'new' && isContact(type)) outcome = changeStage(client, type === 'offer' ? 'offer' : 'contacted', null, now)
  touch(client, now)
  return { activity, outcome }
}

export function deleteActivity(client: Client, activityID: string, now: Now = systemNow) {
  client.activities = client.activities.filter((a) => a.id !== activityID)
  touch(client, now)
}

export function setNextStep(client: Client, action: string, date: Date | null, now: Now = systemNow) {
  client.nextAction = action
  client.nextDate = date ? startOfDay(date) : null
  // A planned callback belongs to its day: moving the step by hand drops the exact time.
  if (client.callbackAt && (!client.nextDate || !isSameDay(client.nextDate, client.callbackAt))) client.callbackAt = null
  touch(client, now)
}

/** „✓ Zrobione”: records the finished step in the history and clears it. */
export function completeNextStep(client: Client, now: Now = systemNow): StageChangeOutcome {
  const action = client.nextAction.trim()
  const outcome = addActivity(client, inferActivityType(action), action ? `Zrobione: ${action}` : 'Zrobione', null, now).outcome
  client.nextAction = ''
  client.nextDate = null
  client.callbackAt = null
  touch(client, now)
  return outcome
}

/** Postpones the next step. An overdue step is moved relative to today, not to its old date. */
export function snooze(client: Client, days: number, now: Now = systemNow) {
  const today = startOfDay(now())
  const base = client.nextDate && startOfDay(client.nextDate) > today ? startOfDay(client.nextDate) : today
  client.nextDate = addDays(base, days)
  client.callbackAt = null
  touch(client, now)
}

/** Selecting a package sets the deal value to the package price. */
export function applyPackage(client: Client, pkg: Package | null, now: Now = systemNow) {
  client.packageName = pkg?.name ?? null
  if (pkg) client.value = pkg.price
  touch(client, now)
}

export const isNextStepOverdue = (client: Client, now: Date = new Date()) =>
  !!client.nextDate && startOfDay(client.nextDate) < startOfDay(now)
