import type { CallOutcome, Client } from '../domain/model'
import { isContact, isOpen } from '../domain/model'
import { addDays, isSameDay, startOfDay } from '../lib/dates'
import { format } from '../lib/format'
import type { CallUndoToken } from './callOutcome'

export type QueueReason = { kind: 'callback'; date: Date } | { kind: 'followUp'; date: Date } | { kind: 'new' }

export interface QueueEntry {
  clientID: string
  reason: QueueReason
}

/** Only potential clients take part: not lost, not won, not in Realizacje or Opieka. */
export const isEligible = (client: Client) => client.engagement === 'prospect' && isOpen(client.stage)

const byCompany = (a: Client, b: Client) => a.company.localeCompare(b.company, 'pl')

/** Today's calling queue: callbacks due today by time, then due follow-ups by date, then new leads. */
export function buildQueue(clients: Client[], now: Date = new Date()): QueueEntry[] {
  const today = startOfDay(now)
  const tomorrow = addDays(today, 1)
  const callbacks: [Client, Date][] = []
  const followUps: [Client, Date][] = []
  const fresh: Client[] = []

  for (const client of clients) {
    if (!isEligible(client)) continue
    if (client.callbackAt) {
      // A callback planned for a later day keeps the client out of today's list.
      if (client.callbackAt < tomorrow) callbacks.push([client, client.callbackAt])
      continue
    }
    if (client.nextDate) {
      if (startOfDay(client.nextDate) <= today) followUps.push([client, client.nextDate])
      continue
    }
    if (client.stage === 'new' && !client.activities.some((a) => isContact(a.type))) fresh.push(client)
  }

  callbacks.sort((a, b) => a[1].getTime() - b[1].getTime() || byCompany(a[0], b[0]))
  followUps.sort((a, b) => startOfDay(a[1]).getTime() - startOfDay(b[1]).getTime() || byCompany(a[0], b[0]))
  fresh.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || byCompany(a, b))

  return [
    ...callbacks.map(([c, date]) => ({ clientID: c.id, reason: { kind: 'callback' as const, date } })),
    ...followUps.map(([c, date]) => ({ clientID: c.id, reason: { kind: 'followUp' as const, date } })),
    ...fresh.map((c) => ({ clientID: c.id, reason: { kind: 'new' as const } })),
  ]
}

/** „Oddzwonić 16:00”, „Zaległe od: wtorek”, „Nowy – pierwszy kontakt”. */
export function reasonLabel(reason: QueueReason, now: Date = new Date()): string {
  switch (reason.kind) {
    case 'callback':
      if (isSameDay(reason.date, now)) return reason.date <= now ? `Oddzwonić – już ${format.time(reason.date)}` : `Oddzwonić ${format.time(reason.date)}`
      return `Oddzwonić – zaległe (${format.relativeDay(reason.date, now).toLowerCase()})`
    case 'followUp':
      return isSameDay(reason.date, now) ? 'Kontakt na dziś' : `Zaległe od: ${format.relativeDay(reason.date, now).toLowerCase()}`
    case 'new':
      return 'Nowy – pierwszy kontakt'
  }
}

export interface SessionResult {
  clientID: string
  outcome: CallOutcome
  undo: CallUndoToken
}

/** The state of one calling session. Immutable – every operation returns a new session. */
export interface CallSession {
  pending: string[]
  results: SessionResult[]
}

export function startSession(queue: string[]): CallSession {
  // A client must not be called twice in one session even if the input repeats.
  return { pending: [...new Set(queue)], results: [] }
}

export const session = {
  current: (s: CallSession) => s.pending[0] ?? null,
  isFinished: (s: CallSession) => s.pending.length === 0,
  total: (s: CallSession) => s.results.length + s.pending.length,
  /** 1-based number of the company on screen („3 / 12”). */
  position: (s: CallSession) => Math.min(s.results.length + 1, s.results.length + s.pending.length),
  progress: (s: CallSession) => {
    const total = s.results.length + s.pending.length
    return total === 0 ? 0 : s.results.length / total
  },
  record(s: CallSession, outcome: CallOutcome, undo: CallUndoToken): CallSession {
    const id = s.pending[0]
    if (!id || id !== undo.clientID) return s
    return { pending: s.pending.slice(1), results: [...s.results, { clientID: id, outcome, undo }] }
  },
  /** „Pomiń” – the company goes to the end of the queue. */
  skip(s: CallSession): CallSession {
    if (s.pending.length < 2) return s
    return { ...s, pending: [...s.pending.slice(1), s.pending[0]] }
  },
  remove: (s: CallSession, id: string): CallSession => ({ ...s, pending: s.pending.filter((p) => p !== id) }),
  /** Takes back the last outcome and puts that company on screen again. */
  undoLast(s: CallSession): { session: CallSession; result: SessionResult | null } {
    const last = s.results[s.results.length - 1]
    if (!last) return { session: s, result: null }
    return { session: { pending: [last.clientID, ...s.pending], results: s.results.slice(0, -1) }, result: last }
  },
  summary(s: CallSession) {
    const count = (o: CallOutcome) => s.results.filter((r) => r.outcome === o).length
    return { calls: s.results.length, noAnswer: count('noAnswer'), callBack: count('callBack'), interested: count('interested'), notInterested: count('notInterested') }
  },
}
