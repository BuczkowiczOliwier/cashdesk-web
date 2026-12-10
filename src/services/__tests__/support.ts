import type { Client, PipelineStage } from '../../domain/model'
import { at, addDays } from '../../lib/dates'
import { makeClient, type Now } from '../clients'

/** Sunday, 15 November 2026, 12:00 Warsaw time (tests run with TZ=Europe/Warsaw). */
export const NOW = new Date(2026, 10, 15, 12, 0)
export const fixedNow: Now = () => NOW
export const nowAt = (date: Date): Now => () => date
export const days = (offset: number, hour = 10) => at(hour, 0, addDays(NOW, offset))
export const date = (y: number, m: number, d: number, hour = 10) => new Date(y, m - 1, d, hour)

export function client(company = 'Piekarnia', stage: PipelineStage = 'new', value = 3000, nextDate: Date | null = null): Client {
  return makeClient({ company, stage, value, nextDate, source: 'googleMaps', createdAt: days(-30), updatedAt: days(-30) }, days(-30))
}
