const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "leads.json");
const UPLOAD_DIR = path.join(__dirname, "uploads");
const PRESENTATION_META = path.join(UPLOAD_DIR, "presentation.json");

app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(UPLOAD_DIR));

const seedLeads = [
  { id: "demo-1", company: "Lotus Wellness Supply", contact: "Jordan Lee", designation: "Purchasing Manager", email: "jordan@example.com", phone: "+1 555-0101", website: "https://lotus-wellness.example", country: "USA", state: "Texas", city: "Houston", product: "Singing bowls", type: "Wholesaler", source: "Demo data", sourceUrl: "", status: "New", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString(), emailHistory: [] },
  { id: "demo-2", company: "Harmony Home & Decor", contact: "Taylor Morgan", designation: "Owner", email: "taylor@example.com", phone: "+1 555-0102", website: "https://harmony-decor.example", country: "USA", state: "Texas", city: "Houston", product: "Home decor", type: "Retailer", source: "Demo data", sourceUrl: "", status: "Contacted", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString(), emailHistory: [] },
  { id: "demo-3", company: "Mindful Spaces Trading", contact: "Alex Rivera", designation: "Import Coordinator", email: "alex@example.com", phone: "+1 555-0103", website: "https://mindful-trading.example", country: "USA", state: "Texas", city: "Austin", product: "Meditation accessories", type: "Importer", source: "Demo data", sourceUrl: "", status: "Qualified", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString(), emailHistory: [] }
];

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify(seedLeads, null, 2));
}
function readLeads() {
  ensureStore();
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")).map(x => ({ ...x, emailHistory: x.emailHistory || [] })); }
  catch { return [...seedLeads]; }
}
function writeLeads(leads) { ensureStore(); fs.writeFileSync(DATA_FILE, JSON.stringify(leads, null, 2)); }
function normalizeDomain(value = "") {
  try { return new URL(value.startsWith("http") ? value : "https://" + value).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return value.trim().toLowerCase().replace(/^www\./, "").replace(/^https?:\/\//, "").split("/")[0]; }
}
function classifyLead(lead) {
  const text = [lead.company, lead.designation, lead.type, lead.product, lead.notes].join(" ").toLowerCase();
  const terms = ["import", "wholesale", "distribut", "retail", "buyer", "purchas", "trading", "store", "showroom"];
  const matched = terms.filter(term => text.includes(term));
  return { category: matched.length ? "Potential B2B" : "Needs review", reason: matched.length ? "Business keywords: " + matched.join(", ") : "Review this business manually" };
}

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  name: "ExportPilot API",
  providers: {
    places: Boolean(process.env.GOOGLE_PLACES_API_KEY),
    webSearch: Boolean(process.env.SERPAPI_API_KEY)
  },
  discoveryConfigured: Boolean(process.env.GOOGLE_PLACES_API_KEY || process.env.SERPAPI_API_KEY)
}));

function extractEmail(text = "") {
  return (String(text).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i) || [])[0] || "";
}
function extractPhone(text = "") {
  const matches = String(text).match(/(?:\\+?\\d[\\d().\\s-]{7,}\\d)/g) || [];
  return matches.map(value => value.trim()).find(value => value.replace(/\\D/g, "").length >= 9 && value.replace(/\\D/g, "").length <= 15) || "";
}

// Search Google Maps business listings and Google web results through SerpApi.
// Both providers are optional; all API keys remain on the server.
app.post("/api/discover", async (req, res) => {
  const { product, country, state = "", city = "", businessType = "importers, wholesalers, distributors and retailers" } = req.body || {};
  if (!String(product || "").trim() || !String(country || "").trim()) {
    return res.status(400).json({ error: "Enter a product and country to search." });
  }
  const hasPlaces = Boolean(process.env.GOOGLE_PLACES_API_KEY);
  const hasWebSearch = Boolean(process.env.SERPAPI_API_KEY);
  if (!hasPlaces && !hasWebSearch) {
    return res.status(503).json({ error: "Live search is not configured. Add GOOGLE_PLACES_API_KEY and/or SERPAPI_API_KEY in Render environment variables." });
  }

  const location = [city, state, country].filter(Boolean).join(", ");
  const baseQuery = [String(product).trim(), businessType, "in", location].join(" ").slice(0, 450);
  const tasks = [];

  if (hasPlaces) tasks.push((async () => {
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_PLACES_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus"
      },
      body: JSON.stringify({ textQuery: baseQuery, pageSize: 20, languageCode: "en" }),
      signal: AbortSignal.timeout(18000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || "Google Places search failed.");
    return (data.places || []).map(place => ({
      placeId: place.id || "",
      company: place.displayName?.text || "",
      address: place.formattedAddress || "",
      phone: place.internationalPhoneNumber || place.nationalPhoneNumber || "",
      email: "",
      website: place.websiteUri || "",
      businessType: place.primaryTypeDisplayName?.text || "",
      businessStatus: place.businessStatus || "",
      source: "Google Maps / Places",
      sourceUrl: place.googleMapsUri || (place.id ? "https://www.google.com/maps/search/?api=1&query_place_id=" + encodeURIComponent(place.id) : ""),
      notes: ""
    }));
  })());

  if (hasWebSearch) tasks.push((async () => {
    const params = new URLSearchParams({
      engine: "google",
      q: baseQuery + " contact phone email website",
      api_key: process.env.SERPAPI_API_KEY,
      num: "10"
    });
    const response = await fetch("https://serpapi.com/search.json?" + params.toString(), { signal: AbortSignal.timeout(18000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.error) throw new Error(data.error || "Google web search failed.");
    const localItems = Array.isArray(data.local_results?.places) ? data.local_results.places : (Array.isArray(data.local_results) ? data.local_results : []);\n    const local = localItems.map(item => ({
      company: item.title || "",
      address: item.address || "",
      phone: item.phone || "",
      email: extractEmail([item.snippet, item.description].filter(Boolean).join(" ")),
      website: item.website || "",
      businessType: item.type || "",
      source: "Google Search — local listing",
      sourceUrl: item.link || (item.place_id ? "https://www.google.com/maps/search/?api=1&query_place_id=" + encodeURIComponent(item.place_id) : ""),
      notes: item.snippet || ""
    }));
    const organic = (data.organic_results || []).map(item => ({
      company: String(item.title || "").split(" | ")[0].split(" - ")[0],
      address: "",
      phone: extractPhone(item.snippet || ""),
      email: extractEmail(item.snippet || ""),
      website: item.link || "",
      businessType: "",
      source: "Google Search",
      sourceUrl: item.link || "",
      notes: item.snippet || ""
    }));
    return [...local, ...organic].filter(item => item.company && item.sourceUrl);
  })());

  try {
    const providerResults = await Promise.all(tasks);
    const existing = readLeads();
    const merged = new Map();
    for (const item of providerResults.flat()) {
      if (!item.company) continue;
      const domain = normalizeDomain(item.website || "");
      const key = domain || item.company.toLowerCase() + "|" + (item.address || "").toLowerCase();
      const prior = merged.get(key);
      if (prior) {
        if (!prior.phone) prior.phone = item.phone;
        if (!prior.email) prior.email = item.email;
        if (!prior.website) prior.website = item.website;
        if (!prior.address) prior.address = item.address;
        if (!prior.sourceUrl) prior.sourceUrl = item.sourceUrl;
        if (!prior.notes) prior.notes = item.notes;
        if (item.source && !prior.source.includes(item.source)) prior.source += " + " + item.source;
      } else {
        merged.set(key, { ...item });
      }
    }
    const results = Array.from(merged.values()).map(item => {
      const domain = normalizeDomain(item.website || "");
      const saved = existing.some(lead =>
        (domain && normalizeDomain(lead.website || "") === domain) ||
        lead.company.toLowerCase() === item.company.toLowerCase()
      );
      return { ...item, saved };
    });
    res.json({
      query: baseQuery,
      count: results.length,
      results,
      providers: [hasPlaces ? "Google Places" : "", hasWebSearch ? "Google Search (SerpApi)" : ""].filter(Boolean)
    });
  } catch (error) {
    const timeout = error.name === "TimeoutError" || error.name === "AbortError";
    res.status(502).json({ error: timeout ? "A search provider took too long. Please try again." : error.message || "Could not complete buyer search. Check your API keys and try again." });
  }
});

app.get("/api/leads", (req, res) => {
  const q = String(req.query.q || "").toLowerCase(), status = String(req.query.status || "");
  res.json(readLeads().filter(lead => {
    const haystack = [lead.company, lead.contact, lead.email, lead.product, lead.country, lead.state, lead.city, lead.type, lead.phone].join(" ").toLowerCase();
    return (!q || haystack.includes(q)) && (!status || lead.status === status);
  }).map(lead => ({ ...lead, classification: classifyLead(lead) })));
});
app.get("/api/stats", (_req, res) => {
  const leads = readLeads();
  res.json({ total: leads.length, new: leads.filter(x => x.status === "New").length, contacted: leads.filter(x => x.status === "Contacted").length, qualified: leads.filter(x => x.status === "Qualified").length, needsReview: leads.filter(x => classifyLead(x).category === "Needs review").length });
});
app.post("/api/leads", (req, res) => {
  const body = req.body || {};
  const missing = ["company", "country"].filter(key => !String(body[key] || "").trim());
  if (missing.length) return res.status(400).json({ error: "Required fields: " + missing.join(", ") });
  const email = String(body.email || "").trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter an email address in a valid format." });
  const leads = readLeads(), domain = normalizeDomain(body.website || "");
  const duplicate = leads.find(x =>
    (email && x.email && x.email.toLowerCase() === email) ||
    (domain && normalizeDomain(x.website || "") === domain) ||
    x.company.toLowerCase() === String(body.company).trim().toLowerCase()
  );
  if (duplicate) return res.status(409).json({ error: "This business may already be saved.", duplicateId: duplicate.id });
  const lead = {
    id: crypto.randomUUID(), company: String(body.company).trim(),
    contact: String(body.contact || "").trim(), designation: String(body.designation || "").trim(),
    email, phone: String(body.phone || "").trim(), website: String(body.website || "").trim(),
    country: String(body.country).trim(), state: String(body.state || "").trim(), city: String(body.city || "").trim(),
    product: String(body.product || "").trim(), type: String(body.type || "Unknown").trim(),
    source: String(body.source || "Manually added").trim(), sourceUrl: String(body.sourceUrl || "").trim(),
    status: "New", notes: String(body.notes || "").trim(), createdAt: new Date().toISOString(), emailHistory: []
  };
  leads.unshift(lead); writeLeads(leads);
  res.status(201).json({ ...lead, classification: classifyLead(lead) });
});
app.patch("/api/leads/:id/outreach", (req, res) => {
  const allowed = ["New", "Contacted", "Qualified", "Not relevant"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: "Unsupported status." });
  const leads = readLeads(), lead = leads.find(x => x.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  lead.status = req.body.status; lead.lastActivityAt = new Date().toISOString(); writeLeads(leads); res.json(lead);
});
app.get("/api/leads/:id/history", (req, res) => {
  const lead = readLeads().find(x => x.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  res.json(lead.emailHistory || []);
});
app.post("/api/leads/:id/history", (req, res) => {
  const leads = readLeads(), lead = leads.find(x => x.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  const { subject = "", outcome = "Draft prepared", notes = "" } = req.body || {};
  if (!["Draft prepared", "Sent manually", "Reply received", "Follow-up"].includes(outcome)) return res.status(400).json({ error: "Unsupported email activity." });
  const item = { id: crypto.randomUUID(), subject: String(subject).slice(0, 200), outcome, notes: String(notes).slice(0, 1000), date: new Date().toISOString() };
  lead.emailHistory = lead.emailHistory || []; lead.emailHistory.unshift(item); writeLeads(leads);
  res.status(201).json(item);
});
app.get("/api/presentation", (_req, res) => {
  ensureStore();
  if (!fs.existsSync(PRESENTATION_META)) return res.json({ uploaded: false });
  res.json({ uploaded: true, ...JSON.parse(fs.readFileSync(PRESENTATION_META, "utf8")) });
});
app.post("/api/presentation", (req, res) => {
  ensureStore();
  const { name, data } = req.body || {};
  if (!name || !String(name).toLowerCase().endsWith(".pdf") || !data) return res.status(400).json({ error: "Upload a PDF presentation." });
  const buffer = Buffer.from(String(data), "base64");
  if (buffer.length > 8 * 1024 * 1024) return res.status(413).json({ error: "PDF must be 8 MB or smaller." });
  if (buffer.subarray(0, 5).toString() !== "%PDF-") return res.status(400).json({ error: "The selected file is not a valid PDF." });
  const filename = "product-presentation-" + Date.now() + ".pdf";
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
  const meta = { name: path.basename(name), filename, url: "/uploads/" + filename, size: buffer.length, uploadedAt: new Date().toISOString() };
  fs.writeFileSync(PRESENTATION_META, JSON.stringify(meta, null, 2));
  res.status(201).json({ uploaded: true, ...meta });
});
app.delete("/api/leads/:id", (req, res) => {
  const leads = readLeads(), next = leads.filter(x => x.id !== req.params.id);
  if (next.length === leads.length) return res.status(404).json({ error: "Lead not found." });
  writeLeads(next); res.json({ ok: true });
});
app.use((_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`ExportPilot running at http://localhost:${PORT}`));
