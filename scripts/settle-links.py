#!/usr/bin/env python3
"""settle-links.py <site repo> <briefing.md>...: take out links to briefings that are not in the site.

Stories written the same day link to each other. When one is held back, the others would point at a page that
does not exist: its slug leaves related_briefings, and [words][slug] in the body becomes the words alone.
"""
import re
import sys
from pathlib import Path


def settle(text, known):
    parts = re.match(r"(---\n)(.*?)(\n---\n)(.*)\Z", text, re.S)
    if not parts:
        return text, []
    head, body, gone = parts[2], parts[4], []

    def listed(m):
        rows = m[2].splitlines(keepends=True)
        keep = []
        for row in rows:
            slug = re.sub(r"^\s*-\s*", "", row).strip().strip("\"'")
            if slug in known:
                keep.append(row)
            else:
                gone.append(slug)
        return m[1] + "\n" + "".join(keep) if keep else m[1] + " []\n"

    head = re.sub(r"^(related_briefings:)[ \t]*\n((?:[ \t]*-[^\n]*(?:\n|\Z))+)", listed, head, flags=re.M)
    body = re.sub(r"\[([^\[\]]+)\]\[([a-z0-9-]+)\]", lambda m: m[0] if m[2] in known else m[1], body)
    return parts[1] + head.rstrip("\n") + parts[3] + body, gone


def main(argv):
    site, files = Path(argv[0]), [Path(f) for f in argv[1:]]
    known = {re.sub(r"^\d{4}-\d\d-\d\d-", "", f.stem) for f in (site / "content" / "briefings").glob("*.md")}
    for f in files:
        old = f.read_text(encoding="utf-8")
        new, gone = settle(old, known)
        if new != old:
            f.write_text(new, encoding="utf-8")
            print("%s: links taken out: %s" % (f.name, ", ".join(gone) or "in the body only"))


if __name__ == "__main__":
    main(sys.argv[1:])
