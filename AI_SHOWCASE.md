# Best AI-Powered Workflow Story — How DraftTrap was built

**Entrant:** HW Dev (solo) · **Hackathon:** Cloud9 × JetBrains: Sky's The Limit 2026
**Eligible tools:** JetBrains IDEs (PyCharm Community), JetBrains Air, AI Coding Agent Junie

---

## TL;DR

DraftTrap — a Fearless-draft prediction and counter-pick assistant for League of Legends coaches — was designed, engineered, validated and documented in a single AI-assisted build session. A solo developer worked with an **autonomous AI coding agent** (in a terminal workspace) as the builder, and prepared **JetBrains PyCharm + Junie / Air** as the review and steering environment (project config + Junie guidelines are in the repo; what was actually verified in JetBrains Air and Junie is recorded in §6). The interesting part is not that AI wrote code — it is the **workflow that kept the AI honest**: every claim had to survive an automated, reproducible check against real GRID data.

| What | Without AI (manual) | With the AI workflow (actual) |
|---|---|---|
| Ingest 745 compressed GRID event feeds (356 MB → ~7 GB streamed) | days of manual parsing | streaming extractor written and run in **13 seconds** |
| 1,680 complete drafts, 16,800 picks joined to rosters, sides, patches, winners | error-prone spreadsheet work | one deterministic pipeline, 0 side mismatches |
| Win-probability model + chronological holdout | a day of notebook work | 154 champion + 947 pair weights, **0.636 log loss** vs 0.690 baseline |
| Interactive draft UI + replay + dossier | weeks | zero-dependency vanilla JS app with **8 QA screenshots** from automated headless-Chromium runs |
| Documentation | — | every number in the README generated from the measured pack |

---

## The workflow, step by step

### 1. Brief → concept (human decides, AI sharpens)

The entrant set the frame: *Category 2 (LoL) draft management, GRID data, a hook that makes a coach look twice.* The AI drafted the concept — **"Fearless Counter-Radar: predict the opponent's next pick, flag the trap pick, counter it"** — and turned it into an engineering brief: data contract, three coaching questions, validation plan, and the privacy rule (`HW Dev` only, no real names).

### 2. Data first, not code first

Before a single line of UI, the AI read the official GRID starter documentation (the repo ships an `AGENTS.md` written for coding agents), cloned only the metadata and the LoL index, downloaded the 745 feeds, and wrote a streaming extractor that:

* reads only the JSON lines that contain a draft event (2.5% of the stream — everything else is skipped as raw bytes),
* rebuilds the 20-action order from `sequenceNumber`,
* joins `meta/games.csv` for valid sessions, sides, patch and winner,
* **never commits a single byte of GRID data** (license guard in `.gitignore` + the build script writes only aggregates).

`scripts/extract_drafts.py` ran over all 745 series in **13 seconds**.

### 3. The AI found its own assumptions wrong — twice

Two moments show where AI helped most and where the data had to win:

* **"Team 1 isn't always blue."** The first roster join left 43 games with blank player names. The AI traced it to `meta/games.csv` where `team1_side` can be `red`, fixed the side mapping, and the holdout accuracy moved from 63.4% to a clean 63.4% with sane players — then added a 16,800-pick cross-check against `rosters.csv` (0 mismatches).
* **"The draft order was not what I assumed."** The replay tab scored 0% top-1. Instead of tuning the model, the AI tallied the sequence pattern of all 1,680 drafts: **1,443 blue-first, 237 red-first** — the 2026 LCS/LEC feeds use the mirrored order (red bans first, red picks first, blue has last pick). The engine now carries both orders, the UI has a `BLUE 1ST / RED 1ST` toggle, and the replay reads each game's recorded order.

### 4. Explainable model, honest validation

The AI wrote the predictor (Dirichlet-smoothed team/player frequencies × matchup × synergy), the **trap-pick** rule, availability-dependence ban ranking, and a logistic win-probability model. Then it validated the way a skeptic would:

* chronological holdout (last 20% of games): log loss **0.636** vs 0.690 base rate, accuracy **63.4%** vs 56.3% always-blue, Brier 0.223;
* **walk-forward backtest** with a 2025-only profile on 275 games of 2026: pick top-3 **17.2%** vs 8.8% presence baseline, **and ban prediction worse than baseline (4.7% vs 8.5%) — reported openly in the app and README**;
* Fearless compliance check: 959 post-G1 games, **0** repeated picks.

### 5. Closed-loop QA with a headless browser

Every change was checked by the AI through `scripts/qa.py` (Playwright): load the app, click through a full 20-action draft, trigger a trap alert, play Game 2 with 10 Fearless locks, undo, run the replay, switch tabs, resize to 1280 px — then assert on the text and save screenshots. The QA loop caught real bugs before a human ever opened the page: `NaN%` probabilities from an array-vs-number smoothing bug, a stale ban list, a duplicated radar card, and the replay order bug above.

### 6. JetBrains in the loop

* **`.idea/`** — PyCharm project, Python interpreter, inspection profile and four run configurations: `DraftTrap: serve`, `Build knowledge pack`, `QA (Playwright)`, `Backtest`.
* **`.junie/guidelines.md`** — the project's rules for Junie: where data lives, never commit GRID files, how to rebuild the pack, what to check after engine changes, the "explain every number with n" rule. Junie picks this file up automatically in JetBrains Air, inside PyCharm, and in the CLI.
* **JetBrains Air / Junie prompt loop** prepared for the review pass on the entrant's workstation (the same prompts are stored in `.junie/guidelines.md`), e.g.:
  * *"Read `.junie/guidelines.md`. Run the QA script and list every assertion that failed, with the screenshot path."*
  * *"In `web/js/engine.js`, review `predictPick` for smoothing weights that could overfit a 30-game sample; propose numeric changes only, with the backtest command to verify them."*
  * *"Check the README numbers against `web/data/pack.json` and `web/data/backtest.json`; flag any number that is not reproducible."*
* The project is deliberately **small enough for a coding agent to hold in context** (pure JS engine ≈ 500 lines, Python pipeline ≈ 800 lines) so that Junie/Air can make changes and verify them with the same `scripts/qa.py` + `scripts/backtest.py` loop.

#### What was actually verified with JetBrains on 2026-12-30

* **JetBrains Account + Air web sign-in (done).** Signed in to `https://air.jetbrains.cloud` with the GitHub account `jackhyunwoo` (JetBrains Account → Continue with GitHub), creating the JetBrains Account, and connected the repository through the GitHub App **JetBrains Air** scoped to the single repository `jackhyunwoo/drafttrap-fearless-radar` (Settings → VCS Providers: "Connected as jackhyunwoo with access to jackhyunwoo orgs"; `docs/screenshots/10_jetbrains_air_repo_connected.png`, `11_jetbrains_air_github_connected.png`). Air created the environment `drafttrap-fearless-radar`; the New Task screen shows the repository and `main` branch selected.
* **Air cloud task with Junie (not run — blocked by licence on a free account).** In Air web the agent picker returned "Failed to load agents" (`api.jetbrains.cloud/agent-spawner/agents` → HTTP 403) and the quota / credit panels failed to load. The JetBrains Account shows "No Available Licenses" and JetBrains AI Settings offers only the paid AI Pro / AI Ultimate purchase. Per the Air documentation (Get access to Air, updated 2026-12-22), cloud tasks and automations for an individual user require JetBrains AI Pro, AI Ultimate, All Products Pack or dotUltimate; "JetBrains AI Free" is not included. Junie Lite is free with any JetBrains account but is offered in "JetBrains Air in your IDE" and in Junie CLI, not in Air cloud web runs. Screenshot: `docs/screenshots/12_jetbrains_air_agent_unavailable_free_plan.png`.
* **Junie CLI 26.12.2 (build 4327.12) — installed; sign-in could not be completed in the build sandbox.** Installed from the official installer in the Linux build sandbox and reached its sign-in screen ("Continue with JetBrains AI (individual, free tier included)"). Its sign-in is an OAuth flow that returns to a browser on the same machine (loopback callback), or shows an authorization code to paste into the live CLI session. This build sandbox runs every tool step in a fresh process namespace (a background CLI process is killed when the step ends), and its headless browser cannot sign in to the JetBrains Account (the account was created through GitHub and offers no email sign-in without setting a new password). No Junie task was therefore executed here and no Junie output is claimed. The review prompts in `.junie/guidelines.md` remain ready to run in one step in a JetBrains IDE with the Air plugin and Junie Lite (free) on the entrant's machine.

### 7. Documentation as a build artefact

Every number in the README and `METHODOLOGY.md` is emitted by `build_pack.py` / `backtest.py`; the devpost text and the 2-minute video storyboard were generated from the same measured facts, so the pitch cannot drift from the product.

---

## What worked

* **Let the data veto the AI.** Both big fixes came from measuring the corpus rather than arguing about code.
* **Report the losses.** The backtest says ban prediction is weak; the app says so too. Judges and coaches trust tools that show their sample sizes.
* **Automate the eyes.** A headless-Chromium QA script gave a solo developer a reviewer that never gets tired.
* **Keep the demo key-free.** The knowledge-pack design means the judge's first click never waits on an API key.

## What didn't

* A 4 GB sandbox could not finish a full PyCharm headless inspection (JVM OOM), so IDE-level review and the Junie session were moved to the entrant's workstation — the `.idea` run configurations and `.junie` guidelines were prepared here so that session is a five-minute check. On 2026-12-30 the JetBrains Account + Air web sign-in and the GitHub connection of `jackhyunwoo/drafttrap-fearless-radar` were completed, but Air cloud tasks need a paid JetBrains AI licence (individual free accounts are not included) and the Junie CLI could not finish its OAuth sign-in inside the step-sandbox — so no Junie review run exists in this repository yet.
* First-pass likelihoods were too flat (top pick ≈ 4% over 150 legal champions); sharpening the head with a fixed exponent (2.6) was a presentation decision and is documented as such.
* The first trap threshold flagged too many mid picks; it was tightened to "likely AND expected win rate ≤ 46.2%".

## Reproduce it

```bash
python scripts/serve.py          # the app
python scripts/qa.py             # automated end-to-end QA + screenshots
python scripts/backtest.py       # walk-forward metrics
```

## Session log

| Date | Tool | What it did |
|---|---|---|
| 2026-12-30 | AI coding agent (terminal workspace) | brief → data pipeline → engine → UI → automated QA → docs (this repo) |
| 2026-12-30 | PyCharm Community 2025.3 | installed for the build; headless inspection could not finish in the 4 GB build sandbox (JVM OOM) — `.idea` run configs, interpreter and inspection profile committed for the IDE review pass |
| 2026-12-30 | JetBrains Air / Junie | project guidelines and review prompts written to `.junie/guidelines.md`; review session to be run on the entrant's workstation |
| 2026-12-30 | JetBrains Air (web) | signed in with GitHub `jackhyunwoo`; connected only `jackhyunwoo/drafttrap-fearless-radar` through the JetBrains Air GitHub App; environment `drafttrap-fearless-radar` created (screenshots 10–11) |
| 2026-12-30 | JetBrains Air cloud task | not run: agent list returned HTTP 403 and the account has no JetBrains AI licence; Air individual cloud tasks require AI Pro / AI Ultimate / All Products Pack / dotUltimate (screenshot 12) |
| 2026-12-30 | Junie CLI 26.12.2 (4327.12) | installed from the official installer in the build sandbox; reached the sign-in screen, but OAuth sign-in (same-machine browser loopback, or a code pasted into a live CLI session) could not be completed across the sandbox's per-step processes — no Junie session executed |
