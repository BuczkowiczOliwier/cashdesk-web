import type { Client, PipelineStage } from '../domain/model'
import { STAGES, isOpen, paidAmount, paymentsTotal } from '../domain/model'
import { format } from '../lib/format'

export interface PipelineColumn {
  stage: PipelineStage
  clients: Client[]
  totalValue: number
}

export function pipelineColumns(clients: Client[]): PipelineColumn[] {
  return STAGES.map((stage) => {
    const inStage = sortForStage(clients.filter((c) => c.stage === stage), stage)
    return { stage, clients: inStage, totalValue: inStage.reduce((sum, c) => sum + c.value, 0) }
  })
}

/** Open stages: by next step date (no date last); won: most recently changed; lost: most recently closed. */
export function sortForStage(clients: Client[], stage: PipelineStage): Client[] {
  const copy = [...clients]
  if (isOpen(stage)) {
    return copy.sort((a, b) => {
      if (a.nextDate && b.nextDate) return a.nextDate.getTime() - b.nextDate.getTime() || a.company.localeCompare(b.company, 'pl')
      if (a.nextDate) return -1
      if (b.nextDate) return 1
      return b.updatedAt.getTime() - a.updatedAt.getTime()
    })
  }
  if (stage === 'lost') return copy.sort((a, b) => (b.closedAt ?? b.updatedAt).getTime() - (a.closedAt ?? a.updatedAt).getTime())
  return copy.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
}

export type PaymentProgress = { kind: 'noPlan' } | { kind: 'unpaid' } | { kind: 'partial'; fraction: number } | { kind: 'paid' }

export function paymentProgress(client: Client): PaymentProgress {
  const total = paymentsTotal(client)
  if (total <= 0) return { kind: 'noPlan' }
  const paid = paidAmount(client)
  if (paid <= 0) return { kind: 'unpaid' }
  if (paid >= total) return { kind: 'paid' }
  return { kind: 'partial', fraction: paid / total }
}

export function paymentProgressTitle(progress: PaymentProgress): string {
  switch (progress.kind) {
    case 'noPlan': return 'Brak planu płatności'
    case 'unpaid': return 'Czeka na wpłatę'
    case 'partial': return `Wpłacono ${format.percent(progress.fraction)}`
    case 'paid': return 'Opłacone'
  }
}
