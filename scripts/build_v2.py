"""Keep old installed shortcuts working without generating duplicate readers."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
redirect = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>PaperInShot</title><script src="assets/latest.js"></script>
</head><body><a href="./">Open PaperInShot</a></body></html>
"""
for name in ("classic.html", "v2.html"):
    (root / name).write_text(redirect)
(root / "v2.webmanifest").write_bytes((root / "manifest.json").read_bytes())
