import type { ActivityType, Client, LeadSource, LostReason, PipelineStage, ProjectPhase } from '../domain/model'
import { FUNNEL, STAGE_INFO, LOST_REASON_TITLE, isActive, isWon, stageOrder } from '../domain/model'
import { addDays, at, startOfDay } from '../lib/dates'
import { format, newId } from '../lib/format'
import { makeActivity, makeClient } from './clients'
import { DEFAULT_TASKS } from './engagement'
import { makePayment } from './payments'

// Realistic demo data: fictional businesses from Podkarpacie in every stage, with history,
// payments spread over 12 months, recent activity, today's calling queue, projects and care.

interface Seed {
  company: string
  person: string
  city: string
  industry: string
  source: LeadSource
  stage: PipelineStage
  packageName?: string
  value: number
  createdDaysAgo: number
  reachedBeforeLoss?: PipelineStage
  lostReason?: LostReason
  wonDaysAgo?: number
  /** [label, share of value, due offset, paid days ago or null] */
  payments?: [string, number, number, number | null][]
  nextAction?: string
  nextInDays?: number
  website?: string
  notes?: string
}

const SEEDS: Seed[] = [
  { company: 'Piekarnia „Pod Kłosem”', person: 'Jan Wójcik', city: 'Rzeszów', industry: 'Piekarnia', source: 'googleMaps', stage: 'done', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 340, wonDaysAgo: 318, payments: [['Zaliczka 50%', 0.5, -318, 317], ['Płatność końcowa', 0.5, -297, 295]], nextAction: 'Poprosić o opinię w Google', nextInDays: 2, website: 'podklosem.pl', notes: 'Stara strona z 2012 r., brak wersji mobilnej.' },
  { company: 'Auto-Serwis Kowalczyk', person: 'Marek Kowalczyk', city: 'Krosno', industry: 'Warsztat samochodowy', source: 'referral', stage: 'done', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 290, wonDaysAgo: 262, payments: [['Zaliczka 50%', 0.5, -262, 261], ['Płatność końcowa', 0.5, -241, 236]], website: 'autoserwis-kowalczyk.pl', notes: 'Klienci szukają godzin otwarcia i cennika wymiany opon.' },
  { company: 'Salon Fryzjerski „Nożyczki”', person: 'Anna Nowak', city: 'Przemyśl', industry: 'Fryzjer', source: 'instagram', stage: 'done', packageName: 'Wizytówka', value: 1500, createdDaysAgo: 220, wonDaysAgo: 201, payments: [['Zaliczka 50%', 0.5, -201, 200], ['Płatność końcowa', 0.5, -180, 178]], website: 'nozyczki-salon.pl', notes: 'Chcą rezerwacji online.' },
  { company: 'Kancelaria Radcy Prawnego Mazur', person: 'Katarzyna Mazur', city: 'Rzeszów', industry: 'Kancelaria', source: 'coldEmail', stage: 'done', packageName: 'Strona firmowa', value: 4200, createdDaysAgo: 175, wonDaysAgo: 150, payments: [['Zaliczka 50%', 0.5, -150, 149], ['Płatność końcowa', 0.5, -129, 120]], website: 'mazur-kancelaria.pl', notes: 'Zależy im na powadze i RODO.' },
  { company: 'Gabinet Stomatologiczny „Uśmiech”', person: 'Ewa Zielińska', city: 'Mielec', industry: 'Stomatolog', source: 'googleMaps', stage: 'done', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 110, wonDaysAgo: 88, payments: [['Zaliczka 50%', 0.5, -88, 87], ['Płatność końcowa', 0.5, -67, 62]], website: 'usmiech-mielec.pl', notes: 'Konkurencja ma rezerwacje online.' },
  { company: 'Studio Urody „Bella”', person: 'Karolina Lewandowska', city: 'Rzeszów', industry: 'Kosmetyczka', source: 'instagram', stage: 'done', packageName: 'Wizytówka', value: 1500, createdDaysAgo: 40, wonDaysAgo: 30, payments: [['Zaliczka 50%', 0.5, -30, 29], ['Płatność końcowa', 0.5, -9, 0]], website: 'studio-bella.pl', nextAction: 'Poprosić o opinię w Google', nextInDays: 3 },
  { company: 'Hotel „Bieszczadzki Zakątek”', person: 'Tomasz Pawlak', city: 'Ustrzyki Dolne', industry: 'Hotel', source: 'phone', stage: 'inProgress', packageName: 'Sklep internetowy', value: 7500, createdDaysAgo: 64, wonDaysAgo: 24, payments: [['Zaliczka 50%', 0.5, -24, 23], ['Płatność końcowa', 0.5, 3, null]], nextAction: 'Wysłać projekt strony głównej', nextInDays: 0, notes: 'Rezerwacje tylko przez Booking. Chcą własny system rezerwacji.' },
  { company: 'Restauracja „Galicyjska”', person: 'Piotr Duda', city: 'Jarosław', industry: 'Restauracja', source: 'facebook', stage: 'inProgress', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 58, wonDaysAgo: 33, payments: [['Zaliczka 50%', 0.5, -33, 32], ['Płatność końcowa', 0.5, -5, null]], nextAction: 'Przypomnieć o płatności końcowej', nextInDays: -1, notes: 'Menu w PDF, nieczytelne na telefonie.' },
  { company: 'Biuro Rachunkowe „Bilans”', person: 'Agnieszka Król', city: 'Rzeszów', industry: 'Księgowość', source: 'coldEmail', stage: 'inProgress', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 30, wonDaysAgo: 12, payments: [['Zaliczka 50%', 0.5, -12, 11], ['Płatność końcowa', 0.5, 9, null]] },
  { company: 'Kwiaciarnia „Różany Ogród”', person: 'Magdalena Kaczmarek', city: 'Dębica', industry: 'Kwiaciarnia', source: 'instagram', stage: 'negotiation', packageName: 'Sklep internetowy', value: 7500, createdDaysAgo: 26, nextAction: 'Wysłać poprawioną ofertę', nextInDays: 1, notes: 'Chcą sprzedawać bukiety online. Negocjują cenę.' },
  { company: 'Stolarnia „Drewno-Art”', person: 'Krzysztof Lis', city: 'Sanok', industry: 'Stolarnia', source: 'referral', stage: 'offer', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 19, nextAction: 'Zadzwonić w sprawie oferty', nextInDays: 2, notes: 'Piękne realizacje, brak portfolio w sieci.' },
  { company: 'Szkoła Językowa „Lingua”', person: 'Michał Wróbel', city: 'Łańcut', industry: 'Szkoła językowa', source: 'facebook', stage: 'contacted', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 12, nextAction: 'Wysłać ofertę', nextInDays: 3 },
  { company: 'Pizzeria „Da Mario”', person: 'Mariusz Górski', city: 'Rzeszów', industry: 'Pizzeria', source: 'facebook', stage: 'lost', packageName: 'Strona firmowa', value: 3500, createdDaysAgo: 130, reachedBeforeLoss: 'negotiation', lostReason: 'tooExpensive' },
  { company: 'Sklep Rowerowy „Szprycha”', person: 'Łukasz Pietrzak', city: 'Krosno', industry: 'Sklep rowerowy', source: 'coldEmail', stage: 'lost', packageName: 'Sklep internetowy', value: 7500, createdDaysAgo: 80, reachedBeforeLoss: 'offer', lostReason: 'competitor' },
  { company: 'Gabinet Masażu „Relaks”', person: 'Natalia Sikora', city: 'Mielec', industry: 'Masaż', source: 'googleMaps', stage: 'lost', value: 1500, createdDaysAgo: 45, reachedBeforeLoss: 'contacted', lostReason: 'hasWebsite' },
]

/** Today's calling queue: callbacks, due follow-ups and fresh leads (12 companies). */
const QUEUE: { company: string; person: string; phone: string; industry: string; address: string; website?: string; kind: 'callback' | 'followUp' | 'new'; hour?: number; minute?: number; daysAgo?: number; notes?: string; pitch?: string }[] = [
  { company: 'Salon Fryzjerski Nożyczki 2', person: 'Anna Wrona', phone: '+48 602 114 209', industry: 'Fryzjer', address: 'ul. Grunwaldzka 7, 35-068 Rzeszów', website: 'nozyczki2.pl', kind: 'callback', hour: 9 },
  { company: 'Auto-Serwis Kowal', person: 'Tomasz Kowal', phone: '+48 17 853 22 11', industry: 'Mechanik', address: 'ul. Przemysłowa 18, 35-105 Rzeszów', kind: 'callback', hour: 9, minute: 30 },
  { company: 'Pizzeria Bella Napoli', person: 'Marco Rossi', phone: '+48 17 862 40 15', industry: 'Pizzeria', address: 'ul. Słowackiego 12, 35-060 Rzeszów', website: 'bellanapoli-rzeszow.pl', kind: 'callback', hour: 10, notes: 'Strona z 2014 r. – nie działa na telefonie, menu w PDF. Dużo opinii w Google (4,7).', pitch: 'Konkurencja obok przyjmuje zamówienia online. Pokazać przykład menu na telefonie.' },
  { company: 'Piekarnia Złoty Kłos', person: '', phone: '+48 605 330 118', industry: 'Piekarnia', address: 'ul. Hetmańska 40, 35-045 Rzeszów', website: 'zlotyklos.pl', kind: 'followUp', daysAgo: 1 },
  { company: 'Gabinet Weterynaryjny Łapa', person: '', phone: '+48 17 855 61 02', industry: 'Weterynarz', address: 'al. Rejtana 25, 35-310 Rzeszów', kind: 'followUp', daysAgo: 0 },
  { company: 'Studio Paznokci Glow', person: '', phone: '+48 512 345 678', industry: 'Kosmetyczka', address: 'ul. Kościuszki 3, 35-030 Rzeszów', kind: 'followUp', daysAgo: 2 },
  { company: 'Hydraulik Nowak 24h', person: '', phone: '+48 698 220 441', industry: 'Hydraulik', address: 'ul. Lwowska 112, 35-301 Rzeszów', website: 'hydraulik-nowak.pl', kind: 'followUp', daysAgo: 0 },
  { company: 'Kwiaty u Basi', person: '', phone: '+48 663 404 771', industry: 'Kwiaciarnia', address: 'ul. Matejki 5, 35-064 Rzeszów', kind: 'new' },
  { company: 'Szkoła Jazdy Start', person: '', phone: '+48 17 864 90 30', industry: 'Szkoła jazdy', address: 'ul. Dąbrowskiego 66, 35-040 Rzeszów', kind: 'new' },
  { company: 'Fizjoterapia Ruch', person: '', phone: '+48 731 556 102', industry: 'Fizjoterapeuta', address: 'ul. Krakowska 28, 35-111 Rzeszów', kind: 'new' },
  { company: 'Kawiarnia Ziarno', person: '', phone: '+48 794 118 650', industry: 'Kawiarnia', address: 'ul. Mickiewicza 9, 35-064 Rzeszów', kind: 'new' },
  { company: 'Ślusarz Mistrz Klucz', person: '', phone: '+48 600 712 905', industry: 'Ślusarz', address: 'ul. Podkarpacka 51, 35-082 Rzeszów', kind: 'new' },
]

function phoneFor(company: string): string {
  let digits = 0
  for (const ch of company) digits = (digits * 31 + (ch.codePointAt(0) ?? 0)) % 1_000_000
  const pad = (n: number, w: number) => String(n).padStart(w, '0')
  return `+48 6${pad(digits % 100, 2)} ${pad(Math.floor(digits / 100) % 1000, 3)} ${pad(Math.floor(digits / 7) % 1000, 3)}`
}

const historyFor = (stage: PipelineStage, client: Client): [ActivityType, string] | null => {
  switch (stage) {
    case 'contacted': return ['call', 'Pierwsza rozmowa – zainteresowani nową stroną, prośba o więcej informacji.']
    case 'offer': return ['offer', `Wysłano ofertę: ${client.packageName ?? 'strona internetowa'}, ${format.currency(client.value)}.`]
    case 'negotiation': return ['meeting', 'Spotkanie w firmie – omówienie zakresu i ceny.']
    case 'inProgress': return ['email', 'Akceptacja oferty, start projektu.']
    case 'done': return ['note', 'Strona oddana i opublikowana.']
    default: return null
  }
}

export function generateSampleClients(now: Date = new Date()): Client[] {
  const today = startOfDay(now)
  const day = (offset: number, hour = 10, minute = 0) => at(hour, minute, addDays(today, offset))
  const clients: Client[] = []

  for (const seed of SEEDS) {
    const created = day(-seed.createdDaysAgo, 9)
    const client = makeClient({
      company: seed.company, person: seed.person, phone: phoneFor(seed.company),
      email: `${(seed.person.split(' ')[0] || 'biuro').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/ł/g, 'l')}@${seed.website || 'poczta.fm'}`,
      website: seed.website ?? '', city: seed.city, industry: seed.industry, source: seed.source, value: seed.value,
      notes: seed.notes ?? '', nextAction: seed.nextAction ?? '', packageName: seed.packageName ?? null,
      nextDate: seed.nextInDays === undefined ? null : addDays(today, seed.nextInDays), createdAt: created, updatedAt: created,
    }, created)
    client.activities.push(makeActivity('system', 'Dodano klienta', created))

    const path = seed.stage === 'lost'
      ? [...FUNNEL.filter((s) => s !== 'new' && stageOrder(s) <= stageOrder(seed.reachedBeforeLoss ?? 'contacted')), 'lost' as const]
      : FUNNEL.filter((s) => s !== 'new' && stageOrder(s) <= stageOrder(seed.stage))
    const span = Math.max(1, (seed.wonDaysAgo !== undefined ? seed.createdDaysAgo - seed.wonDaysAgo : seed.createdDaysAgo) - 1)
    let previous: PipelineStage = 'new'
    path.forEach((stage, index) => {
      const offset = isWon(stage) && seed.wonDaysAgo !== undefined
        ? (stage === 'done' ? -Math.max(0, seed.wonDaysAgo - 25) : -seed.wonDaysAgo)
        : -seed.createdDaysAgo + Math.floor((span * (index + 1)) / (path.length + 1))
      const date = day(Math.min(offset, 0), 11 + (index % 5), 15 * (index % 4))
      const entry = historyFor(stage, client)
      if (entry) client.activities.push(makeActivity(entry[0], entry[1], date))
      let text = `Etap: ${STAGE_INFO[previous].title} → ${STAGE_INFO[stage].title}`
      if (stage === 'lost' && seed.lostReason) text += ` · powód: ${LOST_REASON_TITLE[seed.lostReason]}`
      client.activities.push(makeActivity('system', text, new Date(date.getTime() + 60_000)))
      if (!client.reachedStages.includes(stage)) client.reachedStages.push(stage)
      previous = stage
      if (isWon(stage) && !client.wonAt) client.wonAt = date
      if (stage === 'done' || stage === 'lost') client.closedAt = date
    })
    client.stage = seed.stage
    client.lostReason = seed.lostReason ?? null
    if (seed.wonDaysAgo !== undefined) client.wonAt = day(-seed.wonDaysAgo)

    for (const [label, share, dueOffset, paidAgo] of seed.payments ?? []) {
      const payment = makePayment(label, Math.round(seed.value * share), addDays(today, dueOffset), paidAgo === null ? null : day(-paidAgo, 12))
      client.payments.push(payment)
      if (payment.paidAt) client.activities.push(makeActivity('system', `Wpłata: ${format.currency(payment.amount)} (${label})`, payment.paidAt))
    }
    client.updatedAt = new Date(Math.max(...client.activities.map((a) => a.date.getTime())))
    clients.push(client)
  }

  addRecentActivity(clients, now, day)
  addEngagements(clients, today)

  QUEUE.forEach((q, index) => {
    const created = day(-(3 + index), 9)
    const client = makeClient({
      company: q.company, person: q.person, phone: q.phone, industry: q.industry, city: 'Rzeszów', address: q.address,
      website: q.website ?? '', source: 'googleMaps', value: 3500, packageName: 'Strona firmowa', notes: q.notes ?? '',
      salesPitch: q.pitch ?? '', createdAt: created, updatedAt: created, email: `kontakt@${(q.website ?? 'poczta.fm')}`,
    }, created)
    client.activities.push(makeActivity('system', 'Dodano z Map', created))
    if (q.kind !== 'new') {
      client.stage = 'contacted'
      client.reachedStages = ['new', 'contacted']
      client.activities.push(makeActivity('call', 'Wynik: Nie odebrał · próba 1', day(-2, 12, 20)))
      client.callAttempts = q.kind === 'followUp' && index % 2 === 0 ? 1 : 0
    }
    if (q.kind === 'callback') {
      client.callbackAt = day(0, q.hour ?? 10, q.minute ?? 0)
      client.nextDate = today
      client.nextAction = `Oddzwonić o ${format.time(client.callbackAt)}`
      client.activities.push(makeActivity('call', `Wynik: Oddzwonić · termin: dziś, ${format.time(client.callbackAt)}`, day(-1, 15, 20)))
    } else if (q.kind === 'followUp') {
      client.nextDate = addDays(today, -(q.daysAgo ?? 0))
      client.nextAction = 'Zadzwonić ponownie'
    }
    clients.push(client)
  })
  return clients
}

/** Contacts from the last 14 days so the activity chart and the daily goal look alive. */
function addRecentActivity(clients: Client[], now: Date, day: (offset: number, hour?: number, minute?: number) => Date) {
  const open = clients.filter((c) => isActive(c.stage))
  if (open.length === 0) return
  const perDay = [4, 7, 0, 5, 9, 3, 6, 8, 2, 0, 7, 10, 5, 6]
  const kinds: [ActivityType, string][] = [
    ['call', 'Rozmowa telefoniczna – omówienie potrzeb.'], ['email', 'Wysłano e-mail z przykładowymi realizacjami.'],
    ['call', 'Nie odebrał(a), oddzwonić.'], ['meeting', 'Krótkie spotkanie, przedstawienie portfolio.'],
    ['email', 'Odpowiedź na pytania o hosting i domenę.'],
  ]
  let seed = 7
  perDay.forEach((count, index) => {
    const offset = index - (perDay.length - 1)
    for (let slot = 0; slot < count; slot++) {
      seed = (seed * 31 + 17) % 997
      const date = day(offset, 8 + (slot % 9), (seed % 4) * 15)
      if (date > now) continue
      const [type, text] = kinds[Math.floor(seed / 7) % kinds.length]
      open[seed % open.length].activities.push(makeActivity(type, text, date))
    }
  })
}

/** Won deals go to Realizacje, finished ones with a website to Opieka. */
function addEngagements(clients: Client[], today: Date) {
  const phases: ProjectPhase[] = ['approval', 'design', 'deployment']
  const deadlines = [2, 9, -1]
  clients.filter((c) => c.stage === 'inProgress').forEach((client, i) => {
    client.engagement = 'realization'
    client.projectPhase = phases[i % phases.length]
    client.projectDeadline = addDays(today, deadlines[i % deadlines.length])
    const done = ['brief', 'design', 'approval', 'deployment', 'published'].indexOf(client.projectPhase)
    client.projectTasks = DEFAULT_TASKS.map((title, t) => ({ id: newId(), title, isDone: t <= done }))
  })
  const fees = [149, 99, 199, 129, 249]
  clients.filter((c) => c.stage === 'done').slice(0, 5).forEach((client, i) => {
    client.engagement = 'care'
    client.projectPhase = 'published'
    client.careMonthlyFee = fees[i % fees.length]
    client.careStartDate = startOfDay(client.closedAt ?? addDays(today, -60))
    client.publishedURL = client.website
    client.domainRenewal = addDays(today, [0, 12, 30, 75, 160][i])
    client.hostingRenewal = addDays(today, [40, 64, 9, 120, 210][i])
    client.lastCareUpdate = addDays(today, -(6 + 9 * i))
    client.careNotes = i === 0 ? 'Aktualizacja cennika i zdjęć w galerii. Kopia zapasowa co tydzień.' : ''
  })
}
