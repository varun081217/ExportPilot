# ExportPilot

A buyer-discovery and outreach dashboard for exporters.

## Live buyer discovery
- Search by product, country, state, city and buyer type.
- Uses Google Places API (New) Text Search from the server.
- Shows business name, address, public phone number, website, business category and Google Maps source link when available.
- Review results and save selected businesses to the buyer list.
- Duplicate checks use business name, email and website domain.
- Search API credentials stay on the server and are configured as environment variables.

## Other features
- Add and manage buyer records; email is optional because some public listings only show a phone number.
- Search saved leads, update outreach status and delete records.
- Rule-based B2B relevance hints for human review.
- Upload one product presentation PDF (up to 8 MB).
- Open personalized email drafts when an email address is available.
- Maintain a per-lead email activity history with draft, sent manually, reply and follow-up entries.

## Configure live search
1. Create or choose a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **Places API (New)** and set up billing for the project.
3. Create an API key. Restrict it to the Places API and, where possible, to the server environment/IP.
4. In Render, open the ExportPilot Web Service → **Environment** and add:
   - Key: `GOOGLE_PLACES_API_KEY`
   - Value: your Google Maps Platform API key
5. Save the environment variable and redeploy/restart the service.
6. Open ExportPilot. The status near the search form should say **Google Places connected**.

The API key must never be placed in `public/app.js`, HTML, or any client-side code. Google Places usage may incur charges. Review Google Maps Platform pricing, quotas and Places API policies before using it with real customers.

## Run locally
1. Install Node.js 20 or later.
2. Run `npm install`.
3. Set `GOOGLE_PLACES_API_KEY` in your terminal environment.
4. Run `npm run dev` (or `npm start`).
5. Open `http://localhost:3000`.

## API
- `GET /api/health` – health check and search-provider configuration status
- `POST /api/discover` – live business search; accepts `product,country,state,city,businessType`
- `GET /api/leads` – list saved leads; supports `q` and `status`
- `GET /api/stats` – dashboard counts
- `POST /api/leads` – add a buyer; company and country are required, email is optional
- `PATCH /api/leads/:id/outreach` – update outreach status
- `GET /api/leads/:id/history` and `POST /api/leads/:id/history` – view and add email activity
- `GET /api/presentation` and `POST /api/presentation` – inspect or upload product PDF
- `DELETE /api/leads/:id` – delete a lead

## Important limitations
- Search currently uses Google Places API (New), not Gemini or a general web crawler. It finds public business listings, not a guaranteed list of import buyers.
- Phone numbers and websites are returned only when Google has them. The API does not provide a named contact person or email address in this search flow.
- Results must be checked manually to confirm that the business imports or buys the target product.
- Follow Google Maps Platform terms, attribution, storage and display requirements. Do not assume Places content can be stored indefinitely; review the current policies for your use case.
- Email syntax is checked when supplied; inbox deliverability is not verified.
- B2B classification is rule-based and should be reviewed by a person.
- Email drafts open in the user's mail application; messages are not sent automatically. Uploaded PDFs must be attached manually.
- Email history is manually logged; replies are not detected automatically.
- Lead and PDF files are stored in local `data/` and `uploads/` folders. Render's local filesystem may be temporary unless persistent storage is configured. Configure persistent storage, access controls and backups before production use.

## Demo data
The starter records are clearly labelled fictional examples. Do not treat them as real buyer leads.
