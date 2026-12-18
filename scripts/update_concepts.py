#!/usr/bin/env python3
# Copyright (c) 2026 Bibek (GitHub: bibek-cse). All rights reserved.
"""Rebuild data/live.json: fresh papers, articles and videos for the Concepts tab.

Uses public RSS/Atom feeds only, so no key is needed. Once a day it also checks the links and
videos of data/cse.json and lists the dead ones, which the app then hides.
Optional: add a repository secret YT_API_KEY (free YouTube Data API key) and concepts that have
no video yet get one from a YouTube search.
"""
import concurrent.futures as cf
import datetime as dt
import email.utils
import hashlib
import html
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "data" / "live.json"
UA = {"User-Agent": "PaperInShotBot/2.0 (+https://bibek-cse.github.io/paper-inshort/; feed reader)"}
NOW = dt.datetime.now(dt.timezone.utc)
MAX_ITEMS, KEEP_DAYS = 320, 45
ATOM, MEDIA, YT = "{http://www.w3.org/2005/Atom}", "{http://search.yahoo.com/mrss/}", "{http://www.youtube.com/xml/schemas/2015}"

# arXiv category -> area used when the words of the title do not decide
ARXIV = {"cs.AI": "llm", "cs.CL": "llm", "cs.LG": "ml", "cs.CV": "vision", "cs.CR": "sec", "cs.DS": "algo", "cs.CC": "theory", "cs.AR": "arch",
         "cs.OS": "os", "cs.NI": "net", "cs.DB": "db", "cs.DC": "dist", "cs.SE": "se", "cs.PL": "pl", "cs.RO": "frontier", "cs.HC": "frontier",
         "cs.IR": "db", "cs.NE": "dl", "cs.MA": "llm", "cs.PF": "arch", "cs.LO": "theory", "eess.AS": "ml", "quant-ph": "frontier"}
# (name, feed, area or None = decide from the words and drop the entry when nothing matches)
NEWS = [("Quanta Magazine", "https://www.quantamagazine.org/feed/", None),
        ("Google Research", "https://research.google/blog/rss/", None),
        ("MIT News", "https://news.mit.edu/rss/topic/artificial-intelligence2", "ml"),
        ("Hugging Face", "https://huggingface.co/blog/feed.xml", "llm"),
        ("Berkeley AI Research", "https://bair.berkeley.edu/blog/feed.xml", "ml"),
        ("CMU Machine Learning", "https://blog.ml.cmu.edu/feed/", "ml"),
        ("Google DeepMind", "https://deepmind.google/blog/rss.xml", "llm"),
        ("OpenAI", "https://openai.com/news/rss.xml", None),
        ("Microsoft Research", "https://www.microsoft.com/en-us/research/feed/", None),
        ("Apple Machine Learning", "https://machinelearning.apple.com/rss.xml", "ml"),
        ("Communications of the ACM", "https://cacm.acm.org/feed/", None),
        ("IEEE Spectrum", "https://spectrum.ieee.org/feeds/topic/computing.rss", "arch"),
        ("IEEE Spectrum AI", "https://spectrum.ieee.org/feeds/topic/artificial-intelligence.rss", "ml"),
        ("Cloudflare", "https://blog.cloudflare.com/rss/", "net"),
        ("Google Security", "https://security.googleblog.com/feeds/posts/default", "sec"),
        ("Schneier on Security", "https://www.schneier.com/feed/atom/", "sec"),
        ("LWN", "https://lwn.net/headlines/rss", "os")]
# YouTube channels that explain things: official per-channel feeds
TUBE = {"UCYO_jab_esuFRV4b17AJtAw": "3Blue1Brown", "UC9-y-6csu5WGm29I7JiwpnA": "Computerphile", "UCtYLUTtgS3k1Fg4y5tAhLbw": "StatQuest",
        "UCbfYPyITQ-7l4upoX8nvctg": "Two Minute Papers", "UCZHmQk67mSJgfCCTn7xBfew": "Yannic Kilcher", "UCXUPKJO5MZQN11PqgIvyuvQ": "Andrej Karpathy",
        "UCEBb1b_L6zDS3xTUrIALZOw": "MIT OpenCourseWare", "UCBa5G_ESCn8Yd4vw5U-gIcg": "Stanford Online", "UCZgt6AzoyjslHTC9dz0UoTw": "ByteByteGo",
        "UCsBjURrPoezykLs9EqgamOA": "Fireship", "UCP7jMXSY2xbc3KCAE0MHQ-A": "Google DeepMind", "UCNJ1Ymd5yFuUPtn21xtRbbw": "AI Explained",
        "UCW1C2xOfXsIzPgjXyuhkw9g": "Simons Institute", "UC_ML5xP23TOWKUcc-oAE_Eg": "Hussein Nasser", "UCHnBsf2rH-K7pn09rb3qvkA": "CMU Database Group",
        "UCK8XIGR5kRidIw2fWqwyHRA": "Reducible", "UConVfxXodg78Tzh5nNu85Ew": "Welch Labs", "UCCb9_Kn8F_Opb3UCGm-lILQ": "Microsoft Research"}

AREA = [("sec", r"vulnerab|malware|ransomware|encrypt|cryptograph|attack|exploit|phishing|backdoor|jailbreak|prompt injection|privacy|passkey|zero.knowledge|side.channel"),
        ("frontier", r"quantum|qubit|robot|humanoid|blockchain|brain.computer|self-driving|autonomous (?:driving|vehicle)|ai safety|regulat|governance"),
        ("llm", r"\bllms?\b|language model|\bagents?\b|agentic|chatbot|reasoning model|\brag\b|retrieval.augmented|prompt|token|hallucinat|\bgpt\b|alignment|\bmcp\b|speculative decoding"),
        ("vision", r"deepfake|watermark|image|video|vision|visual|segmentation|object detection|diffusion|gaussian splat|3d |nerf|face|world model|pixel"),
        ("db", r"database|\bsql\b|query|index(?:es|ing)\b|transaction|vector search|nearest neighbou?r|data ?lake|postgres"),
        ("dist", r"distributed|consensus|replicat|microservice|serverless|fault.toleran|federat|kubernetes|cloud"),
        ("net", r"\bnetwork(?:s|ing)? (?:protocol|traffic|slic|congest)|\btcp\b|\bquic\b|\bbgp\b|\bdns\b|\b[56]g\b|wireless|routing|internet|bandwidth"),
        ("arch", r"\bgpus?\b|\bcpus?\b|\btpus?\b|\bnpu|accelerator|risc-v|chip|semiconductor|fpga|hardware|memory wall|cache"),
        ("os", r"operating system|kernel|linux|scheduler|file ?system|container|ebpf|virtual machine"),
        ("pl", r"compiler|type system|programming language|\brust\b|garbage collect|webassembly|program synthesis|static analysis|llvm"),
        ("se", r"software engineer|code review|coding|pull request|bug|testing|devops|refactor|developer|github|codebase"),
        ("algo", r"algorithm|data structure|shortest path|sorting|graph (?:search|travers)|approximation|sublinear"),
        ("theory", r"complexity|np-hard|\bp vs|computab|lower bound|automata|proof assistant|\blean\b|theorem"),
        ("dl", r"neural network|deep learning|transformer|attention|state.space|self-supervised|distillation|quantiz|pretrain|mixture of experts"),
        ("ml", r"machine learning|reinforcement learning|bayesian|causal|classif|gradient|generaliz|statistic|forecast|dataset|artificial intelligence|\bai\b")]
AREA = [(k, re.compile(p, re.I)) for k, p in AREA]
# Papers that help someone keep up: surveys, benchmarks, open problems and direct statements of a challenge
WORTH = re.compile(r"survey|review|benchmark|challenge|open problem|tutorial|rethinking|towards|toward|understanding|limits? of|why |how |what |empirical|lessons|taxonomy|roadmap|perspective|state of|pitfall|failure|beyond|revisit", re.I)
SKIP = re.compile(r"hiring|webinar|sponsored|giveaway|podcast|livestream|newsletter|#shorts|\bsale\b|weekly edition|security updates for", re.I)


def get(url, limit=3_000_000, timeout=25):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read(limit)


def clean(s):
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", s or "", flags=re.S | re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(s)))).strip()


def brief(s, n):
    s = clean(s)
    if len(s) <= n:
        return s
    c = s[:n]
    p = max(c.rfind(". "), c.rfind("? "))
    return c[:p + 1] if p > n * .45 else c.rsplit(" ", 1)[0] + "…"


def when(s):
    if not s:
        return None
    try:
        d = email.utils.parsedate_to_datetime(s)
    except (TypeError, ValueError, IndexError):
        try:
            d = dt.datetime.fromisoformat(s.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)


def entries(url):
    root = ET.fromstring(get(url))
    for n in root.iter("item"):
        yield (clean(n.findtext("title")), (n.findtext("link") or "").strip(), n.findtext("description") or "",
               when(n.findtext("pubDate") or n.findtext("{http://purl.org/dc/elements/1.1/}date")), None)
    # RSS 1.0 (LWN)
    r1 = "{http://purl.org/rss/1.0/}"
    for n in root.iter(r1 + "item"):
        yield clean(n.findtext(r1 + "title")), (n.findtext(r1 + "link") or "").strip(), n.findtext(r1 + "description") or "", when(n.findtext("{http://purl.org/dc/elements/1.1/}date")), None
    for n in root.iter(ATOM + "entry"):
        ls = n.findall(ATOM + "link")
        l = next((x for x in ls if x.get("rel", "alternate") == "alternate"), ls[0] if ls else None)
        body = n.findtext(ATOM + "summary") or n.findtext(MEDIA + "group/" + MEDIA + "description") or n.findtext(ATOM + "content") or ""
        yield clean(n.findtext(ATOM + "title")), l.get("href", "") if l is not None else "", body, when(n.findtext(ATOM + "published") or n.findtext(ATOM + "updated")), n.findtext(YT + "videoId")


def area_of(title, text, default):
    for hay in (title, text[:400]):
        for k, rx in AREA:
            if rx.search(hay):
                return k
    return default


GENERIC = {"cache", "caching", "thread", "testing", "software testing", "reading", "git", "ai agent", "algorithm", "large language model", "artificial intelligence", "neural network",
           "graphics processing unit", "transformer", "deep learning architecture", "explainable artificial intelligence", "quantization", "edge computing", "computer science"}


def phrases(cse, old):
    """Words that point at one lesson, longest first: 'retrieval augmented generation' -> that lesson."""
    out = []
    rows = [(x["id"], x["t"], x["w"], x["q"]) for x in cse["items"]] + [(i, old.get(i, ""), x["w"], x["q"]) for i, x in cse["extend"].items()]
    for i, t, w, q in rows:
        for s in (re.split(r" — | in |:|\(", t)[0], *re.findall(r"\(([^)]+)\)", t), re.sub(r" \(.*", "", w), q):
            s = s.strip().lower()
            if len(s) > 3 and s not in GENERIC:
                out.append((s, i))
    extra = {"deepfake": "cs-deepfake-detection", "watermark": "cs-watermark-provenance", "qubit": "cs-quantum", "jailbreak": "cs-prompt-injection", "fine-tuning": "cs-lora",
             "coding agent": "cs-ai-coding", "ai agent": "concept-topic-ai-agents", "llm agent": "concept-topic-ai-agents", "agentic": "concept-topic-agentic-design-patterns",
             "diffusion": "concept-diffusion", "language model": "concept-topic-transformer-from-scratch", "robot": "cs-robot-vla", "memory safety": "cs-buffer-overflow", "reward": "cs-rlhf",
             "kubernetes": "cs-containers", "docker": "cs-containers", "gpu": "cs-gpu", "risc-v": "cs-risc-v", "postgres": "cs-mvcc", "encryption": "cs-public-key",
             "nearest neighbor": "cs-vector-db", "graph neural": "cs-gnn", "world model": "cs-world-models", "gaussian splatting": "cs-nerf-3dgs", "speaker verification": "concept-topic-speaker-verification-metrics"}
    out += list(extra.items())
    return sorted({(re.compile(r"\b" + re.escape(s) + r"s?\b", re.I), len(s), i) for s, i in out}, key=lambda x: -x[1])


def related(ph, title, text):
    for hay in (title, text):
        for rx, _, i in ph:
            if rx.search(hay):
                return i
    return None


def item(kind, src, title, url, text, date, area, rel, vid=None):
    x = {"id": "new-" + hashlib.sha256((vid or url).encode()).hexdigest()[:14], "k": kind, "a": area, "t": title[:180], "s": text, "src": src, "u": url, "d": date.date().isoformat()}
    if vid:
        x["v"] = vid
    if rel:
        x["rel"] = rel
    return x


def arxiv(cat, ph):
    out = []
    for title, url, body, date, _ in entries("https://rss.arxiv.org/rss/" + cat):
        if not url.startswith("https://arxiv.org/") or "replace" in body[:80].lower():
            continue
        text = re.sub(r"^arXiv:\S+\s+Announce Type:\s*\S+\s*(Abstract:)?\s*", "", clean(body))
        rel = related(ph, title, "")
        score = (2 if WORTH.search(title) else 0) + (2 if rel else 0)
        if score < 2:
            continue
        out.append((score, item("paper", "arXiv " + cat, title, url, brief(text, 620), date or NOW, area_of(title, "", ARXIV[cat]), rel or related(ph, "", text))))
    out.sort(key=lambda o: -o[0])
    return [x for _, x in out[:8]]


def news(src, url, area, ph):
    out = []
    for title, link, body, date, _ in entries(url):
        if not title or not link.startswith("https://") or SKIP.search(title) or not date or (NOW - date).days > KEEP_DAYS:
            continue
        text = brief(body, 300)   # a short extract only; the card links to the article
        a = area_of(title, text, area)
        if a:
            out.append(item("news", src.replace(" AI", "") if src == "IEEE Spectrum AI" else src, title, link, text, date, a, related(ph, title, text)))
    return out[:8]


def tube(cid, name, ph):
    out = []
    for title, link, body, date, vid in entries("https://www.youtube.com/feeds/videos.xml?channel_id=" + cid):
        if not vid or SKIP.search(title) or "/shorts/" in link or not date or (NOW - date).days > 120:
            continue
        text = brief(re.split(r"https?://", body)[0], 300)
        a = area_of(title, text, None)
        if a:
            out.append(item("video", name, title, "https://www.youtube.com/watch?v=" + vid, text, date, a, related(ph, title, text), vid))
    return out[:4]


def dead_links(cse):
    rows = cse["items"] + list(cse["extend"].values())
    urls = {r["u"] for x in rows for r in x["r"]}
    vids = {v["id"] for x in rows for v in x["v"]}

    def gone(key):
        url = key if key.startswith("http") else "https://www.youtube.com/oembed?format=json&url=https://youtu.be/" + key
        try:
            get(url, 500)
        except urllib.error.HTTPError as e:
            return key if e.code in ((404, 410) if key.startswith("http") else (400, 404)) else None
        except Exception:
            return None
        return None
    with cf.ThreadPoolExecutor(6) as p:
        bad = sorted(k for k in p.map(gone, sorted(urls | vids)) if k)
    print("dead links:", bad)
    return bad if len(bad) < .25 * len(urls | vids) else []   # many at once means the checker was blocked, not that the links died


def find_videos(cse, old, have, key):
    """One YouTube search (100 quota units) per concept without a video, at most 30 a day of the free 100."""
    rows = [(x["id"], x["t"]) for x in cse["items"] if not x["v"]] + [(i, old.get(i, x["w"])) for i, x in cse["extend"].items() if not x["v"]]
    for i, t in [r for r in rows if r[0] not in have][:30]:
        q = urllib.parse.urlencode({"part": "snippet", "type": "video", "maxResults": 2, "relevanceLanguage": "en", "safeSearch": "strict", "videoEmbeddable": "true", "q": t + " explained computer science", "key": key})
        try:
            r = json.loads(get("https://www.googleapis.com/youtube/v3/search?" + q))
        except Exception as e:
            print("YouTube search stopped:", type(e).__name__)
            break
        have[i] = [{"id": v["id"]["videoId"], "t": html.unescape(v["snippet"]["title"])[:110], "c": v["snippet"]["channelTitle"]} for v in r.get("items", [])]
    return have


def main():
    cse = json.loads((ROOT / "data" / "cse.json").read_text("utf-8"))
    old_titles = {x["id"]: x["title"] for x in json.loads((ROOT / "data" / "concepts.json").read_text("utf-8"))["items"]}
    prev = json.loads(DEST.read_text("utf-8")) if DEST.exists() else {}
    ph = phrases(cse, old_titles)
    jobs = [("arXiv " + c, arxiv, (c, ph)) for c in ARXIV] + [(n, news, (n, u, a, ph)) for n, u, a in NEWS] + [("YouTube " + n, tube, (c, n, ph)) for c, n in TUBE.items()]
    fresh, ok = [], 0
    with cf.ThreadPoolExecutor(6) as pool:
        fs = {pool.submit(f, *a): n for n, f, a in jobs}
        for f in cf.as_completed(fs):
            try:
                got = f.result()
                ok += 1
                fresh += got
                print(f"{fs[f]}: {len(got)}")
            except Exception as e:
                print(f"{fs[f]}: unavailable ({type(e).__name__}: {str(e)[:80]})")
    if not ok:
        print("No source reachable; keeping the current file")
        return
    items = {x["id"]: x for x in prev.get("items", [])}
    items.update({x["id"]: x for x in fresh})
    cutoff = (NOW - dt.timedelta(days=KEEP_DAYS)).date().isoformat()
    vcut = (NOW - dt.timedelta(days=120)).date().isoformat()
    rows = sorted((x for x in items.values() if x["d"] >= (vcut if x["k"] == "video" else cutoff)), key=lambda x: x["d"], reverse=True)
    # papers arrive in hundreds: keep room for articles and videos
    room, kept = {"paper": 190, "news": 80, "video": 50}, []
    for x in rows:
        if room.get(x["k"], 0) > 0:
            room[x["k"]] -= 1
            kept.append(x)
    out = {"updatedAt": NOW.isoformat(timespec="seconds"), "items": kept[:MAX_ITEMS], "dead": prev.get("dead", []), "deadAt": prev.get("deadAt"), "vids": prev.get("vids", {})}
    if not out["deadAt"] or NOW - dt.datetime.fromisoformat(out["deadAt"]) > dt.timedelta(hours=23):
        out["dead"], out["deadAt"] = dead_links(cse), NOW.isoformat(timespec="seconds")
        if os.environ.get("YT_API_KEY"):
            out["vids"] = find_videos(cse, old_titles, out["vids"], os.environ["YT_API_KEY"])
    DEST.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8")
    print(f"{len(out['items'])} items, {ok}/{len(jobs)} sources, {len(out['dead'])} dead links")


if __name__ == "__main__":
    main()
