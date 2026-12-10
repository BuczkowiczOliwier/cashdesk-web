import type { Activity, Client, LeadSource, Payment, PipelineStage } from '../domain/model'
import { FUNNEL, LOST_REASONS, LOST_REASON_TITLE, isActive, isContact, isOpen, isWon, weightedValue } from '../domain/model'
import { addDays, addMonths, daysBetween, isSameDay, isSameMonth, startOfDay, startOfMonth } from '../lib/dates'

export interface DashboardMetrics {
  earnedThisMonth: number
  earnedLastMonth: number
  /** null when last month had no revenue. */
  monthOverMonthChange: number | null
  /** Σ value × stage probability for open stages – „Możesz zarobić”. */
  weightedForecast: number
  pipelineValue: number
  activeClients: number
  unpaidTotal: number
  overduePaymentsTotal: number
  overduePaymentsCount: number
  conversionRate: number | null
}

export function dashboardMetrics(clients: Client[], now: Date = new Date()): DashboardMetrics {
  const m: DashboardMetrics = {
    earnedThisMonth: 0, earnedLastMonth: 0, monthOverMonthChange: null, weightedForecast: 0, pipelineValue: 0,
    activeClients: 0, unpaidTotal: 0, overduePaymentsTotal: 0, overduePaymentsCount: 0, conversionRate: null,
  }
  const lastMonth = addMonths(now, -1)
  const today = startOfDay(now)
  for (const client of clients) {
    if (isOpen(client.stage)) {
      m.weightedForecast += weightedValue(client)
      m.pipelineValue += client.value
    }
    if (isActive(client.stage)) m.activeClients += 1
    for (const payment of client.payments) {
      if (payment.isPaid && payment.paidAt) {
        if (isSameMonth(payment.paidAt, now)) m.earnedThisMonth += payment.amount
        else if (isSameMonth(payment.paidAt, lastMonth)) m.earnedLastMonth += payment.amount
      } else if (!payment.isPaid) {
        m.unpaidTotal += payment.amount
        if (startOfDay(payment.dueDate) < today) {
          m.overduePaymentsTotal += payment.amount
          m.overduePaymentsCount += 1
        }
      }
    }
  }
  if (m.earnedLastMonth > 0) m.monthOverMonthChange = (m.earnedThisMonth - m.earnedLastMonth) / m.earnedLastMonth
  m.conversionRate = conversionRate(clients)
  return m
}

/** won / (won + lost). */
export function conversionRate(clients: Client[]): number | null {
  const won = clients.filter((c) => isWon(c.stage)).length
  const lost = clients.filter((c) => c.stage === 'lost').length
  return won + lost > 0 ? won / (won + lost) : null
}

export interface MonthlyRevenue { month: Date; amount: number }

/** Paid revenue per month, oldest first, ending with the current month. */
export function monthlyRevenue(clients: Client[], months: number, now: Date = new Date()): MonthlyRevenue[] {
  if (months <= 0) return []
  const current = startOfMonth(now)
  const starts = Array.from({ length: months }, (_, i) => addMonths(current, -(months - 1 - i))).map(startOfMonth)
  const totals = new Map<number, number>()
  for (const client of clients) for (const p of client.payments) {
    if (!p.isPaid || !p.paidAt || p.paidAt < starts[0]) continue
    const key = startOfMonth(p.paidAt).getTime()
    totals.set(key, (totals.get(key) ?? 0) + p.amount)
  }
  return starts.map((month) => ({ month, amount: totals.get(month.getTime()) ?? 0 }))
}

/** Today's real touchpoints (call, e-mail, meeting, offer) – the daily goal counter. */
export const contactsToday = (clients: Client[], now: Date = new Date()) =>
  clients.reduce((n, c) => n + c.activities.filter((a) => isContact(a.type) && isSameDay(a.date, now)).length, 0)

export function overduePayments(clients: Client[], now: Date = new Date()): { client: Client; payment: Payment }[] {
  const today = startOfDay(now)
  return clients.flatMap((client) => client.payments.filter((p) => !p.isPaid && startOfDay(p.dueDate) < today).map((payment) => ({ client, payment })))
    .sort((a, b) => a.payment.dueDate.getTime() - b.payment.dueDate.getTime())
}

export function recentActivities(clients: Client[], limit = 5): { client: Client; activity: Activity }[] {
  return clients.flatMap((client) => client.activities.map((activity) => ({ client, activity })))
    .sort((a, b) => b.activity.date.getTime() - a.activity.date.getTime()).slice(0, limit)
}

// MARK: Statistics

export interface StatisticsSummary {
  earnedThisYear: number
  earnedTotal: number
  conversionRate: number | null
  wonCount: number
  lostCount: number
  averageDealValue: number | null
  averageDaysToWin: number | null
  clientCount: number
  newThisMonth: number
}

export function statisticsSummary(clients: Client[], now: Date = new Date()): StatisticsSummary {
  const won = clients.filter((c) => isWon(c.stage))
  const wonWithValue = won.filter((c) => c.value > 0)
  const durations = won.filter((c) => c.wonAt).map((c) => Math.max(0, daysBetween(c.createdAt, c.wonAt!)))
  const s: StatisticsSummary = {
    earnedThisYear: 0, earnedTotal: 0, conversionRate: conversionRate(clients), wonCount: won.length,
    lostCount: clients.filter((c) => c.stage === 'lost').length,
    averageDealValue: wonWithValue.length ? wonWithValue.reduce((sum, c) => sum + c.value, 0) / wonWithValue.length : null,
    averageDaysToWin: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    clientCount: clients.length, newThisMonth: clients.filter((c) => isSameMonth(c.createdAt, now)).length,
  }
  for (const c of clients) for (const p of c.payments) {
    if (!p.isPaid) continue
    s.earnedTotal += p.amount
    if (p.paidAt && p.paidAt.getFullYear() === now.getFullYear()) s.earnedThisYear += p.amount
  }
  return s
}

/** How many clients reached each stage of the happy path. */
export function funnel(clients: Client[]): { stage: PipelineStage; count: number; rate: number }[] {
  const total = Math.max(clients.length, 1)
  return FUNNEL.map((stage) => {
    const count = clients.filter((c) => c.reachedStages.includes(stage)).length
    return { stage, count, rate: count / total }
  })
}

/** Lead sources ranked by the value of won deals. */
export function sources(clients: Client[]): { source: LeadSource; wonValue: number; wonCount: number; totalCount: number }[] {
  const groups = new Map<LeadSource, Client[]>()
  for (const c of clients) groups.set(c.source, [...(groups.get(c.source) ?? []), c])
  return [...groups.entries()].map(([source, group]) => {
    const won = group.filter((c) => isWon(c.stage))
    return { source, wonValue: won.reduce((sum, c) => sum + c.value, 0), wonCount: won.length, totalCount: group.length }
  }).sort((a, b) => b.wonValue - a.wonValue || b.totalCount - a.totalCount)
}

/** Contact activities per day for the last `days` days (oldest first, today included). */
export function dailyActivity(clients: Client[], days = 14, now: Date = new Date()): { day: Date; count: number }[] {
  const start = addDays(startOfDay(now), -(days - 1))
  const counts = new Map<number, number>()
  for (const c of clients) for (const a of c.activities) {
    if (!isContact(a.type) || a.date < start) continue
    const key = startOfDay(a.date).getTime()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(start, i)
    return { day, count: counts.get(day.getTime()) ?? 0 }
  })
}

export function lostReasons(clients: Client[]): { label: string; count: number }[] {
  const lost = clients.filter((c) => c.stage === 'lost')
  return LOST_REASONS.map((r) => ({ label: LOST_REASON_TITLE[r], count: lost.filter((c) => (c.lostReason ?? 'other') === r).length }))
    .filter((i) => i.count > 0).sort((a, b) => b.count - a.count)
}

export function packagesSold(clients: Client[]): { label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const c of clients.filter((c) => isWon(c.stage))) {
    const name = c.packageName ?? 'Bez pakietu'
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pl'))
}

/** Time-of-day greeting for the dashboard. */
export function greeting(hour: number, name: string): string {
  const base = hour >= 5 && hour < 12 ? 'Dzień dobry' : hour >= 12 && hour < 18 ? 'Miłego popołudnia' : hour >= 18 && hour < 23 ? 'Dobry wieczór' : 'Pracujesz do późna'
  const firstName = name.trim().split(/\s+/)[0] ?? ''
  return firstName ? `${base}, ${firstName}` : base
}
