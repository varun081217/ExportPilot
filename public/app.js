const $ = (id) => document.getElementById(id);
let leads = [];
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
function renderRows() {
  const q = $("searchInput").value.trim().toLowerCase();
  const status = $("statusFilter").value;
  const shown = leads.filter(lead => {
    const content = [lead.company, lead.contact, lead.email, lead.city, lead.product, lead.country].join(" ").toLowerCase();
    return (!q || content.includes(q)) && (!status || lead.status === status);
  });
  $("resultCount").textContent = shown.length + " records shown";
  $("leadRows").innerHTML = shown.length ? shown.map(lead => {
    const fit = lead.classification || { category: "Needs review", reason: "Review manually" };
    const statusOptions = statuses.map(s => '<option ' + (lead.status === s ? "selected" : "") + '>' + s + '</option>').join("");
    const subject = "Product enquiry: " + (lead.product || "our products");
    const body = "Hello " + (lead.contact || "there") + ",\n\nI am reaching out from [Your Company], an exporter based in India. We would like to introduce our " + (lead.product || "product range") + " and explore whether it may fit " + lead.company + "'s requirements.\n\nMay I share our catalogue and pricing details with you?\n\nRegards,\n[Your Name]\n[Your Company]";
    const mailto = "mailto:" + encodeURIComponent(lead.email) + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    return '<tr><td><strong>' + escapeHtml(lead.company) + '</strong><small>' + escapeHtml(lead.contact || "Contact not listed") + (lead.designation ? " · " + escapeHtml(lead.designation) : "") + '</small></td><td>' + escapeHtml([lead.city, lead.state, lead.country].filter(Boolean).join(", ")) + '</td><td>' + escapeHtml(lead.type || "Unspecified") + '</td><td><a class="email-link" href="' + mailto + '">' + escapeHtml(lead.email) + '</a></td><td><span class="pill ' + (fit.category === "Potential B2B" ? "good" : "warn") + '">' + escapeHtml(fit.category) + '</span><small title="' + escapeHtml(fit.reason) + '">' + escapeHtml(fit.reason) + '</small></td><td><select class="status-select" data-status="' + escapeHtml(lead.id) + '">' + statusOptions + '</select></td><td><button class="delete-btn" data-delete="' + escapeHtml(lead.id) + '" title="Delete lead">×</button></td></tr>';
  }).join("") : '<tr><td colspan="7" class="empty">No matching buyers. Try another search or add a record.</td></tr>';
}
async function refresh() {
  const [nextLeads, stats] = await Promise.all([api("/api/leads"), api("/api/stats")]);
  leads = nextLeads;
  $("totalStat").textContent = stats.total;
  $("newStat").textContent = stats.new;
  $("contactedStat").textContent = stats.contacted;
  $("qualifiedStat").textContent = stats.qualified;
  renderRows();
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
    event.currentTarget.reset();
    $("formMessage").textContent = "";
    $("leadDialog").close();
    await refresh();
  } catch (error) { $("formMessage").textContent = error.message; }
});
$("leadRows").addEventListener("change", async event => {
  const id = event.target.dataset.status;
  if (!id) return;
  try { await api("/api/leads/" + encodeURIComponent(id) + "/outreach", { method: "PATCH", body: JSON.stringify({ status: event.target.value }) }); await refresh(); }
  catch (error) { alert(error.message); }
});
$("leadRows").addEventListener("click", async event => {
  const id = event.target.dataset.delete;
  if (!id || !confirm("Delete this lead?")) return;
  try { await api("/api/leads/" + encodeURIComponent(id), { method: "DELETE" }); await refresh(); }
  catch (error) { alert(error.message); }
});
$("exportBtn").addEventListener("click", () => {
  const columns = ["company", "contact", "designation", "email", "phone", "website", "country", "state", "city", "product", "type", "source", "status", "notes"];
  const csv = [columns.join(","), ...leads.map(lead => columns.map(key => '"' + String(lead[key] || "").replace(/"/g, '""') + '"').join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = "exportpilot-leads.csv"; link.click(); URL.revokeObjectURL(url);
});
refresh().catch(error => { $("leadRows").innerHTML = '<tr><td colspan="7" class="empty">' + escapeHtml(error.message) + '</td></tr>'; });
