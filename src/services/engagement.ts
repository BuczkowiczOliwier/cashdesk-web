import type { Client, Engagement, ProjectPaymentStatus, ProjectPhase } from '../domain/model'
import { ENGAGEMENT_TITLE, PHASE_TITLE, isWon, sortedPayments } from '../domain/model'
import { daysBetween, startOfDay } from '../lib/dates'
import { format, newId } from '../lib/format'
import { changeStage, makeActivity, systemNow, touch, type Now, type StageChangeOutcome } from './clients'
import { createDefaultPlanIfNeeded, setPaid } from './payments'
import { paymentProgress } from './pipeline'

export type DeadlineStatus = 'none' | 'normal' | 'soon' | 'overdue'

export interface CareRenewal {
  clientID: string
  company: string
  kind: 'domain' | 'hosting'
  date: Date
}

export interface CareSummary {
  clientCount: number
  monthlyRevenue: number
  upcomingRenewals: CareRenewal[]
}

export const DEFAULT_TASKS = [
  'Logo, zdjęcia i teksty od klienta',
  'Domena i hosting',
  'Projekt strony głównej',
  'Formularz kontaktowy i mapa',
  'Test na telefonie',
  'Wizytówka Google – link do strony',
]

/** Days before a domain/hosting renewal when the reminder arrives. */
export const RENEWAL_REMINDER_DAYS = 14

const noOutcome = (): StageChangeOutcome => ({ didChange: false, isFirstWin: false, createdPayments: 0 })

function log(client: Client, text: string, now: Now) {
  client.activities.push(makeActivity('system', text, now()))
  touch(client, now)
}

/** „Przenieś do Realizacji” – the deal becomes won, which creates the 50/50 plan on the first win. */
export function moveToRealization(client: Client, now: Now = systemNow): StageChangeOutcome {
  if (client.engagement === 'realization') return noOutcome()
  const from = client.engagement
  let outcome = noOutcome()
  if (client.stage !== 'inProgress') outcome = changeStage(client, 'inProgress', null, now)
  client.engagement = 'realization'
  client.callbackAt = null
  if (!client.projectPhase || from === 'care') client.projectPhase = 'brief'
  if (client.projectTasks.length === 0) client.projectTasks = DEFAULT_TASKS.map((title) => ({ id: newId(), title, isDone: false }))
  log(client, `Przeniesiono: ${ENGAGEMENT_TITLE[from]} → Realizacja`, now)
  return outcome
}

/** „Przenieś do Opieki”. Fee and start date are optional. */
export function moveToCare(client: Client, monthlyFee: number | null = null, startDate: Date | null = null, now: Now = systemNow): StageChangeOutcome {
  const from = client.engagement
  let outcome = noOutcome()
  if (client.stage !== 'done') outcome = changeStage(client, 'done', null, now)
  client.engagement = 'care'
  client.callbackAt = null
  if (client.projectPhase) client.projectPhase = 'published'
  if (monthlyFee !== null) client.careMonthlyFee = Math.max(0, monthlyFee)
  client.careStartDate = startOfDay(startDate ?? client.careStartDate ?? now())
  if (!client.publishedURL.trim()) client.publishedURL = client.website
  if (from === 'care') return outcome
  let text = `Przeniesiono: ${ENGAGEMENT_TITLE[from]} → Opieka`
  if (client.careMonthlyFee > 0) text += ` · abonament ${format.currency(client.careMonthlyFee)} / mies.`
  text += ` · od ${format.mediumDate(client.careStartDate)}`
  log(client, text, now)
  return outcome
}

/** „Cofnij do potencjalnych”: back to the pipeline (a won deal returns to „Negocjacje”). */
export function moveToProspects(client: Client, now: Now = systemNow) {
  if (client.engagement === 'prospect') return
  const from = client.engagement
  if (isWon(client.stage)) changeStage(client, 'negotiation', null, now)
  client.engagement = 'prospect'
  log(client, `Przeniesiono: ${ENGAGEMENT_TITLE[from]} → Potencjalny`, now)
}

export function moveTo(client: Client, engagement: Engagement, now: Now = systemNow): StageChangeOutcome {
  if (engagement === 'prospect') { moveToProspects(client, now); return noOutcome() }
  return engagement === 'realization' ? moveToRealization(client, now) : moveToCare(client, null, null, now)
}

/** Returns `true` when the project has just been published – the UI then offers Opieka. */
export function setPhase(client: Client, phase: ProjectPhase, now: Now = systemNow): boolean {
  const old = client.projectPhase
  if (old === phase) return false
  client.projectPhase = phase
  log(client, `Etap prac: ${PHASE_TITLE[old ?? 'brief']} → ${PHASE_TITLE[phase]}`, now)
  return phase === 'published'
}

export function setDeadline(client: Client, date: Date | null, now: Now = systemNow) {
  client.projectDeadline = date ? startOfDay(date) : null
  touch(client, now)
}

export function deadlineStatus(deadline: Date | null, now: Date = new Date()): DeadlineStatus {
  if (!deadline) return 'none'
  const days = daysBetween(now, deadline)
  if (days < 0) return 'overdue'
  if (days < 3) return 'soon'
  return 'normal'
}

/** Derived from the payment plan, so the payments section and Realizacje always agree. */
export function paymentStatus(client: Client): ProjectPaymentStatus {
  const progress = paymentProgress(client)
  if (progress.kind === 'paid') return 'paidInFull'
  if (progress.kind === 'partial') return 'deposit'
  return 'waiting'
}

export const canSetPaymentStatus = (client: Client) => client.payments.length > 0 || client.value > 0

/** Marks payments of the plan: „Czeka” – none, „Zaliczka” – the first one, „Zapłacone” – all. */
export function setPaymentStatus(client: Client, status: ProjectPaymentStatus, now: Now = systemNow) {
  createDefaultPlanIfNeeded(client, now)
  sortedPayments(client).forEach((payment, index) => {
    const paid = status === 'paidInFull' || (status === 'deposit' && index === 0)
    setPaid(client, payment.id, paid, now)
  })
}

export function addTask(client: Client, title: string, now: Now = systemNow) {
  const text = title.trim()
  if (!text) return
  client.projectTasks.push({ id: newId(), title: text, isDone: false })
  touch(client, now)
}

export function toggleTask(client: Client, taskID: string, now: Now = systemNow) {
  const task = client.projectTasks.find((t) => t.id === taskID)
  if (!task) return
  task.isDone = !task.isDone
  touch(client, now)
}

export function removeTask(client: Client, taskID: string, now: Now = systemNow) {
  client.projectTasks = client.projectTasks.filter((t) => t.id !== taskID)
  touch(client, now)
}

/** „Zapisz aktualizację”: last update date and a history entry with what was done. */
export function recordCareUpdate(client: Client, note: string, now: Now = systemNow) {
  const date = now()
  client.lastCareUpdate = date
  const text = note.trim()
  client.activities.push(makeActivity('note', text ? `Opieka: ${text}` : 'Opieka: aktualizacja strony', date))
  touch(client, now)
}

const byCompany = (a: Client, b: Client) => a.company.localeCompare(b.company, 'pl')

/** Realizacje sorted by the nearest deadline (no deadline last). */
export function realizationClients(clients: Client[]): Client[] {
  return clients.filter((c) => c.engagement === 'realization').sort((a, b) => {
    if (a.projectDeadline && b.projectDeadline) {
      const diff = a.projectDeadline.getTime() - b.projectDeadline.getTime()
      return diff !== 0 ? diff : byCompany(a, b)
    }
    if (a.projectDeadline) return -1
    if (b.projectDeadline) return 1
    return byCompany(a, b)
  })
}

export const careClients = (clients: Client[]) => clients.filter((c) => c.engagement === 'care').sort(byCompany)
export const countIn = (clients: Client[], engagement: Engagement) => clients.filter((c) => c.engagement === engagement).length

export function careSummary(clients: Client[], now: Date = new Date()): CareSummary {
  const care = careClients(clients)
  const today = startOfDay(now)
  const renewals: CareRenewal[] = []
  for (const client of care) {
    if (client.domainRenewal && startOfDay(client.domainRenewal) >= today)
      renewals.push({ clientID: client.id, company: client.company, kind: 'domain', date: client.domainRenewal })
    if (client.hostingRenewal && startOfDay(client.hostingRenewal) >= today)
      renewals.push({ clientID: client.id, company: client.company, kind: 'hosting', date: client.hostingRenewal })
  }
  renewals.sort((a, b) => a.date.getTime() - b.date.getTime() || a.company.localeCompare(b.company, 'pl'))
  return { clientCount: care.length, monthlyRevenue: care.reduce((sum, c) => sum + c.careMonthlyFee, 0), upcomingRenewals: renewals }
}

/** Won deals („W realizacji”) that are not in Realizacje yet. */
export const wonProspects = (clients: Client[]) =>
  clients.filter((c) => c.engagement === 'prospect' && c.stage === 'inProgress').sort(byCompany)

