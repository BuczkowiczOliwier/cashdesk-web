import { daysBetween } from './dates'
import { plural } from './plural'

// Single source of Polish formatting (currency, dates, percentages).
const LOCALE = 'pl-PL'

const currencyFormat = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'PLN', maximumFractionDigits: 0, minimumFractionDigits: 0 })
const percentFormat = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 })
const numberFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 })

/** ICU uses non-breaking spaces; plain spaces keep text and tests simple. */
const plainSpaces = (text: string) => text.replace(/[  ]/g, ' ')

export const format = {
  /** „12 500 zł” – whole złoty, Polish grouping. */
  currency: (amount: number) => plainSpaces(currencyFormat.format(amount)),
  /** „12,5 tys. zł” – for tight spaces such as chart axes. */
  compactCurrency: (amount: number) =>
    Math.abs(amount) >= 1000 ? `${plainSpaces(numberFormat.format(amount / 1000))} tys. zł` : format.currency(amount),
  percent: (fraction: number) => plainSpaces(percentFormat.format(fraction)),
  signedPercent: (fraction: number) => {
    const value = format.percent(Math.abs(fraction))
    if (fraction > 0.0005) return `+${value}`
    if (fraction < -0.0005) return `−${value}`
    return value
  },
  /** „niedziela, 1 listopada”. */
  longDate: (date: Date) => date.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }),
  /** „12 lis 2026”. */
  mediumDate: (date: Date) => plainSpaces(date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })).replace(/\.$/, ''),
  /** „12 lis”. */
  shortDate: (date: Date) => plainSpaces(date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })),
  /** „14:05”. */
  time: (date: Date) => date.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }),
  /** „lis” for chart axes. */
  monthShort: (date: Date) => date.toLocaleDateString(LOCALE, { month: 'short' }).replace('.', ''),
  /** „listopad 2026”. */
  monthLong: (date: Date) => capitalize(date.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' })),
  /** „Dziś”, „Jutro”, „Wczoraj”, a weekday within the next week, otherwise „12 lis”. */
  relativeDay(date: Date, now: Date = new Date()): string {
    const diff = daysBetween(now, date)
    if (diff === 0) return 'Dziś'
    if (diff === 1) return 'Jutro'
    if (diff === -1) return 'Wczoraj'
    if (diff >= 2 && diff <= 6) return date.toLocaleDateString(LOCALE, { weekday: 'long' })
    return date.getFullYear() !== now.getFullYear() ? format.mediumDate(date) : format.shortDate(date)
  },
  /** „Dziś, 14:05”. */
  relativeDateTime: (date: Date, now: Date = new Date()) => `${format.relativeDay(date, now)}, ${format.time(date)}`,
  /** „2 dni temu”, „za 3 dni”. */
  daysDistance(date: Date, now: Date = new Date()): string {
    const diff = daysBetween(now, date)
    if (diff === 0) return 'dziś'
    const count = Math.abs(diff)
    return diff > 0 ? `za ${count} ${plural.days(count)}` : `${count} ${plural.days(count)} temu`
  },
}

export const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text)
export const trimmed = (text: string) => text.trim()
export const newId = () => crypto.randomUUID().toUpperCase()
