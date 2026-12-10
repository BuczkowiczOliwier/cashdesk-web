import type { Client } from '../domain/model'
import { LOST_REASON_TITLE, SOURCE_TITLE, STAGE_INFO } from '../domain/model'
import { isoDay } from '../lib/dates'

/** Clients → CSV that opens correctly in Excel and Numbers (semicolon, UTF-8 with BOM, CRLF). */
export const CSV_HEADERS = ['Firma', 'Osoba', 'Telefon', 'E-mail', 'Strona', 'Miasto', 'Branża', 'Źródło', 'Etap',
  'Pakiet', 'Wartość (zł)', 'Następny krok', 'Termin', 'Dodano', 'Ostatnia zmiana', 'Powód przegranej', 'Notatki']

export function escapeCSV(field: string): string {
  return /[;"\n\r]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field
}

export function clientsCSV(clients: Client[]): string {
  const rows = [...clients].sort((a, b) => a.company.localeCompare(b.company, 'pl')).map((c) => [
    c.company, c.person, c.phone, c.email, c.website, c.city, c.industry, SOURCE_TITLE[c.source], STAGE_INFO[c.stage].title,
    c.packageName ?? '', String(c.value).replace('.', ','), c.nextAction, c.nextDate ? isoDay(c.nextDate) : '',
    isoDay(c.createdAt), isoDay(c.updatedAt), c.lostReason ? LOST_REASON_TITLE[c.lostReason] : '', c.notes,
  ])
  return '﻿' + [CSV_HEADERS, ...rows].map((r) => r.map(escapeCSV).join(';')).join('\r\n') + '\r\n'
}
