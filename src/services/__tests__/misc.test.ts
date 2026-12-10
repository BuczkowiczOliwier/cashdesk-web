import { describe, expect, it } from 'vitest'
import { addDays, startOfDay } from '../../lib/dates'
import { format } from '../../lib/format'
import { pluralForm, plural } from '../../lib/plural'
import { exportBackup, parseBackup, BackupError } from '../backup'
import { changeStage, makeActivity } from '../clients'
import { clientsCSV } from '../csv'
import { emptyDatabase } from '../defaults'
import { contactsToday, dashboardMetrics, funnel, greeting, monthlyRevenue } from '../metrics'
import { makePayment } from '../payments'
import { pipelineColumns, paymentProgress } from '../pipeline'
import { applyQuery, matches } from '../query'
import { buildQueue } from '../callQueue'
import { generateSampleClients } from '../sampleData'
import { todoSections } from '../tasks'
import { compose, mailtoURL, recordSent, renderTemplate } from '../templates'
import { NOW, client, days, fixedNow } from './support'

describe('formatting', () => {
  it('Polish currency, plurals and relative days', () => {
    expect(format.currency(12500)).toBe('12 500 zł')
    expect(format.currency(1750)).toBe('1750 zł')
    expect(pluralForm(22, 'a', 'b', 'c')).toBe('b')
    expect(pluralForm(12, 'a', 'b', 'c')).toBe('c')
    expect(plural.clients(1)).toBe('1 klient')
    expect(format.relativeDay(days(1), NOW)).toBe('Jutro')
    expect(format.relativeDay(days(-1), NOW)).toBe('Wczoraj')
    expect(format.signedPercent(0.12)).toBe('+12%')
    expect(greeting(9, 'Jan Kowalski')).toBe('Dzień dobry, Jan')
  })
})

describe('templates', () => {
  const ctx = { person: '', company: 'Pizzeria Roma', website: '', city: 'Rzeszów', packageName: '', price: '', myName: 'Ola' }
  it('renders variables, aliases and empty values', () => {
    expect(renderTemplate('Dzień dobry {osoba}, piszę do {firma} ({strona}).', ctx)).toBe('Dzień dobry, piszę do Pizzeria Roma.')
    expect(renderTemplate('{imie}, {nazwa_firmy}', { ...ctx, person: 'Anna' })).toBe('Anna, Pizzeria Roma')
  })
  it('sending an offer moves the client and plans a call', () => {
    const c = client('A', 'contacted'); c.email = 'biuro@a.pl'
    const template = emptyDatabase().templates.find((t) => t.kind === 'offer')!
    const message = compose(template, c, 'Ola', 'Ola Nowak\ntel. 600 000 000')
    expect(message.subject).toBe('Strona internetowa dla A')
    expect(message.body.endsWith('tel. 600 000 000')).toBe(true)
    expect(mailtoURL(message).startsWith('mailto:biuro@a.pl?subject=')).toBe(true)
    recordSent(template, c, fixedNow)
    expect(c.stage).toBe('offer')
    expect(c.nextDate).toEqual(addDays(startOfDay(NOW), 2))
  })
})

describe('metrics, tasks, search, pipeline', () => {
  it('weighted forecast, earnings and contacts today', () => {
    const a = client('A', 'offer', 1000)
    const b = client('B', 'done', 2000); b.payments.push(makePayment('x', 2000, days(-3), days(-2)))
    const c = client('C', 'inProgress', 4000); c.payments.push(makePayment('y', 500, days(-5)))
    a.activities.push(makeActivity('call', 'x', days(0, 9)), makeActivity('note', 'y', days(0, 9)))
    const m = dashboardMetrics([a, b, c], NOW)
    expect(m.weightedForecast).toBe(400)
    expect(m.earnedThisMonth).toBe(2000)
    expect(m.overduePaymentsCount).toBe(1)
    expect(contactsToday([a, b, c], NOW)).toBe(1)
    expect(monthlyRevenue([b], 6, NOW).at(-1)?.amount).toBe(2000)
    expect(paymentProgress(c)).toEqual({ kind: 'unpaid' })
  })
  it('to-do buckets, search and columns', () => {
    const sections = todoSections([client('Z', 'contacted', 0, days(-2)), client('D', 'new', 0, days(0)), client('W', 'offer', 0, days(5)), client('L', 'lost', 0, days(0))], NOW)
    expect([sections.overdue.length, sections.today.length, sections.thisWeek.length]).toEqual([1, 1, 1])
    const lodz = client('Pracownia Łódź'); lodz.phone = '600 100 200'
    expect(matches(lodz, 'lodz')).toBe(true)
    expect(matches(lodz, '600100')).toBe(true)
    expect(applyQuery([lodz, client('X', 'lost')], { kind: 'active' }, '').map((c) => c.company)).toEqual(['Pracownia Łódź'])
    expect(pipelineColumns([lodz]).find((col) => col.stage === 'new')?.clients).toHaveLength(1)
    const lost = client('Q'); changeStage(lost, 'lost', 'noNeed', fixedNow)
    expect(funnel([lost, lodz])[0].count).toBe(2)
  })
})

describe('backup and CSV', () => {
  it('round-trips through JSON', () => {
    const db = emptyDatabase()
    const c = client('Hotel', 'done'); c.engagement = 'care'; c.careMonthlyFee = 120; c.callbackAt = days(1)
    c.projectTasks = [{ id: 'T1', title: 'Zdjęcia', isDone: true }]
    c.payments.push(makePayment('Zaliczka', 100, days(0), days(0)))
    db.clients.push(c)
    const restored = parseBackup(exportBackup(db, NOW))
    const copy = restored.clients[0]
    expect(copy.engagement).toBe('care')
    expect(copy.careMonthlyFee).toBe(120)
    expect(copy.callbackAt).toEqual(days(1))
    expect(copy.projectTasks).toEqual([{ id: 'T1', title: 'Zdjęcia', isDone: true }])
    expect(copy.payments[0].paidAt).toEqual(days(0))
    expect(restored.templates).toHaveLength(5)
  })

  it('imports a backup written by the macOS app and rejects bad files', () => {
    const mac = JSON.stringify({
      version: 1, exportedAt: '2026-11-15T11:00:00Z', templates: [], packages: [{ id: 'P', name: 'Wizytówka', price: 1500, sortOrder: 0 }],
      clients: [{ id: 'A1B2', company: 'Piekarnia', person: 'Jan', phone: '', email: '', website: '', city: 'Rzeszów', industry: '',
        source: 'googleMaps', stage: 'offer', value: 3500, notes: '', nextAction: '', createdAt: '2026-10-01T08:00:00Z',
        updatedAt: '2026-10-02T08:00:00Z', reachedStages: ['new', 'contacted', 'offer'],
        activities: [{ id: 'X', type: 'call', text: 'Rozmowa', date: '2026-10-02T08:00:00Z' }],
        payments: [], attachments: [{ id: 'F', fileName: 'oferta.pdf', contentType: 'com.adobe.pdf', byteCount: 10, addedAt: '2026-10-02T08:00:00Z' }] }],
    })
    const result = parseBackup(mac)
    expect(result.clients[0].stage).toBe('offer')
    expect(result.clients[0].engagement).toBe('prospect')
    expect(result.summary.skippedAttachments).toBe(1)
    expect(() => parseBackup('nope')).toThrow(BackupError)
    expect(() => parseBackup(JSON.stringify({ version: 9, clients: [] }))).toThrow(/nowszej wersji/)
  })

  it('CSV for Excel', () => {
    const c = client('Firma; z "cudzysłowem"')
    const csv = clientsCSV([c])
    expect(csv.startsWith('﻿Firma;Osoba')).toBe(true)
    expect(csv).toContain('"Firma; z ""cudzysłowem"""')
    expect(csv.endsWith('\r\n')).toBe(true)
  })
})

describe('sample data', () => {
  it('covers every stage, has 12 companies in the queue and projects/care', () => {
    const clients = generateSampleClients(NOW)
    expect(new Set(clients.map((c) => c.stage)).size).toBe(7)
    expect(buildQueue(clients, NOW)).toHaveLength(12)
    expect(clients.filter((c) => c.engagement === 'realization')).toHaveLength(3)
    expect(clients.filter((c) => c.engagement === 'care')).toHaveLength(5)
    expect(monthlyRevenue(clients, 12, NOW).filter((m) => m.amount > 0).length).toBeGreaterThanOrEqual(6)
  })
})
