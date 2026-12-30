#!/usr/bin/env python3
"""Download the official Sky's The Limit 2026 GRID data (LoL feeds) next to the project.

The GRID data is proprietary and licensed only for building this hackathon project.
It must never be committed to the project repository. This script fetches the LoL
event feeds from the official starter repository into STL_DATA_DIR (default: sibling
directory `../stl-hackathon-2026-grid-starter`), which is git-ignored.
"""
from __future__ import annotations

import argparse
import csv
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

RAW = "https://raw.githubusercontent.com/cloud9esports/stl-hackathon-2026-grid-starter/main/"
DEFAULT_DATA_DIR = Path(__file__).resolve().parents[2] / "stl-hackathon-2026-grid-starter"


def fetch(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "DraftTrap-build/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r, open(tmp, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    tmp.replace(dest)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--only", default="", help="comma separated series ids")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    data_dir: Path = args.data_dir
    series_csv = data_dir / "lol" / "series.csv"
    if not series_csv.exists():
        print(f"missing {series_csv}; clone the starter repo first", file=sys.stderr)
        return 1
    rows = list(csv.DictReader(open(series_csv, encoding="utf-8")))
    if args.only:
        keep = set(args.only.split(","))
        rows = [r for r in rows if r["series_id"] in keep]
    if args.limit:
        rows = rows[: args.limit]
    t0 = time.time()
    done = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(fetch, RAW + r["file"], data_dir / r["file"]): r for r in rows}
        for fut in as_completed(futs):
            r = futs[fut]
            try:
                fut.result()
            except Exception as e:  # noqa: BLE001
                print("FAIL", r["series_id"], e, file=sys.stderr)
                continue
            done += 1
            if done % 50 == 0:
                print(f"{done}/{len(rows)} in {time.time() - t0:.0f}s", flush=True)
    print(f"downloaded/verified {done}/{len(rows)} series in {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
