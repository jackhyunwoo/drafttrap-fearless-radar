#!/usr/bin/env python3
"""Extract complete draft records (20 actions per game) from the GRID LoL event feeds.

Reads:  STL_DATA_DIR/lol/series.csv, STL_DATA_DIR/lol/events_*_grid.jsonl.zst, STL_DATA_DIR/meta/*.csv
Writes: build/drafts.json  (derived from GRID data -- git-ignored, never committed)

Only lines that contain a draft event (`team-banned-character` / `team-picked-character`)
are JSON-parsed; everything else is skipped as raw bytes, which keeps the pass fast.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import zstandard as zstd

DEFAULT_DATA_DIR = Path(__file__).resolve().parents[2] / "stl-hackathon-2026-grid-starter"
DRAFT_MARKERS = (b'"type": "team-banned-character"', b'"type": "team-picked-character"',
                 b'"type":"team-banned-character"', b'"type":"team-picked-character"')
# Fallback: older/newer feeds may omit the space after the colon.
MARKER_RE = re.compile(rb'team-(banned|picked)-character')


def read_draft_actions(feed_path: Path) -> dict[str, dict[int, dict]]:
    """Return {game_id: {sequence_number: action}} from one GRID series feed."""
    games: dict[str, dict[int, dict]] = defaultdict(dict)
    with open(feed_path, "rb") as raw:
        # zstd stream reader works on a file object; iterate decompressed lines as bytes
        with zstd.ZstdDecompressor().stream_reader(raw) as reader:
            buf = b""
            while True:
                chunk = reader.read(1 << 22)
                if not chunk:
                    break
                buf += chunk
                lines = buf.split(b"\n")
                buf = lines.pop()
                for line in lines:
                    if b"team-" not in line:
                        continue
                    if not MARKER_RE.search(line):
                        continue
                    try:
                        env = json.loads(line)
                    except Exception:  # noqa: BLE001
                        continue
                    for e in env.get("events", []):
                        if e.get("type") not in ("team-banned-character", "team-picked-character"):
                            continue
                        for g in e.get("seriesStateDelta", {}).get("games", []):
                            for a in g.get("draftActions", []):
                                games[g["id"]].setdefault(
                                    int(a["sequenceNumber"]),
                                    {
                                        "seq": int(a["sequenceNumber"]),
                                        "type": a["type"],
                                        "team_id": str(a["drafter"]["id"]),
                                        "champ_id": str(a["draftable"]["id"]),
                                        "champ": a["draftable"]["name"],
                                    },
                                )
            if buf and b"team-" in buf and MARKER_RE.search(buf):
                env = json.loads(buf)
                for e in env.get("events", []):
                    if e.get("type") in ("team-banned-character", "team-picked-character"):
                        for g in e.get("seriesStateDelta", {}).get("games", []):
                            for a in g.get("draftActions", []):
                                games[g["id"]].setdefault(
                                    int(a["sequenceNumber"]),
                                    {
                                        "seq": int(a["sequenceNumber"]),
                                        "type": a["type"],
                                        "team_id": str(a["drafter"]["id"]),
                                        "champ_id": str(a["draftable"]["id"]),
                                        "champ": a["draftable"]["name"],
                                    },
                                )
    return games


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1] / "build" / "drafts.json")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()

    data_dir: Path = args.data_dir
    out: Path = args.out
    out.parent.mkdir(parents=True, exist_ok=True)

    series_rows = list(csv.DictReader(open(data_dir / "lol" / "series.csv", encoding="utf-8")))
    if args.limit:
        series_rows = series_rows[: args.limit]

    meta_games = {}
    for g in csv.DictReader(open(data_dir / "meta" / "games.csv", encoding="utf-8")):
        if g["title"] != "lol":
            continue
        meta_games[g["game_id"]] = g

    series_out = []
    stats = defaultdict(int)
    t0 = time.time()
    for i, row in enumerate(series_rows):
        feed = data_dir / row["file"]
        if not feed.exists():
            stats["missing_feed"] += 1
            continue
        acts_by_game = read_draft_actions(feed)
        games_out = []
        for gid, acts in acts_by_game.items():
            mg = meta_games.get(gid)
            if mg is None:
                stats["game_not_in_meta"] += 1
                continue
            if mg["session_valid"] != "True":
                stats["invalid_game"] += 1
                continue
            if len(acts) != 20:
                stats["incomplete_draft"] += 1
                continue
            ordered = [acts[k] for k in sorted(acts)]
            # sanity: sequence numbers must be 1..20, 10 bans + 10 picks
            if [a["seq"] for a in ordered] != list(range(1, 21)):
                stats["seq_gap"] += 1
                continue
            if sum(1 for a in ordered if a["type"] == "ban") != 10 or sum(1 for a in ordered if a["type"] == "pick") != 10:
                stats["bad_composition"] += 1
                continue
            team_side = {mg["team1_id"]: mg["team1_side"], mg["team2_id"]: mg["team2_side"]}
            team_name = {mg["team1_id"]: mg["team1_name"], mg["team2_id"]: mg["team2_name"]}
            # team1 is not always the blue side: map sides from meta/games.csv explicitly
            side_team = {
                mg["team1_side"]: {"id": mg["team1_id"], "name": mg["team1_name"]},
                mg["team2_side"]: {"id": mg["team2_id"], "name": mg["team2_name"]},
            }
            if set(side_team) != {"blue", "red"}:
                stats["bad_side"] += 1
                continue
            ok = True
            for a in ordered:
                side = team_side.get(a["team_id"])
                if side is None:
                    ok = False
                    break
                a["side"] = side
                a["team_name"] = team_name[a["team_id"]]
            if not ok:
                stats["unknown_team"] += 1
                continue
            # picks per side must be 5
            if sum(1 for a in ordered if a["type"] == "pick" and a["side"] == "blue") != 5:
                stats["bad_side_split"] += 1
                continue
            games_out.append(
                {
                    "game_id": gid,
                    "game_number": int(mg["game_number"]),
                    "patch": mg["patch"],
                    "started_at": mg["started_at"],
                    "winner_team_id": mg["winner_team_id"],
                    "teams": side_team,
                    "draft": [
                        {k: a[k] for k in ("seq", "type", "side", "team_id", "champ_id", "champ")}
                        for a in ordered
                    ],
                }
            )
        games_out.sort(key=lambda g: g["game_number"])
        # fearless locks: champions picked in any earlier game of this series
        locked: dict[int, list[str]] = {}
        seen_picks: set[str] = set()
        for g in games_out:
            locked[g["game_number"]] = sorted(seen_picks)
            seen_picks |= {a["champ"] for a in g["draft"] if a["type"] == "pick"}
        for g in games_out:
            g["fearless_locked"] = locked[g["game_number"]]
        if games_out:
            series_out.append(
                {
                    "series_id": row["series_id"],
                    "event": row["event"],
                    "stage": row["stage"],
                    "scheduled_start": row["scheduled_start"],
                    "games": games_out,
                }
            )
            stats["series_ok"] += 1
            stats["games_ok"] += len(games_out)
        if (i + 1) % 100 == 0:
            print(f"{i + 1}/{len(series_rows)} series, {stats['games_ok']} games, {time.time() - t0:.0f}s", flush=True)

    payload = {"generated_from": "GRID Sky's The Limit 2026 LoL feeds (local, not committed)", "series": series_out}
    out.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print("stats:", dict(stats), f"in {time.time() - t0:.0f}s")
    print("wrote", out, out.stat().st_size // 1024, "KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
