#!/usr/bin/env python3
"""GRID data adapter for DraftTrap.

Two data paths, one output shape:

1. LIVE API  (GRID_API_KEY set)
   - File Download API (https://api.grid.gg, header `x-api-key`):
       GET /file-download/list/{seriesId}          -> list of files for a series
       GET /file-download/events/grid/series/{id}  -> the series events (.jsonl / .zip / .zst)
   - Series State API (GraphQL, live or final snapshot):
       POST https://api.grid.gg/live-data-feed/series-state/graphql   (full key)
       POST https://api-op.grid.gg/live-data-feed/series-state/graphql (Open Access key)
   The events file has the same schema as the hackathon starter repo feeds, so the
   draft extractor is shared.

2. LOCAL STARTER REPO (no key)
   Reads `STL_DATA_DIR/lol/events_{seriesId}_grid.jsonl.zst` (the official
   cloud9esports/stl-hackathon-2026-grid-starter data) — used for offline demos.

Output: a "replay" object the DraftTrap web app understands:
    {"series_id", "event", "stage", "date",
     "games": [{"game_number", "patch", "blue", "red", "firstSide", "blue_win",
                "draft": [{"seq", "type", "side", "champ", "role"}]}]}

Examples
--------
  python scripts/grid_client.py --list
  python scripts/grid_client.py --series 2754338 --out build/series_2754338.json
  python scripts/grid_client.py --series 2754338 --append-to-replays   # adds it to web/data/replays.json
  GRID_API_KEY=... python scripts/grid_client.py --series 2754338 --api --out build/live_2754338.json
  GRID_API_KEY=... python scripts/grid_client.py --state 2754338       # Series State GraphQL snapshot
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("STL_DATA_DIR", str(ROOT.parent / "stl-hackathon-2026-grid-starter")))

from build_pack import assign_roles, parse_dt  # noqa: E402


# --------------------------------------------------------------------- parsing
def iter_event_lines(raw: bytes):
    """Yield envelope dicts from a GRID events file (plain jsonl, zst, or zip of jsonl)."""
    if raw[:4] == b"PK\x03\x04":
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            name = next(n for n in zf.namelist() if n.endswith(".jsonl"))
            data = zf.read(name)
        yield from _jsonl(data)
    elif raw[:4] == b"\x28\xb5\x2f\xfd":
        import zstandard as zstd
        dctx = zstd.ZstdDecompressor()
        with dctx.stream_reader(io.BytesIO(raw)) as r:
            buf = b""
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                buf += chunk
                lines = buf.split(b"\n")
                buf = lines.pop()
                for line in lines:
                    if line.strip():
                        yield json.loads(line)
            if buf.strip():
                yield json.loads(buf)
    else:
        yield from _jsonl(raw)


def _jsonl(data: bytes):
    for line in data.split(b"\n"):
        if line.strip():
            yield json.loads(line)


def extract_from_envelopes(envelopes, series_row: dict | None = None) -> dict:
    actions: dict[str, dict[int, dict]] = defaultdict(dict)
    team_names: dict[str, str] = {}
    sides_by_game: dict[str, dict[str, str]] = defaultdict(dict)  # game_id -> team_id -> side
    winners: dict[str, str] = {}
    game_ids: list[str] = []
    for env in envelopes:
        for e in env.get("events", []):
            t = e.get("type")
            if t in ("team-banned-character", "team-picked-character"):
                for g in e.get("seriesStateDelta", {}).get("games", []):
                    gid = g["id"]
                    if gid not in game_ids:
                        game_ids.append(gid)
                    for a in g.get("draftActions", []):
                        actions[gid].setdefault(int(a["sequenceNumber"]), {
                            "seq": int(a["sequenceNumber"]), "type": a["type"],
                            "team_id": str(a["drafter"]["id"]),
                            "champ_id": str(a["draftable"]["id"]),
                            "champ": a["draftable"]["name"],
                        })
                        dr = a["drafter"]
                        if dr.get("state", {}).get("side"):
                            sides_by_game[gid][str(dr["id"])] = dr["state"]["side"]
                actor = e.get("actor", {})
                if actor.get("state", {}).get("name"):
                    team_names[str(actor.get("id"))] = actor["state"]["name"]
                    if actor["state"].get("side"):
                        # side in actor state is the side for the current game
                        pass
            elif t == "team-won-game":
                gid = (e.get("target") or {}).get("id")
                if gid:
                    winners[gid] = str(e["actor"]["id"])
            elif t == "series-started-game":
                st = e.get("actor", {}).get("state", {})
                for tm in st.get("teams", []):
                    team_names[str(tm["id"])] = tm.get("name", "")
                    if tm.get("side"):
                        sides_by_game["__series__"][str(tm["id"])] = tm["side"]
            elif t in ("series-ended-game", "seriesStateDelta"):
                pass
            # game ids can also appear in seriesStateDelta of started-game

    # Use meta if available (local mode) to fill names / sides / winners
    meta_games = {}
    if series_row is not None:
        for g in csv.DictReader(open(DATA / "meta" / "games.csv", encoding="utf-8")):
            if g["title"] == "lol" and g["series_id"] == series_row["series_id"]:
                meta_games[g["game_id"]] = g

    games = []
    ordered = sorted(actions.keys(), key=lambda gid: (meta_games.get(gid, {}).get("game_number", "9"), ""))
    for gid in ordered:
        acts = actions[gid]
        if len(acts) != 20:
            continue
        seqs = [acts[k] for k in sorted(acts)]
        mg = meta_games.get(gid)
        if mg:
            team_side = {mg["team1_id"]: mg["team1_side"], mg["team2_id"]: mg["team2_side"]}
            name_of = {mg["team1_id"]: mg["team1_name"], mg["team2_id"]: mg["team2_name"]}
            blue_id = next(tid for tid, sd in team_side.items() if sd == "blue")
            red_id = next(tid for tid, sd in team_side.items() if sd == "red")
            game_number = int(mg["game_number"]); patch = mg["patch"]
            winner_id = mg["winner_team_id"]
        else:
            # infer side from draft order: seq 1 team is the "first" side
            side_map = sides_by_game.get(gid, {})
            ids = list({a["team_id"] for a in seqs})
            if len(ids) != 2:
                continue
            first_id = seqs[0]["team_id"]
            second_id = ids[0] if ids[1] == first_id else ids[1]
            is_red_first = sides_by_game.get("__series__", {}).get(first_id) == "red" if sides_by_game.get("__series__") else None
            # Map the two team ids to blue/red using the known side per team if available
            blue_id = red_id = None
            for tid in ids:
                sd = side_map.get(tid) or sides_by_game.get("__series__", {}).get(tid)
                if sd == "blue":
                    blue_id = tid
                elif sd == "red":
                    red_id = tid
            if blue_id is None or red_id is None:
                # fall back to standard order assumption: first actor is blue
                blue_id, red_id = first_id, second_id
            team_side = {blue_id: "blue", red_id: "red"}
            name_of = {blue_id: team_names.get(blue_id, blue_id), red_id: team_names.get(red_id, red_id)}
            game_number = len(games) + 1
            patch = ""
            winner_id = winners.get(gid)
        draft = []
        for a in seqs:
            side = team_side.get(a["team_id"])
            if side is None:
                continue
            draft.append({"seq": a["seq"], "type": a["type"], "side": side, "champ": a["champ"], "team_id": a["team_id"]})
        picks = [a for a in draft if a["type"] == "pick"]
        for side in ("blue", "red"):
            sp = [p for p in picks if p["side"] == side]
            if len(sp) != 5:
                continue
            roles = assign_roles(sp)
            for p in sp:
                p["role"] = roles[p["seq"]]
        if len(draft) != 20 or any(a["type"] == "pick" and "role" not in a for a in draft):
            continue
        games.append({
            "game_number": game_number,
            "patch": patch,
            "blue": name_of.get(blue_id, ""),
            "red": name_of.get(red_id, ""),
            "firstSide": draft[0]["side"],
            "blue_win": (winner_id == blue_id) if winner_id else None,
            "draft": [dict({k: a[k] for k in ("seq", "type", "side", "champ")}, **({"role": a["role"]} if "role" in a else {})) for a in draft],
        })
    games.sort(key=lambda g: g["game_number"])
    row = series_row or {}
    return {
        "series_id": row.get("series_id", ""),
        "event": row.get("event", ""),
        "stage": row.get("stage", ""),
        "date": (row.get("scheduled_start", "") or "")[:10],
        "games": games,
    }


# --------------------------------------------------------------------- data sources
def load_local(series_id: str) -> tuple[bytes, dict | None]:
    rows = list(csv.DictReader(open(DATA / "lol" / "series.csv", encoding="utf-8")))
    row = next((r for r in rows if r["series_id"] == series_id), None)
    if row is None:
        raise SystemExit(f"series {series_id} not found in {DATA / 'lol' / 'series.csv'}")
    path = DATA / row["file"]
    if not path.exists():
        raise SystemExit(f"missing local feed {path}; run scripts/fetch_grid_data.py first")
    return path.read_bytes(), row


def _api_get(url: str, key: str) -> bytes:
    req = urllib.request.Request(url, headers={"x-api-key": key, "Accept": "*/*", "User-Agent": "DraftTrap-grid-adapter/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def load_api(series_id: str, key: str) -> bytes:
    """GRID File Download API: list the files of a series, then fetch the events file."""
    base = os.environ.get("GRID_API_BASE", "https://api.grid.gg").rstrip("/")
    listing = json.loads(_api_get(f"{base}/file-download/list/{series_id}", key))
    files = listing.get("files", [])
    ev = next((f for f in files if f.get("id") == "events-grid"), None)
    if ev is None:
        raise SystemExit(f"no events-grid file for series {series_id}: {[f.get('id') for f in files]}")
    if ev.get("status") not in ("ready", None):
        raise SystemExit(f"events file not ready: {ev.get('status')}")
    url = ev.get("fullURL") or f"{base}/file-download/events/grid/series/{series_id}"
    return _api_get(url, key)


def series_state(series_id: str, key: str) -> dict:
    """Series State GraphQL snapshot (final state or live snapshot)."""
    base = os.environ.get("GRID_STATE_URL", "https://api.grid.gg/live-data-feed/series-state/graphql")
    if key.startswith("oa_"):
        base = os.environ.get("GRID_OA_STATE_URL", "https://api-op.grid.gg/live-data-feed/series-state/graphql")
    query = """
    query SeriesState($id: ID!) {
      seriesState(id: $id) {
        id started finished format
        teams { id name won score }
        games { id sequenceNumber finished map { name } patch title }
      }
    }"""
    body = json.dumps({"query": query, "variables": {"id": str(series_id)}}).encode()
    req = urllib.request.Request(base, data=body, headers={"x-api-key": key, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


# --------------------------------------------------------------------- CLI
def main() -> int:
    ap = argparse.ArgumentParser(description="DraftTrap GRID adapter")
    ap.add_argument("--list", action="store_true", help="list locally available LoL series ids")
    ap.add_argument("--series", help="GRID series id")
    ap.add_argument("--api", action="store_true", help="force GRID File Download API (needs GRID_API_KEY)")
    ap.add_argument("--state", help="dump the Series State GraphQL snapshot for a series id")
    ap.add_argument("--out", type=Path, help="write the replay JSON here")
    ap.add_argument("--append-to-replays", action="store_true", help="append the replay object to web/data/replays.json")
    args = ap.parse_args()

    if args.list:
        rows = list(csv.DictReader(open(DATA / "lol" / "series.csv", encoding="utf-8")))
        for r in rows[-25:]:
            print(r["series_id"], "|", r["scheduled_start"][:10], "|", r["event"], "|", r["teams"])
        return 0

    key = os.environ.get("GRID_API_KEY", "")
    if args.state:
        if not key:
            raise SystemExit("GRID_API_KEY is not set")
        print(json.dumps(series_state(args.state, key), indent=1))
        return 0

    if not args.series:
        ap.error("--series is required (or --list / --state)")

    row = None
    if args.api or key:
        raw = load_api(args.series, key)
        rows = list(csv.DictReader(open(DATA / "lol" / "series.csv", encoding="utf-8"))) if (DATA / "lol" / "series.csv").exists() else []
        row = next((r for r in rows if r["series_id"] == args.series), None)
        source = "GRID File Download API"
        if row is None:
            row = {"series_id": args.series, "event": "", "stage": "", "scheduled_start": ""}
    else:
        raw, row = load_local(args.series)
        source = "local GRID starter feed"
    replay = extract_from_envelopes(iter_event_lines(raw), row)
    replay["source"] = source
    print(f"{source}: series {args.series} → {len(replay['games'])} games, "
          f"{replay['games'][0]['blue'] if replay['games'] else '?'} vs {replay['games'][0]['red'] if replay['games'] else '?'}")
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(replay, ensure_ascii=False, indent=1), encoding="utf-8")
        print("wrote", args.out)
    if args.append_to_replays:
        p = ROOT / "web" / "data" / "replays.json"
        reps = json.loads(p.read_text(encoding="utf-8")) if p.exists() else []
        reps = [r for r in reps if r.get("series_id") != replay["series_id"]] + [replay]
        p.write_text(json.dumps(reps, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print("appended to", p, f"({len(reps)} replays)")
    if not args.out and not args.append_to_replays:
        print(json.dumps(replay, ensure_ascii=False)[:800])
    return 0


if __name__ == "__main__":
    sys.exit(main())
