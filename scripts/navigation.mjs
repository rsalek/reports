import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const header = index.match(/<header class="bv-header">[\s\S]*?<\/header>/)?.[0];
if (!header) throw new Error("Missing primary navigation on the library index");
const section = header.match(/<a href="(\/[^"]+\/)" aria-current="page">([^<]+)<\/a>/);
if (!section) throw new Error("Missing current library link");
const [, href, label] = section;
const assets = '<link rel="stylesheet" href="/assets/navigation.css">\n  <script src="/assets/navigation.js" defer></script>';

const footer = index.match(/<footer class="bv-footer">[\s\S]*?<\/footer>/)[0];
const catalogue = JSON.parse(readFileSync(new URL("el-nino.json", import.meta.url), "utf8"));
const dateLabel = date => new Date(date).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" });

export function withNavigation(html, page, file = "") {
  const position = catalogue.findIndex(item => item.href === href + file);
  const edition = catalogue[position];
  let links = "";
  let activeHeader = header.replace('aria-current="page"', 'aria-current="location"');
  if (edition) {
    activeHeader = header.replace(' aria-current="page"', "").replace('href="/el-nino/"', 'href="/el-nino/" aria-current="location"');
    page = dateLabel(edition.date);
    const older = catalogue[position + 1];
    const newer = catalogue[position - 1];
    links = `<nav class="bv-editions" aria-label="Edition navigation">${[
      older && `<a rel="prev" href="${older.href}">Previous · ${dateLabel(older.date)}</a>`,
      '<a href="/el-nino/#archive">El Niño archive</a>',
      newer && `<a rel="next" href="${newer.href}">Next · ${dateLabel(newer.date)}</a>`
    ].filter(Boolean).join("")}</nav>\n`;
  }
  const parent = edition ? '<a href="/el-nino/">El Niño Commodity Monitor</a>' : `<a href="${href}">${label}</a>`;
  const end = `<!-- bv-end:start -->\n${links}${footer}\n<!-- bv-end:end -->`;
  html = html.includes("<!-- bv-end:start -->")
    ? html.replace(/<!-- bv-end:start -->[\s\S]*?<!-- bv-end:end -->/, () => end)
    : html.replace(/<\/body>/i, () => end + "\n</body>");
  const trail = `<nav class="bv-breadcrumb" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li>${parent}</li><li aria-current="page">${page}</li></ol></nav>`;
  const block = `<!-- bv-navigation:start -->
  ${activeHeader}
  ${trail}
  <!-- bv-navigation:end -->`;
  if (!html.includes(assets)) html = html.replace(/<\/head>/i, () => `  ${assets}\n</head>`);
  if (html.includes("<!-- bv-navigation:start -->")) {
    return html.replace(/<!-- bv-navigation:start -->[\s\S]*?<!-- bv-navigation:end -->/, () => block);
  }
  return html.replace(/<body\b[^>]*>(?:\s*<a class="skip(?:-link)?"[^>]*>[^<]*<\/a>)?/i,
    (opening) => `${opening}\n  ${block}`);
}
