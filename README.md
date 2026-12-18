# ExportPilot

A buyer-discovery and outreach dashboard for exporters.

## Free business discovery (no API keys)
- Search by product, country, state, city and business type.
- Uses OpenStreetMap community data, Nominatim for location lookup and Overpass for business listings.
- No API key, credit card, paid subscription or Gemini account is required.
- Shows business name, mapped address, phone, email, website and the original OpenStreetMap object link when those details exist.
- Combines duplicate listings and checks whether a business is already saved.
- Review results and save selected businesses to the buyer list.

## How free discovery works
1. Enter a product, country, and at least a state or city.
2. ExportPilot finds the location with Nominatim.
3. It searches nearby named shops, offices, crafts, industrial businesses and wholesale listings through Overpass.
4. Open the source link to verify the business and add missing details before saving or contacting it.

## Other features
- Add and manage buyer records; email is optional.
- Search saved leads, update outreach status and delete records.
- Rule-based B2B relevance hints for human review.
- Upload one product presentation PDF (up to 8 MB).
- Open personalized email drafts when an email is available.
- Maintain a per-lead email activity history.

## Run locally
1. Install Node.js 20 or later.
2. Run npm install.
3. Run npm start (or npm run dev).
4. Open http://localhost:3000.

No API keys or environment variables are needed for discovery.

## Important limitations
- OpenStreetMap is community-mapped. Coverage varies by country and city; some businesses are missing or have incomplete details.
- Product keyword and buyer type are search context; OpenStreetMap does not consistently tag what a business imports or buys. Results are potential businesses, not confirmed importers or verified buyers.
- Phone, email and website are only available when someone has added them to the public map data. Named contacts are rarely available.
- Nominatim and Overpass are public community services with usage policies, fair-use limits and occasional downtime. Do not send rapid repeated searches or run bulk scraping. For reliable production-scale use, host your own instance or use a provider that permits your usage.
- Email syntax is checked when supplied; inbox deliverability is not verified.
- B2B classification is rule-based and should be reviewed by a person.
- Email drafts open in the user's mail application; messages are not sent automatically. Uploaded PDFs must be attached manually.
- Email history is manually logged; replies are not detected automatically.
- Lead and PDF files are stored in local data/ and uploads/ folders. Render's local filesystem may be temporary unless persistent storage is configured. Configure persistent storage and backups before production use.

## Demo data
The starter records are fictional examples. Do not treat them as real buyer leads.
