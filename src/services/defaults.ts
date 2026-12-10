import type { Database, MessageTemplate, Package, Settings, TemplateKind } from '../domain/model'
import { newId } from '../lib/format'

export const DEFAULT_PACKAGES: [string, number][] = [['Wizytówka', 1500], ['Strona firmowa', 3500], ['Sklep internetowy', 7500]]

export const DEFAULT_CALL_SCRIPT = `• Przedstaw się: „Dzień dobry, tu {moje_imie}, robię strony dla firm z okolicy – zajmę minutę.”
• 3 na 4 klientów szuka firmy w telefonie – strona musi dobrze wyglądać na komórce.
• Własna strona = więcej telefonów z Google, nie tylko z wizytówki w Mapach.
• Gotowa w 2–3 tygodnie, płatność 50% na start i 50% po oddaniu.
• Opieka po publikacji: aktualizacje, kopie, domena i hosting – bez głowy.
• Na koniec: „Mogę wysłać krótką ofertę mailem?”`

export const DEFAULT_TEMPLATES: [string, TemplateKind, string][] = [
  ['Pierwszy kontakt', 'firstContact', `Dzień dobry {osoba},

nazywam się {moje_imie} i tworzę strony internetowe dla firm z okolic {miasto}. Moją uwagę zwróciła firma {firma} – macie Państwo świetne opinie klientów.

Po przejrzeniu obecnej strony ({strona}) widzę kilka rzeczy, które mogłyby przynosić więcej zapytań: lepsze wyświetlanie na telefonach, szybsze ładowanie i wyraźny przycisk kontaktu.

Czy mogę w krótkiej, 10-minutowej rozmowie pokazać, jak mogłoby to wyglądać? Bez żadnych zobowiązań.

Pozdrawiam serdecznie
{moje_imie}`],
  ['Follow-up (po 3 dniach)', 'followUp', `Dzień dobry {osoba},

uprzejmie przypominam się w sprawie strony internetowej dla {firma}. Wiem, że w prowadzeniu firmy dzieje się wiele, więc pozwolę sobie zapytać jeszcze raz – czy temat nowej strony jest dla Państwa aktualny?

Chętnie przygotuję krótką propozycję dopasowaną do Państwa branży. Wystarczy odpowiedzieć na tę wiadomość.

Pozdrawiam
{moje_imie}`],
  ['Oferta', 'offer', `Dzień dobry {osoba},

dziękuję za rozmowę! Zgodnie z ustaleniami przesyłam ofertę na stronę internetową dla {firma}.

Pakiet: {pakiet}
Cena: {cena} (cena końcowa)

W cenie:
• projekt graficzny dopasowany do Państwa firmy,
• wersja na telefony i tablety,
• formularz kontaktowy i mapka dojazdu,
• podstawowa optymalizacja pod Google,
• domena i hosting na pierwszy rok,
• szkolenie z samodzielnej edycji treści.

Czas realizacji: 2–3 tygodnie od akceptacji.
Płatność: 50% zaliczki na start, 50% po oddaniu strony.

Jeśli mają Państwo pytania, chętnie na nie odpowiem – również telefonicznie.

Pozdrawiam serdecznie
{moje_imie}`],
  ['Przypomnienie o płatności', 'paymentReminder', `Dzień dobry {osoba},

uprzejmie przypominam o płatności za stronę internetową dla {firma}. Kwota do zapłaty wynika z naszej umowy – w razie potrzeby chętnie prześlę ponownie dane do przelewu.

Jeśli płatność została już wykonana, bardzo dziękuję i proszę potraktować tę wiadomość jako nieaktualną.

Pozdrawiam
{moje_imie}`],
  ['Prośba o opinię i polecenie', 'review', `Dzień dobry {osoba},

bardzo dziękuję za współpracę przy stronie dla {firma}! Mam nadzieję, że nowa strona dobrze Państwu służy.

Mam jedną prośbę: czy mogliby Państwo zostawić krótką opinię w Google? To zajmie minutę, a dla mnie jest ogromnym wsparciem.

A jeśli znają Państwo kogoś, komu przydałaby się nowa strona – polecenie będzie dla mnie bardzo cenne.

Pozdrawiam serdecznie
{moje_imie}`],
]

export const defaultSettings = (): Settings => ({
  ownerName: '', dailyGoal: 10, callScript: DEFAULT_CALL_SCRIPT, callOfferTemplateID: '', signature: '', theme: 'system',
})

export const defaultPackages = (): Package[] => DEFAULT_PACKAGES.map(([name, price], i) => ({ id: newId(), name, price, sortOrder: i }))
export const defaultTemplates = (): MessageTemplate[] =>
  DEFAULT_TEMPLATES.map(([name, kind, body], i) => ({ id: newId(), name, kind, body, sortOrder: i }))

export const emptyDatabase = (): Database => ({ clients: [], templates: defaultTemplates(), packages: defaultPackages(), settings: defaultSettings() })
