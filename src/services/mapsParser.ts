import type { Client } from '../domain/model'

/** Company data recognised in text copied from Google Maps or Apple Maps. */
export interface MapsCard {
  name: string
  address: string
  city: string
  /** Normalised: „+48 600 123 456” (mobile) or „+48 17 123 45 67” (landline). */
  phone: string
  website: string
  mapsURL: string
  industry: string
}

export const emptyCard = (): MapsCard => ({ name: '', address: '', city: '', phone: '', website: '', mapsURL: '', industry: '' })
export const isEmptyCard = (card: MapsCard) => !card.name && !card.address && !card.phone && !card.website && !card.mapsURL
/** Only a map link (e.g. a short Google link) – the rest must be looked up online or typed in. */
export const needsLookup = (card: MapsCard) => !!card.mapsURL && !card.name

const LINK_RE = /(?<![\w@.-])(?:https?:\/\/[^\s<>"]+|(?:www\.)?(?:[a-z0-9-]+\.)+(?:pl|com|eu|net|org|info|biz|io|app|site|online|store|shop|me|co|de|uk)(?:\/[^\s<>"]*)?)/gi
const PHONE_RE = /(?<![\d+])(?:(?:\+|00)\s?48[\s.-]?)?\(?\d{2,3}\)?(?:[\s.-]?\d){6,7}(?!\d)/g
const POSTAL_RE = /(?<!\d)\d{2}-\d{3}(?!\d)/
const MOBILE_PREFIXES = new Set(['45', '50', '51', '53', '57', '60', '66', '69', '72', '73', '78', '79', '88'])
const STREET_PREFIXES = ['ul.', 'ul ', 'al.', 'al ', 'aleja ', 'aleje ', 'pl.', 'plac ', 'os.', 'osiedle ', 'rynek ']

const NOISE_WORDS = new Set([
  'trasa', 'wskazówki', 'wskazowki', 'zapisz', 'w pobliżu', 'w poblizu', 'wyślij na telefon', 'udostępnij', 'udostepnij',
  'przegląd', 'przeglad', 'opinie', 'informacje', 'menu', 'zadzwoń', 'zadzwon', 'strona internetowa', 'witryna', 'rezerwuj',
  'zamów online', 'zamow online', 'sugeruj zmianę', 'zgłoś problem', 'polska', 'poland', 'directions', 'save', 'nearby',
  'share', 'overview', 'reviews', 'about', 'call', 'website', 'godziny', 'godziny otwarcia', 'otwórz w mapach', 'zdjęcia',
  'zdjecia', 'więcej', 'wiecej', 'plus code',
])
const HOURS_PREFIXES = ['otwarte', 'zamknięte', 'zamkniete', 'zamknięcie', 'otwarcie', 'czynne', 'nieczynne', 'całodobowo',
  'open', 'closed', 'opens', 'closes', 'tymczasowo', 'wkrótce', 'pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'niedz']

/**
 * Turns a copied map card (or just a map link) into a `MapsCard`. Pure and deterministic.
 * Phone: Polish formats → normalised. Links: the first non-map link is the website, a map link is
 * kept separately. Address: a line with a postal code (joined with the street line above) or a line
 * starting with ul./al./pl./os. Name: the first sensible line that is not a phone, address, link,
 * rating, opening hours or category.
 */
export function parseMapsCard(text: string): MapsCard {
  const card = emptyCard()
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[‎‏]/g, '').trim()).filter(Boolean)

  const websites: URL[] = []
  for (const url of findLinks(text)) {
    if (isMapsLink(url)) { if (!card.mapsURL) card.mapsURL = url.href }
    else if (!isIgnoredLink(url)) websites.push(url)
  }
  if (websites[0]) card.website = displayWebsite(websites[0])

  if (card.mapsURL) {
    const data = parseMapsURL(new URL(card.mapsURL))
    Object.assign(card, { name: data.name, address: data.address, city: data.city })
  }

  const used = new Set<number>()
  lines.forEach((line, i) => { if (isLinkLine(line)) used.add(i) })

  lines.forEach((line, i) => {
    if (used.has(i)) return
    const phone = firstPhone(line)
    if (phone) {
      if (!card.phone) card.phone = phone
      if ((line.match(/\p{L}/gu) ?? []).length <= 10) used.add(i)
    }
  })

  const found = findAddress(lines, used)
  if (found) {
    // The visible lines win over the link parameters (that is what the user sees on the card).
    card.address = found.address
    if (found.city) card.city = found.city
    found.lines.forEach((i) => used.add(i))
  }

  for (let i = 0; i < lines.length; i++) {
    if (used.has(i)) continue
    const category = categoryOf(lines[i])
    if (category) { card.industry = category; break }
  }

  if (!card.name) {
    const index = lines.findIndex((line, i) => !used.has(i) && isNameCandidate(line))
    if (index >= 0) card.name = lines[index].replace(/^(Nazwa|Firma):/, '').trim()
  }
  return isEmptyCard(card) ? emptyCard() : card
}

// MARK: Links

/** google.com/maps…, maps.google.*, maps.app.goo.gl, goo.gl/maps, maps.apple.com. */
export function isMapsLink(url: URL): boolean {
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const path = url.pathname.toLowerCase()
  if (host === 'maps.app.goo.gl' || host === 'maps.apple.com' || host.startsWith('maps.google.')) return true
  if (host === 'goo.gl' && path.startsWith('/maps')) return true
  if (host === 'g.page') return true
  return host.startsWith('google.') && path.startsWith('/maps')
}

const isIgnoredLink = (url: URL) => {
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  return host.startsWith('google.') && !url.pathname.toLowerCase().startsWith('/maps')
}

export function findLinks(text: string): URL[] {
  const result: URL[] = []
  const seen = new Set<string>()
  for (const match of text.matchAll(LINK_RE)) {
    let raw = match[0]
    while (raw && '.,;:)]}>!?"\''.includes(raw[raw.length - 1])) raw = raw.slice(0, -1)
    // An e-mail address is not a website („@” before the path; Google links have „/@50.0,22.0”).
    const hostPart = raw.toLowerCase().replace(/^https?:\/\//, '')
    if (hostPart.split('/')[0].includes('@')) continue
    let url: URL
    try { url = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`) } catch { continue }
    const tld = url.hostname.split('.').pop() ?? ''
    // „4.7” or „ul.Długa” are not domains: the last label must be letters.
    if (!url.hostname.includes('.') || tld.length < 2 || !/^\p{L}+$/u.test(tld)) continue
    if (!seen.has(url.href)) { seen.add(url.href); result.push(url) }
  }
  return result
}

const isLinkLine = (line: string) =>
  line.split(' ').length <= 2 && findLinks(line).length > 0 && !line.includes('@') && !firstPhone(line)

/** „https://www.pizzeriaroma.pl/” → „pizzeriaroma.pl”; deeper paths are kept. */
export function displayWebsite(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  const path = url.pathname === '/' ? '' : decodeURIComponent(url.pathname)
  return host + path + url.search
}

// MARK: Map links

/** Apple Maps: `q`, `name`, `address`. Google Maps: `/maps/place/Nazwa+Firmy/@…` or `?q=`. */
export function parseMapsURL(url: URL): { name: string; address: string; city: string } {
  const value = (name: string) => (url.searchParams.get(name) ?? '').replace(/\+/g, ' ').trim()
  let name = ''
  let address = ''
  if (url.hostname.toLowerCase().includes('apple.com')) {
    name = [value('name'), value('q')].find((v) => v && !looksLikeCoordinates(v)) ?? ''
    address = value('address')
  } else {
    const parts = url.pathname.split('/').filter(Boolean)
    const index = parts.indexOf('place')
    if (index >= 0 && parts[index + 1]) name = decodeURIComponent(parts[index + 1]).replace(/\+/g, ' ').trim()
    else if (!looksLikeCoordinates(value('q'))) name = value('q')
  }
  // „Pizzeria Roma, ul. Długa 5, 35-001 Rzeszów” in a single parameter.
  const comma = name.indexOf(',')
  if (!address && comma > 0 && POSTAL_RE.test(name)) {
    address = name.slice(comma + 1).trim()
    name = name.slice(0, comma).trim()
  }
  address = address.replace(/, (Polska|Poland)$/, '')
  return { name, address, city: address ? cityFromAddress(address) : '' }
}

const looksLikeCoordinates = (text: string) => /^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(text)

// MARK: Phone

export function firstPhone(text: string): string | null {
  for (const match of text.matchAll(PHONE_RE)) {
    const phone = normalizePhone(match[0])
    if (phone) return phone
  }
  return null
}

/** „+48 123-456-789”, „0048 12 345 67 89” → normalised; anything that is not 9 national digits → null. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '')
  const value = raw.trim()
  const hasCountry = value.startsWith('+48') || value.startsWith('0048') || value.startsWith('+ 48')
  if (hasCountry) {
    if (digits.startsWith('0048')) digits = digits.slice(4)
    else if (digits.startsWith('48')) digits = digits.slice(2)
  } else if (digits.length === 11 && digits.startsWith('48')) {
    digits = digits.slice(2)
  }
  if (digits.length !== 9 || digits[0] === '0') return null
  const p = (a: number, b: number) => digits.slice(a, b)
  return MOBILE_PREFIXES.has(p(0, 2))
    ? `+48 ${p(0, 3)} ${p(3, 6)} ${p(6, 9)}`
    : `+48 ${p(0, 2)} ${p(2, 5)} ${p(5, 7)} ${p(7, 9)}`
}

// MARK: Address

const isStreetLine = (line: string) => STREET_PREFIXES.some((p) => line.toLowerCase().startsWith(p))
const hasPostalCode = (line: string) => POSTAL_RE.test(line)
/** „Długa 5”, „Rynek 12/3” – a street-like line without a prefix (Apple Maps splits address lines). */
const looksLikeStreetWithNumber = (line: string) => /^\p{L}[\p{L} .'-]+\s\d+[a-zA-Z]?(\/\d+[a-zA-Z]?)?$/u.test(line)
const stripAddressLabel = (line: string) => line.replace(/^(Adres:|Address:|Adres )\s*/, '').trim()

function findAddress(lines: string[], used: Set<number>): { address: string; city: string; lines: number[] } | null {
  for (let i = 0; i < lines.length; i++) {
    if (used.has(i) || !hasPostalCode(lines[i])) continue
    const parts = [stripAddressLabel(lines[i])]
    const taken = [i]
    const previous = lines[i - 1]
    if (i > 0 && !used.has(i - 1) && !hasPostalCode(previous) &&
        (isStreetLine(previous) || (looksLikeStreetWithNumber(previous) && !parts[0].includes(',')))) {
      parts.unshift(previous)
      taken.push(i - 1)
    }
    // Apple Maps adds the country on the next line.
    if (['polska', 'poland'].includes((lines[i + 1] ?? '').toLowerCase())) taken.push(i + 1)
    const address = parts.join(', ')
    return { address, city: cityFromAddress(address), lines: taken }
  }
  const street = lines.findIndex((line, i) => !used.has(i) && isStreetLine(line))
  if (street >= 0) {
    const address = stripAddressLabel(lines[street])
    return { address, city: cityFromAddress(address), lines: [street] }
  }
  return null
}

/** The city after the postal code: „ul. Długa 5, 35-001 Rzeszów” → „Rzeszów”. */
export function cityFromAddress(address: string): string {
  const match = POSTAL_RE.exec(address)
  if (!match) return ''
  const city = address.slice(match.index + match[0].length).split(',')[0].trim()
  return city.toLowerCase() === 'polska' ? '' : city
}

// MARK: Name

function isRating(line: string): boolean {
  if (line.includes('★') || line.includes('☆')) return true
  if (/^\d[,.]\d(\s*\(?[\d\s  ]*\)?)?$/.test(line)) return true
  if (/^\(?[\d\s  ]+\)?$/.test(line)) return true
  const lower = line.toLowerCase()
  return /^\d[,.]?\d*\s*(opinii|opinie|opinia|recenzji|reviews?)/.test(lower) || /^\d+\s*(opinii|opinie|opinia|recenzji|reviews?)$/.test(lower)
}

function isNameCandidate(line: string): boolean {
  const lower = line.toLowerCase()
  if (line.length < 2 || line.length > 90 || !/\p{L}/u.test(line)) return false
  if (NOISE_WORDS.has(lower) || isRating(line)) return false
  if (HOURS_PREFIXES.some((p) => lower.startsWith(p + ' ') || lower.startsWith(p + '⋅') || lower.startsWith(p + '·') || lower === p)) return false
  if (/[·⋅•]/.test(line)) return false
  if (hasPostalCode(line) || isStreetLine(line) || firstPhone(line)) return false
  if (findLinks(line).length > 0 && line.split(' ').length <= 2) return false
  if (line.includes('@')) return false
  // Plus Code („2CFV+3J Rzeszów”).
  if (/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}/.test(line)) return false
  return !(lower.startsWith('plus code') || lower.startsWith('kod plus'))
}

/** „Pizzeria · $$” → „Pizzeria”; „Fryzjer · ul. Długa 5” → „Fryzjer”. */
function categoryOf(line: string): string | null {
  const separator = [...line].find((c) => c === '·' || c === '⋅' || c === '•')
  if (!separator) return null
  const first = line.split(separator)[0].trim()
  const lower = first.toLowerCase()
  if (!first || first.length > 40 || !/\p{L}/u.test(first) || isRating(first) || HOURS_PREFIXES.some((p) => lower.startsWith(p))) return null
  if (/^[$€\s]+$/.test(first)) return null
  return first
}

// MARK: Duplicates

/** The last 9 digits – „+48 600-100-200” and „600 100 200” are the same number. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  return digits.length >= 9 ? digits.slice(-9) : ''
}

const LEGAL_FORMS = ['sp. z o.o.', 'sp z oo', 'sp. j.', 'sp.j.', 's.c.', 'sc', 's.a.', 'spółka cywilna', 'spółka jawna', 'p.h.u.', 'phu', 'f.h.u.', 'fhu', 'ppuh', 'firma']

/** Lowercase, no diacritics (ł → l), no punctuation, no legal form. */
export const normalizeText = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/ł/g, 'l')

export function nameKey(name: string): string {
  let key = normalizeText(name)
  for (const form of LEGAL_FORMS) {
    const f = normalizeText(form)
    if (key.endsWith(' ' + f)) key = key.slice(0, -(f.length + 1))
    if (key.startsWith(f + ' ')) key = key.slice(f.length + 1)
  }
  return key.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function levenshtein(a: string, b: string): number {
  if (!a) return b.length
  if (!b) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length]
}

export function isSimilarName(lhs: string, rhs: string): boolean {
  const left = nameKey(lhs), right = nameKey(rhs)
  if (!left || !right) return false
  if (left === right) return true
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left]
  if (shorter.length >= 6 && longer.includes(shorter)) return true
  return longer.length >= 6 && levenshtein(left, right) / longer.length <= 0.15
}

export function findDuplicates(name: string, phone: string, clients: Client[]): Client[] {
  const key = phoneKey(phone)
  return clients.filter((c) => (key !== '' && phoneKey(c.phone) === key) || isSimilarName(c.company, name))
}
