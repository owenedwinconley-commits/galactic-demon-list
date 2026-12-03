#!/usr/bin/env python3
"""Read-only archive audit. Never auto-corrects ranks or metadata."""
import argparse
import collections
import concurrent.futures
import csv
import datetime
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def get(url, kind="json"):
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "GalacticDemonList-Audit/1.0", "Accept": "application/json" if kind == "json" else "image/jpeg"})
            with urllib.request.urlopen(req, timeout=15) as response:
                if kind == "image":
                    data = response.read(1000000)
                    return {"status": response.status, "type": response.headers.get_content_type(), "bytes": len(data), "jpeg": data.startswith(b"\xff\xd8")}
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < 2:
                time.sleep(3 * (attempt + 1))
                continue
            return {"error": "HTTP " + str(exc.code)}
        except (OSError, ValueError) as exc:
            return {"error": str(exc)}
    return {"error": "request failed"}

def norm(s):
    return re.sub(r"[\W_]+", "", str(s or "").casefold())

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--online", action="store_true", help="Check external APIs and video URLs; use responsibly")
    p.add_argument("--limit", type=int, default=0, help="Limit online checks to first N entries (0 = all)")
    p.add_argument("--output", default="audit-output")
    args = p.parse_args()
    out = Path(args.output); out.mkdir(parents=True, exist_ok=True)
    archive = json.loads((ROOT / "public/data/demon-levels.json").read_text(encoding="utf-8"))
    html = (ROOT / "public/index.html").read_text(encoding="utf-8")
    embedded = json.loads(re.search(r'<script type="application/json" id="gEmbeddedArchive">([\s\S]*?)</script>', html).group(1))
    rows = archive["ranked"]
    videos = collections.Counter(str(r[6]) for r in rows if r[6])
    ids = collections.Counter(str(r[4]) for r in rows)
    ranks = collections.Counter(r[0] for r in rows)
    report = []
    for r in rows:
        rank, name, creator, verifier, level_id, duration, video = r[:7]
        try:
            numeric = float(duration) > 0
        except (TypeError, ValueError):
            numeric = False
        item = {"rank": rank, "name": name, "level_id": level_id, "creator": creator, "verifier": verifier, "duration": duration, "video_id": video,
                "rank_unique": ranks[rank] == 1, "id_format": bool(re.fullmatch(r"\d+", str(level_id))), "id_unique": ids[str(level_id)] == 1,
                "creator_present": bool(str(creator or "").strip()), "verifier_present": bool(str(verifier or "").strip()), "numeric_duration": numeric,
                "video_format": bool(re.fullmatch(r"[A-Za-z0-9_-]{11}", str(video or ""))), "shared_video": bool(video and videos[str(video)] > 1),
                "external_name": "", "external_name_status": "not_checked", "thumbnail_status": "not_checked", "video_title": "", "video_title_status": "not_checked",
                "exact_duration_status": "manual_gameplay_timing_required", "creator_status": "manual_credit_review_required", "verifier_status": "manual_credit_review_required",
                "thumbnail_subject_status": "manual_visual_review_required"}
        report.append(item)
    if args.online:
        # GDHistory's documented brief endpoint; unknown response shapes are never treated as verification.
        def check(item):
            ident = item["level_id"]
            if item["id_format"]:
                d = get("https://history.geometrydash.eu/api/v1/level/" + str(ident) + "/brief")
                if isinstance(d, dict):
                    # Look only at explicit level-name fields, never an arbitrary nested user name.
                    candidates = [d]
                    for key in ("level", "data", "result"):
                        if isinstance(d.get(key), dict): candidates.append(d[key])
                    found = next((v for obj in candidates for key in ("level_name", "cache_name", "name") if isinstance((v := obj.get(key)), str) and v.strip()), "")
                    item["external_name"] = found
                    item["external_name_status"] = ("matches" if norm(found) == norm(item["name"]) else "mismatch_review") if found else "source_unavailable_or_unrecognized"
            if item["video_format"]:
                v = item["video_id"]
                thumb = get("https://i.ytimg.com/vi/" + v + "/hqdefault.jpg", "image")
                item["thumbnail_status"] = "image_response" if thumb.get("status") == 200 and thumb.get("jpeg") else "unavailable_or_invalid"
                video = get("https://www.youtube.com/oembed?" + urllib.parse.urlencode({"url": "https://www.youtube.com/watch?v=" + v, "format": "json"}))
                if isinstance(video, dict) and video.get("title"):
                    item["video_title"] = video["title"]
                    item["video_title_status"] = "name_in_title" if norm(item["name"]) in norm(video["title"]) else "title_review_required"
                else:
                    item["video_title_status"] = "source_unavailable"
            time.sleep(.4)
        selected = report[:args.limit] if args.limit else report
        # Low concurrency to avoid excessive load on public services.
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(check, selected))
    with (out / "levels.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=list(report[0]))
        writer.writeheader(); writer.writerows(report)
    summary = {"timestamp_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(), "ranked": len(rows), "embedded_ranked_match": embedded["ranked"] == rows,
               "top_zero_json_count": len(archive.get("topZero", [])), "top_zero_embedded_count": len(embedded.get("topZero", [])),
               "online_requested": args.online, "online_limit": args.limit,
               "local_checks": {key: sum(bool(x[key]) for x in report) for key in ("rank_unique", "id_format", "id_unique", "creator_present", "verifier_present", "numeric_duration", "video_format", "shared_video")},
               "external_checks": {key: dict(collections.Counter(x[key] for x in report)) for key in ("external_name_status", "thumbnail_status", "video_title_status", "exact_duration_status", "creator_status", "verifier_status", "thumbnail_subject_status")},
               "notes": ["An image response does not prove it depicts the correct level.", "A video title match is evidence, not visual verification.", "Exact duration requires gameplay timing, not YouTube video length or an in-game length category.", "Rankings are owned by the Galactic Demon List and are not replaced by external rankings.", "No archive fields were changed."]}
    (out / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    main()
