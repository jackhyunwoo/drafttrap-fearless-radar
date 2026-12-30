#!/usr/bin/env python3
"""QA — serve web/ locally, drive the app in headless Chromium, capture screenshots.

Usage: python scripts/qa.py [--out qa]
Needs LD_LIBRARY_PATH pointing at the Chromium dependency libs when they are not system-wide.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import socketserver
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".json": "application/json"}

    def log_message(self, *a):
        pass


def serve(port: int):
    socketserver.TCPServer.allow_reuse_address = True
    handler = functools.partial(Handler, directory=str(WEB))
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", port), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--out", type=Path, default=ROOT / "qa")
    ap.add_argument("--width", type=int, default=1440)
    ap.add_argument("--height", type=int, default=1000)
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    srv = serve(args.port)
    time.sleep(0.4)
    errors = []
    report = {"steps": [], "checks": {}}
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--no-sandbox"])
        pg = b.new_page(viewport={"width": args.width, "height": args.height}, device_scale_factor=1)
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        pg.goto(f"http://127.0.0.1:{args.port}/", wait_until="networkidle")
        pg.wait_for_selector("#board .team-block")
        pg.wait_for_timeout(300)

        def shot(name, full=True):
            pg.screenshot(path=str(args.out / name), full_page=full)

        def radar_text():
            return pg.inner_text("#radar").replace("\n", " | ")

        def slot_no():
            return pg.evaluate("document.getElementById('boardNote').textContent")

        # ---- 1. initial state (slot 1 = our ban)
        shot("qa_01_initial.png")
        report["steps"].append({"step": 0, "radar": radar_text()[:400]})
        report["checks"]["initial_no_nan"] = "NaN" not in pg.inner_text("#radar")

        # ---- 2. our ban #1 (click first recommendation)
        pg.click("#radar [data-act=lock]")
        pg.wait_for_timeout(150)
        shot("qa_02_opp_ban_radar.png")
        report["steps"].append({"step": 1, "radar": radar_text()[:500]})
        report["checks"]["opponent_ban_prediction"] = "predicted next BAN" in pg.inner_text("#radar")

        # ---- 3. sim to my turn -> our 2nd ban
        pg.click("#btnSimToMe")
        pg.wait_for_timeout(150)
        pg.click("#radar [data-act=lock]")
        pg.wait_for_timeout(120)
        pg.click("#btnSimToMe")
        pg.wait_for_timeout(120)
        pg.click("#radar [data-act=lock]")
        pg.wait_for_timeout(120)
        pg.click("#btnSimToMe")
        pg.wait_for_timeout(120)
        # now slot 7 = our first pick
        report["steps"].append({"step": "slot7", "note": slot_no(), "radar": radar_text()[:600]})
        shot("qa_03_our_pick_counter_radar.png")
        report["checks"]["our_pick_recommendations"] = "your PICK" in pg.inner_text("#radar")

        # ---- 4. lock our pick -> opponent pick radar
        pg.click("#radar [data-act=lock]")
        pg.wait_for_timeout(200)
        shot("qa_04_opp_pick_radar.png")
        rt = radar_text()
        report["steps"].append({"step": "slot8", "note": slot_no(), "radar": rt[:900]})
        report["checks"]["opponent_pick_prediction"] = "predicted next PICK" in rt
        report["checks"]["trap_or_threat_seen_slot8"] = ("TRAP PICK" in rt) or ("REAL THREAT" in rt)

        # ---- 5. walk the rest of the draft, capture trap alerts
        trap_states = []
        for i in range(40):
            note = slot_no()
            if "0/20" in note or "Draft complete" in pg.inner_text("#radar"):
                break
            rt = pg.inner_text("#radar")
            if "TRAP ALERT" in rt:
                trap_states.append({"note": note, "radar": rt.replace("\n", " | ")[:700]})
                if len(trap_states) == 1:
                    shot("qa_05_trap_alert.png")
            if pg.query_selector("#radar [data-act=nextgame]"):
                break
            btn = pg.query_selector("#radar [data-act=lock]")
            # if it's an opponent slot, use SIM TO MY TURN instead of top-1 lock (same engine, tests the button)
            if "OPPONENT ON THE CLOCK" in pg.inner_text("#draftStatus"):
                pg.click("#btnSimToMe")
            elif btn:
                btn.click()
            else:
                pg.click("#btnSimToMe")
            pg.wait_for_timeout(80)
        report["checks"]["trap_alert_seen"] = len(trap_states) > 0
        report["steps"].append({"step": "traps", "count": len(trap_states), "first": trap_states[0] if trap_states else None})
        shot("qa_06_draft_complete.png")
        report["steps"].append({"step": "complete", "radar": radar_text()[:700]})

        # ---- 6. next game (fearless lock)
        if pg.query_selector("#radar [data-act=nextgame]"):
            pg.click("#radar [data-act=nextgame]")
            pg.wait_for_timeout(200)
        pg.click("#btnSimAll")
        pg.wait_for_timeout(200)
        # jump to a mid-draft state in G2: reset then apply a few top picks
        pg.click("#btnReset")
        pg.wait_for_timeout(100)
        # set game 2 via seg button after simulating one game? use series flow: sim all -> next game
        pg.click("#btnSimAll")
        pg.wait_for_timeout(150)
        pg.click("#radar [data-act=nextgame]")
        pg.wait_for_timeout(150)
        pg.click("#btnSimToMe")
        pg.wait_for_timeout(150)
        pg.click("#radar [data-act=lock]")
        pg.wait_for_timeout(150)
        pg.click("#btnSimToMe")
        pg.wait_for_timeout(150)
        shot("qa_07_fearless_g2.png")
        ftxt = pg.inner_text("#radar")
        report["checks"]["fearless_pool_visible"] = "FEARLESS POOL" in ftxt and "LOCKED" in ftxt

        # ---- 7. pool click + undo works
        pg.click("#btnReset")
        pg.wait_for_timeout(100)
        before = pg.inner_text("#boardNote")
        tile = pg.query_selector("#pool .champ:not(.unavailable):not(.locked)")
        name = tile.get_attribute("data-champ") if tile else None
        if tile:
            tile.click()
            pg.wait_for_timeout(120)
        after = pg.inner_text("#boardNote")
        pg.click("#btnUndo")
        pg.wait_for_timeout(120)
        undone = pg.inner_text("#boardNote")
        report["checks"]["pool_click"] = {"champ": name, "before": before[:30], "after": after[:30], "undone": undone[:30]}

        # ---- 8. replay tab
        pg.click("#viewSeg [data-view=replay]")
        pg.wait_for_selector("#replayPanel .replay-score")
        shot("qa_08_replay_start.png")
        for i in range(3):
            pg.click("#replayControls [data-ract=step]")
            pg.wait_for_timeout(80)
        shot("qa_09_replay_mid.png")
        pg.click("#replayControls [data-ract=reset]")
        pg.wait_for_timeout(80)
        pg.click("#replayControls [data-ract=auto]")
        pg.wait_for_timeout(200)
        shot("qa_10_replay_done.png")
        report["steps"].append({"step": "replay_done", "panel": pg.inner_text("#replayPanel").replace("\n", " | ")[:500]})
        report["checks"]["replay_has_metrics"] = pg.query_selector("#replayPanel .replay-score") is not None

        # ---- 9. tabs
        pg.click("#viewSeg [data-view=sim]")
        pg.wait_for_timeout(120)
        pg.click("#tabs [data-tab=method]")
        pg.wait_for_timeout(120)
        shot("qa_11_methodology.png")
        pg.click("#tabs [data-tab=data]")
        pg.wait_for_timeout(120)
        shot("qa_12_data_license.png")

        # ---- 10. 1280 responsive check
        pg.set_viewport_size({"width": 1280, "height": 900})
        pg.click("#tabs [data-tab=dossier]")
        pg.wait_for_timeout(200)
        shot("qa_13_1280.png", full=False)

        b.close()
    srv.shutdown()
    report["console_errors"] = errors
    (args.out / "qa_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(report["checks"], ensure_ascii=False, indent=1))
    print("console errors:", errors)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
