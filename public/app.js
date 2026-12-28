const $ = id => document.getElementById(id);
let leads = [], currentHistoryLead = null, discoveryResults = [];
const selectedEmailLeads = new Set();
const statuses = ["New", "Contacted", "Qualified", "Not relevant"];

async function api(url, options = {}) {
  const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...options });
  const raw = await response.text();
  let data;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    const preview = raw.replace(/\s+/g, " ").slice(0, 180);
    throw new Error("The server returned a non-JSON response for " + url + " (HTTP " + response.status + "). Response: " + preview);
  }
  if (!response.ok) throw new Error(data.error || "Request failed (HTTP " + response.status + ")");
  return data;
}
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function fileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });
}
function safeUrl(value = "") {
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; }
  catch { return ""; }
}
function renderDiscovery() {
  const container = $("discoveryResults");
  if (!discoveryResults.length) { container.innerHTML = ""; return; }
  container.innerHTML = '<div class="results-heading"><strong>' + discoveryResults.length + ' businesses found</strong><span>Open each source to verify details</span></div>' +
    discoveryResults.map((item, index) => {
      const source = safeUrl(item.sourceUrl), website = safeUrl(item.website);
      return '<article class="business-result"><div class="business-main"><div class="business-title"><strong>' + escapeHtml(item.company) + '</strong>' +
        (item.businessType ? '<span class="pill">' + escapeHtml(item.businessType) + '</span>' : '') +
        (item.saved ? '<span class="pill good">Already saved</span>' : '') + '</div>' +
        '<p class="business-address">' + escapeHtml(item.address || "Address not listed") + '</p>' +
        '<div class="business-contact"><span>☎ ' + escapeHtml(item.phone || "Phone not listed") + '</span>' +
        (item.email ? '<span>✉ ' + escapeHtml(item.email) + '</span>' : '<span>Email not listed</span>') +
        (website ? '<a href="' + escapeHtml(website) + '" target="_blank" rel="noopener">Website ↗</a>' : '<span>Website not listed</span>') +
        (source ? '<a href="' + escapeHtml(source) + '" target="_blank" rel="noopener">Source listing ↗</a>' : '') + '</div></div>' +
        '<button class="primary save-result" data-save-result="' + index + '" ' + (item.saved ? 'disabled' : '') + '>' + (item.saved ? 'Saved' : '＋ Save buyer') + '</button></article>';
    }).join("");
}
async function checkSearchSetup() {
  try {
    const health = await api("/api/health");
    $("providerStatus").textContent = health.mode === "tavily-api-key" ? "Tavily API connected" : "Tavily API · keyless test mode";
    $("providerStatus").className = "tag connected";
  } catch { $("providerStatus").textContent = "Search setup unavailable"; }
}
async function searchBuyers(event) {
  event.preventDefault();
  const payload = {
    product: $("discoveryProduct").value.trim(),
    country: $("discoveryCountry").value.trim(),
    state: $("discoveryState").value.trim(),
    businessType: $("businessType").value
  };
  if (!payload.product || !payload.country) return;
  const button = $("searchBuyersBtn");
  button.disabled = true; button.textContent = "Searching…";
  $("discoveryMessage").textContent = "Searching free public business listings. This may take a little longer.";
  $("discoveryResults").innerHTML = "";
  try {
    const result = await api("/api/discover", { method: "POST", body: JSON.stringify(payload) });
    discoveryResults = result.results || [];
    $("discoveryMessage").textContent = discoveryResults.length
      ? 'Search completed for: ' + result.query
      : 'No businesses were returned. Try a broader product or location.';
    renderDiscovery();
  } catch (error) {
    discoveryResults = [];
    $("discoveryMessage").textContent = error.message;
  } finally {
    button.disabled = false; button.textContent = "⌕ Search buyers";
  }
}
$("discoveryForm").addEventListener("submit", searchBuyers);
$("discoveryResults").addEventListener("click", async event => {
  const button = event.target.closest("[data-save-result]");
  if (!button) return;
  const item = discoveryResults[Number(button.dataset.saveResult)];
  if (!item) return;
  button.disabled = true; button.textContent = "Saving…";
  try {
    await api("/api/leads", { method: "POST", body: JSON.stringify({
      company: item.company, email: item.email, phone: item.phone, website: item.website,
      country: $("discoveryCountry").value.trim(), state: $("discoveryState").value.trim(),
      product: $("discoveryProduct").value.trim(),
      type: item.businessType || $("businessType").value, source: item.source,
      sourceUrl: item.sourceUrl, notes: "Found through Tavily Search API. Verify buyer relevance and contact details before outreach."
    }) });
    item.saved = true; renderDiscovery(); await refresh();
  } catch (error) {
    button.disabled = false; button.textContent = error.message.includes("already saved") ? "Already saved" : "Try again";
    if (error.message.includes("already saved")) { item.saved = true; renderDiscovery(); }
  }
});
function renderRows() {
  const q = $("searchInput").value.trim().toLowerCase(), status = $("statusFilter").value;
  const shown = leads.filter(lead => {
    const content = [lead.company, lead.contact, lead.email, lead.phone, lead.city, lead.product, lead.country].join(" ").toLowerCase();
    return (!q || content.includes(q)) && (!status || lead.status === status);
  });
  $("resultCount").textContent = shown.length + " records shown";
  updateEmailSelectionCount();
  $("leadRows").innerHTML = shown.length ? shown.map(lead => {
    const fit = lead.classification || { category: "Needs review", reason: "Review manually" };
    const statusOptions = statuses.map(s => '<option ' + (lead.status === s ? "selected" : "") + '>' + s + '</option>').join("");
    const source = safeUrl(lead.sourceUrl), website = safeUrl(lead.website);
    const emailCell = lead.email ? '<a class="email-link" href="#" data-email="' + escapeHtml(lead.id) + '">' + escapeHtml(lead.email) + '</a>' : '<small>Not listed</small>';
    return '<tr><td>' + (lead.email ? '<input type="checkbox" data-select-lead="' + escapeHtml(lead.id) + '" ' + (selectedEmailLeads.has(lead.id) ? 'checked' : '') + '>' : '') + '</td><td><strong>' + escapeHtml(lead.company) + '</strong><small>' + escapeHtml(lead.contact || "Contact not listed") + (lead.designation ? " · " + escapeHtml(lead.designation) : "") + '</small></td>' +
      '<td>' + escapeHtml([lead.city, lead.state, lead.country].filter(Boolean).join(", ")) + '</td><td>' + escapeHtml(lead.phone || "Not listed") + '</td><td>' + emailCell + '</td>' +
      '<td>' + (website ? '<a class="email-link" href="' + escapeHtml(website) + '" target="_blank" rel="noopener">Website ↗</a>' : '<small>No website</small>') +
      (source ? '<small><a href="' + escapeHtml(source) + '" target="_blank" rel="noopener">Source ↗</a></small>' : '') + '</td>' +
      '<td><span class="pill ' + (fit.category === "Potential B2B" ? "good" : "warn") + '">' + escapeHtml(fit.category) + '</span><small title="' + escapeHtml(fit.reason) + '">' + escapeHtml(fit.reason) + '</small></td>' +
      '<td><select class="status-select" data-status="' + escapeHtml(lead.id) + '">' + statusOptions + '</select></td>' +
      '<td><button class="secondary history-btn" data-history="' + escapeHtml(lead.id) + '">History (' + ((lead.emailHistory || []).length) + ')</button></td>' +
      '<td><button class="delete-btn" data-delete="' + escapeHtml(lead.id) + '" title="Delete lead">×</button></td></tr>';
  }).join("") : '<tr><td colspan="10" class="empty">No saved buyers yet. Search for businesses above.</td></tr>';
}
function updateEmailSelectionCount() {
  const count = leads.filter(lead => lead.email && selectedEmailLeads.has(lead.id)).length;
  $("emailSelectionCount").textContent = count + " recipients selected";
}
async function refresh() {
  const [nextLeads, stats] = await Promise.all([api("/api/leads"), api("/api/stats")]);
  leads = nextLeads;
  for (const id of [...selectedEmailLeads]) if (!nextLeads.some(lead => lead.id === id && lead.email)) selectedEmailLeads.delete(id);
  $("totalStat").textContent = stats.total; $("newStat").textContent = stats.new;
  $("contactedStat").textContent = stats.contacted; $("qualifiedStat").textContent = stats.qualified;
  renderRows();
}
async function refreshPresentation() {
  const p = await api("/api/presentation");
  $("pdfStatus").innerHTML = p.uploaded
    ? 'Uploaded: <strong>' + escapeHtml(p.name) + '</strong> · <a href="' + escapeHtml(p.url) + '" target="_blank" rel="noopener">View / download PDF</a>'
    : "No presentation uploaded.";
}

$("selectEmailBuyersBtn").addEventListener("click", () => { leads.filter(lead => lead.email).forEach(lead => selectedEmailLeads.add(lead.id)); renderRows(); });
$("clearEmailSelectionBtn").addEventListener("click", () => { selectedEmailLeads.clear(); renderRows(); });
$("selectVisibleEmailBuyers").addEventListener("change", event => {
  const q = $("searchInput").value.trim().toLowerCase(), status = $("statusFilter").value;
  leads.filter(lead => lead.email && (!q || [lead.company, lead.contact, lead.email, lead.phone, lead.city, lead.product, lead.country].join(" ").toLowerCase().includes(q)) && (!status || lead.status === status)).forEach(lead => event.target.checked ? selectedEmailLeads.add(lead.id) : selectedEmailLeads.delete(lead.id));
  renderRows();
});
$("openGmailBulkBtn").addEventListener("click", () => {
  const recipients = leads.filter(lead => lead.email && selectedEmailLeads.has(lead.id));
  if (!recipients.length) { alert("Select at least one saved buyer with an email address."); return; }
  if (recipients.length > 50) { alert("Please send batches of 50 recipients or fewer."); return; }
  const subject = $("bulkEmailSubject").value.trim(), body = $("bulkEmailBody").value.trim();
  if (!subject || !body) { alert("Enter both an email subject and message."); return; }
  if (!confirm("Open Gmail with " + recipients.length + " selected buyers in BCC? You will review and send the email in Gmail.")) return;
  const bcc = recipients.map(lead => lead.email.trim()).join(",");
  const url = "https://mail.google.com/mail/?view=cm&fs=1&bcc=" + encodeURIComponent(bcc) + "&su=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  window.open(url, "_blank", "noopener");
});

$("searchInput").addEventListener("input", renderRows);
$("statusFilter").addEventListener("change", renderRows);
$("addLeadBtn").addEventListener("click", () => $("leadDialog").showModal());
["closeDialog", "cancelDialog"].forEach(id => $(id).addEventListener("click", () => $("leadDialog").close()));
$("leadForm").addEventListener("submit", async event => {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
  try {
    await api("/api/leads", { method: "POST", body: JSON.stringify(payload) });
    event.currentTarget.reset(); $("formMessage").textContent = ""; $("leadDialog").close(); await refresh();
  } catch (error) { $("formMessage").textContent = error.message; }
});
$("leadRows").addEventListener("change", async event => {
  const selectedId = event.target.dataset.selectLead;
  if (selectedId) { if (event.target.checked) selectedEmailLeads.add(selectedId); else selectedEmailLeads.delete(selectedId); updateEmailSelectionCount(); return; }
  const id = event.target.dataset.status; if (!id) return;
  try { await api("/api/leads/" + encodeURIComponent(id) + "/outreach", { method: "PATCH", body: JSON.stringify({ status: event.target.value }) }); await refresh(); }
  catch (error) { alert(error.message); }
});
$("leadRows").addEventListener("click", async event => {
  const emailId = event.target.dataset.email;
  if (emailId) {
    event.preventDefault();
    const lead = leads.find(x => x.id === emailId); if (!lead || !lead.email) return;
    const subject = "Product enquiry: " + (lead.product || "our products");
    const body = "Hello " + (lead.contact || "there") + ",\n\nI am reaching out from [Your Company], an exporter based in India. We would like to introduce our " + (lead.product || "product range") + " and explore whether it may fit " + lead.company + "'s requirements.\n\nPlease find our product presentation attached, and let me know if you would like pricing details.\n\nRegards,\n[Your Name]\n[Your Company]";
    try { await api("/api/leads/" + encodeURIComponent(emailId) + "/history", { method: "POST", body: JSON.stringify({ subject, outcome: "Draft prepared", notes: "Email draft opened. Attach the uploaded PDF manually before sending." }) }); await refresh(); }
    catch (error) { alert(error.message); }
    window.location.href = "mailto:" + encodeURIComponent(lead.email) + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    return;
  }
  const historyId = event.target.dataset.history;
  if (historyId) { await openHistory(historyId); return; }
  const id = event.target.dataset.delete;
  if (id && confirm("Delete this buyer?")) {
    try { await api("/api/leads/" + encodeURIComponent(id), { method: "DELETE" }); await refresh(); }
    catch (error) { alert(error.message); }
  }
});
async function openHistory(id) {
  const lead = leads.find(x => x.id === id); if (!lead) return;
  currentHistoryLead = id; $("historyLeadId").value = id; $("historyTitle").textContent = "Email history — " + lead.company;
  $("historySubject").value = ""; $("historyNotes").value = "";
  await loadHistory(); $("historyDialog").showModal();
}
async function loadHistory() {
  const items = await api("/api/leads/" + encodeURIComponent(currentHistoryLead) + "/history");
  $("historyList").innerHTML = items.length ? '<h4>Activity log</h4>' + items.map(item => '<article><strong>' + escapeHtml(item.outcome) + '</strong><small>' + new Date(item.date).toLocaleString() + '</small><p>' + escapeHtml(item.subject) + '</p><p>' + escapeHtml(item.notes) + '</p></article>').join("") : '<p class="hint">No email activity recorded for this buyer yet.</p>';
}
["closeHistory", "cancelHistory"].forEach(id => $(id).addEventListener("click", () => $("historyDialog").close()));
$("historyForm").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await api("/api/leads/" + encodeURIComponent(currentHistoryLead) + "/history", { method: "POST", body: JSON.stringify({ subject: $("historySubject").value, outcome: $("historyOutcome").value, notes: $("historyNotes").value }) });
    $("historySubject").value = ""; $("historyNotes").value = ""; await loadHistory(); await refresh();
  } catch (error) { alert(error.message); }
});
$("uploadPdfBtn").addEventListener("click", async () => {
  const file = $("pdfInput").files[0]; if (!file) { $("pdfStatus").textContent = "Choose a PDF first."; return; }
  if (file.size > 8 * 1024 * 1024) { $("pdfStatus").textContent = "PDF must be 8 MB or smaller."; return; }
  try {
    $("pdfStatus").textContent = "Uploading…";
    const result = await api("/api/presentation", { method: "POST", body: JSON.stringify({ name: file.name, data: await fileBase64(file) }) });
    $("pdfStatus").innerHTML = 'Uploaded: <strong>' + escapeHtml(result.name) + '</strong> · <a href="' + escapeHtml(result.url) + '" target="_blank" rel="noopener">View / download PDF</a>';
  } catch (error) { $("pdfStatus").textContent = error.message; }
});
refresh().catch(error => { $("leadRows").innerHTML = '<tr><td colspan="9" class="empty">' + escapeHtml(error.message) + '</td></tr>'; });
refreshPresentation().catch(error => { $("pdfStatus").textContent = error.message; });
checkSearchSetup();
