import { describe, expect, it } from 'vitest'
import { at, startOfDay } from '../../lib/dates'
import { buildQueue, session, startSession } from '../callQueue'
import { callBack, interested, nextWorkingDay, noAnswer, notInterested, presetDate, snapshotOf, undoOutcome, type CallUndoToken } from '../callOutcome'
import { makeActivity } from '../clients'
import { NOW, client, date, days, fixedNow, nowAt } from './support'

const token = (id: string): CallUndoToken => ({ clientID: id, snapshot: snapshotOf(client()), createdActivityIDs: [] })

describe('calling queue', () => {
  it('orders callbacks, due follow-ups, then new leads and skips everyone else', () => {
    const late = client('Oddzwonić 16', 'contacted', 0, days(0)); late.callbackAt = at(16, 0, NOW)
    const early = client('Oddzwonić 9', 'contacted', 0, days(0)); early.callbackAt = at(9, 0, NOW)
    const tomorrow = client('Oddzwonić jutro', 'contacted', 0, days(1)); tomorrow.callbackAt = days(1)
    const overdue = client('Zaległy', 'contacted', 0, days(-3))
    const today = client('Dziś', 'new', 0, days(0))
    const later = client('Za tydzień', 'new', 0, days(7))
    const fresh = client('Nowy bez terminu')
    const talked = client('Nowy po rozmowie'); talked.activities.push(makeActivity('call', 'Rozmowa', days(-1)))
    const lost = client('Przegrany', 'lost', 0, days(0))
    const won = client('Wygrany', 'inProgress', 0, days(0))
    const project = client('Realizacja', 'offer', 0, days(0)); project.engagement = 'realization'
    const care = client('Opieka'); care.engagement = 'care'
    const all = [late, early, tomorrow, overdue, today, later, fresh, talked, lost, won, project, care]
    const queue = buildQueue(all, NOW)
    const names = queue.map((e) => all.find((c) => c.id === e.clientID)!.company)
    expect(names).toEqual(['Oddzwonić 9', 'Oddzwonić 16', 'Zaległy', 'Dziś', 'Nowy bez terminu'])
    expect(queue[0].reason).toEqual({ kind: 'callback', date: at(9, 0, NOW) })
  })

  it('session progress, skip, undo and summary', () => {
    let s = startSession(['a', 'b', 'c', 'a'])
    expect(session.total(s)).toBe(3)
    s = session.skip(s)
    expect(s.pending).toEqual(['b', 'c', 'a'])
    s = session.record(s, 'noAnswer', token('b'))
    s = session.record(s, 'interested', token('c'))
    expect(session.position(s)).toBe(3)
    const undone = session.undoLast(s)
    expect(undone.result?.clientID).toBe('c')
    s = undone.session
    expect(session.current(s)).toBe('c')
    s = session.record(s, 'callBack', token('c'))
    s = session.record(s, 'notInterested', token('a'))
    expect(session.isFinished(s)).toBe(true)
    expect(session.progress(s)).toBe(1)
    expect(session.summary(s)).toEqual({ calls: 3, noAnswer: 1, callBack: 1, interested: 0, notInterested: 1 })
    expect(session.progress(startSession([]))).toBe(0)
    expect(session.record(startSession(['a', 'b']), 'noAnswer', token('b')).results).toHaveLength(0)
  })
})

describe('call outcomes', () => {
  it('no answer: next working day and attempt counter', () => {
    const c = client('Piekarnia', 'new', 0, days(0))
    noAnswer(c, '', nowAt(date(2026, 11, 13, 11)))  // Friday → Monday
    expect(c.nextDate).toEqual(new Date(2026, 10, 16))
    expect(c.callAttempts).toBe(1)
    expect(c.stage).toBe('new')
    noAnswer(c, 'Poczta głosowa', nowAt(date(2026, 11, 16, 11)))
    expect(c.callAttempts).toBe(2)
    expect(c.activities.at(-1)?.text.startsWith('Wynik: Nie odebrał · próba 2')).toBe(true)
    expect(c.activities.at(-1)?.text.endsWith('\nPoczta głosowa')).toBe(true)
    expect(nextWorkingDay(date(2026, 11, 14))).toEqual(new Date(2026, 10, 16))
  })

  it('call back sets the exact time and moves a new lead forward', () => {
    const c = client(); c.callAttempts = 2
    const when = at(10, 0, days(1))
    callBack(c, when, 'Szef wraca jutro', fixedNow)
    expect(c.callbackAt).toEqual(when)
    expect(c.nextDate).toEqual(startOfDay(when))
    expect(c.nextAction).toBe('Oddzwonić o 10:00 – Szef wraca jutro')
    expect(c.callAttempts).toBe(0)
    expect(c.stage).toBe('contacted')
    expect(c.activities.some((a) => a.type === 'call' && a.text.includes('termin: jutro, 10:00'))).toBe(true)
  })

  it('interested sends the offer; not interested marks lost; undo restores everything', () => {
    const c = client('A', 'new', 3000, days(-1)); c.nextAction = 'Pierwszy kontakt'
    const before = snapshotOf(c)
    const entries = c.activities.length
    const offer = interested(c, 'Oferta', '', fixedNow)
    expect(c.stage).toBe('offer')
    expect(c.nextAction).toBe('Zadzwonić w sprawie oferty')
    undoOutcome(c, offer)
    expect(snapshotOf(c)).toEqual(before)
    expect(c.activities).toHaveLength(entries)

    const lost = notInterested(c, 'other', 'Zamyka firmę', '', fixedNow)
    expect(c.stage).toBe('lost')
    expect(c.lostReasonNote).toBe('Zamyka firmę')
    expect(c.activities.some((a) => a.text.includes('powód: Zamyka firmę'))).toBe(true)
    undoOutcome(c, lost)
    expect(snapshotOf(c)).toEqual(before)
  })

  it('callback presets', () => {
    const morning = date(2026, 11, 18, 9); morning.setMinutes(7)  // Wednesday 9:07
    expect(presetDate('inAnHour', morning)).toEqual(new Date(2026, 10, 18, 10, 10))
    expect(presetDate('today16', morning)).toEqual(new Date(2026, 10, 18, 16, 0))
    expect(presetDate('today16', date(2026, 11, 18, 17))).toBeNull()
    expect(presetDate('tomorrow10', morning)).toEqual(new Date(2026, 10, 19, 10, 0))
    expect(presetDate('monday10', morning)).toEqual(new Date(2026, 10, 23, 10, 0))
  })
})
