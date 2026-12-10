import type { Client, PipelineStage } from '../domain/model'
import { daysBetween, startOfDay } from '../lib/dates'

export type Bucket = 'overdue' | 'today' | 'thisWeek'
export const BUCKET_TITLE: Record<Bucket, string> = { overdue: 'Zaległe', today: 'Dziś', thisWeek: 'Ten tydzień' }

export interface TodoItem {
  clientID: string
  company: string
  action: string
  stage: PipelineStage
  date: Date
  bucket: Bucket
}

export interface TodoSections {
  overdue: TodoItem[]
  today: TodoItem[]
  thisWeek: TodoItem[]
}

/** „Ten tydzień” is a rolling 7-day window – a calendar week would be empty on Sundays. */
export const WEEK_WINDOW_DAYS = 7

/** Groups next steps into overdue / today / the next 7 days. */
export function todoSections(clients: Client[], now: Date = new Date()): TodoSections {
  const sections: TodoSections = { overdue: [], today: [], thisWeek: [] }
  for (const client of clients) {
    if (client.stage === 'lost' || !client.nextDate) continue
    const days = daysBetween(now, client.nextDate)
    const bucket: Bucket | null = days < 0 ? 'overdue' : days === 0 ? 'today' : days <= WEEK_WINDOW_DAYS ? 'thisWeek' : null
    if (!bucket) continue
    sections[bucket].push({
      clientID: client.id, company: client.company, action: client.nextAction.trim() || 'Następny krok',
      stage: client.stage, date: client.nextDate, bucket,
    })
  }
  const byDate = (a: TodoItem, b: TodoItem) => a.date.getTime() - b.date.getTime() || a.company.localeCompare(b.company, 'pl')
  sections.overdue.sort(byDate)
  sections.today.sort(byDate)
  sections.thisWeek.sort(byDate)
  return sections
}

/** Overdue + today – shown in the sidebar and in the greeting. */
export const dueCount = (sections: TodoSections) => sections.overdue.length + sections.today.length

/** Follow-ups due on a given day (overdue ones included for today). */
export function dueCountOn(day: Date, clients: Client[], now: Date = new Date()): number {
  const target = startOfDay(day)
  const isToday = daysBetween(target, now) === 0
  return clients.filter((c) => {
    if (c.stage === 'lost' || !c.nextDate) return false
    const start = startOfDay(c.nextDate)
    return isToday ? start <= target : start.getTime() === target.getTime()
  }).length
}
