const express = require("express");
const fs = require("fs");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "leads.json");

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const seedLeads = [
  { id: "demo-1", company: "Lotus Wellness Supply", contact: "Jordan Lee", designation: "Purchasing Manager", email: "jordan@example.com", phone: "+1 555-0101", website: "https://lotus-wellness.example", country: "USA", state: "Texas", city: "Houston", product: "Singing bowls", type: "Wholesaler", source: "Demo data", status: "New", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString() },
  { id: "demo-2", company: "Harmony Home & Decor", contact: "Taylor Morgan", designation: "Owner", email: "taylor@example.com", phone: "+1 555-0102", website: "https://harmony-decor.example", country: "USA", state: "Texas", city: "Houston", product: "Home decor", type: "Retailer", source: "Demo data", status: "Contacted", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString() },
  { id: "demo-3", company: "Mindful Spaces Trading", contact: "Alex Rivera", designation: "Import Coordinator", email: "alex@example.com", phone: "+1 555-0103", website: "https://mindful-trading.example", country: "USA", state: "Texas", city: "Austin", product: "Meditation accessories", type: "Importer", source: "Demo data", status: "Qualified", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString() }
];

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify(seedLeads, null, 2));
}
function readLeads() {
  ensureStore();
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch { return [...seedLeads]; }
}
function writeLeads(leads) {
  ensureStore();
  fs.writeFileSync(DATA_FILE, JSON.stringify(leads, null, 2));
}
function normalizeDomain(value = "") {
  try { return new URL(value.startsWith("http") ? value : "https://" + value).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return value.trim().toLowerCase().replace(/^www\./, "").replace(/^https?:\/\//, "").split("/")[0]; }
}
function classifyLead(lead) {
  const text = [lead.company, lead.designation, lead.type, lead.product, lead.notes].join(" ").toLowerCase();
  const terms = ["import", "wholesale", "distribut", "retail", "buyer", "purchas", "trading", "store", "showroom"];
  const matched = terms.filter(term => text.includes(term));
  return { category: matched.length ? "Potential B2B" : "Needs review", reason: matched.length ? "Business keywords: " + matched.join(", ") : "No clear buyer/business keywords found" };
}

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "ExportPilot API" }));
app.get("/api/leads", (req, res) => {
  const q = String(req.query.q || "").toLowerCase();
  const status = String(req.query.status || "");
  const leads = readLeads().filter(lead => {
    const haystack = [lead.company, lead.contact, lead.email, lead.product, lead.country, lead.state, lead.city, lead.type].join(" ").toLowerCase();
    return (!q || haystack.includes(q)) && (!status || lead.status === status);
  }).map(lead => ({ ...lead, classification: classifyLead(lead) }));
  res.json(leads);
});
app.get("/api/stats", (_req, res) => {
  const leads = readLeads();
  res.json({
    total: leads.length,
    new: leads.filter(x => x.status === "New").length,
    contacted: leads.filter(x => x.status === "Contacted").length,
    qualified: leads.filter(x => x.status === "Qualified").length,
    needsReview: leads.filter(x => classifyLead(x).category === "Needs review").length
  });
});
app.post("/api/leads", (req, res) => {
  const body = req.body || {};
  const required = ["company", "email", "country"];
  const missing = required.filter(key => !String(body[key] || "").trim());
  if (missing.length) return res.status(400).json({ error: "Required fields: " + missing.join(", ") });
  const email = String(body.email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter an email address in a valid format." });
  const leads = readLeads();
  const domain = normalizeDomain(body.website || "");
  const duplicate = leads.find(x => x.email.toLowerCase() === email || (domain && normalizeDomain(x.website || "") === domain));
  if (duplicate) return res.status(409).json({ error: "Possible duplicate email or website domain.", duplicateId: duplicate.id });
  const lead = {
    id: require("crypto").randomUUID(),
    company: String(body.company).trim(),
    contact: String(body.contact || "").trim(),
    designation: String(body.designation || "").trim(),
    email,
    phone: String(body.phone || "").trim(),
    website: String(body.website || "").trim(),
    country: String(body.country).trim(),
    state: String(body.state || "").trim(),
    city: String(body.city || "").trim(),
    product: String(body.product || "").trim(),
    type: String(body.type || "Unknown").trim(),
    source: String(body.source || "Manually added").trim(),
    status: "New",
    notes: String(body.notes || "").trim(),
    createdAt: new Date().toISOString()
  };
  leads.unshift(lead);
  writeLeads(leads);
  res.status(201).json({ ...lead, classification: classifyLead(lead) });
});
app.patch("/api/leads/:id/outreach", (req, res) => {
  const allowed = ["New", "Contacted", "Qualified", "Not relevant"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: "Unsupported status." });
  const leads = readLeads();
  const lead = leads.find(x => x.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  lead.status = req.body.status;
  lead.lastActivityAt = new Date().toISOString();
  writeLeads(leads);
  res.json(lead);
});
app.delete("/api/leads/:id", (req, res) => {
  const leads = readLeads();
  const next = leads.filter(x => x.id !== req.params.id);
  if (next.length === leads.length) return res.status(404).json({ error: "Lead not found." });
  writeLeads(next);
  res.json({ ok: true });
});
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`ExportPilot running at http://localhost:${PORT}`));
