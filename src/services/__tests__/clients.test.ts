import { describe, expect, it } from 'vitest'
import { STAGE_INFO, inferActivityType, sortedPayments, paymentsTotal } from '../../domain/model'
import { addDays, daysBetween, startOfDay } from '../../lib/dates'
import { addActivity, applyPackage, changeStage, completeNextStep, createClient, snooze } from '../clients'
import { DEPOSIT_LABEL, FINAL_LABEL, setPaid } from '../payments'
import { NOW, client, days, fixedNow } from './support'

describe('clients', () => {
  it('first win sets the win date and creates the 50/50 payment plan', () => {
    const c = client('Piekarnia', 'negotiation', 3500)
    const outcome = changeStage(c, 'inProgress', null, fixedNow)
    expect(outcome).toEqual({ didChange: true, isFirstWin: true, createdPayments: 2 })
    expect(c.wonAt).toEqual(NOW)
    const plan = sortedPayments(c)
    expect(plan.map((p) => p.label)).toEqual([DEPOSIT_LABEL, FINAL_LABEL])
    expect(plan.map((p) => p.amount)).toEqual([1750, 1750])
    expect(daysBetween(plan[0].dueDate, plan[1].dueDate)).toBe(21)
  })

  it('odd values split without losing money and a second win creates nothing', () => {
    const c = client('Stolarnia', 'offer', 3333)
    changeStage(c, 'inProgress', null, fixedNow)
    expect(paymentsTotal(c)).toBe(3333)
    changeStage(c, 'negotiation', null, fixedNow)
    expect(changeStage(c, 'inProgress', null, fixedNow).isFirstWin).toBe(false)
    expect(c.payments).toHaveLength(2)
  })

  it('every stage change writes a system entry; lost keeps reached stages', () => {
    const c = client()
    changeStage(c, 'contacted', null, fixedNow)
    changeStage(c, 'contacted', null, fixedNow)
    changeStage(c, 'lost', 'tooExpensive', fixedNow)
    const system = c.activities.filter((a) => a.type === 'system').map((a) => a.text)
    expect(system).toEqual([`Etap: Do kontaktu → ${STAGE_INFO.contacted.title}`, 'Etap: Skontaktowano → Przegrany · powód: Za drogo'])
    expect(c.reachedStages).toEqual(['new', 'contacted', 'lost'])
    expect(c.closedAt).toEqual(NOW)
  })

  it('the first contact moves a new lead forward', () => {
    const c = client()
    addActivity(c, 'note', 'Notatka', null, fixedNow)
    expect(c.stage).toBe('new')
    addActivity(c, 'call', 'Rozmowa', null, fixedNow)
    expect(c.stage).toBe('contacted')
    const offer = client('B')
    addActivity(offer, 'offer', 'Oferta', null, fixedNow)
    expect(offer.stage).toBe('offer')
  })

  it('completing a step records it and clears it', () => {
    const c = client('A', 'contacted', 3000, days(0))
    c.nextAction = 'Zadzwonić do właściciela'
    completeNextStep(c, fixedNow)
    expect(c.nextDate).toBeNull()
    expect(c.activities.at(-1)?.text).toBe('Zrobione: Zadzwonić do właściciela')
    expect(c.activities.at(-1)?.type).toBe('call')
    expect(inferActivityType('Zadzwonić w sprawie oferty')).toBe('offer')
  })

  it('snooze moves an overdue step relative to today', () => {
    const c = client('A', 'contacted', 3000, days(-5))
    snooze(c, 1, fixedNow)
    expect(c.nextDate).toEqual(addDays(startOfDay(NOW), 1))
    snooze(c, 3, fixedNow)
    expect(c.nextDate).toEqual(addDays(startOfDay(NOW), 4))
  })

  it('creates from a draft (Maps) with history note and trimmed fields', () => {
    const c = createClient({ company: '  Pizzeria Roma ', address: 'ul. Długa 5, 35-001 Rzeszów', historyNote: 'Dodano z Map', nextDate: days(2) }, fixedNow)
    expect(c.company).toBe('Pizzeria Roma')
    expect(c.activities.map((a) => a.text)).toEqual(['Dodano z Map'])
    expect(c.nextDate).toEqual(startOfDay(days(2)))
    expect(c.stage).toBe('new')
  })

  it('package sets the value; paying writes history', () => {
    const c = client('A', 'offer', 0)
    applyPackage(c, { id: 'p', name: 'Strona firmowa', price: 3500, sortOrder: 0 }, fixedNow)
    expect(c.value).toBe(3500)
    changeStage(c, 'inProgress', null, fixedNow)
    setPaid(c, sortedPayments(c)[0].id, true, fixedNow)
    expect(c.activities.at(-1)?.text).toBe('Wpłata: 1750 zł (Zaliczka 50%)')
  })
})
