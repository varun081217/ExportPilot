const $ = (id) => document.getElementById(id);
let leads = [], currentHistoryLead = null;
const statuses = ["New", "Contacted", "Qualified", "Not relevant"];
async function api(url, options = {}) {
  const response = await fetch(url, { headers: { "Content-Type": "application/json" }, ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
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
function renderRows() {
  const q = $("searchInput").value.trim().toLowerCase(), status = $("statusFilter").value;
  const shown = leads.filter(lead => {
    const content = [lead.company, lead.contact, lead.email, lead.city, lead.product, lead.country].join(" ").toLowerCase();
    return (!q || content.includes(q)) && (!status || lead.status === status);
  });
  $("resultCount").textContent = shown.length + " records shown";
  $("leadRows").innerHTML = shown.length ? shown.map(lead => {
    const fit = lead.classification || { category: "Needs review", reason: "Review manually" };
    const statusOptions = statuses.map(s => '<option ' + (lead.status === s ? "selected" : "") + '>' + s + '</option>').join("");
    return '<tr><td><strong>' + escapeHtml(lead.company) + '</strong><small>' + escapeHtml(lead.contact || "Contact not listed") + (lead.designation ? " · " + escapeHtml(lead.designation) : "") + '</small></td><td>' + escapeHtml([lead.city, lead.state, lead.country].filter(Boolean).join(", ")) + '</td><td>' + escapeHtml(lead.type || "Unspecified") + '</td><td><a class="email-link" href="#" data-email="' + escapeHtml(lead.id) + '">' + escapeHtml(lead.email) + '</a></td><td><span class="pill ' + (fit.category === "Potential B2B" ? "good" : "warn") + '">' + escapeHtml(fit.category) + '</span><small title="' + escapeHtml(fit.reason) + '">' + escapeHtml(fit.reason) + '</small></td><td><select class="status-select" data-status="' + escapeHtml(lead.id) + '">' + statusOptions + '</select></td><td><button class="secondary history-btn" data-history="' + escapeHtml(lead.id) + '">History (' + ((lead.emailHistory || []).length) + ')</button></td><td><button class="delete-btn" data-delete="' + escapeHtml(lead.id) + '" title="Delete lead">×</button></td></tr>';
  }).join("") : '<tr><td colspan="8" class="empty">No matching buyers. Try another search or add a record.</td></tr>';
}
async function refresh() {
  const [nextLeads, stats] = await Promise.all([api("/api/leads"), api("/api/stats")]);
  leads = nextLeads;
  $("totalStat").textContent = stats.total; $("newStat").textContent = stats.new;
  $("contactedStat").textContent = stats.contacted; $("qualifiedStat").textContent = stats.qualified;
  renderRows();
}
async function refreshPresentation() {
  const p = await api("/api/presentation");
  $("pdfStatus").innerHTML = p.uploaded
    ? 'Uploaded: <strong>' + escapeHtml(p.name) + '</strong> · <a href="' + encodeURI(p.url) + '" target="_blank" rel="noopener">View / download PDF</a>'
    : "No presentation uploaded.";
}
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
  const id = event.target.dataset.status; if (!id) return;
  try { await api("/api/leads/" + encodeURIComponent(id) + "/outreach", { method: "PATCH", body: JSON.stringify({ status: event.target.value }) }); await refresh(); }
  catch (error) { alert(error.message); }
});
$("leadRows").addEventListener("click", async event => {
  const emailId = event.target.dataset.email;
  if (emailId) {
    event.preventDefault();
    const lead = leads.find(x => x.id === emailId); if (!lead) return;
    const subject = "Product enquiry: " + (lead.product || "our products");
    const body = "Hello " + (lead.contact || "there") + ",\n\nI am reaching out from [Your Company], an exporter based in India. We would like to introduce our " + (lead.product || "product range") + " and explore whether it may fit " + lead.company + "'s requirements.\n\nPlease find our product presentation attached, and let me know if you would like pricing details.\n\nRegards,\n[Your Name]\n[Your Company]";
    try { await api("/api/leads/" + encodeURIComponent(emailId) + "/history", { method: "POST", body: JSON.stringify({ subject, outcome: "Draft prepared", notes: "Personalized email draft opened. Attach the uploaded PDF manually before sending." }) }); await refresh(); }
    catch (error) { alert(error.message); }
    window.location.href = "mailto:" + encodeURIComponent(lead.email) + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    return;
  }
  const historyId = event.target.dataset.history;
  if (historyId) { await openHistory(historyId); return; }
  const id = event.target.dataset.delete;
  if (id && confirm("Delete this lead?")) {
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
    $("pdfStatus").innerHTML = 'Uploaded: <strong>' + escapeHtml(result.name) + '</strong> · <a href="' + encodeURI(result.url) + '" target="_blank" rel="noopener">View / download PDF</a>';
  } catch (error) { $("pdfStatus").textContent = error.message; }
});
$("importCsvBtn").addEventListener("click", async () => {
  const file = $("csvInput").files[0]; if (!file) { $("csvStatus").textContent = "Choose a CSV file first."; return; }
  if (file.size > 5 * 1024 * 1024) { $("csvStatus").textContent = "CSV must be 5 MB or smaller."; return; }
  try {
    $("csvStatus").textContent = "Importing…";
    const result = await api("/api/import-leads", { method: "POST", body: JSON.stringify({ name: file.name, data: await fileBase64(file) }) });
    $("csvStatus").textContent = "Imported " + result.added + " leads; skipped " + result.skipped + " of " + result.totalRows + " rows (invalid or duplicate).";
    $("csvInput").value = ""; await refresh();
  } catch (error) { $("csvStatus").textContent = error.message; }
});
$("exportBtn").addEventListener("click", () => {
  const columns = ["company", "contact", "designation", "email", "phone", "website", "country", "state", "city", "product", "type", "source", "status", "notes"];
  const csv = [columns.join(","), ...leads.map(lead => columns.map(key => '"' + String(lead[key] || "").replace(/"/g, '""') + '"').join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "exportpilot-leads.csv"; link.click(); URL.revokeObjectURL(url);
});
refresh().catch(error => { $("leadRows").innerHTML = '<tr><td colspan="8" class="empty">' + escapeHtml(error.message) + '</td></tr>'; });
refreshPresentation().catch(error => { $("pdfStatus").textContent = error.message; });
