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
  { id: "demo-1", company: "Lotus Wellness Supply", contact: "Jordan Lee", designation: "Purchasing Manager", email: "jordan@example.com", phone: "+1 555-0101", website: "https://lotus-wellness.example", country: "USA", state: "Texas", city: "Houston", product: "Singing bowls", type: "Wholesaler", source: "Demo data", status: "New", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString(), emailHistory: [] },
  { id: "demo-2", company: "Harmony Home & Decor", contact: "Taylor Morgan", designation: "Owner", email: "taylor@example.com", phone: "+1 555-0102", website: "https://harmony-decor.example", country: "USA", state: "Texas", city: "Houston", product: "Home decor", type: "Retailer", source: "Demo data", status: "Contacted", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString(), emailHistory: [] },
  { id: "demo-3", company: "Mindful Spaces Trading", contact: "Alex Rivera", designation: "Import Coordinator", email: "alex@example.com", phone: "+1 555-0103", website: "https://mindful-trading.example", country: "USA", state: "Texas", city: "Austin", product: "Meditation accessories", type: "Importer", source: "Demo data", status: "Qualified", notes: "Fictional sample record for demonstration.", createdAt: new Date().toISOString(), emailHistory: [] }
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
  return { category: matched.length ? "Potential B2B" : "Needs review", reason: matched.length ? "Business keywords: " + matched.join(", ") : "No clear buyer/business keywords found" };
}
function parseCsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); if (row.some(v => v.trim())) rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  row.push(cell); if (row.some(v => v.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows.shift().map(x => x.trim().toLowerCase());
  return rows.map(values => Object.fromEntries(headers.map((h, i) => [h, (values[i] || "").trim()])));
}
app.get("/api/health", (_req, res) => res.json({ ok: true, name: "ExportPilot API" }));
app.get("/api/leads", (req, res) => {
  const q = String(req.query.q || "").toLowerCase(), status = String(req.query.status || "");
  res.json(readLeads().filter(lead => {
    const haystack = [lead.company, lead.contact, lead.email, lead.product, lead.country, lead.state, lead.city, lead.type].join(" ").toLowerCase();
    return (!q || haystack.includes(q)) && (!status || lead.status === status);
  }).map(lead => ({ ...lead, classification: classifyLead(lead) })));
});
app.get("/api/stats", (_req, res) => {
  const leads = readLeads();
  res.json({ total: leads.length, new: leads.filter(x => x.status === "New").length, contacted: leads.filter(x => x.status === "Contacted").length, qualified: leads.filter(x => x.status === "Qualified").length, needsReview: leads.filter(x => classifyLead(x).category === "Needs review").length });
});
app.post("/api/leads", (req, res) => {
  const body = req.body || {}, required = ["company", "email", "country"];
  const missing = required.filter(key => !String(body[key] || "").trim());
  if (missing.length) return res.status(400).json({ error: "Required fields: " + missing.join(", ") });
  const email = String(body.email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter an email address in a valid format." });
  const leads = readLeads(), domain = normalizeDomain(body.website || "");
  const duplicate = leads.find(x => x.email.toLowerCase() === email || (domain && normalizeDomain(x.website || "") === domain));
  if (duplicate) return res.status(409).json({ error: "Possible duplicate email or website domain.", duplicateId: duplicate.id });
  const lead = { id: crypto.randomUUID(), company: String(body.company).trim(), contact: String(body.contact || "").trim(), designation: String(body.designation || "").trim(), email, phone: String(body.phone || "").trim(), website: String(body.website || "").trim(), country: String(body.country).trim(), state: String(body.state || "").trim(), city: String(body.city || "").trim(), product: String(body.product || "").trim(), type: String(body.type || "Unknown").trim(), source: String(body.source || "Manually added").trim(), status: "New", notes: String(body.notes || "").trim(), createdAt: new Date().toISOString(), emailHistory: [] };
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
app.post("/api/import-leads", (req, res) => {
  const { name, data } = req.body || {};
  if (!name || !String(name).toLowerCase().endsWith(".csv") || !data) return res.status(400).json({ error: "Upload a CSV lead file." });
  const decoded = Buffer.from(String(data), "base64").toString("utf8");
  if (decoded.length > 5 * 1024 * 1024) return res.status(413).json({ error: "CSV must be 5 MB or smaller." });
  const records = parseCsv(decoded);
  if (!records.length) return res.status(400).json({ error: "CSV has no data rows or headers." });
  const leads = readLeads(); let added = 0, skipped = 0;
  for (const row of records) {
    const company = row.company || row["company name"] || "", email = String(row.email || "").toLowerCase(), country = row.country || "";
    if (!company || !country || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { skipped++; continue; }
    const domain = normalizeDomain(row.website || "");
    if (leads.some(x => x.email.toLowerCase() === email || (domain && normalizeDomain(x.website || "") === domain))) { skipped++; continue; }
    leads.unshift({ id: crypto.randomUUID(), company, contact: row.contact || row["contact person"] || "", designation: row.designation || "", email, phone: row.phone || "", website: row.website || "", country, state: row.state || "", city: row.city || "", product: row.product || "", type: row.type || row["business type"] || "Unknown", source: "CSV import: " + path.basename(name), status: "New", notes: row.notes || "", createdAt: new Date().toISOString(), emailHistory: [] });
    added++;
  }
  writeLeads(leads); res.json({ added, skipped, totalRows: records.length });
});
app.delete("/api/leads/:id", (req, res) => {
  const leads = readLeads(), next = leads.filter(x => x.id !== req.params.id);
  if (next.length === leads.length) return res.status(404).json({ error: "Lead not found." });
  writeLeads(next); res.json({ ok: true });
});
app.use((_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`ExportPilot running at http://localhost:${PORT}`));
