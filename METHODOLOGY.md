# DraftTrap — Methodology Write-up

> Category 2 (LoL): Macro Scouting & Draft Management System · Cloud9 × JetBrains: Sky's The Limit 2026 · HW Dev

## 1. Approach in one paragraph

DraftTrap treats the draft as a sequence of 20 decisions and answers three coaching questions at every step: **what will the opponent do next**, **is their comfort pick a trap**, and **what should we take or remove instead**. All three come from one reproducible pipeline over the official GRID LoL event feeds: streaming draft extraction (1,680 complete-draft games), aggregate team/player/matchup/synergy tables with explicit smoothing and recency, and a logistic win-probability model trained on the full corpus and validated on a chronological holdout. The browser engine is deterministic, pure JavaScript, and every number shown carries its sample size.

## 2. Data pipeline

| Step | Script | Output |
|---|---|---|
| Download 745 LoL feeds from `cloud9esports/stl-hackathon-2026-grid-starter` (356 MB, never committed) | `scripts/fetch_grid_data.py` | `../stl-hackathon-2026-grid-starter/lol/*.zst` |
| Stream each feed, read only `team-banned-character` / `team-picked-character` events, rebuild the 20-action draft per game, join with `meta/games.csv` (valid sessions, sides, winner, patch) | `scripts/extract_drafts.py` | `build/drafts.json` (726 series, 1,680 games) |
| Role assignment: max-likelihood permutation of 5 champions → T/J/M/B/S against a hand-curated affinity table; attach player in-game nicknames from `meta/rosters.csv` | `scripts/roles.py`, `build_pack.py` | roles + players per pick |
| Aggregates: champion stats, team tendencies (picks/bans/availability dependence), player pools, matchup & synergy counts, logistic model, replay excerpts | `scripts/build_pack.py` | `web/data/pack.json` (705 KB), `replays.json`, `backtest.json` |

**Sanity checks**

* 1,680 of 1,741 LoL games in `meta/games.csv` yield a complete 20-action draft on a valid session (17 incomplete, 40 invalid-session, rest duplicated sessions).
* Draft order is not uniform: **1,443 games are blue-first** and **237 games** in the 2026 LCS/LEC feeds are **red-first** (mirror image: red bans first, red picks at slot 7 and 17-18-20 mirrored). The engine carries both orders and the replay uses the recorded order of each game.
* **Fearless validation:** across 959 games played after Game 1, **0** re-used a champion picked earlier in the same series. The corpus is 100% consistent with Fearless rules, and the simulator's lock logic mirrors it.
* Sides come from `meta/games.csv` (`team1_side` is not always blue) and are cross-checked against `rosters.csv`: 0 mismatches on 16,800 picks.

## 3. Next-action prediction

For every legal champion `c` and open role `r` on the acting team:

```
share(c, r) = roleFit(c, r) × popularity(c | r) × matchup(c vs enemy picks) × synergy(c with own picks)

popularity(c | r) = γ · (player picks + 10·p0) / (player games + 10)
                  + (1−γ) · (team picks + 18·p0) / (team games + 18)
γ = player games / (player games + 25)

matchup factor  = exp(3.2 × (avg win-rate of c vs enemy picks − 0.5))
synergy factor  = exp(2.2 × (avg pair win-rate of c with own picks − 0.5))
```

* `p0` = league-wide pick share of `c` in role `r` (Dirichlet prior: `(count + 0.5) / (role picks + 0.5·156)`).
* Team and player counts are **recency weighted**: games in the team's last 150 active days count double.
* Matchup/synergy rates are L2-smoothed toward 50% with 8 pseudo-games; pairs with fewer than 5 observations are not cited as evidence.
* `roleFit` = 1.0 primary / 0.55 secondary / 0.25 tertiary / 0.06 off-role; roles below 0.2 are not considered.
* A champion's score is its best open-role share. Displayed **likelihood share** = `share^2.6 / Σ share^2.6` (temperature 2.6 only sharpens the head of the ranking for display; it never changes the order).

**Ban prediction** blends the team's recency-weighted ban rate with a threat score for the enemy (their pick rate + league presence) and a context factor (how well the candidate does against the acting team's current picks and pairs with the enemy's picks), with the same smoothing.

## 4. Trap pick (the bait alert)

A predicted champion is flagged **TRAP** when:

* its likelihood share ≥ 7% (i.e. it is a top candidate), and
* `outcome ≤ 46.2%`, where `outcome = 0.55·(their win rate with the champion, shrunk to the league rate over 6 games) + 0.45·(shrunk head-to-head win rate against the enemy's current picks)`.

The coaching advice is deliberately counter-intuitive: **do not ban it**. The card shows the three numbers behind the call — likelihood, their record with it, how your current composition holds it — plus the matchup sample size.

## 5. Counter recommendations

* **Your pick** — ranked by `0.55 × win-prob delta (pp) + 0.42 × (matchup edge − 0.5) + 0.12 × (synergy − 0.5) + comfort`. Win-prob delta is the live model's change when the champion is added to your side on the current slot.
* **Your ban** — ranked by the opponent's **availability dependence** (`win rate when the champion is available to them − win rate when it is denied`), plus the champion's likelihood in the opponent's next pick and their pick frequency. Availability is not random (teams ban what they respect), so the delta is presented with both sample sizes as a signal to check, not proof of causation — the UI and dossier say so.

## 6. Live win probability

Logistic regression over 1,680 games, symmetric features:

```
logit P(blue wins) = b0 + 0.841·(rating_blue − rating_red)
                   + Σ v[c] for blue picks − Σ v[c] for red picks
                   + Σ s[pair] for blue pairs − Σ s[pair] for red pairs
```

* `v[c]`: 154 champion values; `s[pair]`: 947 within-team pair synergies with ≥12 training occurrences.
* `rating`: smoothed logit of the team's win rate, leave-one-out for training features.
* L2 penalty `C=0.02` chosen on a chronological split.

| Train / test | Test window | Log loss | Baseline log loss | Accuracy | Always-blue | Brier |
|---|---|---|---|---|---|---|
| 1,344 / 336 | 2026-02-16 → 2026-10-12 | **0.6364** | 0.6897 | **63.4%** | 56.3% | **0.223** |

## 7. Walk-forward backtest of the predictor

Train profile = the 1,473 games before 2026-01-01 (`build_pack.py --cutoff 2026-01-01`); test = the 2026 LCS/LEC games whose teams exist in the 2025 profile (275 games, 124 series, 2,750 pick slots). The same `engine.js` is evaluated in headless Chromium (`scripts/backtest.py`).

| Slot type | Engine Top-1 | Engine Top-3 | Presence-only baseline Top-1 | Baseline Top-3 |
|---|---|---|---|---|
| Pick (2,750 slots) | **5.8%** | **17.2%** | 4.0% | 8.8% |
| Ban (2,750 slots) | 4.7% | 13.1% | 8.5% | 14.2% |

Interpretation: with ~150 legal champions per pick, the pick model roughly **doubles** the presence-only baseline on top-3 and adds ~45% relative on top-1. Ban prediction is **worse** than a presence-only baseline — ban behaviour is coach-specific and our team-ban-rate blend overfits small samples — so we do not present ban predictions as forecasts. This is reported openly rather than hidden. End-of-draft win probability Brier on the same 275 games: 0.252.

## 8. Limitations

* Observational data: matchups/synergies are pro-play frequencies, not causal counter facts; team strength and patch shifts confound them.
* GRID corpus covers LCK / LCS / LEC / LTA 2025–2026 (patches 15.1–16.17). LCK 2026 games are not in the feeds, so LCK team profiles end in September 2025.
* Role affinity is hand-curated, then validated by maximum-likelihood assignment on every game; off-meta flex picks can be mis-slotted.
* The Replay tab uses the full-season profile (it is a demo), so its hit rate is illustrative; the walk-forward numbers above are the honest ones.
* Roster moves, new champions and new patches only enter after games are recorded.
