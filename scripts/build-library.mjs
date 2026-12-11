import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "data", "library.json");
const indexPath = path.join(root, "index.html");
const data = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

const wiki = JSON.parse(fs.readFileSync(path.join(root, "wiki/data/graph.json"), "utf8"));
const reports = data.reports.filter(item => item.ticker !== "ENSO")
  .sort((a, b) => b.date.localeCompare(a.date));

function dateLabel(value) {
  return new Date(value + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

function rating(stance) {
  const text = stance.replaceAll("_", " ").replace(/\s*\/\s*/g, " / ")
    .replace("WAIT FOR OPERATING PROOF", "AWAITING OPERATING EVIDENCE");
  return text[0].toUpperCase() + text.slice(1).toLowerCase();
}

function tone(stance) {
  if (stance === "NO_BUY" || stance.startsWith("Watchlist")) return "amber";
  const value = stance.toLowerCase();
  if (value.includes("sell") || value.includes("avoid")) return "red";
  if (value.includes("hold") || value.includes("watch")) return "blue";
  if (value.includes("buy")) return "green";
  return "amber";
}

function sourceUrl(relativePath) {
  return `https://github.com/rsalek/reports/blob/main/${relativePath}`;
}

function addFreshness(item, baseline, newer) {
  const file = path.join(root, item.url);
  const original = fs.readFileSync(file, "utf8");
  const html = original.replace(/<p class="bv-freshness">.*?<\/p>\n?/, "");
  const update = newer ? ` · <a href="../${escapeHtml(newer.url)}">Later report · ${dateLabel(newer.date)}</a>` : "";
  const note = `<p class="bv-freshness">${escapeHtml(baseline)}${update}</p>`;
  const result = html.replace(/<h1\b/i, tag => note + "\n" + tag);
  if (!result.includes(note)) throw new Error("Missing KPI title in " + item.url);
  if (result !== original) fs.writeFileSync(file, result);
}

function card(item, kind) {
  const report = kind === "report";
  const assessment = report ? rating(item.stance) : "";
  const detailed = assessment.length > 32;
  const period = item.phase && !/^Phase \d+$/.test(item.phase) ? item.phase : "Investment assessment";
  const baseline = report ? "" : item.baseline.replace(/\d{4}-\d{2}-\d{2}/g, dateLabel);
  const fields = report
    ? ["Published " + dateLabel(item.date), period, detailed ? "" : "Rating: " + assessment]
    : [baseline, item.valuation];
  const metadata = fields.filter(Boolean).map(field => `<span class="pill">${escapeHtml(field)}</span>`).join("");
  const primaryLabel = report ? "Read report" : "View KPI monitor";
  const newer = report ? null : reports.find(entry => entry.ticker === item.ticker && entry.date > item.date);
  const links = new Map();
  if (newer) links.set(newer.url, "Later report · " + dateLabel(newer.date));
  if (item.related_url && !links.has(item.related_url)) links.set(item.related_url, item.related_label);
  if (item.thesis_url) links.set(item.thesis_url, "Read thesis");
  const related = Array.from(links, ([url, label]) =>
    `<a class="link-btn" href="${escapeHtml(url)}">${escapeHtml(label)}</a>`).join("");
  if (!report) addFreshness(item, baseline, newer);
  const summary = item.summary.replace("Decision-first operating research with intrinsic scenarios; market-price comparisons are on demand only.", "Operating performance and valuation scenarios. Market prices are compared on request.")
    .replace("A quality-gated report on", "An assessment of").replace("the proof required", "the evidence needed");
  return `        <article class="card" data-format-status="${escapeHtml(item.format_status)}">
          <div class="card-top"><div><span class="ticker ${tone(item.stance)}">${escapeHtml(item.ticker)}</span><h3>${escapeHtml(item.company.replace(/KPI Monitor$/, "KPI monitor"))}</h3></div></div>
          <div class="meta">${metadata}</div>
          <div class="summary">${escapeHtml(summary)}${report && detailed ? `<p>Assessment: ${escapeHtml(assessment)}</p>` : ""}</div>
          <div class="card-actions"><a class="link-btn primary" href="${escapeHtml(item.url)}">${primaryLabel}</a>${related}<a class="link-btn" href="${sourceUrl(item.url)}">View HTML source</a></div>
        </article>`;
}

function replaceBlock(document, name, content) {
  const start = `<!-- library:${name}:start -->`;
  const end = `<!-- library:${name}:end -->`;
  const pattern = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!pattern.test(document)) throw new Error(`Missing generated block: ${name}`);
  return document.replace(pattern, () => `${start}\n${content}\n        ${end}`);
}

function labelLegacyPage(relativePath) {
  const filePath = path.join(root, relativePath);
  if (!fs.existsSync(filePath)) throw new Error(`Missing legacy artifact: ${relativePath}`);
  let document = fs.readFileSync(filePath, "utf8");
  const label = '<!-- legacy-format-label:start --><div role="note" style="position:relative;z-index:9999;padding:9px 16px;background:#fff7df;border-bottom:1px solid #e5c76b;color:#664d03;font:600 13px/1.4 system-ui,sans-serif;text-align:center">Archived report. The assessment reflects the evidence available at publication.</div><!-- legacy-format-label:end -->';
  const pattern = /<!-- legacy-format-label:start -->[\s\S]*?<!-- legacy-format-label:end -->/;
  if (pattern.test(document)) document = document.replace(pattern, label);
  else document = document.replace(/<body([^>]*)>/i, `<body$1>${label}`);
  fs.writeFileSync(filePath, document);
}

const allItems = [...data.reports, ...data.kpis];
for (const item of allItems) {
  if (!item.ticker || !item.company || !item.url || !["current", "legacy"].includes(item.format_status)) {
    throw new Error(`Invalid library item: ${JSON.stringify(item)}`);
  }
  if (!fs.existsSync(path.join(root, item.url))) throw new Error(`Missing artifact: ${item.url}`);
}

let index = fs.readFileSync(indexPath, "utf8");
const currentReports = reports.filter((item) => item.format_status === "current");
const legacyReports = reports.filter((item) => item.format_status === "legacy");
index = replaceBlock(index, "reports", currentReports.map((item) => card(item, "report")).join("\n\n"));
index = replaceBlock(index, "kpis", [...data.kpis].sort((a, b) => b.date.localeCompare(a.date)).map((item) => card(item, "kpi")).join("\n\n"));
index = replaceBlock(index, "legacy-reports", legacyReports.map((item) => card(item, "report")).join("\n\n"));
index = index.replace(/(<dd class="value" data-library-metric="reports">)\d+(<\/dd>)/, `$1${reports.length}$2`);
index = index.replace(/(<dd class="value" data-library-metric="kpis">)\d+(<\/dd>)/, `$1${data.kpis.length}$2`);
index = index.replace(/(<dd class="value" data-library-metric="wiki">)\d+(<\/dd>)/, `$1${wiki.nodes.length}$2`);
index = index.replace(/<span data-wiki-date>.*?<\/span>/, `<span data-wiki-date>Last updated ${dateLabel(wiki.stats.latestUpdated)}.</span>`);
index = index.replace(/(<dd class="value" data-library-metric="companies">)\d+(<\/dd>)/, `$1${new Set([...reports, ...data.kpis].map((item) => item.ticker)).size}$2`);
fs.writeFileSync(indexPath, index);

for (const item of allItems.filter((entry) => entry.format_status === "legacy")) {
  labelLegacyPage(item.url);
  if (item.related_url && !item.related_url.startsWith("http")) labelLegacyPage(item.related_url);
}
console.log(`Built ${reports.length} reports and ${data.kpis.length} KPI cards from data/library.json`);

await import("./style-reports.mjs");
