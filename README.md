# DraftTrap — Fearless Counter-Radar

**Scout smarter. Draft sharper.** A League of Legends draft assistant for pro coaches built on official GRID match data:
it predicts an opponent's **next Fearless-draft ban/pick**, flags **trap picks** ("let them have it"), recommends **counters** by live win-probability delta, and shows a **win probability** after every action.

> **The hook:** *When a coach repeats the same draft mistake three times, you have already won.* DraftTrap is built to find that third mistake before it happens.

Built for **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** — Category 2 (LoL): **Macro Scouting & Draft Management System** — by **HW Dev** (solo).
Also submitted to the bonus prize **Best AI-Powered Workflow Story** (see [`AI_SHOWCASE.md`](AI_SHOWCASE.md)).

**▶ Live demo (GitHub Pages):** <https://jackhyunwoo.github.io/drafttrap-fearless-radar/> — the full simulator runs in the browser with the bundled knowledge pack, no install or keys needed.

![DraftTrap simulator](docs/screenshots/01_simulator_initial.jpg)

---

## Why it exists

Pro coaches prepare drafts in spreadsheets. A pick/ban frequency sheet stops being true the moment a champion gets locked — and in **Fearless** the pool shrinks every game. Cloud9's coaches need three answers *in the draft room, in real time*:

1. **What will they do next?** A ranked likelihood over every legal ban / pick, conditioned on who is on the clock, the player in that role, the game number, the Fearless lock list, head-to-head matchups and pair synergy.
2. **Is their comfort pick a trap?** If the opponent is likely to lock a champion they historically lose on (or that your current composition holds to ≤46%), DraftTrap tells you **not to ban it** — let them have it and punish it later.
3. **What should we take instead?** Your pick list is ranked by the trained model's **win-probability delta**, plus matchup edge against the enemy composition, pair synergy and the starter's comfort. Ban lists come from **availability dependence**: what happens to the opponent when a champion is denied (banned or Fearless-locked) versus available, with sample sizes.

Every number on screen carries its evidence: `n` games, record, last-150-day recency weighting, and the exact formula in [`METHODOLOGY.md`](METHODOLOGY.md).

---

## What's in the app

| Feature | What it does |
|---|---|
| **Draft board** | Standard pro draft order, 20 actions, role slots (TOP/JGL/MID/BOT/SUP), both orders: **blue-first** (1,443 games) and **red-first** (237 games of the 2026 LCS/LEC feeds). |
| **Opponent radar** | Next ban/pick **likelihood top 3** with role, bar, and evidence lines (player pool, team frequency, matchup vs your picks, synergy, league presence). |
| **Trap alert** | "Let LYON have Xin Zhao" — likely pick + their record + how your comp holds it. |
| **Counter radar** | For your pick: top 3 with `+X.Xpp` win-probability delta, matchup edge, starter comfort. For your ban: availability-dependence ranking. |
| **Live win probability** | Logistic model (champion values, pair synergies, team strength) recomputed after every action with a sparkline of the draft. |
| **Fearless pool** | G2–G5: champions picked in earlier games of the series are locked for both teams; **Next game** carries all 10 picks into the lock list. |
| **Replay (backtest tab)** | Step through real 2026 GRID series action by action and score the same engine (`TOP-1 / TOP-3 / MISS`). |
| **Scouting dossier** | Opponent & own team: record by game number, side splits, most drafted, most banned, roster & champion pools, availability dependence table. |
| **GRID adapter** | `scripts/grid_client.py` — GRID File Download API / Series State GraphQL when `GRID_API_KEY` is set, local starter-repo feeds otherwise. |

More screenshots: [`docs/screenshots`](docs/screenshots) — opponent pick radar, trap alert, Fearless game 2, replay, methodology.

---

## Quick start (no keys, no build step)

The repo ships a **knowledge pack** (`web/data/pack.json`, 705 KB of aggregate statistics + model weights) so the demo runs offline.

```bash
git clone <this repo> && cd cloud9-jetbrains   # or open the folder in PyCharm
python3 scripts/serve.py                        # → http://localhost:8000
# any static server works too:  python3 -m http.server -d web 8000
```

Open `http://localhost:8000`. Default scenario: **Cloud9 Kia (blue)** vs **LYON**, Game 1, blue-first order.

1. Slot 1 is your ban → the radar shows **your ban recommendations** (availability dependence vs LYON).
2. Click a recommendation or any champion tile → slot 2 is LYON's ban → the radar switches to **opponent radar**.
3. `SIM TO MY TURN` auto-drafts the opponent's picks (top-1 model) until you are up again; `SIM DRAFT` finishes the game.
4. After slot 20 → `NEXT GAME →` locks all 10 picks into the **Fearless pool** for G2.
5. `REPLAY` tab → pick one of three real GRID series → `REVEAL NEXT ACTION` or `AUTO-RUN GAME`.

---

## How it works (short version)

**Knowledge pack** — built from all 745 LoL series feeds in the official GRID starter data: **1,680 complete-draft games**, **726 series**, **53 teams**, **156 champions**, patches 15.1 → 16.17 (2025-01-15 → 2026-10-12).

| Statistic | Value |
|---|---|
| Games with a 20-action draft (valid session) | 1,680 (721 G1 · 549 G2 · 304 G3 · 76 G4 · 30 G5) |
| Fearless check — post-G1 games / re-used earlier picks | 959 / **0** (100% consistent with Fearless locks) |
| Distinct champions per series (avg) | 23.1 |
| Draft order mix | 1,443 blue-first · 237 red-first (2026 LCS/LEC) |
| Blue-side win rate | 52.5% |

**Next-action prediction** — role-conditioned smoothed frequencies: Dirichlet prior on league pick share, player-vs-team blend, recency (last 150 active days ×2), matchup factor vs the enemy's current picks, synergy factor with the team's own picks. See the formulas in [`METHODOLOGY.md`](METHODOLOGY.md).

**Trap pick** — predicted likelihood ≥7% (sharpened share) and expected win rate with the champion ≤46.2% (their own record blended with how it fares against your current composition).

**Live win probability** — L2 logistic model on 1,680 games: symmetric champion values (154), within-team pair synergies (947), team strength (leave-one-out logit), intercept = blue edge. Chronological holdout (last 20% = 336 games, 2026-02-16 → 2026-10-12):

| Metric | Model | Baseline |
|---|---|---|
| Log loss | **0.636** | 0.690 (base rate) |
| Accuracy | **63.4%** | 56.3% (always blue) |
| Brier | **0.223** | — |

**Walk-forward pick-prediction backtest** (2025-only profile → 275 test games of the 2026 LCS/LEC, 2,750 pick slots):

| Metric | Engine | Presence-only baseline |
|---|---|---|
| Pick Top-1 hit | **5.8%** | 4.0% |
| Pick Top-3 hit | **17.2%** | 8.8% |
| Ban Top-1 hit | 4.7% | 8.5% (ban behaviour is coach-specific — we report this honestly) |

---

## Rebuild the knowledge pack from GRID data

Raw GRID feeds are **licensed for this hackathon only** and are **never committed** to this repository. Aggregates and model weights are allowed ("aggregate results are fine to commit"); the three replay files are the "small excerpts … to demonstrate the project to judges" that the data license permits.

```bash
# 1. Official starter repo next to this project (not inside it)
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git
cd stl-hackathon-2026-grid-starter && git sparse-checkout set --no-cone '/meta/' '/lol/series.csv' && cd ..

# 2. Python deps (only needed to rebuild)
pip install -r requirements.txt          # zstandard, numpy, scikit-learn, playwright (QA only)

# 3. Fetch the 745 LoL feeds (≈356 MB) into ../stl-hackathon-2026-grid-starter/lol/
python scripts/fetch_grid_data.py

# 4. Extract drafts → aggregate pack + model → replays
python scripts/extract_drafts.py --out build/drafts.json     # 13 s
python scripts/build_pack.py                                 # writes web/data/pack.json, replays.json

# 5. Optional: walk-forward backtest (needs Chromium for Playwright)
python scripts/build_pack.py --cutoff 2026-01-01 --out-pack build/pack_2025.json --no-replays
python scripts/backtest.py                                   # writes web/data/backtest.json

# 6. QA: drive the app in headless Chromium, screenshots + JSON report
python scripts/qa.py --out qa
```

`STL_DATA_DIR` overrides the data directory (default `../stl-hackathon-2026-grid-starter`). `build/`, `stl-hackathon-2026-grid-starter/`, `*.zst`, `*.jsonl`, `*.parquet` are git-ignored — see `.gitignore`.

---

## GRID adapter

```bash
python scripts/grid_client.py --list                                   # local series index
python scripts/grid_client.py --series 3000378 --out build/s.json      # local starter feed
GRID_API_KEY=... python scripts/grid_client.py --series 3000378 --api  # GRID File Download API
GRID_API_KEY=... python scripts/grid_client.py --state 3000378         # Series State GraphQL snapshot
python scripts/grid_client.py --series 3000378 --append-to-replays     # add to the Replay tab
```

* File Download API: `GET https://api.grid.gg/file-download/list/{seriesId}` (header `x-api-key`) → `events-grid` file → parsed with the same extractor as the starter feeds (`.jsonl` / `.zip` / `.zst`).
* Series State API: `POST https://api.grid.gg/live-data-feed/series-state/graphql` (Open Access keys use `https://api-op.grid.gg/...`).
* The output is the exact replay shape the web app consumes, so a live-fetched series can be replayed without touching the pack.

---

## JetBrains tooling

DraftTrap is configured to be driven from JetBrains **PyCharm** (Community edition is free), **JetBrains Air** and the **Junie** coding agent:

* `.idea/` — project module, Python interpreter, inspection profile and **run configurations**: `DraftTrap: serve`, `Build knowledge pack`, `QA (Playwright)`, `Backtest`.
* `.junie/guidelines.md` — project guidelines Junie automatically picks up in Air / IDE / CI.
* [`AI_SHOWCASE.md`](AI_SHOWCASE.md) — the Best AI-Powered Workflow Story case study (what the AI agent did, where it saved time and where it failed, with a checklist for the JetBrains session evidence).

Open the folder in PyCharm → choose the `DraftTrap: serve` run configuration → the app starts at `http://localhost:8000`.

---

## Repository layout

```
cloud9-jetbrains/
├── web/                      zero-dependency app (HTML + CSS + vanilla JS)
│   ├── index.html
│   ├── css/style.css
│   ├── js/engine.js          draft order, prediction, trap, counter, win-prob (pure logic)
│   ├── js/app.js             UI rendering + interactions + replay
│   └── data/pack.json        aggregate statistics + model weights (committed)
│       data/replays.json     3 real draft excerpts (13 games) for the Replay tab
│       data/backtest.json    walk-forward backtest metrics
├── scripts/
│   ├── fetch_grid_data.py    download LoL feeds from the official starter repo
│   ├── extract_drafts.py     GRID event feeds → build/drafts.json (20 actions per game)
│   ├── roles.py              champion → role affinity table
│   ├── build_pack.py         aggregates + win-prob model + replays (+ --cutoff for backtests)
│   ├── backtest.py           walk-forward evaluation in headless Chromium
│   ├── grid_client.py        GRID API adapter (File Download / Series State) + local fallback
│   ├── serve.py              local static server
│   └── qa.py                 Playwright end-to-end QA + screenshots
├── .idea/ .junie/            JetBrains project config + Junie guidelines
├── docs/screenshots/         QA captures
├── METHODOLOGY.md            full method, formulas, validation, limitations
├── AI_SHOWCASE.md            Best AI-Powered Workflow Story
├── DEVPOST_SUBMISSION.md     ready-to-paste English submission copy
├── DEMO_VIDEO_SCRIPT.md      2-minute demo video storyboard
├── LICENSE                   MIT
└── requirements.txt
```

---

## Limitations & roadmap

* Coverage is the GRID LoL corpus (LCK / LCS / LEC / LTA, 2025–2026, patches 15.1–16.17). A roster move or a new patch is reflected only once games are recorded.
* Matchups and synergies are observational pro-play frequencies shrunk toward 50%, not causal counter facts.
* Pick predictions beat a presence-only baseline ~2× on top-3; ban predictions do not (documented openly).
* Next: GRID live Series State polling during a real draft, BO3/BO5 series-level draft plans, and opponent "draft fingerprint" clustering.

---

## License

Code and aggregate data: [MIT](LICENSE). GRID raw data: proprietary, hackathon-use only, not included.
DraftTrap is an independent project and is not endorsed by Riot Games; League of Legends is a trademark of Riot Games, Inc.
