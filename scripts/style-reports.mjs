import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { withNavigation } from "./navigation.mjs";

const root = new URL("../", import.meta.url);

const directories = {
  docs: (html) => html.includes('class="page"') && html.includes('class="kicker"')
    ? "monitor"
    : /<(header class="topbar"|header class="report-header")/.test(html) ? "company" : "legacy",
  kpi: (html) => html.includes('<main class="narrative"') ? "thesis" : "dashboard",
  thesis: () => "thesis",
  archive: () => "archive",
};
const originalWordmark = /<img src="\/assets\/brand\/biotechvision-(?:wordmark|logo-dark)\.svg" alt="BiotechVision" height="22">/g;
const wordmark = '<span class="bv-report-wordmark">Biotech<span>Vision</span></span>';
const stylesheet = '<link rel="stylesheet" href="../assets/report.css">';
const masthead = '<a class="bv-home" href="/">' + wordmark + '</a>';
const navigation = '<nav class="bv-report-back" aria-label="BiotechVision"><a href="/">BiotechVision</a><a href="../">Reports library</a></nav>';

for (const [directory, getLayout] of Object.entries(directories)) {
  const folder = new URL(`${directory}/`, root);
  if (directory === "archive" && !existsSync(folder)) continue;
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".html"))) {
    const path = fileURLToPath(new URL(encodeURIComponent(file), folder));
    const original = readFileSync(path, "utf8");
    const layout = getLayout(original);
    if (!/<html\b[^>]*>/i.test(original) || !/<\/head>/i.test(original) || !/<body\b[^>]*>/i.test(original)) {
      throw new Error(`Missing HTML root or head in ${directory}/${file}`);
    }
    let html = original
      .replaceAll('class="bv-home" href="https://biotechvision.co.uk/"', 'class="bv-home" href="/"')
      .replace(originalWordmark, wordmark)
      .replace(/<html\b([^>]*)>/i, (_, attributes) =>
        `<html${attributes.replace(/ data-bv-report="[^"]+"/, "")} data-bv-report="${layout}">`)
      .replace(/^[ \t]*<link rel="stylesheet" href="\.\.\/assets\/report\.css">\r?\n/m, "")
      .replace(/([ \t]*)<\/head>/i, (_, indent, offset, document) => {
        const prefix = document.slice(0, offset).endsWith("\n") ? "" : "\n";
        return `${prefix}${indent}  ${stylesheet}\n${indent}</head>`;
      });
    // Preserve the report body and scripts while adding library navigation to
    // documents that lack an existing masthead.
    if (!html.includes(navigation) && layout === "monitor") {
      html = html.replace(/<main class="page">/, (tag) => `${tag}\n  ${navigation}`);
    }
    if (layout === "legacy" && !html.includes(navigation)) {
      html = html.replace(/<body\b[^>]*>(?:\s*<!-- legacy-format-label:start -->[\s\S]*?<!-- legacy-format-label:end -->)?/i,
        (tag) => `${tag}\n  ${navigation}`);
    }
    if (!html.includes('class="bv-home"') && ["company", "dashboard", "thesis"].includes(layout)) {
      html = html.replace(/<header class="(?:topbar|thesis-topbar)">\s*(<a\b[^>]*>[\s\S]*?<\/a>)/,
        (match, link) => match.replace(link, `<div class="bv-home-cluster">${masthead}${link}</div>`));
    }
    if (!html.includes(stylesheet)) throw new Error(`Style missing from ${directory}/${file}`);
    // Nested reports restart their heading numbering. Shift their whole outline once.
    if ((html.match(/<h1\b/gi) || []).length > 1) {
      let titles = 0;
      html = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\2>/gi,
        (tag, raw, level, attributes, body) => {
          if (!level) return tag;
          if (level === "1") titles++;
          if (titles < 2) return tag;
          const next = Math.min(Number(level) + 1, 6);
          return `<h${next}${attributes}>${body}</h${next}>`;
        });
    }
    const labels = { docs: "Report", thesis: "Thesis", kpi: "KPI monitor", archive: "Archive" };
    html = withNavigation(html, layout === "thesis" ? "Thesis" : labels[directory], `${directory}/${file}`);
    if (html !== original) writeFileSync(path, html);
  }
}

// Refresh the viewer from public templates without regenerating private wiki data.
for (const file of ["app.js", "styles.css"]) {
  writeFileSync(new URL("wiki/assets/" + file, root), readFileSync(new URL("scripts/wiki-viewer/" + file, root)));
}
for (const [directory, label] of [["help", "Research methodology"], ["wiki", "Stock research wiki"]]) {
  const path = new URL(`${directory}/index.html`, root);
  const original = readFileSync(path, "utf8");
  const source = directory === "wiki" ? readFileSync(new URL("scripts/wiki-viewer/index.html", root), "utf8") : original;
  const html = withNavigation(source, label);
  if (html !== original) writeFileSync(path, html);
}
