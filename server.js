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
  ok: true, name: "ExportPilot API",
  providers: { openStreetMap: true, nominatim: true, overpass: true },
  discoveryConfigured: true, mode: "free-public-data"
}));

let lastGeocodeAt = 0;
const geocodeCache = new Map();

async function geocodeLocation(query) {
  const cached = geocodeCache.get(query.toLowerCase());
  if (cached && Date.now() - cached.time < 86400000) return cached.data;
  const wait = Math.max(0, 1100 - (Date.now() - lastGeocodeAt));
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  lastGeocodeAt = Date.now();
  const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q: query, format: "jsonv2", limit: "1", addressdetails: "1" });
  const response = await fetch(url, { headers: { "User-Agent": "ExportPilot/1.0 (free business discovery tool)" }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("Free location search is temporarily unavailable. Try again later.");
  const raw = await response.text();
  let rows;
  try { rows = JSON.parse(raw); } catch (error) { throw new Error("Location provider returned non-JSON (HTTP " + response.status + "): " + raw.slice(0, 160)); }
  if (!response.ok) throw new Error("Location search unavailable (HTTP " + response.status + ").");
  if (!rows.length) throw new Error("Could not find that state. Check its spelling.");
  const bounds = (rows[0].boundingbox || []).map(Number);
  if (bounds.length !== 4 || bounds.some(value => !Number.isFinite(value))) throw new Error("Could not get a search area. Try a city or smaller region.");
  const [south, north, west, east] = bounds;
  const data = { south, north, west, east, displayName: rows[0].display_name || query };
  geocodeCache.set(query.toLowerCase(), { time: Date.now(), data });
  return data;
}

function osmBusiness(element, location) {
  const tags = element.tags || {};
  const get = (...keys) => { for (const key of keys) if (tags[key]) return String(tags[key]).trim(); return ""; };
  const street = [get("addr:housenumber"), get("addr:street")].filter(Boolean).join(" ");
  const address = [street, get("addr:city"), get("addr:state"), get("addr:postcode"), get("addr:country")].filter(Boolean).join(", ") || location;
  const businessType = ["shop", "office", "craft", "industrial", "wholesale", "amenity", "man_made"]
    .map(key => tags[key] ? key + ": " + tags[key].replace(/_/g, " ") : "").filter(Boolean).join(" · ");
  return {
    company: get("name", "brand", "operator"), address,
    phone: get("phone", "contact:phone", "mobile"),
    email: get("email", "contact:email"),
    website: get("website", "contact:website", "url"),
    businessType: businessType || "Business listing",
    source: "OpenStreetMap",
    sourceUrl: "https://www.openstreetmap.org/" + element.type + "/" + element.id,
    notes: "Public OpenStreetMap listing. Product fit and buyer status have not been verified."
  };
}

app.post("/api/discover", async (req, res) => {
  const { product, country, state = "", city = "", businessType = "all buyer types" } = req.body || {};
  if (!String(product || "").trim() || !String(country || "").trim()) return res.status(400).json({ error: "Enter a product and country to search." });
  if (!String(state).trim()) return res.status(400).json({ error: "Select a US state to search." });
  const location = [state, country].filter(Boolean).join(", ");
  try {
    const area = await geocodeLocation(location);
    // Split the selected state into a 3x3 grid so no single Overpass request
    // has to process the entire state boundary.
    const homeDecorSearch = /home|decor|furniture|interior|house|lighting|rug|carpet|curtain/i.test(String(product));
    const shopFilter = homeDecorSearch ? '["shop"~"furniture|interior_decoration|houseware|gift|antiques|art|lighting|carpet|curtain|bed"]' : '["shop"]';
    const endpoints = ["https://overpass.private.coffee/api/interpreter", "https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
    const rows = 3, columns = 3, tiles = [];
    const latStep = (area.north - area.south) / rows;
    const lonStep = (area.east - area.west) / columns;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        tiles.push({
          south: area.south + row * latStep,
          west: area.west + column * lonStep,
          north: row === rows - 1 ? area.north : area.south + (row + 1) * latStep,
          east: column === columns - 1 ? area.east : area.west + (column + 1) * lonStep
        });
      }
    }
    const endpointErrors = [];
    const collectedElements = [];
    let successfulTiles = 0;
    async function searchTile(tile, tileNumber) {
      const bbox = [tile.south, tile.west, tile.north, tile.east].join(",");
      const query = '[out:json][timeout:35];(nwr["name"]' + shopFilter + '(' + bbox + ');nwr["name"]["office"~"company|commercial|wholesale|trade"](' + bbox + ');nwr["name"]["industrial"](' + bbox + ');nwr["name"]["wholesale"](' + bbox + ');nwr["name"]["amenity"~"marketplace|commercial"](' + bbox + '););out center tags 80;';
      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "ExportPilot/1.0" },
            body: "data=" + encodeURIComponent(query),
            signal: AbortSignal.timeout(30000)
          });
          const raw = await response.text();
          if (!response.ok) throw new Error("HTTP " + response.status);
          let data;
          try { data = JSON.parse(raw); }
          catch {
            const contentType = response.headers.get("content-type") || "unknown content type";
            throw new Error("non-JSON response (" + contentType + "): " + raw.replace(/\\s+/g, " ").slice(0, 120));
          }
          collectedElements.push(...(data.elements || []));
          successfulTiles++;
          return;
        } catch (error) {
          const cause = error.cause;
          endpointErrors.push("Area " + tileNumber + " / " + new URL(endpoint).host + ": " +
            (cause?.code ? error.message + " (" + cause.code + ")" : error.message));
        }
      }
    }
    // Keep concurrency low to respect shared public Overpass infrastructure.
    for (let i = 0; i < tiles.length; i += 2) {
      await Promise.all(tiles.slice(i, i + 2).map((tile, offset) => searchTile(tile, i + offset + 1)));
    }
    if (!successfulTiles) {
      throw new Error("All 9 smaller area searches failed. " + endpointErrors.slice(0, 9).join(" | "));
    }
    const data = { elements: collectedElements };
    const merged = new Map();
    for (const element of (data.elements || [])) {
      const item = osmBusiness(element, area.displayName);
      if (!item.company) continue;
      const key = normalizeDomain(item.website) || item.company.toLowerCase() + "|" + item.address.toLowerCase();
      if (!merged.has(key)) merged.set(key, item);
      else {
        const prior = merged.get(key);
        for (const field of ["phone", "email", "website"]) if (!prior[field] && item[field]) prior[field] = item[field];
      }
    }
    const existing = readLeads();
    // Only show businesses with at least one usable direct contact method.
    const contactableBusinesses = Array.from(merged.values()).filter(item =>
      Boolean(String(item.phone || "").trim() || String(item.email || "").trim())
    );
    const results = contactableBusinesses.map(item => {
      const domain = normalizeDomain(item.website || "");
      const saved = existing.some(lead => (domain && normalizeDomain(lead.website || "") === domain) || lead.company.toLowerCase() === item.company.toLowerCase());
      return { ...item, saved };
    });
    res.json({ query: [product, businessType, location].filter(Boolean).join(" · "), count: results.length, results,
      providers: ["OpenStreetMap", "Nominatim", "Overpass"], locationFound: area.displayName,
      note: "Free community-mapped business listings. Search results are not confirmed importers or product matches." });
  } catch (error) {
    const timeout = error.name === "TimeoutError" || error.name === "AbortError";
    res.status(502).json({ error: timeout ? "The free public search server took too long. Try a smaller city or search again later." : error.message || "Could not complete the free business search." });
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
