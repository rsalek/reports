import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const header = index.match(/<header class="bv-header">[\s\S]*?<\/header>/)?.[0];
if (!header) throw new Error("Missing primary navigation on the library index");
const section = header.match(/<a href="(\/[^"]+\/)" aria-current="page">([^<]+)<\/a>/);
if (!section) throw new Error("Missing current library link");
const [, href, label] = section;
const assets = '<link rel="stylesheet" href="/assets/navigation.css">\n  <script src="/assets/navigation.js" defer></script>';

export function withNavigation(html, page) {
  const trail = `<nav class="bv-breadcrumb" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="${href}">${label}</a></li><li aria-current="page">${page}</li></ol></nav>`;
  const block = `<!-- bv-navigation:start -->
  ${header.replace('aria-current="page"', 'aria-current="location"')}
  ${trail}
  <!-- bv-navigation:end -->`;
  if (!html.includes(assets)) html = html.replace(/<\/head>/i, () => `  ${assets}\n</head>`);
  if (html.includes("<!-- bv-navigation:start -->")) {
    return html.replace(/<!-- bv-navigation:start -->[\s\S]*?<!-- bv-navigation:end -->/, () => block);
  }
  return html.replace(/<body\b[^>]*>(?:\s*<a class="skip(?:-link)?"[^>]*>[^<]*<\/a>)?/i,
    (opening) => `${opening}\n  ${block}`);
}
