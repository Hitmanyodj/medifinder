# MediFinder — Medicine Availability Finder

Find the right medicine at the right pharmacy: prescription scan or search, live stock, nearby matching and reservation.

## Run it
1. Install **Node.js 22.12 or newer** from https://nodejs.org
2. **Windows:** double-click `start.bat`.
   **Mac/Linux:** `npm ci && npm run build && npm start`
3. Open http://localhost:4000

The first run needs internet to install packages. Map tiles also need internet.

| Role | Login | Password |
|---|---|---|
| Customer | user@medifinder.demo | 123456 |
| Pharmacy (pharmacy1 … pharmacy6 = store 1 … 6) | pharmacy1 | pharmacy123 |

**Demo the live updates:** open a normal window as the customer and a private window as `pharmacy1`.
Reserve from CityCare Pharmacy, then confirm it on the pharmacy side.

To reset all data, stop the server and delete the `.data` folder.

## Folder structure
```
client/            React frontend (.jsx, .js, .css, .html)
  src/pages/       customer, pharmacy, login and account screens
  src/components/  layout, map, medicine search box
server/            Node.js + Express backend
  routes/          customer and pharmacy APIs
  lib/             search, ranking, OCR, prescription parsing
  schema.sql       PostgreSQL tables
  data/            your three CSV files
tests/             API tests and browser tests
```

## How it maps to the presentation
| PPT item | Here |
|---|---|
| React.js frontend | React + Vite |
| Node.js / Express | Express 5, password hashing, login tokens |
| PostgreSQL | PGlite (PostgreSQL inside Node, nothing to install). For a PostgreSQL server set `DATABASE_URL` |
| Socket.IO real-time | Live stock, reservation status and notifications |
| OCR / AI | Tesseract OCR on your machine, confidence score, user confirmation |
| Maps / geolocation | Leaflet + OpenStreetMap, GPS or area choice |
| Matching | Medicines in stock, then open now, then distance |

## Limitations (say these in your viva)
- Store **coordinates are approximate area centres** and **opening hours are made-up demo values**; the CSVs have neither.
- Distances are straight-line, not road distance. "Get Directions" opens Google Maps.
- OCR is for **printed** text. Handwriting is often misread. There is no LLM/Vision API.
- Stock is only as accurate as what pharmacies enter.
- Pharmacy accounts are pre-created; there is no pharmacy sign-up or verification screen.
- No password reset, Google sign-in, SMS/email/push, or payment.
- Not ready for public hosting: change the demo passwords and add HTTPS first.
- In `medicines.csv`, *Saline Nasal Spray* has the broken strength `0. nasal`. It is loaded with no strength; correct the real value yourself.

## Developers
- `npm run dev:server` and `npm run dev:client` (two terminals, then open the Vite URL)
- `npm test` — API tests
- `npm run test:browser` — needs Playwright installed separately
- Settings: `PORT`, `HOST`, `HOLD_MINUTES` (default 30), `DATABASE_URL`, `JWT_SECRET`
