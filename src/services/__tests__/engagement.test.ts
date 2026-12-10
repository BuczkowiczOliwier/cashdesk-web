import { describe, expect, it } from 'vitest'
import { phaseProgress, nextPhase, paidAmount } from '../../domain/model'
import { startOfDay } from '../../lib/dates'
import { addTask, canSetPaymentStatus, careSummary, deadlineStatus, moveToCare, moveToProspects, moveToRealization, paymentStatus, realizationClients, removeTask, setPaymentStatus, setPhase, toggleTask, wonProspects, DEFAULT_TASKS } from '../engagement'
import { NOW, client, days, fixedNow } from './support'

describe('engagement', () => {
  it('moving to Realizacje wins the deal and writes history', () => {
    const c = client('A', 'offer', 3000)
    const outcome = moveToRealization(c, fixedNow)
    expect(c.engagement).toBe('realization')
    expect(c.stage).toBe('inProgress')
    expect(outcome.isFirstWin).toBe(true)
    expect(c.payments).toHaveLength(2)
    expect(c.projectPhase).toBe('brief')
    expect(c.projectTasks).toHaveLength(DEFAULT_TASKS.length)
    expect(c.activities.some((a) => a.text === 'Przeniesiono: Potencjalny → Realizacja')).toBe(true)
  })

  it('Opieka with a fee, then back to prospects', () => {
    const c = client('A', 'inProgress'); c.website = 'piekarnia.pl'
    moveToRealization(c, fixedNow)
    moveToCare(c, 150, days(1), fixedNow)
    expect(c.engagement).toBe('care')
    expect(c.stage).toBe('done')
    expect(c.careMonthlyFee).toBe(150)
    expect(c.careStartDate).toEqual(startOfDay(days(1)))
    expect(c.publishedURL).toBe('piekarnia.pl')
    expect(c.projectPhase).toBe('published')
    expect(c.activities.some((a) => a.text.startsWith('Przeniesiono: Realizacja → Opieka · abonament 150 zł'))).toBe(true)
    moveToProspects(c, fixedNow)
    expect(c.engagement).toBe('prospect')
    expect(c.stage).toBe('negotiation')
  })

  it('phases, payments, checklist and deadlines', () => {
    const c = client('A', 'inProgress', 4000)
    moveToRealization(c, fixedNow)
    expect(setPhase(c, 'design', fixedNow)).toBe(false)
    expect(setPhase(c, 'published', fixedNow)).toBe(true)
    expect(phaseProgress('brief')).toBe(0.2)
    expect(nextPhase('design')).toBe('approval')

    setPaymentStatus(c, 'deposit', fixedNow)
    expect(paymentStatus(c)).toBe('deposit')
    expect(paidAmount(c)).toBe(2000)
    setPaymentStatus(c, 'paidInFull', fixedNow)
    expect(paymentStatus(c)).toBe('paidInFull')
    setPaymentStatus(c, 'waiting', fixedNow)
    expect(paidAmount(c)).toBe(0)
    expect(canSetPaymentStatus(client('B', 'new', 0))).toBe(false)

    c.projectTasks = []
    addTask(c, '  Zdjęcia ', fixedNow); addTask(c, '  ', fixedNow)
    expect(c.projectTasks.map((t) => t.title)).toEqual(['Zdjęcia'])
    toggleTask(c, c.projectTasks[0].id, fixedNow)
    expect(c.projectTasks[0].isDone).toBe(true)
    removeTask(c, c.projectTasks[0].id, fixedNow)
    expect(c.projectTasks).toEqual([])

    expect(deadlineStatus(null, NOW)).toBe('none')
    expect(deadlineStatus(days(-1), NOW)).toBe('overdue')
    expect(deadlineStatus(days(2), NOW)).toBe('soon')
    expect(deadlineStatus(days(3), NOW)).toBe('normal')
  })

  it('sorting, care summary and won prospects', () => {
    const make = (name: string, offset: number | null) => { const c = client(name, 'inProgress'); c.engagement = 'realization'; c.projectDeadline = offset === null ? null : days(offset); return c }
    const prospect = client('Prospekt', 'inProgress')
    const list = [make('C', 9), make('A', null), make('B', 2), prospect]
    expect(realizationClients(list).map((c) => c.company)).toEqual(['B', 'C', 'A'])
    expect(wonProspects(list).map((c) => c.company)).toEqual(['Prospekt'])

    const hotel = client('Hotel', 'done'); hotel.engagement = 'care'; hotel.careMonthlyFee = 150; hotel.domainRenewal = days(30); hotel.hostingRenewal = days(-3)
    const bar = client('Bar', 'done'); bar.engagement = 'care'; bar.careMonthlyFee = 99; bar.hostingRenewal = days(5)
    const summary = careSummary([hotel, bar, client('Bez opieki', 'done')], NOW)
    expect(summary.clientCount).toBe(2)
    expect(summary.monthlyRevenue).toBe(249)
    expect(summary.upcomingRenewals.map((r) => r.company)).toEqual(['Bar', 'Hotel'])
  })
})
