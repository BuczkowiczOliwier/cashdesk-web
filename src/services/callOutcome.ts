import type { Client, LostReason } from '../domain/model'
import { callReasonTitle, followUpAction, followUpDays, stageOrder, isOpen } from '../domain/model'
import { addDays, at, isWeekend, startOfDay } from '../lib/dates'
import { format } from '../lib/format'
import { addActivity, changeStage, makeActivity, setNextStep, systemNow, touch, type Now } from './clients'

/** Everything a call outcome may change on a client – restored by „Cofnij”. */
export type ClientCallSnapshot = Pick<Client,
  'stage' | 'reachedStages' | 'closedAt' | 'wonAt' | 'lostReason' | 'lostReasonNote' | 'nextAction' | 'nextDate' |
  'callAttempts' | 'callbackAt' | 'lastCallAt' | 'updatedAt'>

export interface CallUndoToken {
  clientID: string
  snapshot: ClientCallSnapshot
  createdActivityIDs: string[]
}

export function snapshotOf(client: Client): ClientCallSnapshot {
  return {
    stage: client.stage, reachedStages: [...client.reachedStages], closedAt: client.closedAt, wonAt: client.wonAt,
    lostReason: client.lostReason, lostReasonNote: client.lostReasonNote, nextAction: client.nextAction,
    nextDate: client.nextDate, callAttempts: client.callAttempts, callbackAt: client.callbackAt,
    lastCallAt: client.lastCallAt, updatedAt: client.updatedAt,
  }
}

function record(client: Client, change: () => void): CallUndoToken {
  const snapshot = snapshotOf(client)
  const before = new Set(client.activities.map((a) => a.id))
  change()
  return { clientID: client.id, snapshot, createdActivityIDs: client.activities.filter((a) => !before.has(a.id)).map((a) => a.id) }
}

/** „Wynik: Nie odebrał · próba 2 · kolejna próba: …” plus the call note on a new line. */
function entry(result: string, details: string[], note: string) {
  const head = [`Wynik: ${result}`, ...details].join(' · ')
  const text = note.trim()
  return text ? `${head}\n${text}` : head
}

/** The next Monday–Friday after `date`. */
export function nextWorkingDay(date: Date): Date {
  let day = addDays(startOfDay(date), 1)
  while (isWeekend(day)) day = addDays(day, 1)
  return day
}

/** „Nie odebrał”: next attempt on the next working day, attempt counter +1. */
export function noAnswer(client: Client, note = '', now: Now = systemNow): CallUndoToken {
  return record(client, () => {
    const date = now()
    const attempt = client.callAttempts + 1
    const next = nextWorkingDay(date)
    client.callAttempts = attempt
    client.callbackAt = null
    client.lastCallAt = date
    client.nextAction = `Zadzwonić ponownie (próba ${attempt + 1})`
    client.nextDate = next
    // Not a conversation: the lead stays „Do kontaktu”, so no automatic stage change.
    client.activities.push(makeActivity('call', entry('Nie odebrał', [`próba ${attempt}`, `kolejna próba: ${format.longDate(next)}`], note), date))
    touch(client, now)
  })
}

/** „Oddzwonić”: exact callback time (also the next contact day) and an optional note. */
export function callBack(client: Client, callbackDate: Date, note = '', now: Now = systemNow): CallUndoToken {
  return record(client, () => {
    const date = now()
    const text = note.trim()
    client.callAttempts = 0
    client.lastCallAt = date
    client.callbackAt = callbackDate
    client.nextDate = startOfDay(callbackDate)
    client.nextAction = `Oddzwonić o ${format.time(callbackDate)}` + (text ? ` – ${text}` : '')
    const when = `${format.relativeDay(callbackDate, date).toLowerCase()}, ${format.time(callbackDate)}`
    addActivity(client, 'call', entry('Oddzwonić', [`termin: ${when}`], text), date, now)
  })
}

/** „Zainteresowany”: the offer goes out – stage „Oferta wysłana” and a call about it in 2 days. */
export function interested(client: Client, offerName: string, note = '', now: Now = systemNow): CallUndoToken {
  return record(client, () => {
    const date = now()
    client.callAttempts = 0
    client.lastCallAt = date
    client.callbackAt = null
    addActivity(client, 'call', entry('Zainteresowany', ['wysyłam ofertę'], note), date, now)
    if (isOpen(client.stage) && stageOrder(client.stage) < stageOrder('offer')) changeStage(client, 'offer', null, now)
    client.activities.push(makeActivity('offer', `Wysłano ofertę: ${offerName.trim() || 'Oferta'}`, date))
    setNextStep(client, followUpAction('offer'), addDays(startOfDay(date), followUpDays('offer')), now)
  })
}

/** „Nie zainteresowany”: stage „Przegrany” with the reason (and its text for „Inny…”). */
export function notInterested(client: Client, reason: LostReason, detail = '', note = '', now: Now = systemNow): CallUndoToken {
  return record(client, () => {
    const date = now()
    const text = detail.trim()
    client.callAttempts = 0
    client.lastCallAt = date
    client.callbackAt = null
    client.nextAction = ''
    client.nextDate = null
    const reasonText = reason === 'other' && text ? text : callReasonTitle(reason)
    addActivity(client, 'call', entry('Nie zainteresowany', [`powód: ${reasonText}`], note), date, now)
    changeStage(client, 'lost', reason, now)
    client.lostReasonNote = text || null
  })
}

/** Restores the client and removes the history entries added by the outcome. */
export function undoOutcome(client: Client, token: CallUndoToken) {
  if (client.id !== token.clientID) return
  const created = new Set(token.createdActivityIDs)
  client.activities = client.activities.filter((a) => !created.has(a.id))
  Object.assign(client, { ...token.snapshot, reachedStages: [...token.snapshot.reachedStages] })
}

export type CallbackPreset = 'inAnHour' | 'today16' | 'tomorrow10' | 'monday10'
export const CALLBACK_PRESETS: { id: CallbackPreset; title: string }[] = [
  { id: 'inAnHour', title: 'Za godzinę' },
  { id: 'today16', title: 'Dziś 16:00' },
  { id: 'tomorrow10', title: 'Jutro 10:00' },
  { id: 'monday10', title: 'W poniedziałek 10:00' },
]

/** `null` when the option makes no sense now (16:00 has already passed). */
export function presetDate(preset: CallbackPreset, now: Date = new Date()): Date | null {
  const today = startOfDay(now)
  switch (preset) {
    case 'inAnHour': {
      // Rounded up to the next 5 minutes – easier to read than 14:07.
      const target = new Date(now.getTime() + 3_600_000)
      const whole = new Date(target.getFullYear(), target.getMonth(), target.getDate(), target.getHours(), target.getMinutes())
      return new Date(whole.getTime() + ((5 - (whole.getMinutes() % 5)) % 5) * 60_000)
    }
    case 'today16': {
      const date = at(16, 0, today)
      return date > now ? date : null
    }
    case 'tomorrow10':
      return at(10, 0, addDays(today, 1))
    case 'monday10': {
      let day = addDays(today, 1)
      while (day.getDay() !== 1) day = addDays(day, 1)
      return at(10, 0, day)
    }
  }
}
