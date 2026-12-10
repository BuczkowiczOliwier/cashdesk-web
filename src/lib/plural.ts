// Polish plural forms: 1 klient, 2–4 klientów… (one / few / many).

export function pluralForm(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(count)
  if (n === 1) return one
  const lastDigit = n % 10
  const lastTwo = n % 100
  if (lastDigit >= 2 && lastDigit <= 4 && !(lastTwo >= 12 && lastTwo <= 14)) return few
  return many
}

export const plural = {
  days: (count: number) => (count === 1 ? 'dzień' : 'dni'),
  clients: (count: number) => `${count} ${pluralForm(count, 'klient', 'klientów', 'klientów')}`,
  tasks: (count: number) => `${count} ${pluralForm(count, 'zadanie', 'zadania', 'zadań')}`,
  followUps: (count: number) => `${count} ${pluralForm(count, 'follow-up', 'follow-upy', 'follow-upów')}`,
  contacts: (count: number) => pluralForm(count, 'kontakt', 'kontakty', 'kontaktów'),
  calls: (count: number) => `${count} ${pluralForm(count, 'telefon', 'telefony', 'telefonów')}`,
}
