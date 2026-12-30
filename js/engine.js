/* DraftTrap engine — pure logic, no DOM.
 *
 * Everything here is deterministic and explainable: predictions come from smoothed
 * historical rates (team / player / matchup / synergy / Fearless availability), and
 * the live win probability is the logistic model trained in scripts/build_pack.py.
 */
(function (global) {
  'use strict';

  const DT = {};

  // Official pro draft order (Fearless or standard — the order is identical).
  DT.ROLES = ['T', 'J', 'M', 'B', 'S'];
  DT.ROLE_LABEL = { T: 'TOP', J: 'JGL', M: 'MID', B: 'BOT', S: 'SUP' };
  DT.ROLE_FULL = { T: 'Top', J: 'Jungle', M: 'Mid', B: 'Bot', S: 'Support' };
  // Blue-first order (2025 season, LCK/LEC/LTA/LCS 2025 feeds).
  DT.BASE_ORDER = [
    { seq: 1, type: 'ban', side: 'blue' }, { seq: 2, type: 'ban', side: 'red' },
    { seq: 3, type: 'ban', side: 'blue' }, { seq: 4, type: 'ban', side: 'red' },
    { seq: 5, type: 'ban', side: 'blue' }, { seq: 6, type: 'ban', side: 'red' },
    { seq: 7, type: 'pick', side: 'blue' }, { seq: 8, type: 'pick', side: 'red' },
    { seq: 9, type: 'pick', side: 'red' }, { seq: 10, type: 'pick', side: 'blue' },
    { seq: 11, type: 'pick', side: 'blue' }, { seq: 12, type: 'pick', side: 'red' },
    { seq: 13, type: 'ban', side: 'red' }, { seq: 14, type: 'ban', side: 'blue' },
    { seq: 15, type: 'ban', side: 'red' }, { seq: 16, type: 'ban', side: 'blue' },
    { seq: 17, type: 'pick', side: 'red' }, { seq: 18, type: 'pick', side: 'blue' },
    { seq: 19, type: 'pick', side: 'blue' }, { seq: 20, type: 'pick', side: 'red' },
  ];
  // Red-first order: the mirrored order used by the 2026 LCS / LEC feeds
  // (red bans first, red gets pick 1, blue has the last pick).
  DT.RED_FIRST_ORDER = DT.BASE_ORDER.map((x) => ({ seq: x.seq, type: x.type, side: x.side === 'blue' ? 'red' : 'blue' }));
  DT.DRAFT_ORDER = DT.BASE_ORDER;
  DT.orderFor = function (state) { return state && state.firstSide === 'red' ? DT.RED_FIRST_ORDER : DT.BASE_ORDER; };

  // ---------------------------------------------------------------- helpers
  function sigmoid(x) { return 1 / (1 + Math.exp(-x)); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function pct(x, d = 0) { return (x * 100).toFixed(d) + '%'; }
  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }

  // Role affinity of a champion, from the ordered role list in the pack.
  DT.roleWeight = function (pack, champ, role) {
    const c = pack.champs[champ];
    const roles = c ? c.roles : [];
    const w = c && c.roleWeight ? c.roleWeight : null;
    if (w && w[role] != null) return w[role];
    if (!roles.length) return 0.06;
    if (roles[0] === role) return 1;
    if (roles[1] === role) return 0.55;
    if (roles[2] === role) return 0.25;
    return 0.06;
  };

  DT.teamOfSide = function (state, side) {
    return side === state.usSide ? state.us : state.opp;
  };
  DT.sideOfTeam = function (state, team) {
    if (team === state.us) return state.usSide;
    return state.usSide === 'blue' ? 'red' : 'blue';
  };

  DT.createState = function (opts) {
    return {
      us: opts.us,
      opp: opts.opp,
      usSide: opts.usSide || 'blue',
      firstSide: opts.firstSide || 'blue',
      gameNumber: opts.gameNumber || 1,
      locked: (opts.locked || []).slice(),
      actions: [],
      prevGames: opts.prevGames || [], // [{gameNumber, winner, picks:[{side,champ}]}]
    };
  };

  DT.cloneState = function (state) {
    return JSON.parse(JSON.stringify(state));
  };

  DT.usedSet = function (state) {
    const s = new Set(state.locked);
    for (const a of state.actions) s.add(a.champ);
    return s;
  };

  DT.availableChamps = function (pack, state) {
    const used = DT.usedSet(state);
    return Object.keys(pack.champs).filter((c) => !used.has(c));
  };

  DT.sideState = function (state, side) {
    const picks = state.actions.filter((a) => a.side === side && a.type === 'pick');
    const bans = state.actions.filter((a) => a.side === side && a.type === 'ban');
    return {
      name: DT.teamOfSide(state, side),
      picks,
      bans,
      rolesFilled: picks.map((p) => p.role),
      openRoles: DT.ROLES.filter((r) => !picks.map((p) => p.role).includes(r)),
    };
  };

  // Best open role for a champion on a side (greedy, maximises role affinity).
  DT.slotRole = function (pack, state, side, champ) {
    const ss = DT.sideState(state, side);
    let best = null, bestW = -1;
    for (const r of ss.openRoles) {
      const w = DT.roleWeight(pack, champ, r);
      if (w > bestW) { bestW = w; best = r; }
    }
    return best || DT.ROLES.find((r) => !ss.rolesFilled.includes(r));
  };

  // Add an action to the state (returns a new state).
  DT.applyAction = function (pack, state, slot, champ, opts) {
    const s = DT.cloneState(state);
    const act = { seq: slot.seq, type: slot.type, side: slot.side, champ };
    if (slot.type === 'pick') {
      act.role = (opts && opts.role) || DT.slotRole(pack, s, slot.side, champ);
    }
    s.actions.push(act);
    return s;
  };

  // ---------------------------------------------------------------- global aggregates
  DT.globals = function (pack) {
    if (pack._g) return pack._g;
    const roleTotals = { T: 0, J: 0, M: 0, B: 0, S: 0 };
    let totalBans = 0, totalPicks = 0;
    for (const c of Object.values(pack.champs)) {
      for (const r of DT.ROLES) {
        const rs = c.roleStats && c.roleStats[r];
        if (rs) roleTotals[r] += rs[0];
      }
      totalBans += c.b;
      totalPicks += c.n;
    }
    const g = { roleTotals, totalBans, totalPicks };
    Object.defineProperty(pack, '_g', { value: g, enumerable: false });
    return g;
  };

  // Global share of picks in `role` that are `champ` (smoothed).
  DT.globalRoleShare = function (pack, champ, role) {
    const g = DT.globals(pack);
    const c = pack.champs[champ];
    const rs = c && c.roleStats && c.roleStats[role];
    const n = rs ? rs[0] : 0;
    return (n + 0.5) / (g.roleTotals[role] + 0.5 * Object.keys(pack.champs).length);
  };

  // Global ban rate of a champion (bans / total ban slots), smoothed.
  DT.globalBanRate = function (pack, champ) {
    const g = DT.globals(pack);
    const c = pack.champs[champ];
    return (c.b + 2) / (g.totalBans + 2 * Object.keys(pack.champs).length);
  };

  // Recency-weighted counts from a [n, w, rn, rw] record (recent counts weigh 2x).
  DT.weighted = function (rec) {
    if (!rec) return [0, 0];
    const n = rec[0] || 0, w = rec[1] || 0, rn = rec[2] || 0, rw = rec[3] || 0;
    return [rn * 2 + (n - rn), rw * 2 + (w - rw)];
  };

  function teamPickWeighted(team, champ) {
    return DT.weighted(team.picks[champ])[0];
  }
  function teamPickTotal(team) {
    let t = 0;
    for (const c of Object.keys(team.picks)) t += DT.weighted(team.picks[c])[0];
    return t;
  }
  function teamBanWeighted(team, champ) {
    const all = team.bans.all[champ] || 0;
    const rec = team.bans.recent[champ] || 0;
    return rec * 2 + (all - rec);
  }
  function teamBanTotal(team) {
    let t = 0;
    for (const c of Object.keys(team.bans.all)) t += teamBanWeighted(team, c);
    return t;
  }

  // Starter player of a role (most games), from the team's player table.
  DT.starterForRole = function (team, role) {
    let best = null;
    for (const p of team.players) {
      if (p.r === role && p.g >= 8 && (!best || p.g > best.g)) best = p;
    }
    return best;
  };

  // Smoothed head-to-head win rate of `a` vs `b` (from a's perspective).
  DT.matchupRate = function (pack, a, b, k = 8) {
    const rec = pack.matchups[a + '|' + b];
    if (!rec) return { rate: 0.5, n: 0 };
    return { rate: (rec[1] + k * 0.5) / (rec[0] + k), n: rec[0], w: rec[1] };
  };
  DT.synergyRate = function (pack, a, b, k = 8) {
    const rec = pack.synergy[pairKey(a, b)];
    if (!rec) return { rate: 0.5, n: 0 };
    return { rate: (rec[1] + k * 0.5) / (rec[0] + k), n: rec[0], w: rec[1] };
  };

  // ---------------------------------------------------------------- win probability
  DT.winProbBlue = function (pack, state) {
    const m = pack.model;
    const blue = DT.teamOfSide(state, 'blue');
    const red = DT.teamOfSide(state, 'red');
    let logit = m.b0 + m.teamCoef * ((m.teamRating[blue] || 0) - (m.teamRating[red] || 0));
    for (const side of ['blue', 'red']) {
      const sign = side === 'blue' ? 1 : -1;
      const picks = state.actions.filter((a) => a.side === side && a.type === 'pick').map((a) => a.champ);
      for (const c of picks) logit += sign * (m.champ[c] || 0);
      for (let i = 0; i < picks.length; i++) {
        for (let j = i + 1; j < picks.length; j++) {
          logit += sign * (m.pair[pairKey(picks[i], picks[j])] || 0);
        }
      }
    }
    return sigmoid(logit);
  };

  DT.winProbSide = function (pack, state, side) {
    const p = DT.winProbBlue(pack, state);
    return side === 'blue' ? p : 1 - p;
  };

  // ---------------------------------------------------------------- prediction
  // Predict the next action in `state` (the slot is DRAFT_ORDER[actions.length]).
  // Returns { slot, side, team, isUs, type, items: [...] } or null when the draft is done.
  DT.predict = function (pack, state, opts) {
    const slot = DT.orderFor(state)[state.actions.length];
    if (!slot) return null;
    opts = opts || {};
    const side = slot.side;
    const enemySide = side === 'blue' ? 'red' : 'blue';
    const teamName = DT.teamOfSide(state, side);
    const enemyName = DT.teamOfSide(state, enemySide);
    const team = pack.teams[teamName];
    const enemy = pack.teams[enemyName];
    const ss = DT.sideState(state, side);
    const es = DT.sideState(state, enemySide);
    const isUs = side === state.usSide;
    const avail = DT.availableChamps(pack, state);

    const items = slot.type === 'pick'
      ? predictPick(pack, state, { side, teamName, enemyName, team, enemy, ss, es, avail, isUs, opts })
      : predictBan(pack, state, { side, teamName, enemyName, team, enemy, ss, es, avail, isUs, opts });

    return {
      slot, side, team: teamName, enemy: enemyName, isUs, type: slot.type,
      items,
    };
  };

  function slotSeqIsFirstPick(state) {
    const slot = DT.orderFor(state)[state.actions.length];
    return !!slot && slot.type === 'pick' && (slot.seq === 7 || slot.seq === 8);
  }

  function pickOutcome(pack, ctx, champ, role, matchup) {
    // Expected win rate for the acting team if they lock `champ`.
    const rec = ctx.team.picks[champ] || [0, 0];
    const c = pack.champs[champ];
    const tw = (rec[1] + 6 * c.wr) / (rec[0] + 6);
    if (!ctx.es.picks.length) return tw;
    return 0.55 * tw + 0.45 * matchup.rate;
  }

  function predictPick(pack, state, ctx) {
    const { team, enemy, ss, es, avail } = ctx;
    const openRoles = ss.openRoles;
    if (!openRoles.length) return [];
    const enemyPicks = es.picks.map((p) => p.champ);
    const ownPicks = ss.picks.map((p) => p.champ);
    const teamTot = teamPickTotal(team) || 1;

    // player per open role
    const starters = {};
    for (const r of openRoles) starters[r] = DT.starterForRole(team, r);

    const scored = [];
    for (const c of avail) {
      let best = null;
      for (const r of openRoles) {
        const rw = DT.roleWeight(pack, c, r);
        if (rw < 0.2) continue; // not a plausible role fit
        const p0 = DT.globalRoleShare(pack, c, r);
        const tw = teamPickWeighted(team, c), tN = teamTot;
        // team rate smoothed toward the global role prior
        const teamRate = (tw + 18 * p0) / (tN + 18);
        const pl = starters[r];
        let pop = teamRate;
        if (pl && pl.g > 0) {
          const pc = pl.c[c] || [0, 0];
          const playerRate = (pc[0] + 10 * p0) / (pl.g + 10);
          const gamma = pl.g / (pl.g + 25);
          pop = gamma * playerRate + (1 - gamma) * teamRate;
        }
        // matchup vs enemy picked champions
        let mRate = 0.5, mN = 0;
        if (enemyPicks.length) {
          let sum = 0;
          for (const x of enemyPicks) {
            const mu = DT.matchupRate(pack, c, x);
            sum += mu.rate; mN += mu.n;
          }
          mRate = sum / enemyPicks.length;
        }
        const muFactor = Math.exp(3.2 * (mRate - 0.5));
        // synergy with own picked champions
        let sRate = 0.5, sN = 0, bestSyn = null;
        if (ownPicks.length) {
          let sum = 0;
          for (const y of ownPicks) {
            const sy = DT.synergyRate(pack, c, y);
            sum += sy.rate; sN += sy.n;
            if (sy.n >= 5 && (!bestSyn || sy.rate > bestSyn.rate)) bestSyn = { with: y, ...sy };
          }
          sRate = sum / ownPicks.length;
        }
        const synFactor = Math.exp(2.2 * (sRate - 0.5));
        const score = rw * pop * muFactor * synFactor;
        if (!best || score > best.score) {
          best = { score, role: r, rw, p0, teamRate, pop, mRate, mN, sRate, sN, bestSyn, pl };
        }
      }
      if (best) scored.push({ champ: c, ...best });
    }

    // Likelihood share: normalised share of model mass, sharpened (theta) so the
    // ranking reads like a scouting call; theta is documented in METHODOLOGY.
    const THETA = 2.6;
    let total = 0;
    for (const s of scored) { s.shar = Math.pow(Math.max(s.score, 1e-9), THETA); total += s.shar; }
    for (const s of scored) {
      s.prob = s.shar / total;
      const matchup = { rate: s.mRate, n: s.mN };
      s.outcome = pickOutcome(pack, ctx, s.champ, s.role, matchup);
    }
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 6);
    for (const s of top) {
      const c = pack.champs[s.champ];
      const reasons = [];
      const pl = s.pl;
      if (pl && pl.c[s.champ]) {
        const pc = pl.c[s.champ];
        reasons.push({ k: 'player', t: `${pl.n} · ${pc[0]} games on ${s.champ} (${Math.round(pc[1] / pc[0] * 100)}% WR)` });
      }
      const trec = team.picks[s.champ];
      if (trec && trec[0] >= 2) {
        reasons.push({ k: 'team', t: `${ctx.teamName} drafted ${s.champ} ${trec[0]}x (${trec[1]}-${trec[0] - trec[1]})` });
      }
      if (team.firstPick && team.firstPick[s.champ] && (slotSeqIsFirstPick(state))) {
        reasons.push({ k: 'fp', t: `First-pick favourite: ${team.firstPick[s.champ]}x` });
      }
      if (es.picks.length) {
        reasons.push({ k: 'matchup', t: `vs your picks: ${pct(s.mRate, 0)} (${s.mN} games)` });
      }
      if (s.bestSyn) {
        reasons.push({ k: 'synergy', t: `With ${s.bestSyn.with}: ${pct(s.bestSyn.rate, 0)} (${s.bestSyn.n} games)` });
      }
      reasons.push({ k: 'global', t: `League: ${Math.round(c.pres * 100)}% presence, ${Math.round(c.wr * 100)}% WR` });
      s.reasons = reasons;
      s.trap = s.prob >= 0.07 && s.outcome <= 0.462 && es.picks.length > 0;
      s.threat = s.outcome >= 0.56;
    }
    return top;
  }

  function predictBan(pack, state, ctx) {
    const { team, enemy, ss, es, avail } = ctx;
    const banTot = teamBanTotal(team) || 1;
    const enemyPicksAll = enemy.picks; // pick counts of the team that would be banned against? no: enemy = the other side (the one being targeted)
    const enemyPickTot = teamPickTotal(enemy) || 1;
    const enemyPicks = es.picks.map((p) => p.champ); // champions enemy already has
    const ownPicks = ss.picks.map((p) => p.champ);
    const g = DT.globals(pack);

    const scored = [];
    for (const c of avail) {
      const ch = pack.champs[c];
      // team ban tendency (recency weighted), smoothed toward global ban rate
      const bw = teamBanWeighted(team, c);
      const teamBanRate = (bw + 25 * DT.globalBanRate(pack, c)) / (banTot + 25);
      // threat: enemy's pick rate + global presence
      const ep = teamPickWeighted(enemy, c);
      const eTot = enemyPickTot;
      const gPick = (ch.n + 5) / (g.totalPicks + 5 * Object.keys(pack.champs).length);
      const threat = 0.65 * ((ep + 40 * gPick) / (eTot + 40)) + 0.35 * gPick;
      // context threat: does c beat OUR already-picked champions (so the enemy wants it)?
      // plus synergy with the enemy's own picks.
      let counter = 0.5;
      if (ownPicks.length) {
        let sum = 0;
        for (const x of ownPicks) sum += DT.matchupRate(pack, c, x).rate;
        counter = sum / ownPicks.length;
      }
      let esyn = 0.5;
      if (enemyPicks.length) {
        let sum = 0;
        for (const y of enemyPicks) sum += DT.synergyRate(pack, c, y).rate;
        esyn = sum / enemyPicks.length;
      }
      const contextFactor = Math.exp(1.4 * (counter - 0.5) + 1.2 * (esyn - 0.5));
      // predicted-next-pick boost: if it is the enemy's likely next pick, bans target it
      const score = (0.55 * (teamBanRate / 0.02) + 0.45 * (threat / 0.01) * 0.6) * contextFactor;
      scored.push({ champ: c, score, teamBanRate, bw, threat, counter, esyn, ep, eTot });
    }
    const THETA = 2.2;
    let total = 0;
    for (const s of scored) { s.shar = Math.pow(Math.max(s.score, 1e-9), THETA); total += s.shar; }
    for (const s of scored) s.prob = s.shar / total;
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 6);
    for (const s of top) {
      const c = pack.champs[s.champ];
      const reasons = [];
      if (s.bw > 0) {
        const all = team.bans.all[s.champ] || 0;
        const rec = team.bans.recent[s.champ] || 0;
        reasons.push({ k: 'team', t: `${ctx.teamName} banned ${s.champ} ${all}x${rec ? ` (${rec} recently)` : ''}` });
      }
      const epick = enemy.picks[s.champ];
      if (epick && epick[0] >= 2) {
        reasons.push({ k: 'threat', t: `${enemy.picks && ctx.enemyName} drafts ${s.champ} ${epick[0]}x (${epick[1]}-${epick[0] - epick[1]})` });
      }
      if (es.picks.length) {
        const mus = es.picks.map((p) => DT.matchupRate(pack, s.champ, p.champ).rate);
        const avg = mus.reduce((a, b) => a + b, 0) / mus.length;
        reasons.push({ k: 'matchup', t: `vs ${ctx.enemyName}'s current picks: ${pct(avg, 0)}` });
      }
      if (ownPicks.length) {
        const mus = ownPicks.map((p) => DT.matchupRate(pack, s.champ, p).rate);
        const avg = mus.reduce((a, b) => a + b, 0) / mus.length;
        reasons.push({ k: 'matchup', t: `Beats your current comp: ${pct(avg, 0)}` });
      }
      reasons.push({ k: 'global', t: `League: ${Math.round(c.pres * 100)}% presence, banned ${c.b}x` });
      s.reasons = reasons;
    }
    return top;
  }

  // ---------------------------------------------------------------- our recommendations
  // Top picks for our side on the current slot (with model delta and matchup evidence).
  DT.recommendPicks = function (pack, state) {
    const slot = DT.orderFor(state)[state.actions.length];
    if (!slot || slot.type !== 'pick' || slot.side !== state.usSide) return [];
    const side = slot.side;
    const enemySide = side === 'blue' ? 'red' : 'blue';
    const teamName = DT.teamOfSide(state, side);
    const enemyName = DT.teamOfSide(state, enemySide);
    const team = pack.teams[teamName];
    const ss = DT.sideState(state, side);
    const es = DT.sideState(state, enemySide);
    const avail = DT.availableChamps(pack, state);
    const baseProb = DT.winProbSide(pack, state, side);
    const enemyPicks = es.picks.map((p) => p.champ);
    const ownPicks = ss.picks.map((p) => p.champ);
    const teamTot = teamPickTotal(team) || 1;

    const out = [];
    for (const c of avail) {
      let best = null;
      for (const r of ss.openRoles) {
        const rw = DT.roleWeight(pack, c, r);
        if (rw < 0.2) continue;
        const pl = DT.starterForRole(team, r);
        const pc = pl && pl.c[c] ? pl.c[c] : [0, 0];
        const p0 = DT.globalRoleShare(pack, c, r);
        const teamRate = (teamPickWeighted(team, c) + 18 * p0) / (teamTot + 18);
        const playerRate = pl ? (pc[0] + 10 * p0) / (pl.g + 10) : teamRate;
        const pop = pl ? (pl.g / (pl.g + 25)) * playerRate + (1 - pl.g / (pl.g + 25)) * teamRate : teamRate;
        let mRate = 0.5, mN = 0;
        if (enemyPicks.length) {
          let sum = 0;
          for (const x of enemyPicks) { const mu = DT.matchupRate(pack, c, x); sum += mu.rate; mN += mu.n; }
          mRate = sum / enemyPicks.length;
        }
        let sRate = 0.5, sN = 0;
        if (ownPicks.length) {
          let sum = 0;
          for (const y of ownPicks) { const sy = DT.synergyRate(pack, c, y); sum += sy.rate; sN += sy.n; }
          sRate = sum / ownPicks.length;
        }
        // model delta
        const ns = DT.applyAction(pack, state, slot, c, { role: r });
        const newProb = DT.winProbSide(pack, ns, side);
        const delta = newProb - baseProb;
        const comfort = Math.min(1, pc[0] / 8) * (pc[0] ? pc[1] / pc[0] : 0.5) + 0.5 * pop * 10;
        const score = delta * 100 * 0.55 + (mRate - 0.5) * 100 * 0.42 + (sRate - 0.5) * 100 * 0.12 + comfort * 0.5;
        if (!best || score > best.score) {
          best = { score, role: r, delta, newProb, mRate, mN, sRate, sN, pop, pl, pc, rw, teamRate };
        }
      }
      if (best) out.push({ champ: c, ...best });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 6).map((s) => {
      const ch = pack.champs[s.champ];
      const reasons = [];
      reasons.push({ k: 'model', t: `Draft win prob ${pct(baseProb, 1)} → ${pct(s.newProb, 1)} (${s.delta >= 0 ? '+' : ''}${(s.delta * 100).toFixed(1)}pp)` });
      if (enemyPicks.length) reasons.push({ k: 'matchup', t: `Counters their comp: ${pct(s.mRate, 0)} (${s.mN} games)` });
      if (s.pl && s.pc[0] > 0) reasons.push({ k: 'player', t: `${s.pl.n} · ${s.pc[0]} games (${Math.round(s.pc[1] / s.pc[0] * 100)}% WR)` });
      if (ownPicks.length) reasons.push({ k: 'synergy', t: `Pairs with your comp: ${pct(s.sRate, 0)} (${s.sN} games)` });
      reasons.push({ k: 'global', t: `League: ${Math.round(ch.pres * 100)}% presence, ${Math.round(ch.wr * 100)}% WR` });
      return { ...s, reasons, roleLabel: DT.ROLE_LABEL[s.role] };
    });
  };

  // Top bans for our side on the current slot (from opponent dependence + predictions).
  DT.recommendBans = function (pack, state) {
    const slot = DT.orderFor(state)[state.actions.length];
    if (!slot || slot.type !== 'ban' || slot.side !== state.usSide) return [];
    const enemyName = state.opp;
    const opp = pack.teams[enemyName];
    const avail = DT.availableChamps(pack, state);
    const availSet = new Set(avail);
    // predicted next pick likelihood for the opponent (until their next pick slot)
    const oppSide = DT.sideOfTeam(state, enemyName);
    const nextPick = nextPickPrediction(pack, state, oppSide);
    const predProb = {};
    if (nextPick) for (const it of nextPick) predProb[it.champ] = it.prob;
    const out = [];
    const depMap = {};
    for (const d of opp.dep || []) depMap[d.c] = d;
    for (const c of avail) {
      const ch = pack.champs[c];
      const d = depMap[c];
      const rec = opp.picks[c] || [0, 0];
      const pred = predProb[c] || 0;
      const depVal = d ? d.d : 0;
      const score = depVal * 1.0 + pred * 0.45 + Math.min(rec[0], 30) / 100 * 0.12 + (ch.wr - 0.5) * 0.15;
      out.push({ champ: c, score, d, rec, pred });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 5).map((s) => {
      const reasons = [];
      if (s.d) {
        const wa = s.d.av[1] / s.d.av[0], wu = s.d.out[1] / s.d.out[0];
        reasons.push({ k: 'depend', t: `Denied ${s.champ}: ${enemyName} win ${pct(wu, 0)} (${s.d.out[1]}-${s.d.out[0] - s.d.out[1]}) vs ${pct(wa, 0)} available (${s.d.av[1]}-${s.d.av[0] - s.d.av[1]}) → ${s.d.d > 0 ? '-' : '+'}${Math.abs(Math.round(s.d.d * 100))}pp` });
      }
      if (s.pred > 0.04) reasons.push({ k: 'pred', t: `Their predicted next pick: ${pct(s.pred, 0)} likelihood` });
      if (s.rec[0] >= 2) reasons.push({ k: 'pick', t: `${enemyName} drafted it ${s.rec[0]}x (${s.rec[1]}-${s.rec[0] - s.rec[1]})` });
      const ch = pack.champs[s.champ];
      reasons.push({ k: 'global', t: `League: ${Math.round(ch.pres * 100)}% presence, ${Math.round(ch.wr * 100)}% WR` });
      return { ...s, reasons };
    });
  };

  // The opponent's next pick slot prediction, skipping any ban slots in between.
  // Simulates the intermediate actions top-1 so the radar can look ahead.
  function nextPickPrediction(pack, state, side) {
    let s = DT.cloneState(state);
    let guard = 0;
    while (s.actions.length < 20 && guard++ < 20) {
      const pred = DT.predict(pack, s);
      if (!pred) return null;
      if (pred.slot.type === 'pick' && pred.slot.side === side) return pred.items;
      if (!pred.items.length) return null;
      const nextSlot = DT.orderFor(s)[s.actions.length];
      s = DT.applyAction(pack, s, nextSlot, pred.items[0].champ);
    }
    return null;
  }
  DT.nextPickPrediction = nextPickPrediction;

  // Trap alert from the opponent's next pick prediction (champion they are likely to lock
  // that historically loses for them / against our current comp).
  DT.trapAlert = function (pack, state) {
    const oppSide = DT.sideOfTeam(state, state.opp);
    const preds = nextPickPrediction(pack, state, oppSide);
    if (!preds || !preds.length) return null;
    const enemyPicks = DT.sideState(state, state.usSide).picks.map((p) => p.champ);
    if (!enemyPicks.length) return null;
    const traps = preds.filter((p) => p.trap);
    if (!traps.length) return null;
    const t = traps[0];
    const rec = pack.teams[state.opp].picks[t.champ] || [0, 0];
    return {
      champ: t.champ, prob: t.prob, outcome: t.outcome,
      record: rec, matchup: t.mRate, mN: t.mN,
      role: t.role,
    };
  };

  // Auto-play helpers: top-1 prediction repeated until predicate or draft end.
  DT.autoPlay = function (pack, state, shouldStop) {
    let s = state;
    let guard = 0;
    while (s.actions.length < 20 && guard++ < 40) {
      if (shouldStop && shouldStop(s)) break;
      const slot = DT.orderFor(s)[s.actions.length];
      const pred = DT.predict(pack, s);
      if (!pred || !pred.items.length) break;
      s = DT.applyAction(pack, s, slot, pred.items[0].champ, { role: pred.items[0].role });
    }
    return s;
  };

  global.DT = DT;
})(typeof window !== 'undefined' ? window : globalThis);
