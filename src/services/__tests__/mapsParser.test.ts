import { describe, expect, it } from 'vitest'
import { findDuplicates, isMapsLink, isSimilarName, isEmptyCard, needsLookup, normalizePhone, firstPhone, parseMapsCard } from '../mapsParser'
import { client } from './support'

describe('Maps parser', () => {
  it('1. Google Maps card with rating, hours, category and buttons', () => {
    const card = parseMapsCard(`Pizzeria Roma
4,7
★★★★★
(1 234)
Pizzeria · $$
Trasa
Zapisz
W pobliżu
Udostępnij
Otwarte ⋅ Zamknięcie: 22:00
ul. Długa 5, 35-001 Rzeszów
pizzeriaroma.pl
+48 17 123 45 67
2CFV+3J Rzeszów`)
    expect(card).toEqual({ name: 'Pizzeria Roma', address: 'ul. Długa 5, 35-001 Rzeszów', city: 'Rzeszów', phone: '+48 17 123 45 67', website: 'pizzeriaroma.pl', mapsURL: '', industry: 'Pizzeria' })
    expect(needsLookup(card)).toBe(false)
  })

  it('1b. rating on one line, map link kept separately', () => {
    const card = parseMapsCard(`Salon Fryzjerski Anna
4,9(87)
Fryzjer
Otwarte · Zamknięcie: 18:00
Rynek 12, 37-700 Przemyśl
https://maps.app.goo.gl/x7Ab3kLmN
www.salon-anna.pl/
600-100-200`)
    expect(card.name).toBe('Salon Fryzjerski Anna')
    expect(card.address).toBe('Rynek 12, 37-700 Przemyśl')
    expect(card.phone).toBe('+48 600 100 200')
    expect(card.website).toBe('salon-anna.pl')
    expect(card.mapsURL).toBe('https://maps.app.goo.gl/x7Ab3kLmN')
  })

  it('2. Apple Maps card (address over two lines + country)', () => {
    const card = parseMapsCard(`Warsztat Samochodowy Kowalski
Mechanik samochodowy · Otwarte
Krakowska 18
35-111 Rzeszów
Polska
+48 600 123 456
https://www.warsztat-kowalski.pl
https://maps.apple.com/?address=Krakowska%2018,%2035-111%20Rzesz%C3%B3w,%20Polska&ll=50.0412,21.9991&q=Warsztat%20Samochodowy%20Kowalski`)
    expect(card.name).toBe('Warsztat Samochodowy Kowalski')
    expect(card.address).toBe('Krakowska 18, 35-111 Rzeszów')
    expect(card.city).toBe('Rzeszów')
    expect(card.phone).toBe('+48 600 123 456')
    expect(card.website).toBe('warsztat-kowalski.pl')
    expect(card.industry).toBe('Mechanik samochodowy')
  })

  it('3. only an Apple Maps link', () => {
    const link = 'https://maps.apple.com/?q=Kwiaciarnia%20R%C3%B3%C5%BCa&address=ul.%20Ko%C5%9Bciuszki%203,%2038-400%20Krosno&ll=49.6887,21.7706'
    const card = parseMapsCard(link)
    expect(card.name).toBe('Kwiaciarnia Róża')
    expect(card.address).toBe('ul. Kościuszki 3, 38-400 Krosno')
    expect(card.city).toBe('Krosno')
    expect(card.website).toBe('')
    expect(needsLookup(parseMapsCard('https://maps.apple.com/?ll=50.04,21.99&q=50.04,21.99'))).toBe(true)
  })

  it('4. only a short Google link needs a lookup; long links give the name', () => {
    const card = parseMapsCard('  https://maps.app.goo.gl/AbCdEf12345  \n')
    expect(card.mapsURL).toBe('https://maps.app.goo.gl/AbCdEf12345')
    expect(needsLookup(card)).toBe(true)
    expect(isEmptyCard(card)).toBe(false)
    expect(parseMapsCard('https://www.google.com/maps/place/Pierogarnia+Babci+Zosi/@50.0371,22.0049,17z/data=!3m1').name).toBe('Pierogarnia Babci Zosi')
    expect(isMapsLink(new URL('https://goo.gl/maps/abc'))).toBe(true)
    expect(isMapsLink(new URL('https://pizzeria.pl'))).toBe(false)
  })

  it('5. a card without a website', () => {
    const card = parseMapsCard(`Zakład Szewski „Pod Butem”
4,2 (16)
Szewc
Zamknięte ⋅ Otwarcie: pon. 9:00
al. Rejtana 10, 35-310 Rzeszów
123-456-789`)
    expect(card.name).toBe('Zakład Szewski „Pod Butem”')
    expect(card.website).toBe('')
    expect(card.address).toBe('al. Rejtana 10, 35-310 Rzeszów')
    expect(card.phone).toBe('+48 12 345 67 89')
  })

  it('6. +48 and other Polish phone formats', () => {
    const card = parseMapsCard('Studio Paznokci Glow\nTel. +48 512-345-678\nos. Tysiąclecia 4, 31-610 Kraków')
    expect(card.name).toBe('Studio Paznokci Glow')
    expect(card.phone).toBe('+48 512 345 678')
    expect(card.city).toBe('Kraków')
    expect(normalizePhone('12 345 67 89')).toBe('+48 12 345 67 89')
    expect(normalizePhone('0048 600 100 200')).toBe('+48 600 100 200')
    expect(normalizePhone('+48600100200')).toBe('+48 600 100 200')
    expect(normalizePhone('(17) 853 22 11')).toBe('+48 17 853 22 11')
    expect(normalizePhone('35-001')).toBeNull()
    expect(normalizePhone('813-123-45-67')).toBeNull()
    expect(firstPhone('NIP 813-123-45-67, otwarte 9:00–17:00')).toBeNull()
  })

  it('nothing recognised; e-mail is not the website', () => {
    expect(isEmptyCard(parseMapsCard(''))).toBe(true)
    expect(isEmptyCard(parseMapsCard('4,7\n(123)\nOtwarte ⋅ Zamknięcie: 18:00'))).toBe(true)
    const card = parseMapsCard('Kancelaria Nowak\nbiuro@kancelaria-nowak.pl\nkancelaria-nowak.pl')
    expect(card.name).toBe('Kancelaria Nowak')
    expect(card.website).toBe('kancelaria-nowak.pl')
  })

  it('duplicates by the same phone or a similar name', () => {
    const roma = client('Pizzeria Roma s.c.'); roma.phone = '17 123 45 67'
    const rose = client('Kwiaciarnia Róża'); rose.phone = '600 000 001'
    const all = [roma, rose]
    expect(findDuplicates('Inna nazwa', '+48 17 123 45 67', all).map((c) => c.company)).toEqual(['Pizzeria Roma s.c.'])
    expect(findDuplicates('PIZZERIA ROMA', '', all).map((c) => c.company)).toEqual(['Pizzeria Roma s.c.'])
    expect(findDuplicates('Kwiaciarnia Roza', '', all).map((c) => c.company)).toEqual(['Kwiaciarnia Róża'])
    expect(findDuplicates('Piekarnia Sowa', '+48 500 600 700', all)).toEqual([])
    expect(isSimilarName('Salon Fryzjerski Anna', 'Salon Fryzjerski Ania')).toBe(true)
    expect(isSimilarName('Bar', 'Bank')).toBe(false)
  })
})
