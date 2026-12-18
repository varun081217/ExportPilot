# ExportPilot

A buyer-discovery and outreach dashboard for exporters.

## Live buyer discovery
- Search by product, country, state, city and buyer type.
- Search Google Maps business listings with Google Places API (New).
- Search Google web results through SerpApi (optional).
- Show business name, public phone, email if it appears in a search snippet, website, address and source link when available.
- Review results and save selected businesses to the buyer list.
- Duplicate checks use business name, email and website domain.
- API credentials stay on the server as environment variables.

## Other features
- Add and manage buyer records; email is optional because some public listings only show a phone number.
- Search saved leads, update outreach status and delete records.
- Rule-based B2B relevance hints for human review.
- Upload one product presentation PDF (up to 8 MB).
- Open personalized email drafts when an email is available.
- Maintain a per-lead email activity history with draft, sent manually, reply and follow-up entries.

## Configure live search
At least one provider key is required. For more complete results, configure both.

### Google Maps / Places
1. Open [Google Cloud Console](https://console.cloud.google.com/) and select a project.
2. Enable **Places API (New)** and set up billing.
3. Create an API key and restrict it to Places API. Restrict it to your server/IP where possible.
4. In Render → ExportPilot Web Service → **Environment**, add:
   - `GOOGLE_PLACES_API_KEY` = your Google Maps Platform API key

Places provides business listings, phone numbers and websites when available.

### Google web search (SerpApi)
1. Create an account at [SerpApi](https://serpapi.com/) and obtain an API key.
2. In Render → ExportPilot Web Service → **Environment**, add:
   - `SERPAPI_API_KEY` = your SerpApi key

SerpApi retrieves Google Search results. Phone/email extraction is limited to what appears in the returned result text; it does not verify that a number or email is active.

After adding the environment variables, save and redeploy/restart the Render service. The search status beside the form shows which providers are connected.

**Keep keys secret:** Never put API keys in `public/app.js`, HTML, GitHub, or screenshots. Provider usage may incur charges; check pricing and quotas before searching.

## Run locally
1. Install Node.js 20 or later.
2. Run `npm install`.
3. Set `GOOGLE_PLACES_API_KEY` and/or `SERPAPI_API_KEY` in your terminal environment.
4. Run `npm run dev` (or `npm start`).
5. Open `http://localhost:3000`.

## API
- `GET /api/health` – health check and configured search providers
- `POST /api/discover` – search businesses by `product,country,state,city,businessType`
- `GET /api/leads` – list saved leads; supports `q` and `status`
- `GET /api/stats` – dashboard counts
- `POST /api/leads` – add a buyer; company and country are required, email is optional
- `PATCH /api/leads/:id/outreach` – update outreach status
- `GET /api/leads/:id/history` and `POST /api/leads/:id/history` – view and add email activity
- `GET /api/presentation` and `POST /api/presentation` – inspect or upload product PDF
- `DELETE /api/leads/:id` – delete a lead

## Important limitations
- Search currently uses Google Places and/or Google Search through SerpApi. Gemini is not connected in this version.
- Results are potential businesses, not guaranteed importers or confirmed buyers. Manually verify relevance before outreach.
- Google Places may provide phone and website but not a named contact or email. Google Search may reveal email/phone in snippets, but those details are not verified.
- Follow each provider's terms, attribution, storage and display requirements. Review Google Maps Platform policies before storing or reusing Places content.
- Email syntax is checked when supplied; inbox deliverability is not verified.
- B2B classification is rule-based and should be reviewed by a person.
- Email drafts open in the user's mail application; messages are not sent automatically. Uploaded PDFs must be attached manually.
- Email history is manually logged; replies are not detected automatically.
- Lead and PDF files are stored in local `data/` and `uploads/` folders. Render's local filesystem may be temporary unless persistent storage is configured. Configure persistent storage, access controls and backups before production use.

## Demo data
The starter records are clearly labelled fictional examples. Do not treat them as real buyer leads.
