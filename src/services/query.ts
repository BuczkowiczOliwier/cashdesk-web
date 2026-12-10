import type { Client, PipelineStage } from '../domain/model'
import { STAGES, STAGE_INFO, isActive, searchableText } from '../domain/model'
import { normalizeText } from './mapsParser'

export type ClientFilter = { kind: 'active' } | { kind: 'all' } | { kind: 'stage'; stage: PipelineStage }

export const ALL_FILTERS: ClientFilter[] = [{ kind: 'active' }, { kind: 'all' }, ...STAGES.map((stage) => ({ kind: 'stage' as const, stage }))]

export const filterTitle = (f: ClientFilter) => (f.kind === 'active' ? 'Aktywni' : f.kind === 'all' ? 'Wszyscy' : STAGE_INFO[f.stage].title)
export const filterID = (f: ClientFilter) => (f.kind === 'stage' ? f.stage : f.kind)

export function includes(filter: ClientFilter, client: Client): boolean {
  if (filter.kind === 'active') return isActive(client.stage)
  if (filter.kind === 'all') return true
  return client.stage === filter.stage
}

export const searchTokens = (search: string) => normalizeText(search).split(/\s+/).filter(Boolean)

/** Every word must appear somewhere (case- and diacritic-insensitive, so „lodz” finds „Łódź”). */
export function matches(client: Client, search: string): boolean {
  const tokens = searchTokens(search)
  if (tokens.length === 0) return true
  const haystack = normalizeText(searchableText(client))
  const digits = client.phone.replace(/\D/g, '')
  return tokens.every((t) => haystack.includes(t) || (/^\d+$/.test(t) && digits.includes(t)))
}

export const applyQuery = (clients: Client[], filter: ClientFilter, search: string) =>
  clients.filter((c) => includes(filter, c) && matches(c, search))

export const countFor = (clients: Client[], filter: ClientFilter) => clients.filter((c) => includes(filter, c)).length
