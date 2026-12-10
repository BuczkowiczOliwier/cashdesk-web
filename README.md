# CashDesk Web

A CRM in the browser for a freelancer who builds websites for local businesses – from cold-calling leads to delivering the site and looking after it on a monthly plan. Web version of the native macOS app [CashDesk](https://github.com/BuczkowiczOliwier/cashdesk).

![React](https://img.shields.io/badge/React-19-61dafb) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![Vite](https://img.shields.io/badge/Vite-6-646cff) ![Tests](https://img.shields.io/badge/tests-Vitest-6e9f18) ![License](https://img.shields.io/badge/license-MIT-green)

> The interface is in Polish – the app was built for a real workflow on the Polish market. Code and documentation are in English.

![Dashboard](docs/01-dashboard.png)

| Calling mode | New client from Maps (⌘V) |
|---|---|
| ![Calling mode](docs/10-call.png) | ![Maps import](docs/13-maps-import.png) |
| **Sales pipeline** | **Client card** |
| ![Pipeline](docs/02-pipeline.png) | ![Client card](docs/09-client-panel.png) |

## Features

- **Dashboard** – monthly earnings with month-over-month change, weighted pipeline forecast, active clients, unpaid amount, overdue / today / this week to-dos (done, +1 day), six-month revenue chart, recent activity, overdue payments banner.
- **Sales pipeline** – kanban with seven stages and drag & drop; dropping on "lost" asks for the reason; column totals.
- **Clients** – sortable table, filter chips with counts, diacritic-insensitive search (company, person, city, phone, e-mail, notes).
- **Client card** – details, stage bar, next step with quick dates, contact history (⌘/Ctrl+Enter), payments with an automatic 50/50 plan on the first win, quick actions (call `tel:`, e-mail, website, template).
- **Calling mode** – today's queue (callbacks by time → overdue follow-ups → new leads), progress "3 / 12", big phone number, notes, call script + client-specific arguments, last three history entries. Outcome with keys **1–4**: no answer (next working day, attempt counter), call back (quick times), interested (offer template opened in the mail app), not interested (reason → lost). Undo for 5 s (⌘/Ctrl+Z), skip, session summary.
- **New client from Maps** – copy a business card from Google Maps or Apple Maps and press ⌘V / Ctrl+V anywhere outside a text field: name, address, phone, website and category are recognised; duplicate warning; short Google links are expanded by a Vercel Function.
- **Projects (Realizacje)** – work phase in one click, deadline highlighting, payment status, checklist; publishing offers a move to maintenance.
- **Maintenance (Opieka)** – monthly fee, renewals of domain and hosting, last update, notes; total monthly recurring revenue.
- **Statistics** – revenue for 6/12/24 months, conversion funnel, lead sources, 14-day activity against the daily goal, lost reasons, packages sold.
- **Templates** – message templates with variables and an e-mail signature, preview and sending via `mailto:`.
- **Data** – stored locally in the browser (IndexedDB); JSON export/import **compatible with the macOS app backups**, CSV export for Excel, sample data, light/dark theme.

## Tech Stack

| Area | Technology |
|---|---|
| UI | React 19, React Router 7, hand-written CSS (design tokens, light/dark) |
| Language | TypeScript (strict) |
| State | Zustand + Immer |
| Storage | IndexedDB (`idb-keyval`), debounced and flushed when the tab is hidden |
| Build | Vite 6 |
| Tests | Vitest – 36 unit tests for the domain and services |
| Hosting | Vercel (static SPA + one Vercel Function) |
| CI | GitHub Actions: type check, tests, build |

## Architecture

```
src/
├── domain/      types and enums with Polish labels (mirrors the SwiftData models)
├── lib/         dates (DST-safe), Polish formatting and plurals
├── services/    business logic as pure functions + tests (__tests__)
│                clients, payments, call queue & outcomes, Maps parser, engagement,
│                metrics, templates, backup (macOS-compatible), CSV, sample data
├── store/       Zustand store; every change is an Immer recipe, saved to IndexedDB
├── ui/          icons, badges, KPI tiles, modal
├── features/    client card, dialogs, project controls
├── pages/       Dashboard, Pipeline, Clients, Statistics, Templates, Realizations, Care, Settings, Calling mode
└── app/         layout, sidebar (drop targets), global ⌘V handling
api/
└── resolve-maps.ts   Vercel Function – expands short Google Maps links (whitelisted hosts only)
```

The services are a TypeScript port of the Swift service layer of the macOS app, including its unit tests, so both versions follow the same rules (stage changes, payment plans, call outcomes with undo, the Maps parser).

## Getting Started

Requirements: Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # production build in dist/
```

On the empty dashboard click **"Wczytaj przykładowe dane"** (load sample data) to explore the app with fictional businesses.

### Deploy to Vercel

1. Import the repository at [vercel.com/new](https://vercel.com/new).
2. Framework preset: **Vite** (detected automatically; `vercel.json` is included). No environment variables are needed.
3. Deploy. `api/resolve-maps.ts` becomes a Vercel Function automatically.

## Privacy

There is no backend database: client data never leaves the browser. Each browser/device has its own data – use **Ustawienia → Dane → Eksportuj kopię** to back it up or move it (also to and from the macOS app).

## Roadmap

- Cloud sync and sign-in (e.g. Supabase) to use the same data on several devices.
- Installable PWA with offline support and notifications for callbacks.
- PDF invoices from the payment plan.
- English localisation.

## Author

**Oliwier Buczkowicz** – [LinkedIn](https://www.linkedin.com/in/oliwier-buczkowicz-08052344a/) · [GitHub](https://github.com/BuczkowiczOliwier)

## License

[MIT](LICENSE)
