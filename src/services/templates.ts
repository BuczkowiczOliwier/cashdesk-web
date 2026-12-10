import type { Client, MessageTemplate } from '../domain/model'
import { followUpAction, followUpDays, isOpen, stageOrder, templateActivityType } from '../domain/model'
import { addDays, startOfDay } from '../lib/dates'
import { format } from '../lib/format'
import { addActivity, changeStage, setNextStep, systemNow, type Now, type StageChangeOutcome } from './clients'

export const TEMPLATE_VARIABLES = [
  { token: '{osoba}', title: 'Osoba' }, { token: '{firma}', title: 'Firma' }, { token: '{strona}', title: 'Strona' },
  { token: '{miasto}', title: 'Miasto' }, { token: '{pakiet}', title: 'Pakiet' }, { token: '{cena}', title: 'Cena' },
  { token: '{moje_imie}', title: 'Moje imię' },
]

export interface TemplateContext {
  person: string
  company: string
  website: string
  city: string
  packageName: string
  price: string
  myName: string
}

export const contextFor = (client: Client, myName: string): TemplateContext => ({
  person: client.person.trim(), company: client.company.trim(), website: client.website.trim(), city: client.city.trim(),
  packageName: client.packageName ?? '', price: client.value > 0 ? format.currency(client.value) : '', myName: myName.trim(),
})

/** Alternative spellings: `{nazwa_firmy}` = `{firma}`, `{imie}` = `{osoba}`. */
const ALIASES: Record<string, string> = { '{nazwa_firmy}': '{firma}', '{imie}': '{osoba}', '{imię}': '{osoba}' }

export const SUBJECT_TEMPLATE = 'Strona internetowa dla {firma}'

export function renderTemplate(template: string, ctx: TemplateContext): string {
  let result = template
  for (const [alias, token] of Object.entries(ALIASES)) result = result.split(alias).join(token)
  // „Dzień dobry {osoba},” → „Dzień dobry,” when the person is unknown.
  if (!ctx.person) result = result.replace(/[ \t]+\{osoba\}/g, '')
  const values: Record<string, string> = {
    '{osoba}': ctx.person, '{firma}': ctx.company, '{strona}': ctx.website, '{miasto}': ctx.city,
    '{pakiet}': ctx.packageName, '{cena}': ctx.price, '{moje_imie}': ctx.myName,
  }
  for (const [token, value] of Object.entries(values)) result = result.split(token).join(value)
  // „obecnej strony ({strona})” with no website → „obecnej strony”.
  return result.split(' ()').join('')
}

export interface ComposedMessage {
  recipient: string
  subject: string
  body: string
}

export function compose(template: MessageTemplate, client: Client, myName: string, signature = ''): ComposedMessage {
  const ctx = contextFor(client, myName)
  let body = renderTemplate(template.body, ctx).trim()
  if (signature.trim()) body += `\n\n${signature.trim()}`
  return { recipient: client.email.trim(), subject: renderTemplate(SUBJECT_TEMPLATE, ctx), body }
}

/** `mailto:` link understood by every mail client. */
export const mailtoURL = (m: ComposedMessage) =>
  `mailto:${encodeURIComponent(m.recipient).replace(/%40/g, '@')}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`

/**
 * After sending: history entry, stage moves forward, follow-up scheduled
 * (+3 days; offers: „Zadzwonić w sprawie oferty” in 2 days and stage „Oferta wysłana”).
 */
export function recordSent(template: MessageTemplate, client: Client, now: Now = systemNow): StageChangeOutcome {
  let outcome = addActivity(client, templateActivityType(template.kind), `Wysłano wiadomość: ${template.name}`, null, now).outcome
  if (template.kind === 'offer' && isOpen(client.stage) && stageOrder(client.stage) < stageOrder('offer')) {
    outcome = changeStage(client, 'offer', null, now)
  }
  setNextStep(client, followUpAction(template.kind), addDays(startOfDay(now()), followUpDays(template.kind)), now)
  return outcome
}

/** Picks the template that fits the client's stage. */
export function suggestedTemplate(templates: MessageTemplate[], client: Client): MessageTemplate | undefined {
  const kind = client.stage === 'new' ? 'firstContact'
    : client.stage === 'contacted' || client.stage === 'lost' ? 'followUp'
    : client.stage === 'offer' || client.stage === 'negotiation' ? 'offer'
    : client.stage === 'done' ? 'review' : 'paymentReminder'
  return templates.find((t) => t.kind === kind) ?? templates[0]
}
