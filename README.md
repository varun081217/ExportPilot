# ExportPilot

A lightweight export-buyer discovery and outreach dashboard prototype for Indian exporters.

## What it demonstrates
- Search and filter a local lead list by company, product, country, city, and lead status.
- Add and manage buyer records with basic email syntax checks.
- Detect duplicate email addresses and normalized website domains.
- Import buyer leads from CSV; invalid and duplicate rows are skipped.
- Upload and store one product presentation PDF (up to 8 MB) for viewing or downloading.
- Categorize leads with transparent rule-based B2B relevance hints.
- Track outreach status and export leads to CSV.
- Prepare personalized email drafts in the user's mail application.
- Maintain a per-lead email activity history with draft prepared, sent manually, reply received, and follow-up entries.

## Demo
The app starts with clearly labelled fictional sample records for the example market: singing bowls / home decor buyers in Houston, Texas, USA. They are not real buyer recommendations or verified contacts.

## Run locally
1. Install Node.js 20 or later.
2. Run `npm install`.
3. Run `npm run dev` (or `npm start`).
4. Open `http://localhost:3000`.

## CSV import format
Download the template from the Documents section in the dashboard. Required columns: `company,email,country`. Optional columns include `contact,designation,phone,website,state,city,product,type,notes`. Duplicate email addresses and website domains are skipped.

## API
- `GET /api/health` – health check
- `GET /api/leads` – list leads; supports `q` and `status` query parameters
- `GET /api/stats` – dashboard counts
- `POST /api/leads` – add a lead
- `PATCH /api/leads/:id/outreach` – update outreach status
- `GET /api/leads/:id/history` and `POST /api/leads/:id/history` – view and add email activity
- `GET /api/presentation` and `POST /api/presentation` – inspect or upload product PDF
- `POST /api/import-leads` – import CSV lead records
- `DELETE /api/leads/:id` – delete a lead

## Important limitations
This is an MVP prototype, not a live global buyer database. It does not scrape websites or connect to paid trade-data providers. Email validation checks syntax only; it does not prove that an inbox exists or can receive mail. B2B classification is rule-based and should be reviewed by a person. The email link opens a prefilled `mailto:` draft; it does not send messages automatically. The uploaded PDF is stored in the app and can be downloaded, but mail applications generally require the user to attach it manually to the draft. Email history is manually logged; the app cannot verify sending or automatically detect replies. Uploaded PDFs and lead data are stored locally in the app's `uploads/` and `data/` folders; configure persistent storage and access controls before deployment.

Use permitted data sources, respect provider terms, and follow applicable privacy and anti-spam rules before contacting prospects.

## Next steps
Integrate approved trade-data/search APIs, server-side email verification providers, user authentication, secure database storage, consent-aware Gmail integration, and automated reply/follow-up tracking.
