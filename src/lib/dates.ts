// Calendar arithmetic in local time (the browser's time zone), DST-safe.

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

export const addDays = (date: Date, days: number) => {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

export const addMonths = (date: Date, months: number) =>
  new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), 28), date.getHours(), date.getMinutes())

export const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1)

/** `date` moved to the given hour/minute of the same day. */
export const at = (hour: number, minute: number, date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0)

/** Whole calendar days between two dates (positive when `to` is later). */
export function daysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((b - a) / 86_400_000)
}

export const isSameDay = (a: Date, b: Date) => daysBetween(a, b) === 0
export const isSameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
export const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6

/** „2026-11-15” in local time. */
export const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Parses „2026-11-15” (from a date input) as local midnight. */
export function parseIsoDay(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null
}

/** „2026-11-15T10:30” for `<input type="datetime-local">`. */
export const isoDateTimeLocal = (date: Date) =>
  `${isoDay(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`

export function parseDateTimeLocal(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  return match ? new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5]) : null
}
