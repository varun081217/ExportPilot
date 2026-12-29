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

const seedLeads = [];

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
  ok: true, name: "ExportPilot API",
  providers: { tavilySearch: true },
  discoveryConfigured: true,
  mode: process.env.TAVILY_API_KEY ? "tavily-api-key" : "tavily-keyless-api"
}));

function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

function extractContacts(text = "") {
  const emails = [...new Set((String(text).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])
    .map(normalizeEmail).filter(email => !/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(email)))];
  const phones = [...new Set((String(text).match(/(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}/g) || [])
    .map(phone => phone.trim()).filter(phone => phone.replace(/\D/g, "").length >= 10))];
  return { email: emails[0] || "", phone: phones[0] || "" };
}


const HOME_DECOR_KEYWORDS = [
  "home decor", "home décor", "home decoration", "home decorations", "home furnishings", "home furnishing",
  "home accessories", "home accents", "decorative accessories", "decorative homeware", "interior decor",
  "interior décor", "interior decoration", "interior accessories", "housewares", "homeware", "soft furnishings",
  "wall art", "wall decor", "wall décor", "wall hangings", "wall hanging", "canvas art", "framed art",
  "art prints", "paintings", "sculptures", "decorative objects", "figurines", "ornaments", "vases",
  "decorative bowls", "decorative trays", "centerpieces", "table decor", "table décor", "tabletop decor",
  "tabletop accessories", "mirrors", "decorative mirrors", "wall mirrors", "clocks", "wall clocks",
  "rugs", "area rugs", "carpets", "doormats", "mats", "runners", "floor coverings",
  "cushions", "throw pillows", "pillow covers", "throws", "throw blankets", "blankets",
  "curtains", "drapes", "window treatments", "blinds", "bedding", "bed linen", "bed linens",
  "duvet covers", "comforters", "quilts", "bedspreads", "sheets", "table linen", "table linens",
  "tablecloths", "placemats", "napkins", "kitchen textiles", "bath textiles", "towels",
  "lighting", "decorative lighting", "lamps", "table lamps", "floor lamps", "pendant lights",
  "chandeliers", "wall lights", "sconces", "lanterns", "candle holders", "candles", "diffusers",
  "planters", "plant pots", "flower pots", "artificial plants", "vases", "baskets", "storage baskets",
  "shelves", "decorative shelving", "bookends", "photo frames", "picture frames",
  "furniture", "accent furniture", "occasional furniture", "side tables", "coffee tables",
  "console tables", "stools", "ottomans", "decorative stools", "headboards",
  "ceramics", "pottery", "stoneware", "glassware", "decorative glass", "wooden crafts",
  "handicrafts", "handmade decor", "artisan decor", "metal decor", "resin decor",
  "seasonal decor", "holiday decorations", "christmas decorations", "festive decor",
  "garden decor", "outdoor decor", "patio decor", "outdoor cushions", "outdoor rugs",
  "bathroom accessories", "bathroom decor", "kitchen decor", "kitchen accessories",
  "giftware", "gifts", "decorative gifts", "luxury home accessories", "hotel decor"
];

function productSearchTerms(product = "") {
  const value = String(product).toLowerCase().trim();
  if (["home decor", "home décor", "home decoration", "home decorations"].includes(value)) return HOME_DECOR_KEYWORDS;
  return [value];
}

function isProductRelevant(product, title, content, url) {
  const searchable = [title, content, url].join(" ").toLowerCase().replace(/[’']/g, "");
  const terms = productSearchTerms(product);
  if (terms.some(term => searchable.includes(term))) return true;
  const tokens = String(product).toLowerCase().split(/[^a-z0-9]+/).filter(token => token.length > 2 && !["and", "for", "the"].includes(token));
  const words = " " + searchable.replace(/[^a-z0-9]+/g, " ") + " ";
  return tokens.length > 0 && tokens.every(token => words.includes(" " + token + " "));
}

function hasBuyerIntent(title = "", content = "") {
  const text = [title, content].join(" ").toLowerCase();
  const buyerSignals = [
    /\b(importer|importers|importing|imports)\b/,
    /\b(buying|buyer|buyers|purchas(?:e|es|ed|ing)|procurement|sourcing)\b/,
    /\b(purchasing manager|purchase manager|category manager|merchandis(?:er|ing)|buyer team)\b/,
    /\b(retail(?:er|ers|ing)?|retail store|home store|homeware store|furniture store|decor store|gift shop|department store|boutique|shopify store)\b/,
    /\b(interior design(?:er|ers)?|interior decorator|design studio|architecture firm)\b/,
    /\b(hotel|hotels|hospitality|resort|restaurant group|property developer|real estate developer|serviced apartment)\b/,
    /\b(contract furnishing|commercial furnishing| FF&E |furniture fit[- ]out|fit[- ]out contractor)\b/,
    /\b(retail chain|ecommerce retailer|e-commerce retailer|online retailer|multi[- ]store)\b/,
    /\b(wholesale buyer|trade buyer|buying house|buying office|sourcing office|procurement team)\b/
  ];
  const sellerOnlySignals = /\b(manufacturer|manufacturers|factory|factories|exporter|exporters|supplier|suppliers|brand owner|our products|we manufacture|we produce|wholesale supplier)\b/;
  const explicitBuying = /\b(importer|importers|importing|imports|buyer|buyers|buying|purchas(?:e|es|ed|ing)|procurement|sourcing|purchasing manager|purchase manager|buying house|buying office|trade buyer)\b/.test(text);
  const buyerMatch = buyerSignals.some(pattern => pattern.test(text));
  return buyerMatch && (explicitBuying || !sellerOnlySignals.test(text));
}

function inferBusinessType(text = "", requested = "all buyer types") {
  const value = String(text).toLowerCase();
  if (/importer|imports|importing/.test(value)) return "Potential Importer";
  if (/wholesal|bulk supplier/.test(value)) return "Wholesaler";
  if (/distribut/.test(value)) return "Distributor";
  if (/retail|showroom|store/.test(value)) return "Retailer";
  return requested === "all buyer types" ? "Potential Buyer" : requested.replace(/s$/, "").replace(/^./, c => c.toUpperCase());
}

app.post("/api/discover", async (req, res) => {
  const { product, country, state = "", businessType = "all buyer types" } = req.body || {};
  if (!String(product || "").trim() || !String(country || "").trim() || !String(state || "").trim()) {
    return res.status(400).json({ error: "Enter a product, country and state to search." });
  }

  const location = [state, country].filter(Boolean).join(", ");
  const buyerTerms = businessType === "all buyer types"
    ? '"home decor importer" OR "home furnishings buyer" OR "retail purchasing" OR "interior designer" OR "procurement" OR "buying office" OR "retail store" OR "hotel purchasing"'
    : businessType;
  const productTerms = productSearchTerms(product).slice(0, 24).map(term => `"${term}"`).join(" OR ");
  const query = `(${productTerms}) (${buyerTerms}) in ${location} contact email phone`;

  try {
    const headers = { "Content-Type": "application/json" };
    if (process.env.TAVILY_API_KEY) headers.Authorization = "Bearer " + process.env.TAVILY_API_KEY;
    else headers["X-Tavily-Access-Mode"] = "keyless";

    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers,
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 20,
        include_answer: false,
        include_raw_content: true
      }),
      signal: AbortSignal.timeout(45000)
    });

    const raw = await response.text();
    let payload;
    try { payload = JSON.parse(raw); }
    catch {
      throw new Error("Tavily Search API returned an invalid response (HTTP " + response.status + ").");
    }
    if (!response.ok) {
      const detail = payload.detail?.error || payload.error || "Tavily Search API request failed.";
      throw new Error("Tavily API error (HTTP " + response.status + "): " + detail);
    }

    const existing = readLeads();
    const merged = new Map();
    for (const result of (payload.results || [])) {
      const title = String(result.title || "").trim();
      const url = String(result.url || "").trim();
      if (!title || !url) continue;
      const content = [result.content, result.raw_content].filter(Boolean).join("\n");
      // Reject pages that mention contacts but do not match the requested product/category.
      if (!isProductRelevant(product, title, content, url)) continue;
      // Keep actual purchasing prospects; reject pages that only advertise manufacturing/selling.
      if (!hasBuyerIntent(title, content)) continue;
      const contacts = extractContacts(content);
      // Contactability is a hard filter: a website/source URL alone is not enough.
      if (!contacts.phone && !contacts.email) continue;
      let domain = "";
      try { domain = new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch {}
      const company = title.replace(/\s*[|–—-]\s*.*$/, "").trim() || domain;
      if (!company) continue;
      const key = domain || company.toLowerCase();
      const item = {
        company,
        address: location,
        phone: contacts.phone,
        email: contacts.email,
        website: domain ? "https://" + domain : "",
        businessType: inferBusinessType(title + " " + content, businessType),
        source: "Tavily Web Search API",
        sourceUrl: url,
        notes: "Discovered through Tavily web search. Contact details were extracted from the returned page content; buyer status and contact accuracy still require manual verification."
      };
      const normalizedCompany = value => String(value || "").toLowerCase()
        .replace(/&/g, " and ")
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\\b(incorporated|inc|llc|llp|ltd|limited|corp|corporation|company|co)\\b/g, " ")
        .replace(/\\s+/g, " ").trim();
      const saved = existing.some(lead => {
        const sameEmail = contacts.email && lead.email &&
          String(lead.email).trim().toLowerCase() === contacts.email.trim().toLowerCase();
        const sameDomain = domain && lead.website && normalizeDomain(lead.website) === domain;
        const sameCompany = normalizedCompany(lead.company) === normalizedCompany(company);
        return Boolean(sameEmail || sameDomain || sameCompany);
      });
      if (!merged.has(key)) merged.set(key, { ...item, saved });
    }

    const results = Array.from(merged.values());
    res.json({
      query: [product, businessType, location].filter(Boolean).join(" · "),
      count: results.length,
      results,
      providers: ["Tavily Search API"],
      locationFound: location,
      note: "Results are sourced from Tavily web search. Only results with a phone number or email found in returned page content are shown. Importer status and contact accuracy are not guaranteed.",
      usage: payload.usage || null
    });
  } catch (error) {
    const timeout = error.name === "TimeoutError" || error.name === "AbortError";
    res.status(502).json({
      error: timeout ? "Tavily Search API timed out. Please try again." : error.message || "Could not complete API buyer search."
    });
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
