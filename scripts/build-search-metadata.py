"""Add search metadata to the HTML files in the Reports Pages artifact."""

import json
import re
import sys
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote
from xml.etree import ElementTree as ET

BASE = "https://biotechvision.co.uk/reports/"
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"

# The affected documents are one level below the Reports library. Retain any
# fragment or query suffix and leave links to other index files intact.
REPORTS_INDEX_LINK = re.compile(
    r"""(<a\b[^>]*?\shref\s*=\s*["'])(?:\.\./index\.html|/reports/index\.html)(?=["'?#])""",
    re.IGNORECASE,
)


class Head(HTMLParser):
    def __init__(self, document):
        super().__init__()
        self.in_head = False
        self.canonicals = []
        self.indexable = True
        self.feed(document)

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "head":
            self.in_head = True
        if not self.in_head:
            return
        if tag == "link" and "canonical" in (attrs.get("rel") or "").lower().split():
            self.canonicals.append(attrs.get("href"))
        if tag == "meta":
            if (attrs.get("http-equiv") or "").lower() == "refresh":
                self.indexable = False
            if (attrs.get("name") or "").lower() in {"robots", "googlebot"}:
                directives = re.split(r"[\s,]+", (attrs.get("content") or "").lower())
                if {"noindex", "none"}.intersection(directives):
                    self.indexable = False

    def handle_endtag(self, tag):
        if tag == "head":
            self.in_head = False


def public_url(path):
    route = path.removesuffix("index.html") if path == "index.html" or path.endswith("/index.html") else path
    return BASE + quote(route)


def write_sitemap(stage, urls):
    sitemap = ET.Element("urlset", xmlns=SITEMAP_NS)
    for url in sorted(urls):
        ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = url
    ET.indent(sitemap)
    ET.ElementTree(sitemap).write(stage / "sitemap.xml", encoding="utf-8", xml_declaration=True)


def main(stage):
    manifest = json.loads((stage / "data/library.json").read_text(encoding="utf-8"))
    aliases = {item["alternate_url"]: item["url"] for item in manifest["kpis"] if "alternate_url" in item}
    pages = {file.relative_to(stage).as_posix(): file for file in stage.rglob("*.html")}
    if "index.html" not in pages:
        raise ValueError("The Pages artifact is missing its library index")

    indexable = set()
    for path, file in sorted(pages.items()):
        original = file.read_text(encoding="utf-8")
        html = original
        head = Head(html)
        preferred = public_url(aliases.get(path, path))
        if head.indexable:
            if head.canonicals and head.canonicals != [preferred]:
                raise ValueError(f"Unexpected canonical in {path}: {head.canonicals}")
            if not head.canonicals:
                canonical = f'  <link rel="canonical" href="{escape(preferred, quote=True)}">\n'
                html, inserted = re.subn(r"</head\s*>", lambda match: canonical + match[0], html, count=1, flags=re.IGNORECASE)
                if not inserted:
                    raise ValueError(f"Missing head in {path}")
            indexable.add(path)
        if path.count("/") == 1:
            html = REPORTS_INDEX_LINK.sub(r"\g<1>/reports/", html)
        if html != original:
            file.write_text(html, encoding="utf-8")

    preferred_paths = indexable - aliases.keys()
    for alias, target in aliases.items():
        if alias not in indexable or target not in preferred_paths:
            raise ValueError(f"Expected two public pages and a preferred target for {alias} → {target}")
    write_sitemap(stage, {public_url(path) for path in preferred_paths})
    print(f"Wrote Reports search metadata for {len(indexable)} pages and {len(preferred_paths)} sitemap URLs")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
