# Devpost submission copy — DraftTrap (Cloud9 × JetBrains: Sky's The Limit 2026)

Use this file as the source for the Devpost form. All copy is in English (rule: submission materials in English).
Author / presenter everywhere: **HW Dev** (solo). Do not add real name, company, school.

---

## Basic fields

| Field | Value |
|---|---|
| Project name | **DraftTrap — Fearless Counter-Radar** |
| Tagline (≤ 60 chars) | *Predict their next pick. Let them fall into the trap.* |
| Category | **Category 2 (LoL): Macro Scouting & Draft Management System** |
| Code repository | `https://github.com/jackhyunwoo/<repo>` (public, MIT, About → license visible) |
| Working demo link | `https://jackhyunwoo.github.io/<repo>/` or any static host of `/web` (no keys needed) |
| Demo video | `https://youtu.be/<id>` (public, ≤ 3:00) — see `DEMO_VIDEO_SCRIPT.md` |
| Bonus — Best AI-Powered Workflow Story | `https://github.com/jackhyunwoo/<repo>/blob/main/AI_SHOWCASE.md` |
| Built with | `javascript`, `html`, `css`, `python`, `zstandard`, `scikit-learn`, `numpy`, `playwright`, `grid`, `jetbrains`, `pycharm`, `junie` |

---

## Elevator pitch (short description)

DraftTrap is a League of Legends draft assistant for pro coaches built on official GRID match data. At every slot of a 20-action draft it predicts the opponent's next ban or pick with a ranked likelihood, flags **trap picks** — the comfort champion you should let them have — and recommends counters ranked by a live win-probability model trained on 1,680 pro games. It supports both draft orders and full **Fearless** series (champions picked in earlier games lock for both teams), and ships with a replay tab that scores the same engine on real 2026 series.

---

## Inspiration

Every coach walks into a draft holding a spreadsheet of pick/ban frequencies that stops being true the moment a champion is locked — and in Fearless the pool shrinks every single game. We wanted a tool that answers the three questions a coach actually asks in the draft room, in real time: *What will they do next? Is their comfort pick a trap? What should we take instead?* The hook: **when a coach repeats the same draft mistake three times, you have already won.**

## What it does

* **Opponent radar** — ranked likelihood top 3 for the opponent's next ban or pick, conditioned on who is on the clock, the starter in that role, recency-weighted team frequency, Fearless locks, head-to-head matchups against your current picks, and pair synergy with theirs.
* **Trap alert** — when the opponent is likely to lock a champion that historically loses for them (or that your current composition holds to ≤46%), DraftTrap tells you **not to ban it**.
* **Counter radar** — your pick list ranked by the live win-probability delta plus matchup edge, synergy and the starter's comfort; your ban list ranked by the opponent's availability dependence (their win rate when a champion is denied vs available, with sample sizes).
* **Live win probability** — a logistic model (champion values, pair synergies, team strength) updated after every action, with a sparkline through the draft.
* **Fearless series mode** — Game 2–5 carry all previously picked champions into a lock list for both teams; the pool visibly shrinks.
* **Dual draft order** — 1,443 games of the corpus are blue-first and 237 are red-first (2026 LCS/LEC); a toggle mirrors the order and replays use each game's recorded order.
* **Replay tab** — step through three real 2026 GRID series action by action; the engine's prediction is scored TOP-1 / TOP-3 / MISS.
* **Scouting dossier** — opponent and own-team profile: record by game number, side splits, most drafted, most banned, roster and champion pools, availability dependence table.

## How we built it

**Data.** Official GRID LoL event feeds (745 series, 356 MB compressed) from the Cloud9 starter repository. A streaming Python extractor reads only draft events and rebuilds **1,680 complete 20-action drafts** across **726 series, 53 teams, 156 champions, patches 15.1–16.17** (2025-01 → 2026-10). Raw GRID data is licensed for the hackathon only and is never committed; the repo ships a 705 KB **knowledge pack** of aggregate statistics and model weights.

**Prediction.** Role-conditioned smoothed frequencies: Dirichlet prior on league pick share, player-vs-team blend, recency (last 150 active days ×2), matchup factor against enemy picks, synergy factor with own picks. Likelihood shares are display-sharpened (θ = 2.6) without changing the ranking. Trap = likely pick (≥7% share) with expected win rate ≤ 46.2%.

**Win probability.** L2 logistic model on all 1,680 games: 154 champion values, 947 within-team pair synergies, leave-one-out team strength. **Chronological holdout** (336 games): log loss **0.636** vs 0.690 baseline, accuracy **63.4%** vs 56.3% always-blue, Brier 0.223.

**Validation.** Walk-forward backtest (2025-only profile → 275 games of the 2026 LCS/LEC, 2,750 pick slots): pick top-1 **5.8%** vs 4.0% baseline, top-3 **17.2%** vs 8.8% baseline. Ban prediction is weaker than a presence-only baseline and is reported openly. Fearless check: 959 post-G1 games, **0** repeated picks.

**App.** Zero-dependency HTML/CSS/vanilla JS (`engine.js` is pure logic, `app.js` is UI) with an optional Python **GRID adapter** (`scripts/grid_client.py`: File Download API / Series State GraphQL with `x-api-key`, local fallback without a key).

**JetBrains tools.** PyCharm Community (project + interpreter + inspection profile + four run configurations in `.idea/`), JetBrains Air and AI Coding Agent Junie (project guidelines in `.junie/guidelines.md`; review loop documented in `AI_SHOWCASE.md`).

## Challenges we ran into

* **Side mapping.** `meta/games.csv` `team1_side` is not always blue — 43 games were silently mismatched until we cross-checked rosters (0 mismatches on 16,800 picks after the fix).
* **Draft order was not fixed.** Replays scored 0% until we tallied the sequence pattern: 2026 LCS/LEC feeds are red-first. Both orders are now supported.
* **Calibration vs. presentation.** With ~150 legal champions a raw distribution tops out at ~4%; we sharpen the head for display and report only honest backtest numbers.
* **Licensing.** GRID data must not be redistributed; we designed around a committed aggregate pack plus three permitted short replay excerpts.

## Accomplishments we're proud of

* A complete, explainable draft assistant that runs **offline with no keys** and still has a real GRID API adapter.
* Honest out-of-sample validation (holdout + walk-forward + Fearless compliance check) baked into the product UI.
* Automated end-to-end QA (headless Chromium, 8 screenshots, assertion report) for a solo build.

## What's next

Live GRID Series State polling during a real draft, BO3/BO5 series-level draft plans, opponent draft-fingerprint clustering, and coach-editable priors for roster changes and new patches.

## Built with

`javascript` · `html5` · `css3` · `python` · `zstandard` · `numpy` · `scikit-learn` · `playwright` · `GRID esports data` · `PyCharm` · `JetBrains Air` · `Junie`

---

## Additional info / testing instructions for judges

Open the demo link (or run `python scripts/serve.py` → `http://localhost:8000`). No login, no key.
Suggested 60-second check:

1. Default state: **Cloud9 Kia (blue) vs LYON**, Game 1. Read the **your ban** recommendations on the right (availability dependence vs LYON).
2. Click `BAN Braum` (or any pool champion) → slot 2 is LYON's ban → the radar switches to **opponent radar** with likelihood top 3.
3. Click `SIM TO MY TURN` → repeat → reach slot 7 (your first pick): see the **counter radar** with `+pp` win-probability deltas.
4. Lock a pick and step through the opponent's pick slots — watch for the gold **TRAP ALERT** card and the `REAL THREAT` badges.
5. Let `SIM DRAFT` finish → `NEXT GAME →` → Game 2 shows **10 FEARLESS LOCKED** champions.
6. Switch to **REPLAY** → `AUTO-RUN GAME` to score the engine on a real 2026 series; open **METHODOLOGY** for formulas, holdout metrics and the walk-forward table.

Known limitations are listed in the README and in the app's Methodology tab (LCK 2026 not in the corpus, ban prediction below baseline, observational matchup rates).
