# DraftTrap — project guidelines for Junie / JetBrains Air

## What this project is
DraftTrap is a League of Legends Fearless-draft assistant (Category 2, Cloud9 × JetBrains: Sky's The Limit 2026).
- `web/` — zero-dependency app: `index.html`, `css/style.css`, `js/engine.js` (pure logic), `js/app.js` (UI), `data/*.json`.
- `scripts/` — Python pipeline: `fetch_grid_data.py` → `extract_drafts.py` → `build_pack.py` (+ `backtest.py`, `grid_client.py`, `serve.py`, `qa.py`).
- `build/` — local scratch + derived GRID data. **Git-ignored. Never commit it.**

## Hard rules
1. **Never commit GRID data.** No `.zst`, `.jsonl`, `stl-hackathon-2026-grid-starter/`, `build/drafts.json`, `build/pack_2025.json`, `build/test_games.json`. The repo ships only aggregates (`web/data/pack.json`, `backtest.json`) and three permitted short replay excerpts (`web/data/replays.json`).
2. **Privacy:** author name is `HW Dev` only — no real names, company or school anywhere in files, commits, docs or UI.
3. **Explain every number.** Any percentage or recommendation shown in the UI must expose its sample size (`n`) and come from `web/data/pack.json`. No invented values.
4. **Don't change the likelihood exponent (2.6) or trap threshold (46.2%) without re-running the backtest** and updating `METHODOLOGY.md`.

## Checks to run after any change
```bash
python scripts/serve.py &                 # or the "DraftTrap: serve" run configuration
python scripts/qa.py --out qa             # headless Chromium E2E → qa/qa_report.json (all checks must be true)
python scripts/build_pack.py              # only if scripts/ changed → regenerates web/data/pack.json (~3 s)
python scripts/build_pack.py --cutoff 2026-01-01 --out-pack build/pack_2025.json --no-replays
python scripts/backtest.py                # updates web/data/backtest.json
```
Playwright Chromium may need `LD_LIBRARY_PATH` pointing at the extracted Chromium libs on Linux CI.
On the user's machine, PyCharm run configurations already exist: `DraftTrap: serve`, `Build knowledge pack`, `QA (Playwright)`, `Backtest`.

## Code map
- `DT.orderFor(state)` — returns blue-first or red-first 20-slot order (`state.firstSide`). Never hard-code `DT.DRAFT_ORDER` in new code; use `DT.orderFor(state)`.
- `DT.predict(pack, state)` — next ban/pick prediction → `{slot, side, team, isUs, type, items[]}`.
- `DT.recommendPicks / DT.recommendBans` — our-side recommendations.
- `DT.trapAlert(pack, state)` — trap pick (bait) alert.
- `DT.winProbBlue(pack, state)` — logistic model in `pack.model`.
- `build_pack.py` — single source of truth for every number in the README/METHODOLOGY.

## Review prompts that work well here
- "Run `scripts/qa.py` and list every failed assertion with the screenshot path."
- "Review `predictPick` in `web/js/engine.js` for smoothing weights that could overfit small samples; propose numeric changes only with the backtest command to verify them."
- "Cross-check README numbers against `web/data/pack.json` and `web/data/backtest.json`; flag anything not reproducible."
