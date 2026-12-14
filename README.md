# ExportPilot

A lightweight export-buyer discovery and outreach dashboard prototype for Indian exporters.

## What it demonstrates
- Search and filter a local lead list by company, product, country, city, and lead status.
- Add and manage buyer records with basic email syntax checks.
- Detect duplicate email addresses and normalized website domains.
- Categorize leads with transparent rule-based B2B relevance hints.
- Track outreach status and export leads to CSV.
- Prepare a personalized email draft in the user's mail application using the buyer contact and product fields.

## Demo
The app starts with clearly labelled fictional sample records for the example market: singing bowls / home decor buyers in Houston, Texas, USA. They are not real buyer recommendations or verified contacts.

## Run locally
1. Install Node.js 20 or later.
2. Run `npm install`.
3. Run `npm run dev` (or `npm start`).
4. Open `http://localhost:3000`.

## API
- `GET /api/health` – health check
- `GET /api/leads` – list leads; supports `q` and `status` query parameters
- `GET /api/stats` – dashboard counts
- `POST /api/leads` – add a lead
- `PATCH /api/leads/:id/outreach` – update outreach status
- `DELETE /api/leads/:id` – delete a lead

## Important limitations
This is an MVP prototype, not a live global buyer database. It does not scrape websites or connect to paid trade-data providers. Email validation checks syntax only; it does not prove that an inbox exists or can receive mail. B2B classification is rule-based and should be reviewed by a person. The email link opens a prefilled `mailto:` draft; it does not send messages automatically, attach files, or track replies. Use permitted data sources, respect provider terms, and follow applicable privacy and anti-spam rules before contacting prospects.

## Next steps
Integrate approved trade-data/search APIs, add server-side verification providers, user authentication, secure database storage, consent-aware email integration, PDF attachment handling, and reply/follow-up tracking.