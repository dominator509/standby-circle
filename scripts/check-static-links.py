#!/usr/bin/env python3
"""Check literal href/src targets in the static HTML under site/public."""

import posixpath
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "site" / "public"
URL_ATTRS = {"a": "href", "area": "href", "link": "href", "script": "src", "img": "src"}


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        attribute = URL_ATTRS.get(tag)
        for name, value in attrs:
            if name == attribute and value:
                self.urls.append((self.getpos()[0], tag, name, value))
                break


def static_candidates(page, url):
    """Return possible local files, or an empty tuple for out-of-scope URLs."""
    url = url.strip()
    if url.startswith("//"):
        return ()
    parts = urlsplit(url)
    if parts.scheme or not parts.path:
        return ()

    path = unquote(parts.path)
    absolute = posixpath.join("/", page.parent.as_posix(), path)
    target = posixpath.normpath("/" + absolute.lstrip("/"))
    if target == "/api" or target.startswith("/api/"):
        return ()

    index = posixpath.join(target, "index.html")
    if target == "/" or path.endswith("/") or path.rsplit("/", 1)[-1] in {".", ".."}:
        return (index,)
    # Cloudflare Pages can serve extensionless HTML and directory indexes.
    return (target, target + ".html", index)


def main():
    html_pages = sorted(PUBLIC.rglob("*.html"))
    if not html_pages:
        print("No HTML pages found under site/public", file=sys.stderr)
        return 1

    # Compare URL paths as strings so case mismatches fail on any filesystem.
    files = {"/" + file.relative_to(PUBLIC).as_posix() for file in PUBLIC.rglob("*") if file.is_file()}
    missing = 0
    for html in html_pages:
        references = References()
        references.feed(html.read_text(encoding="utf-8"))
        references.close()
        for line, tag, attr, url in references.urls:
            candidates = static_candidates(html.relative_to(PUBLIC), url)
            if candidates and files.isdisjoint(candidates):
                source = html.relative_to(ROOT).as_posix()
                print(f"{source}:{line}: missing static target {url!r} ({tag} {attr})", file=sys.stderr)
                missing += 1

    if missing:
        return 1
    print(f"Static link and asset check passed ({len(html_pages)} HTML pages).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
