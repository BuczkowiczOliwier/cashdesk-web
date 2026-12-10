import type { Client, Database, Engagement, LeadSource, LostReason, MessageTemplate, Package, PipelineStage, ProjectPhase, TemplateKind } from '../domain/model'
import { LOST_REASONS, SOURCES, STAGES, TEMPLATE_KINDS, PHASES } from '../domain/model'
import { makeClient } from './clients'

/**
 * JSON backup – the same format as the macOS app (`BackupFile` version 1), so data moves both ways.
 * Attachments are not supported on the web: they are skipped on import and never exported.
 */
export const BACKUP_VERSION = 1

export class BackupError extends Error {}

const iso = (date: Date | null) => (date ? date.toISOString().replace(/\.\d{3}Z$/, 'Z') : undefined)
const date = (value: unknown): Date | null => {
  if (typeof value !== 'string') return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

export function exportBackup(db: Database, now: Date = new Date()): string {
  const file = {
    version: BACKUP_VERSION,
    exportedAt: iso(now),
    clients: [...db.clients].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map((c) => ({
      id: c.id, company: c.company, person: c.person, phone: c.phone, email: c.email, website: c.website, city: c.city,
      industry: c.industry, source: c.source, stage: c.stage, value: c.value, notes: c.notes, nextAction: c.nextAction,
      nextDate: iso(c.nextDate), createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt), wonAt: iso(c.wonAt),
      closedAt: iso(c.closedAt), lostReason: c.lostReason ?? undefined, reachedStages: c.reachedStages,
      packageName: c.packageName ?? undefined,
      activities: [...c.activities].sort((a, b) => a.date.getTime() - b.date.getTime()).map((a) => ({ id: a.id, type: a.type, text: a.text, date: iso(a.date) })),
      payments: [...c.payments].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime()).map((p) => ({
        id: p.id, label: p.label, amount: p.amount, dueDate: iso(p.dueDate), isPaid: p.isPaid, paidAt: iso(p.paidAt),
      })),
      engagement: c.engagement === 'prospect' ? undefined : c.engagement,
      address: c.address || undefined, mapsURL: c.mapsURL || undefined, salesPitch: c.salesPitch || undefined,
      callAttempts: c.callAttempts || undefined, callbackAt: iso(c.callbackAt), lastCallAt: iso(c.lastCallAt),
      lostReasonNote: c.lostReasonNote ?? undefined, projectPhase: c.projectPhase ?? undefined,
      projectDeadline: iso(c.projectDeadline), projectTasks: c.projectTasks.length ? c.projectTasks : undefined,
      careStartDate: iso(c.careStartDate), careMonthlyFee: c.careMonthlyFee || undefined,
      publishedURL: c.publishedURL || undefined, domainRenewal: iso(c.domainRenewal), hostingRenewal: iso(c.hostingRenewal),
      lastCareUpdate: iso(c.lastCareUpdate), careNotes: c.careNotes || undefined,
    })),
    templates: [...db.templates].sort((a, b) => a.sortOrder - b.sortOrder),
    packages: [...db.packages].sort((a, b) => a.sortOrder - b.sortOrder),
  }
  return JSON.stringify(file, null, 2)
}

export interface ImportSummary {
  clients: number
  activities: number
  payments: number
  templates: number
  packages: number
  skippedAttachments: number
}

/** Parses a backup (from the web or the macOS app). Throws `BackupError` with a Polish message. */
export function parseBackup(json: string): { clients: Client[]; templates: MessageTemplate[]; packages: Package[]; summary: ImportSummary } {
  let file: Record<string, unknown>
  try { file = JSON.parse(json) } catch { throw new BackupError('Plik nie jest kopią zapasową CashDesk albo jest uszkodzony.') }
  if (!file || typeof file !== 'object' || !Array.isArray(file.clients)) throw new BackupError('Plik nie jest kopią zapasową CashDesk albo jest uszkodzony.')
  const version = Number(file.version ?? 0)
  if (version > BACKUP_VERSION) throw new BackupError(`Ta kopia pochodzi z nowszej wersji aplikacji (format ${version}).`)

  const summary: ImportSummary = { clients: 0, activities: 0, payments: 0, templates: 0, packages: 0, skippedAttachments: 0 }
  const clients = (file.clients as Record<string, any>[]).map((r) => {
    const createdAt = date(r.createdAt) ?? new Date()
    const client = makeClient({
      id: String(r.id), company: String(r.company ?? ''), person: r.person ?? '', phone: r.phone ?? '', email: r.email ?? '',
      website: r.website ?? '', city: r.city ?? '', industry: r.industry ?? '',
      source: pick<LeadSource>(r.source, SOURCES, 'other'), stage: pick<PipelineStage>(r.stage, STAGES, 'new'),
      value: Number(r.value ?? 0), notes: r.notes ?? '', nextAction: r.nextAction ?? '', nextDate: date(r.nextDate),
      createdAt, updatedAt: date(r.updatedAt) ?? createdAt, wonAt: date(r.wonAt), closedAt: date(r.closedAt),
      lostReason: r.lostReason ? pick<LostReason>(r.lostReason, LOST_REASONS, 'other') : null,
      lostReasonNote: r.lostReasonNote ?? null, packageName: r.packageName ?? null,
      reachedStages: Array.isArray(r.reachedStages) && r.reachedStages.length
        ? r.reachedStages.filter((s: unknown) => STAGES.includes(s as PipelineStage)) : [pick<PipelineStage>(r.stage, STAGES, 'new')],
      activities: (r.activities ?? []).map((a: Record<string, any>) => ({
        id: String(a.id), type: ['note', 'call', 'email', 'meeting', 'offer', 'system'].includes(a.type) ? a.type : 'note',
        text: a.text ?? '', date: date(a.date) ?? createdAt,
      })),
      payments: (r.payments ?? []).map((p: Record<string, any>) => ({
        id: String(p.id), label: p.label ?? 'Płatność', amount: Number(p.amount ?? 0), dueDate: date(p.dueDate) ?? createdAt,
        isPaid: !!p.isPaid, paidAt: date(p.paidAt),
      })),
      engagement: pick<Engagement>(r.engagement, ['prospect', 'realization', 'care'], 'prospect'),
      address: r.address ?? '', mapsURL: r.mapsURL ?? '', salesPitch: r.salesPitch ?? '', callAttempts: Number(r.callAttempts ?? 0),
      callbackAt: date(r.callbackAt), lastCallAt: date(r.lastCallAt),
      projectPhase: r.projectPhase ? pick<ProjectPhase>(r.projectPhase, PHASES, 'brief') : null,
      projectDeadline: date(r.projectDeadline),
      projectTasks: (r.projectTasks ?? []).map((t: Record<string, any>) => ({ id: String(t.id), title: String(t.title ?? ''), isDone: !!t.isDone })),
      careStartDate: date(r.careStartDate), careMonthlyFee: Number(r.careMonthlyFee ?? 0), publishedURL: r.publishedURL ?? '',
      domainRenewal: date(r.domainRenewal), hostingRenewal: date(r.hostingRenewal), lastCareUpdate: date(r.lastCareUpdate),
      careNotes: r.careNotes ?? '',
    }, createdAt)
    summary.clients += 1
    summary.activities += client.activities.length
    summary.payments += client.payments.length
    summary.skippedAttachments += Array.isArray(r.attachments) ? r.attachments.length : 0
    return client
  })
  const templates = ((file.templates as Record<string, any>[]) ?? []).map((t, i) => ({
    id: String(t.id), name: String(t.name ?? ''), body: String(t.body ?? ''), sortOrder: Number(t.sortOrder ?? i),
    kind: pick<TemplateKind>(t.kind, TEMPLATE_KINDS, 'custom'),
  }))
  const packages = ((file.packages as Record<string, any>[]) ?? []).map((p, i) => ({
    id: String(p.id), name: String(p.name ?? ''), price: Number(p.price ?? 0), sortOrder: Number(p.sortOrder ?? i),
  }))
  summary.templates = templates.length
  summary.packages = packages.length
  return { clients, templates, packages, summary }
}
