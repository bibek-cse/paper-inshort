#!/usr/bin/env python3
"""Refresh the Concepts index from public RSS/Atom sources without API keys."""
import datetime as dt
import json
import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "data" / "concepts-auto.json"
SOURCES = [
    ("arXiv AI", "https://rss.arxiv.org/rss/cs.AI", "llm"),
    ("arXiv Machine Learning", "https://rss.arxiv.org/rss/cs.LG", "cv"),
    ("arXiv Computer Vision", "https://rss.arxiv.org/rss/cs.CV", "cv"),
    ("arXiv Audio and Speech", "https://rss.arxiv.org/rss/eess.AS", "audio"),
    ("DeepLearning.AI The Batch", "https://www.deeplearning.ai/the-batch/feed/", "llm"),
]
TOPICS = re.compile(r"agent|multi.agent|reasoning|diffusion|vision.language|multimodal|speech|audio|deepfake|watermark|retriev|transformer|evaluation|benchmark|embedding|contrastive|foundation model|robot|alignment|inference|video|generation", re.I)
NS = {"atom": "http://www.w3.org/2005/Atom"}
def clean(value):
    return re.sub(r"\\s+", " ", re.sub(r"<[^>]*>", " ", value or "")).strip()
def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "PaperInShotConceptBot/1.0 (GitHub Actions; RSS reader)"})
    with urllib.request.urlopen(req, timeout=18) as response:
        return ET.fromstring(response.read(2_000_000))
def entries(root):
    for node in list(root.findall(".//item"))[:40]:
        yield (clean(node.findtext("title")), clean(node.findtext("link")), clean(node.findtext("description")))
    for node in list(root.findall("atom:entry", NS))[:40]:
        link = node.find("atom:link", NS)
        yield (clean(node.findtext("atom:title", default="", namespaces=NS)),
               link.get("href", "") if link is not None else "",
               clean(node.findtext("atom:summary", default="", namespaces=NS)))
def main():
    old = json.loads(DEST.read_text()) if DEST.exists() else {"items": []}
    items = {x["id"]: x for x in old.get("items", []) if x.get("id")}
    successes = 0
    for source, url, domain in SOURCES:
        try:
            root = fetch(url)
            successes += 1
            for title, link, description in entries(root):
                if not title or not link.startswith("https://") or not TOPICS.search(title + " " + description):
                    continue
                import hashlib
                identifier = "auto-" + hashlib.sha256(link.encode()).hexdigest()[:18]
                if identifier in items:
                    continue
                synopsis = description[:520] or "Read the linked original source for the full technical explanation."
                items[identifier] = {
                    "id": identifier, "type": "concept", "domain": domain,
                    "title": title[:150], "authors": source,
                    "tags": ["new", "research", "auto"],
                    "inshort": synopsis,
                    "sourceUrl": link,
                    "slides": [
                        {"title": "Did you notice?", "text": synopsis},
                        {"title": "What to investigate", "points": [
                            "What problem does this work address, and what is its simplest baseline?",
                            "What architecture or algorithm is proposed, and why?",
                            "Which datasets, metrics and ablations support its claims?",
                            "What are the limitations and likely failure cases?"
                        ]},
                        {"title": "Read the original source", "resourceUrl": link,
                         "resourceLabel": source, "text": "Read the linked source for verified details. Questions above are study prompts, not claims about this work."}
                    ]
                }
        except Exception as exc:
            print(f"Source unavailable: {source}: {exc}")
    if successes == 0:
        print("No sources available; retaining existing catalog")
        return
    # Keep an evergreen rotating library without overwriting hand-curated concepts.
    latest = list(items.values())[-250:]
    output = {"updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "items": latest}
    serialized = json.dumps(output, ensure_ascii=False, indent=2) + "\n"
    if not DEST.exists() or DEST.read_text() != serialized:
        DEST.write_text(serialized)
    print(f"Updated catalog: {len(latest)} items, {successes} feeds available")
if __name__ == "__main__":
    main()
