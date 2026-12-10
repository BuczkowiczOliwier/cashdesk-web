// Domain model of CashDesk. Mirrors the SwiftData models of the macOS app so that JSON backups
// can move between both versions (see services/backup.ts).

export type PipelineStage = 'new' | 'contacted' | 'offer' | 'negotiation' | 'inProgress' | 'done' | 'lost'
export type LeadSource = 'googleMaps' | 'referral' | 'facebook' | 'instagram' | 'coldEmail' | 'phone' | 'other'
export type LostReason = 'tooExpensive' | 'noNeed' | 'noResponse' | 'competitor' | 'hasWebsite' | 'badTiming' | 'other'
export type ActivityType = 'note' | 'call' | 'email' | 'meeting' | 'offer' | 'system'
export type TemplateKind = 'firstContact' | 'followUp' | 'offer' | 'paymentReminder' | 'review' | 'custom'
export type Engagement = 'prospect' | 'realization' | 'care'
export type ProjectPhase = 'brief' | 'design' | 'approval' | 'deployment' | 'published'
export type ProjectPaymentStatus = 'waiting' | 'deposit' | 'paidInFull'
export type CallOutcome = 'noAnswer' | 'callBack' | 'interested' | 'notInterested'

export interface Activity {
  id: string
  type: ActivityType
  text: string
  date: Date
}

export interface Payment {
  id: string
  label: string
  amount: number
  dueDate: Date
  isPaid: boolean
  paidAt: Date | null
}

export interface ProjectTask {
  id: string
  title: string
  isDone: boolean
}

export interface Client {
  id: string
  company: string
  person: string
  phone: string
  email: string
  website: string
  city: string
  industry: string
  source: LeadSource
  stage: PipelineStage
  value: number
  notes: string
  nextAction: string
  nextDate: Date | null
  createdAt: Date
  updatedAt: Date
  wonAt: Date | null
  closedAt: Date | null
  lostReason: LostReason | null
  lostReasonNote: string | null
  /** Every stage the client has ever reached – keeps the funnel true after a loss. */
  reachedStages: PipelineStage[]
  packageName: string | null
  activities: Activity[]
  payments: Payment[]
  // Calling mode, Maps import and engagement
  engagement: Engagement
  address: string
  mapsURL: string
  salesPitch: string
  callAttempts: number
  callbackAt: Date | null
  lastCallAt: Date | null
  projectPhase: ProjectPhase | null
  projectDeadline: Date | null
  projectTasks: ProjectTask[]
  careStartDate: Date | null
  careMonthlyFee: number
  publishedURL: string
  domainRenewal: Date | null
  hostingRenewal: Date | null
  lastCareUpdate: Date | null
  careNotes: string
}

export interface MessageTemplate {
  id: string
  name: string
  body: string
  sortOrder: number
  kind: TemplateKind
}

export interface Package {
  id: string
  name: string
  price: number
  sortOrder: number
}

export interface Settings {
  ownerName: string
  dailyGoal: number
  callScript: string
  callOfferTemplateID: string
  signature: string
  theme: 'system' | 'light' | 'dark'
}

export interface Database {
  clients: Client[]
  templates: MessageTemplate[]
  packages: Package[]
  settings: Settings
}

// MARK: Pipeline stages

export const STAGES: PipelineStage[] = ['new', 'contacted', 'offer', 'negotiation', 'inProgress', 'done', 'lost']
/** The happy path used by the conversion funnel (lost is not part of it). */
export const FUNNEL: PipelineStage[] = ['new', 'contacted', 'offer', 'negotiation', 'inProgress', 'done']

export const STAGE_INFO: Record<PipelineStage, { title: string; probability: number; color: string }> = {
  new: { title: 'Do kontaktu', probability: 0.1, color: 'var(--stage-new)' },
  contacted: { title: 'Skontaktowano', probability: 0.2, color: 'var(--stage-contacted)' },
  offer: { title: 'Oferta wysłana', probability: 0.4, color: 'var(--stage-offer)' },
  negotiation: { title: 'Negocjacje', probability: 0.65, color: 'var(--stage-negotiation)' },
  inProgress: { title: 'W realizacji', probability: 1, color: 'var(--stage-progress)' },
  done: { title: 'Oddany', probability: 1, color: 'var(--stage-done)' },
  lost: { title: 'Przegrany', probability: 0, color: 'var(--stage-lost)' },
}

export const stageOrder = (stage: PipelineStage) => STAGES.indexOf(stage)
/** Stages where the deal is still being won. */
export const isOpen = (stage: PipelineStage) => stage === 'new' || stage === 'contacted' || stage === 'offer' || stage === 'negotiation'
/** Stages that count as a won deal. */
export const isWon = (stage: PipelineStage) => stage === 'inProgress' || stage === 'done'
/** Everything except finished and lost clients. */
export const isActive = (stage: PipelineStage) => stage !== 'done' && stage !== 'lost'

// MARK: Other enums

export const SOURCES: LeadSource[] = ['googleMaps', 'referral', 'facebook', 'instagram', 'coldEmail', 'phone', 'other']
export const SOURCE_TITLE: Record<LeadSource, string> = {
  googleMaps: 'Google Maps', referral: 'Polecenie', facebook: 'Facebook', instagram: 'Instagram',
  coldEmail: 'Zimny e-mail', phone: 'Telefon', other: 'Inne',
}

export const LOST_REASONS: LostReason[] = ['tooExpensive', 'noNeed', 'noResponse', 'competitor', 'hasWebsite', 'badTiming', 'other']
export const LOST_REASON_TITLE: Record<LostReason, string> = {
  tooExpensive: 'Za drogo', noNeed: 'Brak potrzeby', noResponse: 'Brak odpowiedzi', competitor: 'Wybrał konkurencję',
  hasWebsite: 'Ma już stronę', badTiming: 'Zły moment', other: 'Inne',
}
/** Reasons offered after „Nie zainteresowany”, with the wording used on the phone. */
export const NOT_INTERESTED_REASONS: LostReason[] = ['tooExpensive', 'hasWebsite', 'noNeed', 'badTiming', 'other']
export const callReasonTitle = (reason: LostReason) =>
  reason === 'badTiming' ? 'Nie teraz' : reason === 'noNeed' ? 'Nie potrzebuje' : reason === 'other' ? 'Inny…' : LOST_REASON_TITLE[reason]

export const ACTIVITY_TITLE: Record<ActivityType, string> = {
  note: 'Notatka', call: 'Telefon', email: 'E-mail', meeting: 'Spotkanie', offer: 'Oferta', system: 'System',
}
export const USER_ACTIVITY_TYPES: ActivityType[] = ['call', 'email', 'meeting', 'offer', 'note']
/** A real touchpoint with the client – counts toward the daily goal and moves new leads forward. */
export const isContact = (type: ActivityType) => type === 'call' || type === 'email' || type === 'meeting' || type === 'offer'

/** Best guess of the activity type from a free-text next step („Zadzwonić…”, „Wysłać ofertę…”). */
export function inferActivityType(text: string): ActivityType {
  const lowered = text.toLowerCase()
  if (lowered.includes('ofert')) return 'offer'
  if (lowered.includes('zadzw') || lowered.includes('telefon') || lowered.includes('dzwoni')) return 'call'
  if (lowered.includes('spotka') || lowered.includes('wizyt')) return 'meeting'
  if (lowered.includes('mail') || lowered.includes('napisa') || lowered.includes('wiadomo')) return 'email'
  return 'note'
}

export const TEMPLATE_KIND_TITLE: Record<TemplateKind, string> = {
  firstContact: 'Pierwszy kontakt', followUp: 'Follow-up', offer: 'Oferta',
  paymentReminder: 'Przypomnienie o płatności', review: 'Opinia i polecenie', custom: 'Własny',
}
export const TEMPLATE_KINDS: TemplateKind[] = ['firstContact', 'followUp', 'offer', 'paymentReminder', 'review', 'custom']
export const followUpAction = (kind: TemplateKind) =>
  kind === 'offer' ? 'Zadzwonić w sprawie oferty' : kind === 'paymentReminder' ? 'Sprawdzić wpłatę' : kind === 'review' ? 'Sprawdzić, czy jest opinia' : 'Follow-up'
export const followUpDays = (kind: TemplateKind) => (kind === 'offer' ? 2 : 3)
export const templateActivityType = (kind: TemplateKind): ActivityType => (kind === 'offer' ? 'offer' : 'email')

export const ENGAGEMENT_TITLE: Record<Engagement, string> = { prospect: 'Potencjalny', realization: 'Realizacja', care: 'Opieka' }
export const ENGAGEMENT_BADGE: Record<Engagement, string> = { prospect: 'POTENCJALNY', realization: 'REALIZACJA', care: 'OPIEKA' }

export const PHASES: ProjectPhase[] = ['brief', 'design', 'approval', 'deployment', 'published']
export const PHASE_TITLE: Record<ProjectPhase, string> = {
  brief: 'Brief / materiały', design: 'Projekt', approval: 'Akceptacja klienta', deployment: 'Wdrożenie', published: 'Opublikowana',
}
export const phaseProgress = (phase: ProjectPhase) => (PHASES.indexOf(phase) + 1) / PHASES.length
export const nextPhase = (phase: ProjectPhase): ProjectPhase | null => PHASES[PHASES.indexOf(phase) + 1] ?? null

export const PAYMENT_STATUS_TITLE: Record<ProjectPaymentStatus, string> = {
  waiting: 'Czeka', deposit: 'Zaliczka', paidInFull: 'Zapłacone w całości',
}

export const CALL_OUTCOMES: CallOutcome[] = ['noAnswer', 'callBack', 'interested', 'notInterested']
export const CALL_OUTCOME_INFO: Record<CallOutcome, { title: string; key: string; hint: string }> = {
  noAnswer: { title: 'Nie odebrał', key: '1', hint: 'Kolejna próba w dzień roboczy' },
  callBack: { title: 'Oddzwonić', key: '2', hint: 'Wybierz godzinę – przypomnę' },
  interested: { title: 'Zainteresowany', key: '3', hint: 'Otwiera ofertę w programie pocztowym' },
  notInterested: { title: 'Nie zainteresowany', key: '4', hint: 'Podaj powód – trafi do statystyk' },
}

// MARK: Derived values

export const weightedValue = (client: Client) => client.value * STAGE_INFO[client.stage].probability
export const paidAmount = (client: Client) => client.payments.filter((p) => p.isPaid).reduce((sum, p) => sum + p.amount, 0)
export const paymentsTotal = (client: Client) => client.payments.reduce((sum, p) => sum + p.amount, 0)
export const unpaidAmount = (client: Client) => paymentsTotal(client) - paidAmount(client)
export const sortedActivities = (client: Client) => [...client.activities].sort((a, b) => b.date.getTime() - a.date.getTime())
export const sortedPayments = (client: Client) => [...client.payments].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
export const subtitle = (client: Client) => [client.person.trim(), client.city].filter(Boolean).join(' · ')
export const searchableText = (client: Client) =>
  [client.company, client.person, client.city, client.industry, client.phone, client.email, client.notes, client.website, client.address].join(' ')
