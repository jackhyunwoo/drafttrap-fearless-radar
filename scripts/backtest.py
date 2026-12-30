#!/usr/bin/env python3
"""Walk-forward backtest of the DraftTrap predictor on the 2026 season.

Train profile: every game before 2026-01-01 (build/pack_2025.json, produced by
`build_pack.py --cutoff 2026-01-01`). Test games: all 2026 games. The same engine
that powers the UI (web/js/engine.js) is evaluated in headless Chromium.

Output: web/data/backtest.json (aggregate metrics only)
"""
from __future__ import annotations

import functools
import http.server
import json
import socketserver
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

from build_pack import assign_roles, parse_dt

ROOT = Path(__file__).resolve().parents[1]
CUTOFF = "2026-01-01"


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(port: int):
    socketserver.TCPServer.allow_reuse_address = True
    handler = functools.partial(Handler, directory=str(ROOT))
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main() -> int:
    drafts = json.loads((ROOT / "build" / "drafts.json").read_text())
    cut = parse_dt(CUTOFF + "T00:00:00Z")
    test_games = []
    for s in drafts["series"]:
        series_games = sorted(s["games"], key=lambda g: g["game_number"])
        for g in series_games:
            if parse_dt(s["scheduled_start"]) < cut:
                continue
            picks = [a for a in g["draft"] if a["type"] == "pick"]
            for side in ("blue", "red"):
                sp = [p for p in picks if p["side"] == side]
                roles = assign_roles(sp)
                for p in sp:
                    p["role"] = roles[p["seq"]]
            test_games.append({
                "series_id": s["series_id"], "event": s["event"], "date": s["scheduled_start"],
                "game_number": g["game_number"], "blue": g["teams"]["blue"]["name"], "red": g["teams"]["red"]["name"],
                "firstSide": g["draft"][0]["side"], "blue_win": g["winner_team_id"] == g["teams"]["blue"]["id"],
                "draft": [{"seq": a["seq"], "type": a["type"], "side": a["side"], "champ": a["champ"], "role": a.get("role")} for a in g["draft"]],
            })
    test_games.sort(key=lambda g: g["date"])
    (ROOT / "build" / "test_games.json").write_text(json.dumps(test_games, ensure_ascii=False), encoding="utf-8")

    html = """<!doctype html><meta charset="utf-8"><script src="/web/js/engine.js"></script>"""
    (ROOT / "build" / "backtest.html").write_text(html, encoding="utf-8")

    srv = serve(8793)
    time.sleep(0.3)
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        pg = b.new_page()
        pg.goto("http://127.0.0.1:8793/build/backtest.html", wait_until="load")
        pg.wait_for_function("!!(window.DT && DT.predict)")
        res = pg.evaluate("""async () => {
          const pack = await (await fetch('/build/pack_2025.json')).json();
          const games = await (await fetch('/build/test_games.json')).json();
          const tally = {pick:{n:0,t1:0,t3:0}, ban:{n:0,t1:0,t3:0}, basePick:{n:0,t1:0,t3:0}, baseBan:{n:0,t1:0,t3:0}};
          const lockedBySeries = {};
          let usedGames = 0, skippedTeams = 0; const usedSeries = new Set();
          let brierNum = 0, brierDen = 0;
          for (const g of games) {
            if (!pack.teams[g.blue] || !pack.teams[g.red]) { skippedTeams++; continue; }
            const locked = lockedBySeries[g.series_id] || (lockedBySeries[g.series_id] = new Set());
            let s = DT.createState({us: g.blue, opp: g.red, usSide: 'blue', firstSide: g.firstSide, gameNumber: g.game_number, locked: [...locked]});
            usedGames++; usedSeries.add(g.series_id);
            for (let i = 0; i < 20; i++) {
              const act = g.draft[i];
              const pred = DT.predict(pack, s);
              const items = pred.items || [];
              const t = act.type === 'pick' ? tally.pick : tally.ban;
              t.n++;
              if (items[0] && items[0].champ === act.champ) t.t1++;
              if (items.slice(0, 3).some((x) => x.champ === act.champ)) t.t3++;
              // baseline: legal candidates ranked only by league-wide stats
              const used = DT.usedSet(s);
              const avail = Object.keys(pack.champs).filter((c) => !used.has(c));
              let ranked;
              if (act.type === 'pick') {
                ranked = avail.slice().sort((a, b) => (pack.champs[b].pres * pack.champs[b].wr) - (pack.champs[a].pres * pack.champs[a].wr));
              } else {
                ranked = avail.slice().sort((a, b) => pack.champs[b].pres - pack.champs[a].pres);
              }
              const bt = act.type === 'pick' ? tally.basePick : tally.baseBan;
              bt.n++;
              if (ranked[0] === act.champ) bt.t1++;
              if (ranked.slice(0, 3).includes(act.champ)) bt.t3++;
              // model win prob brier at end of draft
              s = DT.applyAction(pack, s, DT.orderFor(s)[i], act.champ, { role: act.role });
              if (i === 19) { const p = DT.winProbBlue(pack, s); brierNum += Math.pow(p - (g.blue_win ? 1 : 0), 2); brierDen++; }
            }
            for (const a of g.draft) if (a.type === 'pick') locked.add(a.champ);
          }
          return {tally, usedGames, skippedTeams, usedSeries: usedSeries.size, brier: brierDen ? brierNum / brierDen : null, totalTest: games.length};
        }""")
        b.close()
    srv.shutdown()

    t = res["tally"]
    out = {
        "cutoff": CUTOFF,
        "test_games": res["usedGames"],
        "test_games_total": res["totalTest"],
        "skipped_games_unknown_team": res["skippedTeams"],
        "pick": {"n": t["pick"]["n"], "top1_count": t["pick"]["t1"], "top3_count": t["pick"]["t3"],
                 "top1": round(t["pick"]["t1"] / max(1, t["pick"]["n"]), 4), "top3": round(t["pick"]["t3"] / max(1, t["pick"]["n"]), 4)},
        "ban": {"n": t["ban"]["n"], "top1_count": t["ban"]["t1"], "top3_count": t["ban"]["t3"],
                "top1": round(t["ban"]["t1"] / max(1, t["ban"]["n"]), 4), "top3": round(t["ban"]["t3"] / max(1, t["ban"]["n"]), 4)},
        "baseline": {"pick_top1": round(t["basePick"]["t1"] / max(1, t["basePick"]["n"]), 4),
                     "pick_top3": round(t["basePick"]["t3"] / max(1, t["basePick"]["n"]), 4),
                     "ban_top1": round(t["baseBan"]["t1"] / max(1, t["baseBan"]["n"]), 4),
                     "ban_top3": round(t["baseBan"]["t3"] / max(1, t["baseBan"]["n"]), 4)},
        "winprob_brier": round(res["brier"], 4) if res["brier"] is not None else None,
        "note": "Train profile = games before 2026-01-01 only (1,473 games); test = 2026 LCS/LEC games. "
                "Pick-model generations are truncated when the acting team is missing from the 2025 profile. "
                "Baseline = the same legal candidate pool ranked by league-wide presence only (no team/player context)."
                + "", 
    }
    # top-level aliases used by the UI
    out["top1"] = out["pick"]["top1"]; out["top3"] = out["pick"]["top3"]
    out["top1_count"] = out["pick"]["top1_count"]; out["top3_count"] = out["pick"]["top3_count"]
    out["total"] = out["pick"]["n"]; out["baseline_top3"] = out["baseline"]["pick_top3"]; out["baseline_top1"] = out["baseline"]["pick_top1"]
    out["series"] = res["usedSeries"]
    out["note"] = ("Train profile = the 1,473 games before 2026-01-01; test = the 2026 LCS/LEC games "
                   f"({out['test_games']} games scored, {out['skipped_games_unknown_team']} skipped because a team did not exist in the 2025 profile). "
                   "Counted on PICK slots only; bans reported separately. Baseline ranks the same legal candidate pool by league-wide presence.")
    (ROOT / "web" / "data" / "backtest.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
