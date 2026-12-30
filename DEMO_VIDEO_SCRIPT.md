# Demo video script — DraftTrap (2:00, under 3:00 limit)

* Public on YouTube, ≤ 3:00, shows the project working end-to-end.
* Record 1920×1080, browser window at 100% zoom, `python scripts/serve.py` → `http://localhost:8000`.
* Voice: English (submission language rule). On-screen captions can be burned in.
* No copyrighted music. No third-party trademarks beyond nominative use of the game/hackathon names.

---

## Shot list

| Time | Screen / action | Narration (VO) | On-screen caption |
|---|---|---|---|
| **0:00–0:12** | Title card: DraftTrap logo, "Fearless Counter-Radar", "Cloud9 × JetBrains — Sky's The Limit 2026 — Category 2 — HW Dev" | "Every League of Legends coach walks into a Fearless draft with a spreadsheet that stops being true the moment a champion is locked. DraftTrap fixes that." | *DraftTrap — Fearless Counter-Radar* |
| **0:12–0:22** | App initial state. Point at the top stat pills: **1,680 GRID GAMES · 726 SERIES · 100% FEARLESS VERIFIED · 63.4% holdout acc**. Hover the draft board. | "It's built on 1,680 complete pro drafts from official GRID data — every single one verified to follow Fearless rules: zero repeat picks after game one." | *1,680 games · 0 Fearless violations* |
| **0:22–0:35** | Default scenario: Cloud9 Kia (blue) vs LYON, Game 1. Read the radar: **YOUR BAN — Braum −26pp**. Explain the evidence line: "Denied Braum: LYON win 23% (3-10) vs 61% available". Click **BAN Braum**. | "Slot one. We're on the clock. DraftTrap doesn't just say who's strong — it measures what happens to this opponent when a champion is denied. Braum? LYON win 23% without it, 61% with it." | *Availability dependence: −26pp* |
| **0:35–0:50** | Slot 2: radar flips to **OPPONENT RADAR — LYON predicted next BAN: Vi 8%, Ezreal 6%, Ambessa 5%**. Zoom on evidence lines (team bans, C9 pick tendency, league presence). Click **BAN Vi**. Then click **SIM TO MY TURN** twice → reach **slot 7, our first pick**. | "The moment the opponent is on the clock, the radar flips: their next ban, their next pick — ranked, with the evidence behind every number: how often they ban it, how often we pick it, how often it wins." | *Opponent radar: ranked likelihood top 3* |
| **0:50–1:08** | Slot 7: **YOUR PICK — COUNTER RADAR**: Taliyah `+3.7pp`, Poppy `+2.3`, Ashe `+2.3`. Highlight "Loki · 10 games · 70% WR", "Draft win prob 56.3% → 60.0%". Click **LOCK IN Taliyah**. | "Now it's our pick. Each recommendation is priced in live win probability: Taliyah moves our draft from 56.3 to 60 percent, it's the starter's most-played mid, and it pairs with what we already have." | *Counter radar: model delta + matchup + comfort* |
| **1:08–1:28** | Slot 8: **LYON predicted next PICK: Yunara 15% · Rumble 10% · Yone 6%** with `REAL THREAT` badges. Step forward with `SIM TO MY TURN` / locks until the gold **TRAP ALERT** card appears ("Let LYON have Xin Zhao — 11% likely · 7-8 with it · your comp holds it to 43% over 166 matchups"). Hold on the card 3 s. | "Here's the twist. When the opponent is likely to lock a comfort pick that actually loses for them, DraftTrap raises a trap alert: let them have it. Xin Zhao: eleven percent likely, they're seven and eight with it, and our comp holds it to 43 percent." | *TRAP ALERT — don't ban it* |
| **1:28–1:40** | `SIM DRAFT` to slot 20 → **DRAFT COMPLETE** card with projected winner and win probability. Click **NEXT GAME → LOCK 10 FEARLESS**. Game 2 board: **FEARLESS POOL · 10 LOCKED** chips visible; radar shows our ban recs for Game 2. | "Finish the draft: a projected winner and a live win-probability curve through all twenty actions. Next game — all ten champions are locked for both teams. The pool shrinks exactly like it does on stage." | *Fearless pool: 10 locked → Game 2* |
| **1:40–1:56** | Toggle **REPLAY** → pick "LCS Split 3 2026 · LYON vs Cloud9 Kia" → click **AUTO-RUN GAME** → show the prediction log (TOP-1 / TOP-3 / MISS) and the real series result. | "And because we don't just want a demo — hit replay. The same engine calls a real 2026 GRID draft slot by slot and grades itself: top-1, top-3, miss." | *Replay: the engine grades itself on real drafts* |
| **1:56–2:00** | Scroll to **METHODOLOGY** tab briefly: holdout numbers + walk-forward table; cut to title card "DraftTrap — HW Dev — github.com/jackhyunwoo/drafttrap". | "Sixty-three percent accuracy on a chronological holdout, double the baseline on pick top-3, and every limitation published in the app. DraftTrap — scout smarter, draft sharper." | *HW Dev · github.com/jackhyunwoo/drafttrap · MIT* |

---

## Recording checklist

1. `python scripts/serve.py` and open `http://localhost:8000` — no keys needed.
2. Close other tabs; use a clean Chrome window 1920×1080, 100% zoom; hide the bookmarks bar.
3. Follow the click path above. If a random recommendation differs slightly, keep the flow (the numbers in the narration must match what is on screen — re-read them live).
4. Record with OBS (or any screen recorder with mic), 30 fps, 1080p.
5. Export ≤ 2:10; upload to YouTube as **Public**, title: *DraftTrap — Fearless Counter-Radar | Cloud9 × JetBrains Sky's The Limit 2026*, description: one paragraph + repo link + "Built by HW Dev".
6. Paste the URL into the Devpost form (Demo video field) and the bonus field (AI_SHOWCASE.md link).

## Optional 30-second bonus cut (Best AI-Powered Workflow Story video)

Same page: show `AI_SHOWCASE.md` on GitHub + the QA screenshot folder + `.junie/guidelines.md`, voice-over: "Built in one AI-assisted session: an autonomous coding agent wrote the pipeline, the engine and a headless-browser QA loop; JetBrains PyCharm run configs and Junie guidelines kept the review loop reproducible — and the data vetoed the AI twice."
