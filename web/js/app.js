/* DraftTrap UI — vanilla JS, no build step. */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';

  const A = {
    pack: null,
    replays: null,
    backtest: null,
    view: 'sim',
    state: null,
    firstSide: 'blue',
    roleFilter: 'ALL',
    search: '',
    tab: 'dossier',
    replay: { ri: 0, gi: 0, step: 0, log: [], verdict: null },
  };

  // ================================================================ boot
  async function boot() {
    const [pack, replays] = await Promise.all([
      fetch('data/pack.json').then((r) => r.json()),
      fetch('data/replays.json').then((r) => r.json()),
    ]);
    A.pack = pack;
    A.replays = replays;
    try { A.backtest = await fetch('data/backtest.json').then((r) => r.json()); } catch (e) { A.backtest = null; }

    initControls();
    resetSim();
    bindEvents();
    renderAll();
  }

  function teamNames() {
    return Object.keys(A.pack.teams).sort((a, b) => A.pack.teams[b].n - A.pack.teams[a].n);
  }

  function initControls() {
    const names = teamNames();
    const usSel = $('#usTeam'), oppSel = $('#oppTeam');
    for (const n of names) {
      const t = A.pack.teams[n];
      const label = `${n} (${t.n}g · ${t.last.slice(0, 7)})`;
      usSel.add(new Option(label, n));
      oppSel.add(new Option(label, n));
    }
    usSel.value = A.pack.teams['Cloud9 Kia'] ? 'Cloud9 Kia' : names[0];
    oppSel.value = A.pack.teams['LYON'] ? 'LYON' : (names.find((n) => n !== usSel.value) || names[1]);
    A.firstSide = 'blue';
    syncOrderSeg();
  }

  function syncOrderSeg() {
    $$('#orderSeg .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.order === A.firstSide));
  }

  function resetSim(keepTeams = true) {
    const us = $('#usTeam').value || 'Cloud9 Kia';
    let opp = $('#oppTeam').value || 'LYON';
    if (opp === us) opp = teamNames().find((n) => n !== us) || opp;
    const usSide = $$('#sideSeg .seg-btn').find((b) => b.classList.contains('active'))?.dataset.side || 'blue';
    A.state = DT.createState({ us, opp, usSide, firstSide: A.firstSide, gameNumber: 1, locked: [] });
    syncGameSeg();
  }

  function syncGameSeg() {
    $$('#gameSeg .seg-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.g) === A.state.gameNumber));
  }

  function bindEvents() {
    $('#usTeam').addEventListener('change', () => { if ($('#oppTeam').value === $('#usTeam').value) pickOtherOpp(); resetSim(); renderAll(); });
    $('#oppTeam').addEventListener('change', () => { resetSim(); renderAll(); });
    $('#sideSeg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      $('#sideSeg').querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      resetSim(); renderAll();
    });
    $('#orderSeg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      A.firstSide = b.dataset.order;
      syncOrderSeg();
      resetSim(); renderAll();
    });
    $('#gameSeg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      A.state.gameNumber = Number(b.dataset.g);
      A.state.actions = [];
      syncGameSeg(); renderAll();
    });
    $('#viewSeg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      A.view = b.dataset.view;
      $('#viewSeg').querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      $('#simLayout').classList.toggle('hidden', A.view !== 'sim');
      $('#replayLayout').classList.toggle('hidden', A.view !== 'replay');
      $('#simActions').classList.toggle('hidden', A.view !== 'sim');
      $('#boardCard').classList.toggle('hidden', A.view !== 'sim');
      if (A.view === 'replay') { A.replay.step = 0; A.replay.log = []; A.replay.verdict = null; }
      renderAll();
    });
    $('#btnSimToMe').addEventListener('click', () => {
      const me = A.state.usSide;
      A.state = DT.autoPlay(A.pack, A.state, (s) => { const sl = DT.orderFor(s)[s.actions.length]; return !!sl && sl.side === me; });
      renderAll();
    });
    $('#btnSimAll').addEventListener('click', () => { A.state = DT.autoPlay(A.pack, A.state); renderAll(); });
    $('#btnUndo').addEventListener('click', () => { if (A.state.actions.length) { A.state.actions.pop(); renderAll(); } });
    $('#btnReset').addEventListener('click', () => { resetSim(); renderAll(); });

    $('#roleFilter').addEventListener('click', (e) => {
      const b = e.target.closest('.rf-btn'); if (!b) return;
      A.roleFilter = b.dataset.role; renderPool();
    });
    $('#champSearch').addEventListener('input', (e) => { A.search = e.target.value.trim().toLowerCase(); renderPool(); });

    $('#pool').addEventListener('click', (e) => {
      const b = e.target.closest('.champ'); if (!b || b.classList.contains('unavailable') || b.classList.contains('locked')) return;
      draftChamp(b.dataset.champ);
    });

    $('#radar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'lock') draftChamp(btn.dataset.champ, btn.dataset.role || null);
      else if (act === 'nextgame') nextGame();
      else if (act === 'resetseries') { A.state.locked = []; A.state.gameNumber = 1; A.state.actions = []; syncGameSeg(); renderAll(); }
    });

    $('#tabs').addEventListener('click', (e) => {
      const b = e.target.closest('.tab'); if (!b) return;
      A.tab = b.dataset.tab;
      $$('#tabs .tab').forEach((x) => x.classList.toggle('active', x === b));
      renderTabs();
    });

    $('#replayLayout').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ract]');
      if (!btn) return;
      const act = btn.dataset.ract;
      if (act === 'step') replayReveal();
      else if (act === 'auto') replayAuto();
      else if (act === 'reset') { A.replay.step = 0; A.replay.log = []; A.replay.verdict = null; renderAll(); }
    });
    $('#replayControls').addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'replaySeries') { A.replay.ri = Number(t.value); A.replay.gi = 0; A.replay.step = 0; A.replay.log = []; A.replay.verdict = null; renderAll(); }
      if (t.id === 'replayGame') { A.replay.gi = Number(t.value); A.replay.step = 0; A.replay.log = []; A.replay.verdict = null; renderAll(); }
    });
  }

  function pickOtherOpp() {
    const us = $('#usTeam').value;
    const other = teamNames().find((n) => n !== us);
    if (other) $('#oppTeam').value = other;
  }

  function draftChamp(champ, role) {
    if (A.view !== 'sim') return;
    const slot = DT.orderFor(A.state)[A.state.actions.length];
    if (!slot) return;
    A.state = DT.applyAction(A.pack, A.state, slot, champ, role ? { role } : undefined);
    renderAll();
  }

  function nextGame() {
    const s = A.state;
    if (s.actions.length < 20) return;
    const picks = s.actions.filter((a) => a.type === 'pick').map((a) => a.champ);
    s.locked = Array.from(new Set([...s.locked, ...picks]));
    s.gameNumber = Math.min(5, s.gameNumber + 1);
    s.actions = [];
    syncGameSeg();
    renderAll();
  }

  function renderAll() {
    renderTopStats();
    if (A.view === 'sim') {
      $('#simLayout').classList.remove('hidden');
      $('#replayLayout').classList.add('hidden');
      renderBoard();
      renderPool();
      renderRadar();
    } else {
      $('#simLayout').classList.add('hidden');
      $('#replayLayout').classList.remove('hidden');
      renderReplay();
    }
    renderTabs();
  }

  // ================================================================ top stats
  function renderTopStats() {
    const m = A.pack.meta, L = m.league, H = m.holdout;
    const patches = L.patches;
    $('#topStats').innerHTML = `
      <div class="stat-pill"><b>${L.games.toLocaleString()}</b><span>GRID GAMES</span></div>
      <div class="stat-pill"><b>${L.series_parsed}</b><span>PRO SERIES</span></div>
      <div class="stat-pill green"><b>${Math.round(L.fearless_compliance * 100)}%</b><span>FEARLESS VERIFIED</span></div>
      <div class="stat-pill gold"><b>${H.accuracy * 100 < 100 ? (H.accuracy * 100).toFixed(1) + '%' : H.accuracy}</b><span>MODEL HOLDOUT ACC</span></div>
      <div class="stat-pill"><b>${patches[0]}–${patches[patches.length - 1]}</b><span>PATCHES ${L.date_first.slice(0, 7)} → ${L.date_last.slice(0, 7)}</span></div>`;
  }

  // ================================================================ board
  const ROLE_ORDER = ['T', 'J', 'M', 'B', 'S'];

  function teamBlockHtml(state, side, slot, topRole) {
    const name = DT.teamOfSide(state, side);
    const team = A.pack.teams[name];
    const ss = DT.sideState(state, side);
    const wp = DT.winProbSide(A.pack, state, side);
    const isTurn = slot && slot.side === side;
    let rows = '';
    for (const r of ROLE_ORDER) {
      const pick = ss.picks.find((p) => p.role === r);
      const onClock = isTurn && slot.type === 'pick' && !pick && r === (topRole || ss.openRoles[0]);
      let inner;
      if (pick) {
        const st = A.pack.champs[pick.champ];
        const pl = DT.starterForRole(team, r);
        inner = `<div class="pick-slot"><span class="champ-name">${esc(pick.champ)}</span><span class="player">${pl ? esc(pl.n) : ''}</span></div>`;
      } else {
        inner = `<div class="pick-slot"><span class="champ-empty">${onClock ? 'ON THE CLOCK' : '—'}</span></div>`;
      }
      rows += `<div class="role-row ${pick ? 'filled' : ''} ${onClock ? 'on-clock' : ''}">
        <div class="role-tag">${DT.ROLE_LABEL[r]}</div>${inner}</div>`;
    }
    // bans
    let bansHtml = '';
    const banCount = ss.bans.length;
    for (let i = 0; i < 5; i++) {
      const b = ss.bans[i];
      const onClock = isTurn && slot.type === 'ban' && i === banCount;
      bansHtml += `<div class="ban-chip ${b ? 'filled' : ''} ${onClock ? 'on-clock' : ''}">
        <span class="bi">B${i + 1}</span>
        <span class="bn ${b ? '' : 'empty'}">${b ? esc(b.champ) : (onClock ? '…' : '·')}</span></div>`;
    }
    const badge = isTurn ? `<span class="on-clock-label">● ${slot.type.toUpperCase()}</span>` : '';
    return `<div class="team-block ${side}">
      <div class="team-head">
        <span class="side-tag">${side.toUpperCase()}</span>
        <span class="team-name">${esc(name)}</span>
        ${badge}
        <span class="team-wp">${pct(wp, 1)}</span>
      </div>
      <div class="role-rows">${rows}</div>
      <div class="bans-row">${bansHtml}</div>
    </div>`;
  }

  function boardHtml(state, slot, topRole) {
    return teamBlockHtml(state, 'blue', slot, topRole) +
      `<div class="vs-divider">VS</div>` +
      teamBlockHtml(state, 'red', slot, topRole);
  }

  function renderBoard() {
    const state = A.state;
    const slot = DT.orderFor(state)[state.actions.length];
    let topRole = null;
    if (slot && slot.type === 'pick') {
      if (slot.side === state.usSide) {
        const recs = DT.recommendPicks(A.pack, state);
        topRole = recs && recs[0] ? recs[0].role : null;
      } else {
        const pred = DT.predict(A.pack, state);
        topRole = pred && pred.items[0] ? pred.items[0].role : null;
      }
    }
    $('#board').innerHTML = boardHtml(state, slot, topRole);
    const total = state.actions.length;
    const isUsTurn = slot && slot.side === state.usSide;
    $('#boardNote').textContent = `${total}/20 · ${A.pack.meta.league.games.toLocaleString()} games behind every call`;
    let status;
    if (!slot) {
      const pb = DT.winProbBlue(A.pack, state);
      status = `<span>Draft complete.</span><b>Projected: ${esc(pb >= 0.5 ? DT.teamOfSide(state, 'blue') : DT.teamOfSide(state, 'red'))} (${pct(Math.max(pb, 1 - pb), 1)})</b>`;
    }
    else status = `<span>${isUsTurn ? 'YOUR MOVE' : 'OPPONENT ON THE CLOCK'} — G${state.gameNumber} · slot ${slot.seq}/20</span><b>${esc(DT.teamOfSide(state, slot.side))} ${slot.type.toUpperCase()}</b>`;
    const statusEl = document.getElementById('draftStatus');
    if (statusEl) statusEl.innerHTML = status;
  }

  // ================================================================ pool
  function roleChips() {
    const roles = ['ALL', ...ROLE_ORDER];
    $('#roleFilter').innerHTML = roles.map((r) => `<button class="rf-btn ${A.roleFilter === r ? 'active' : ''}" data-role="${r}">${r === 'ALL' ? 'ALL' : DT.ROLE_LABEL[r]}</button>`).join('');
  }

  function renderPool() {
    roleChips();
    const state = A.state;
    const slot = DT.orderFor(state)[state.actions.length];
    const used = DT.usedSet(state);
    const lockedSet = new Set(state.locked);
    const champs = Object.entries(A.pack.champs).sort((a, b) => b[1].pres - a[1].pres);
    // recommended / predicted top-3 highlight
    const recSet = new Set();
    if (slot) {
      if (slot.side === state.usSide && slot.type === 'pick') DT.recommendPicks(A.pack, state).slice(0, 3).forEach((it) => recSet.add(it.champ));
      else if (slot.side === state.usSide && slot.type === 'ban') DT.recommendBans(A.pack, state).slice(0, 3).forEach((it) => recSet.add(it.champ));
      else { const pred = DT.predict(A.pack, state); if (pred && pred.items) pred.items.slice(0, 3).forEach((it) => recSet.add(it.champ)); }
    }
    const q = A.search;
    let html = '';
    for (const [name, c] of champs) {
      const r0 = c.roles[0];
      if (A.roleFilter !== 'ALL' && !c.roles.includes(A.roleFilter)) continue;
      if (q && !name.toLowerCase().includes(q)) continue;
      const isLocked = lockedSet.has(name);
      const isUsed = used.has(name) && !isLocked;
      const cls = isUsed ? 'unavailable' : (isLocked ? 'locked' : (recSet.has(name) ? 'rec' : ''));
      html += `<button class="champ ${cls}" data-champ="${esc(name)}" title="${esc(name)} — ${Math.round(c.pres * 100)}% presence, ${Math.round(c.wr * 100)}% WR">
        <span class="cr">${r0}</span><div class="cn">${esc(name)}</div>
        <div class="cm"><span>${Math.round(c.pres * 100)}%</span><span>${Math.round(c.wr * 100)}%</span></div></button>`;
    }
    $('#pool').innerHTML = html || `<div style="color:var(--muted);padding:10px">No champion matches.</div>`;
    const hint = $('#poolHint');
    if (!slot) hint.innerHTML = `Draft complete — use <b>NEXT GAME</b> in the radar to carry these picks into the Fearless pool.`;
    else {
      const who = DT.teamOfSide(state, slot.side);
      hint.innerHTML = `Click a champion to lock the <b>${slot.type.toUpperCase()}</b> for <b>${esc(who)}</b> · ★ = top-3 model call`;
    }
  }

  // ================================================================ radar
  function reasonList(reasons, max = 4) {
    return reasons.slice(0, max).map((r) => `<div class="reason ${r.k}">${esc(r.t)}</div>`).join('');
  }

  function sideChip(side) { return `<span class="side-chip ${side}">${side === 'blue' ? 'BLUE' : 'RED'}</span>`; }

  function renderRadar() {
    const state = A.state;
    const slot = DT.orderFor(state)[state.actions.length];
    const radar = $('#radar');
    let html = '';

    if (!slot) {
      html += renderEndCard(state);
    } else {
      const pred = DT.predict(A.pack, state);
      const sideClass = pred.side;
      const isOpp = !pred.isUs;
      const items = pred.items.slice(0, 3);
      let cardsHtml = '';
      if (pred.type === 'pick') {
        if (isOpp) {
          cardsHtml = items.map((it, i) => {
            const badges = [];
            if (it.trap) badges.push(`<span class="badge trap">TRAP PICK — LET THEM HAVE IT</span>`);
            if (it.threat) badges.push(`<span class="badge threat">REAL THREAT</span>`);
            return `<div class="pred red ${i === 0 ? 'top' : ''} ${it.trap ? 'trap' : ''}">
              <div class="pred-main"><span class="pred-rank">#${i + 1}</span>
                <span class="pred-name">${esc(it.champ)}</span>
                <span class="pred-role">${DT.ROLE_LABEL[it.role]}</span>
                <span class="pred-prob">${pct(it.prob)}</span></div>
              <div class="pred-bar"><i style="width:${Math.max(4, it.prob / items[0].prob * 100)}%"></i></div>
              <div class="pred-reasons">${reasonList(it.reasons)}</div>
              ${badges.length ? `<div class="badges">${badges.join('')}</div>` : ''}
              <div class="pred-actions"><button class="small-btn" data-act="lock" data-champ="${esc(it.champ)}" data-role="${it.role}">LOCK ${esc(it.champ)} IN</button></div>
            </div>`;
          }).join('');
        } else {
          const recs = DT.recommendPicks(A.pack, state);
          cardsHtml = recs.slice(0, 3).map((it, i) => {
            const badges = [`<span class="badge value">${it.delta >= 0 ? '+' : ''}${(it.delta * 100).toFixed(1)}pp WIN PROB</span>`];
            if (it.mRate >= 0.54 && it.mN >= 20) badges.push(`<span class="badge pick">COUNTER ${pct(it.mRate)}</span>`);
            return `<div class="pred ${i === 0 ? 'top' : (isOpp ? 'red' : '')}">
              <div class="pred-main"><span class="pred-rank">#${i + 1}</span>
                <span class="pred-name">${esc(it.champ)}</span>
                <span class="pred-role">${DT.ROLE_LABEL[it.role]}</span>
                <span class="pred-prob">${it.delta >= 0 ? '+' : ''}${(it.delta * 100).toFixed(1)}</span></div>
              <div class="pred-bar"><i style="width:${Math.max(6, Math.min(100, (it.delta + 1) / 6 * 100))}%"></i></div>
              <div class="pred-reasons">${reasonList(it.reasons)}</div>
              <div class="badges">${badges.join('')}</div>
              <div class="pred-actions"><button class="small-btn primary" data-act="lock" data-champ="${esc(it.champ)}" data-role="${it.role}">LOCK IN ${esc(it.champ)}</button></div>
            </div>`;
          }).join('');
        }
      } else {
        // BAN slot
        if (isOpp) {
          cardsHtml = items.map((it, i) => `<div class="pred red ${i === 0 ? 'top' : ''}">
              <div class="pred-main"><span class="pred-rank">#${i + 1}</span>
                <span class="pred-name">${esc(it.champ)}</span>
                <span class="pred-role">BAN</span>
                <span class="pred-prob">${pct(it.prob)}</span></div>
              <div class="pred-bar"><i style="width:${Math.max(4, it.prob / items[0].prob * 100)}%"></i></div>
              <div class="pred-reasons">${reasonList(it.reasons)}</div>
              <div class="pred-actions"><button class="small-btn" data-act="lock" data-champ="${esc(it.champ)}">BAN ${esc(it.champ)}</button></div>
            </div>`).join('');
        } else {
          const recs = DT.recommendBans(A.pack, state);
          cardsHtml = recs.slice(0, 3).map((it, i) => {
            const dd = it.d ? it.d.d : null;
            const label = dd != null ? (dd > 0 ? '-' : '+') + Math.abs(Math.round(dd * 100)) + 'pp' : pct(it.pred);
            return `<div class="pred ${i === 0 ? 'top' : ''}">
              <div class="pred-main"><span class="pred-rank">#${i + 1}</span>
                <span class="pred-name">${esc(it.champ)}</span>
                <span class="pred-role">BAN</span>
                <span class="pred-prob">${label}</span></div>
              <div class="pred-bar"><i style="width:${Math.max(6, Math.min(100, Math.abs(dd != null ? dd : it.pred) * 300))}%"></i></div>
              <div class="pred-reasons">${reasonList(it.reasons)}</div>
              <div class="pred-actions"><button class="small-btn" data-act="lock" data-champ="${esc(it.champ)}">BAN ${esc(it.champ)}</button></div>
            </div>`;
          }).join('');
        }
      }
      const kicker = isOpp ? `<span><span class="live-dot"></span>OPPONENT RADAR · LIVE</span><span>SLOT ${slot.seq}/20</span>`
        : `<span><span class="live-dot" style="background:var(--blue);box-shadow:0 0 8px var(--blue)"></span>YOUR MOVE · COUNTER RADAR</span><span>SLOT ${slot.seq}/20</span>`;
      const title = isOpp
        ? `${sideChip(pred.side)}<span class="next-title">${esc(pred.team)} — predicted next ${pred.type.toUpperCase()}</span>`
        : `${sideChip(pred.side)}<span class="next-title">${esc(pred.team)} — your ${pred.type.toUpperCase()}</span>`;
      const sub = isOpp
        ? (pred.type === 'pick' ? `likelihood share of the model's next-pick mass · top ${items.length} of ${DT.availableChamps(A.pack, state).length} legal picks` : `predicted next ban · top ${items.length} of ${DT.availableChamps(A.pack, state).length} legal bans`)
        : (pred.type === 'pick' ? 'recommended pick · live win-prob delta + matchup edge + player comfort' : 'recommended ban · opponent availability dependence + pick threat');
      html += `<div class="radar-card ${isOpp ? 'blue-border' : 'blue-border'}">
        <div class="kicker">${kicker}</div>
        <div class="next-head"><div>${title}</div></div>
        <div class="next-sub" style="margin:-6px 0 9px">${sub}</div>
        <div class="pred-list">${cardsHtml || '<div style="color:var(--muted)">No candidates left.</div>'}</div>
      </div>`;
    }

    // trap alert
    if (slot) {
      const trap = DT.trapAlert(A.pack, state);
      if (trap) {
        const rec = trap.record;
        html += `<div class="radar-card gold-border">
          <div class="kicker" style="color:var(--gold)">⚠ TRAP ALERT · BAIT ON THE BOARD</div>
          <div class="trap-title">Let ${esc(state.opp)} have ${esc(trap.champ)}</div>
          <div class="trap-line">${esc(state.opp)} is <b>${pct(trap.prob)}</b> likely to lock <b>${esc(trap.champ)}</b> (${DT.ROLE_FULL[trap.role]}). It looks scary — it isn't. They are <b>${rec[1]}-${rec[0] - rec[1]}</b> with it${rec[0] ? ` (${pct(rec[1] / rec[0])})` : ''}, and your current comp holds it to <b>${pct(trap.matchup)}</b> over ${trap.mN} matchups. Don't waste a ban — punish it after.</div>
          <div class="trap-stats">
            <div class="trap-stat"><b>${pct(trap.prob)}</b><span>LIKELY PICK</span></div>
            <div class="trap-stat"><b>${rec[0] ? pct(rec[1] / rec[0]) : '—'}</b><span>THEIR RECORD WITH IT</span></div>
            <div class="trap-stat"><b>${pct(trap.matchup)}</b><span>VS YOUR COMP</span></div>
          </div>
        </div>`;
      }
    }

    // ban radar (skip while our own ban card already shows the same recommendations)
    if (slot && !(slot.type === 'ban' && slot.side === state.usSide)) {
      const opp = A.pack.teams[state.opp];
      const avail = new Set(DT.availableChamps(A.pack, state));
      let list = (opp.dep || []).filter((d) => avail.has(d.c) && d.d > 0).slice(0, 3);
      if (!list.length) {
        list = Object.entries(opp.picks).filter(([c]) => avail.has(c))
          .sort((a, b) => b[1][0] - a[1][0]).slice(0, 3)
          .map(([c, rec]) => ({ c, recOnly: rec }));
      }
      if (list.length) {
        const rows = list.map((d, i) => {
          if (d.recOnly) {
            const rec = d.recOnly;
            return `<div class="ban-item"><span class="rk">${i + 1}</span><span class="bn">${esc(d.c)}</span>
              <span class="bx">${esc(state.opp)} drafted it ${rec[0]}x (${rec[1]}-${rec[0] - rec[1]})</span></div>`;
          }
          const wa = d.av[1] / d.av[0], wu = d.out[1] / d.out[0];
          return `<div class="ban-item"><span class="rk">${i + 1}</span><span class="bn">${esc(d.c)}<br><span style="color:var(--gold);font-family:var(--mono);font-size:11px">${d.d > 0 ? '-' : '+'}${Math.abs(Math.round(d.d * 100))}pp</span></span>
            <span class="bx">With ${esc(d.c)} denied they win <b style="color:#fff">${pct(wu)}</b> (${d.out[1]}-${d.out[0] - d.out[1]}) vs <b style="color:#fff">${pct(wa)}</b> when available (${d.av[1]}-${d.av[0] - d.av[1]}).</span></div>`;
        }).join('');
        html += `<div class="radar-card">
          <div class="kicker"><span>BAN RADAR — REMOVING THEIR COMFORT</span><span>n = games</span></div>
          <div class="ban-list">${rows}</div>
        </div>`;
      }
    }

    // win probability
    html += winProbCardHtml(state);

    // fearless pool
    if (state.gameNumber > 1 || state.locked.length) {
      html += `<div class="radar-card">
        <div class="kicker"><span>FEARLESS POOL · G${state.gameNumber}</span><span>${state.locked.length} LOCKED</span></div>
        <div class="fearless-chips">${state.locked.map((c) => `<span class="f-chip">${esc(c)}</span>`).join('') || '<span class="f-note">No champions locked yet.</span>'}</div>
        <div class="f-note">Champions picked in earlier games of this series are unavailable to both teams — the pool shrinks every game.</div>
      </div>`;
    }

    radar.innerHTML = html;
  }

  function winProbCardHtml(state) {
    const blue = DT.teamOfSide(state, 'blue');
    const red = DT.teamOfSide(state, 'red');
    const pBlue = DT.winProbBlue(A.pack, state);
    // history: recompute win prob of each prefix
    const hist = [];
    for (let i = 0; i <= state.actions.length; i++) {
      const st = { ...state, actions: state.actions.slice(0, i) };
      hist.push(DT.winProbBlue(A.pack, st));
    }
    const prev = hist.length > 1 ? hist[hist.length - 2] : hist[0];
    const delta = pBlue - prev;
    const w = 100, h = 30;
    const pts = hist.map((p, i) => {
      const x = hist.length === 1 ? w / 2 : (i / (hist.length - 1)) * w;
      const y = h - p * h;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(' ');
    const lastY = h - pBlue * h;
    const lastX = hist.length === 1 ? w / 2 : w;
    const spark = `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#22304d" stroke-width="0.5" stroke-dasharray="2 2"/>
      <polyline points="${pts}" fill="none" stroke="#49b6ff" stroke-width="1.3" vector-effect="non-scaling-stroke"/>
      <circle cx="${lastX}" cy="${lastY}" r="1.8" fill="#fff"/>
    </svg>`;
    return `<div class="radar-card wp-card">
      <div class="kicker"><span>LIVE DRAFT WIN PROBABILITY</span><span>${state.actions.length ? `AFTER SLOT ${state.actions.length}` : 'PRE-DRAFT'}</span></div>
      <div class="wp-nums">
        <div class="wp-team blue"><span class="wt">${esc(blue)}</span><span class="wv">${pct(pBlue, 1)}</span></div>
        <div class="wp-delta">${state.actions.length ? `last action ${delta >= 0 ? '+' : ''}${(delta * 100).toFixed(1)}pp` : 'model: event data'}</div>
        <div class="wp-team right red"><span class="wt">${esc(red)}</span><span class="wv">${pct(1 - pBlue, 1)}</span></div>
      </div>
      <div class="wp-bar"><div class="b" style="width:${(pBlue * 100).toFixed(1)}%"></div><div class="r"></div></div>
      ${spark}
      <div class="spark-cap">WIN PROBABILITY THROUGH THE DRAFT · ACC ${(A.pack.meta.holdout.accuracy * 100).toFixed(1)}% ON ${A.pack.meta.holdout.test_games} HOLDOUT GAMES</div>
    </div>`;
  }

  function renderEndCard(state) {
    const pBlue = DT.winProbBlue(A.pack, state);
    const blue = DT.teamOfSide(state, 'blue'), red = DT.teamOfSide(state, 'red');
    const fav = pBlue >= 0.5 ? blue : red;
    const fp = Math.max(pBlue, 1 - pBlue);
    return `<div class="radar-card gold-border">
      <div class="kicker" style="color:var(--gold)">DRAFT COMPLETE · G${state.gameNumber}</div>
      <div class="next-title" style="margin-top:6px">Projected winner: ${esc(fav)} <span style="font-family:var(--mono);color:var(--gold)">${pct(fp, 1)}</span></div>
      <div class="trap-line" style="margin-top:6px">Model verdict from the 20 locked actions. In Fearless, all 10 champions picked here are removed from both teams for the rest of the series.</div>
      <div class="next-game-cta">
        <button class="btn gold" data-act="nextgame" ${state.gameNumber >= 5 ? 'disabled' : ''}>NEXT GAME → LOCK ${state.locked.length + 10} FEARLESS</button>
        <button class="btn ghost" data-act="resetseries">RESET SERIES</button>
      </div>
    </div>`;
  }

  // ================================================================ replay
  function replayGame() {
    const rp = A.replays[A.replay.ri];
    return rp.games[A.replay.gi];
  }

  function replayState() {
    const rp = A.replays[A.replay.ri];
    const g = replayGame();
    const prior = new Set();
    for (let i = 0; i < A.replay.gi; i++) {
      for (const a of rp.games[i].draft) if (a.type === 'pick') prior.add(a.champ);
    }
    let s = DT.createState({ us: g.blue, opp: g.red, usSide: 'blue', firstSide: g.firstSide || 'blue', gameNumber: g.game_number, locked: Array.from(prior) });
    for (let i = 0; i < A.replay.step; i++) {
      const a = g.draft[i];
      s = DT.applyAction(A.pack, s, DT.orderFor(s)[i], a.champ, { role: a.role });
    }
    return s;
  }

  function replayReveal() {
    const g = replayGame();
    if (A.replay.step >= 20) return;
    const s = replayState();
    const pred = DT.predict(A.pack, s);
    const actual = g.draft[A.replay.step];
    const items = pred.items || [];
    const top1 = items[0] && items[0].champ === actual.champ;
    const top3 = items.slice(0, 3).some((it) => it.champ === actual.champ);
    const rank = items.findIndex((it) => it.champ === actual.champ);
    A.replay.verdict = { seq: actual.seq, type: actual.type, side: actual.side, actual: actual.champ, top1, top3, pred1: items[0] ? items[0].champ : '—', p1: items[0] ? items[0].prob : 0, rank: rank >= 0 ? rank + 1 : null, team: pred.team };
    A.replay.log.push(A.replay.verdict);
    A.replay.step++;
    renderReplay();
    renderTabs();
  }

  function replayAuto() {
    const g = replayGame();
    while (A.replay.step < 20) {
      const s = replayState();
      const pred = DT.predict(A.pack, s);
      const actual = g.draft[A.replay.step];
      const items = pred.items || [];
      const top1 = items[0] && items[0].champ === actual.champ;
      const top3 = items.slice(0, 3).some((it) => it.champ === actual.champ);
      const rank = items.findIndex((it) => it.champ === actual.champ);
      A.replay.log.push({ seq: actual.seq, type: actual.type, side: actual.side, actual: actual.champ, top1, top3, pred1: items[0] ? items[0].champ : '—', p1: items[0] ? items[0].prob : 0, rank: rank >= 0 ? rank + 1 : null, team: pred.team });
      A.replay.step++;
    }
    A.replay.verdict = A.replay.log[A.replay.log.length - 1];
    renderReplay();
    renderTabs();
  }

  function renderReplay() {
    const rp = A.replays[A.replay.ri];
    const g = replayGame();
    // controls
    const seriesOpts = A.replays.map((r, i) => `<option value="${i}" ${i === A.replay.ri ? 'selected' : ''}>${esc(r.event)} · ${esc(r.games[0].blue)} vs ${esc(r.games[0].red)}</option>`).join('');
    const gameOpts = rp.games.map((gg, i) => `<option value="${i}" ${i === A.replay.gi ? 'selected' : ''}>Game ${gg.game_number}${gg.blue_win ? ' · ' + gg.blue + ' won' : ' · ' + gg.red + ' won'}</option>`).join('');
    $('#replayControls').innerHTML = `
      <select class="select" id="replaySeries" style="min-width:280px">${seriesOpts}</select>
      <select class="select" id="replayGame" style="min-width:180px">${gameOpts}</select>
      <button class="btn primary" data-ract="step" ${A.replay.step >= 20 ? 'disabled' : ''}>REVEAL NEXT ACTION →</button>
      <button class="btn" data-ract="auto" ${A.replay.step >= 20 ? 'disabled' : ''}>AUTO-RUN GAME</button>
      <button class="btn ghost" data-ract="reset">RESET</button>`;
    $('#replayNote').textContent = `${rp.date} · ${rp.stage} · patch ${g.patch}`;

    // board
    const s = replayState();
    const slot = DT.orderFor(s)[s.actions.length];
    let topRole = null;
    let pred = null;
    if (slot) {
      pred = DT.predict(A.pack, s);
      if (pred && pred.items[0]) topRole = pred.items[0].role;
    }
    $('#replayBoard').innerHTML = boardHtml(s, slot, topRole) +
      `<div class="draft-status"><span>${A.replay.step >= 20 ? 'Replay finished' : (pred && pred.isUs ? 'YOUR MOVE' : 'OPPONENT ON THE CLOCK') + ' — actual next slot ' + slot.seq + '/20'}</span>
       <b>${slot ? esc(DT.teamOfSide(s, slot.side)) + ' ' + slot.type.toUpperCase() : ''}</b></div>`;

    // panel
    const log = A.replay.log;
    const total = log.length;
    const top1 = log.filter((x) => x.top1).length;
    const top3 = log.filter((x) => x.top3).length;
    let panel = `<div class="card-head" style="padding:0"><h2>BACKTEST — DOES THE RADAR SEE IT COMING?</h2><div class="head-note">${esc(rp.event)}</div></div>`;
    panel += `<div class="replay-score">
      <div class="metric"><b class="hit">${total ? Math.round(top1 / total * 100) : 0}%</b><span>TOP-1 HIT · ${top1}/${total}</span></div>
      <div class="metric"><b class="hit">${total ? Math.round(top3 / total * 100) : 0}%</b><span>TOP-3 HIT · ${top3}/${total}</span></div>
      <div class="metric"><b>${total}</b><span>ACTIONS SCORED</span></div>
    </div>`;
    if (A.replay.verdict && total) {
      const v = A.replay.verdict;
      const verdictText = v.top1 ? `✓ TOP-1 HIT — model called ${esc(v.actual)} first (${pct(v.p1)})` : v.top3 ? `✓ TOP-3 HIT — actual ${esc(v.actual)} was ranked #${v.rank}` : `✗ MISS — model's #1 was ${esc(v.pred1)} (${pct(v.p1)})`;
      panel += `<div class="reveal-box"><div class="kick">LATEST REVEAL · SLOT ${v.seq} · ${esc(v.team)} ${v.type.toUpperCase()}</div>
        <div class="actual">Actual: ${esc(v.actual)}</div>
        <div class="verdict ${v.top3 ? 'hit' : 'miss'}">${verdictText}</div></div>`;
    }
    if (slot && pred) {
      const items = (pred.items || []).slice(0, 3);
      panel += `<div id="replayPred"><div class="kicker"><span>MODEL PREDICTION FOR NEXT ACTUAL SLOT ${slot.seq} — ${esc(pred.team)} ${pred.type.toUpperCase()}</span><span>${slot.side.toUpperCase()}</span></div>
        <div class="pred-list" style="margin-top:8px">` +
        items.map((it, i) => `<div class="pred ${i === 0 ? 'top' : ''} ${pred.side === 'red' ? 'red' : ''}">
          <div class="pred-main"><span class="pred-rank">#${i + 1}</span><span class="pred-name">${esc(it.champ)}</span>
          <span class="pred-role">${pred.type === 'pick' ? DT.ROLE_LABEL[it.role] : 'BAN'}</span><span class="pred-prob">${pct(it.prob)}</span></div>
          <div class="pred-bar"><i style="width:${Math.max(4, it.prob / items[0].prob * 100)}%"></i></div>
          <div class="pred-reasons">${reasonList(it.reasons, 2)}</div></div>`).join('') +
        `</div></div>`;
    } else {
      const winner = g.blue_win ? g.blue : g.red;
      panel += `<div class="radar-card gold-border"><div class="kicker" style="color:var(--gold)">RESULT</div>
        <div class="next-title" style="margin-top:6px">${esc(winner)} won this game</div>
        <div class="trap-line">The model's final pre-result win probability: ${esc(g.blue)} ${pct(DT.winProbBlue(A.pack, s), 1)} vs ${esc(g.red)} ${pct(1 - DT.winProbBlue(A.pack, s), 1)}.</div></div>`;
    }
    if (log.length) {
      panel += `<div><div class="kicker" style="margin-bottom:5px"><span>PREDICTION LOG</span><span>ACTUAL vs MODEL</span></div><div class="replay-log">` +
        log.slice().reverse().map((x) => `<div class="log-row"><span class="sq">#${x.seq}</span><span class="sq">${x.side === 'blue' ? 'BLU' : 'RED'} ${x.type === 'pick' ? 'P' : 'B'}</span><b>${esc(x.actual)}</b>
          <span style="color:var(--muted)">pred #1: ${esc(x.pred1)} (${pct(x.p1)})${x.rank && x.rank > 1 ? ` · actual #${x.rank}` : ''}</span>
          <span class="${x.top3 ? 'ok' : 'no'}">${x.top1 ? 'TOP-1' : (x.top3 ? 'TOP-3' : 'MISS')}</span></div>`).join('') + `</div></div>`;
    }
    panel += `<div class="trap-line" style="color:var(--muted);font-size:11px">Replay steps through a real GRID draft and scores the same engine the simulator uses. The engine reads full-season team profiles, so treat replay hit rates as illustrative; the honest out-of-sample accuracy of the win-probability model is reported in METHODOLOGY.</div>`;
    $('#replayPanel').innerHTML = panel;
  }

  // ================================================================ tabs
  function renderTabs() {
    const body = $('#tabBody');
    if (A.tab === 'dossier') body.innerHTML = dossierHtml();
    else if (A.tab === 'method') body.innerHTML = methodHtml();
    else body.innerHTML = dataHtml();
  }

  function teamDossierHtml(name, heading) {
    const t = A.pack.teams[name];
    const wr = t.n ? t.w / t.n : 0;
    const topPicks = Object.entries(t.picks).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8);
    const topBans = Object.entries(t.bans.all).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxPick = topPicks.length ? topPicks[0][1][0] : 1;
    const byG = Object.entries(t.byG).map(([g, rec]) => `<div class="bar-row"><span class="lbl">GAME ${g}</span><span class="bar"><i style="width:${rec[0] ? rec[1] / rec[0] * 100 : 0}%"></i></span><span class="val">${rec[1]}-${rec[0] - rec[1]} · ${rec[0] ? Math.round(rec[1] / rec[0] * 100) : 0}%</span></div>`).join('');
    const sideStr = `BLUE ${t.side.blue[1]}-${t.side.blue[0] - t.side.blue[1]} (${t.side.blue[0] ? pct(t.side.blue[1] / t.side.blue[0]) : '—'}) · RED ${t.side.red[1]}-${t.side.red[0] - t.side.red[1]} (${t.side.red[0] ? pct(t.side.red[1] / t.side.red[0]) : '—'})`;
    const pickRows = topPicks.map(([c, rec]) => `<div class="bar-row"><span class="lbl" title="${esc(c)}">${esc(c)}</span><span class="bar"><i style="width:${rec[0] / maxPick * 100}%"></i></span><span class="val">${rec[0]}x · ${Math.round(rec[1] / rec[0] * 100)}%</span></div>`).join('');
    const banRows = topBans.map(([c, n]) => `<div class="bar-row"><span class="lbl">${esc(c)}</span><span class="bar"><i style="width:${n / topBans[0][1] * 100}%"></i></span><span class="val">${n}x</span></div>`).join('');
    const players = t.players.slice(0, 6).map((p) => {
      const champs = Object.entries(p.c).sort((a, b) => b[1][0] - a[1][0]).slice(0, 4).map(([c, rec]) => `${esc(c)} ${rec[0]}x`).join(', ');
      return `<tr><td>${esc(p.n)}</td><td>${DT.ROLE_LABEL[p.r]}</td><td>${p.g}</td><td style="font-family:var(--sans)">${champs}</td></tr>`;
    }).join('');
    const dep = (t.dep || []).slice(0, 5).map((d) => {
      const wa = d.av[1] / d.av[0], wu = d.out[1] / d.out[0];
      return `<tr><td>${esc(d.c)}</td><td>${pct(wa)} (${d.av[0]})</td><td>${pct(wu)} (${d.out[0]})</td><td style="color:${d.d > 0 ? 'var(--gold)' : 'var(--muted)'}">${d.d > 0 ? '-' : '+'}${Math.abs(Math.round(d.d * 100))}pp</td></tr>`;
    }).join('');
    return `<div class="dossier-team">
      <h3>${esc(name)} <span style="font-size:10px;color:var(--muted);letter-spacing:.1em">${esc(heading)}</span></h3>
      <div class="sub">${t.n} games · ${t.w}-${t.n - t.w} (${Math.round(wr * 100)}%) · ${t.series} series · ${esc(t.first)} → ${esc(t.last)}</div>
      <div class="stat-row">
        <div class="stat-box"><b>${Math.round(wr * 100)}%</b><span>GAME WIN RATE</span></div>
        <div class="stat-box"><b>${Object.keys(t.picks).length}</b><span>CHAMPS PICKED</span></div>
        <div class="stat-box"><b>${t.dep && t.dep[0] ? Math.round(t.dep[0].d * 100) + 'pp' : '—'}</b><span>TOP AVAILABILITY LEAN</span></div>
        <div class="stat-box"><b>${t.players.length}</b><span>PLAYERS USED</span></div>
      </div>
      <div class="head-note" style="margin-bottom:4px">${sideStr}</div>
      <div class="h4">FEARLESS BY GAME — WIN RATE</div>${byG}
      <div class="h4">MOST DRAFTED (PICKS · WIN RATE)</div>${pickRows || '<div class="f-note">No data</div>'}
      <div class="h4">MOST BANNED BY THEM</div>${banRows || '<div class="f-note">No data</div>'}
      <div class="h4">ROSTER — ROLE · GAMES · SIGNATURE CHAMPIONS</div>
      <table class="mini-table"><thead><tr><th>PLAYER</th><th>ROLE</th><th>G</th><th>CHAMPION POOL</th></tr></thead><tbody>${players}</tbody></table>
      <div class="h4">AVAILABILITY DEPENDENCE — WHAT HAPPENS WHEN IT IS DENIED</div>
      <table class="mini-table"><thead><tr><th>CHAMPION</th><th>AVAILABLE WR</th><th>DENIED WR</th><th>DELTA</th></tr></thead><tbody>${dep || '<tr><td colspan="4">Not enough games</td></tr>'}</tbody></table>
    </div>`;
  }

  function dossierHtml() {
    const us = A.state.us, opp = A.state.opp;
    return `<div class="dossier-grid">${teamDossierHtml(opp, 'OPPONENT SCOUTING REPORT')}${teamDossierHtml(us, 'OUR TEAM')}</div>
    <p class="f-note" style="margin-top:10px">All numbers are aggregate counts from the 1,680-game GRID corpus (2025-01 → 2026-10). "Availability dependence" compares a team's win rate when a champion is available to them (not banned, not Fearless-locked) against games where it was banned or locked. Availability is not random — treat the delta as a signal to check, not proof of causation.</p>`;
  }

  function methodHtml() {
    const H = A.pack.meta.holdout, L = A.pack.meta.league;
    const bt = A.backtest;
    let btHtml = '';
    if (bt) {
      btHtml = `<h3>Out-of-sample pick-prediction backtest</h3>
      <p>To test the predictor honestly, every draft action of the 2026 season was predicted using only games played <em>before</em> that series (walk-forward: team, player and matchup tables are rebuilt at each event cutoff). Results:</p>
      <div class="metric-grid">
        <div class="metric"><b>${(bt.top1 * 100).toFixed(1)}%</b><span>PICK TOP-1 HIT (${bt.top1_count}/${bt.total})</span></div>
        <div class="metric"><b>${(bt.top3 * 100).toFixed(1)}%</b><span>PICK TOP-3 HIT (${bt.top3_count}/${bt.total})</span></div>
        <div class="metric"><b>${(bt.baseline_top3 * 100).toFixed(1)}%</b><span>BASELINE PICK TOP-3 (presence only)</span></div>
        <div class="metric"><b>${bt.total}</b><span>PICK SLOTS SCORED · ${bt.series} SERIES · ${bt.test_games} GAMES</span></div>
      </div>
      <p class="f-note">${esc(bt.note || '')} Ban slots scored separately: top-1 ${(bt.ban.top1 * 100).toFixed(1)}% vs ${(bt.baseline.ban_top1 * 100).toFixed(1)}% presence-only — ban behaviour is coach-specific and the team-ban-rate model does not beat a presence baseline, so ban predictions are presented as tendencies, not forecasts. End-of-draft win probability Brier on the same games: ${bt.winprob_brier != null ? bt.winprob_brier : '—'}.</p>`;
    }
    return `<div class="doc">
      <h3>The problem</h3>
      <p>League of Legends coaches walk into every Fearless draft holding spreadsheets of pick/ban frequencies that stop being true the moment a champion gets locked. DraftTrap turns the opponent's full draft history into three answers in real time: <b>what they will do next</b>, <b>which of their comfort picks is a trap</b>, and <b>what you should take instead</b>.</p>
      <h3>1 · Next-action prediction</h3>
      <p>For every available champion the engine computes a role-conditioned likelihood from smoothed historical rates:</p>
      <div class="formula">share(c, r) = roleFit(c, r) × popularity(c | r) × matchup(c vs your picks) × synergy(c with their picks)
popularity(c | r) = γ·(player picks + 10·p0)/(player games + 10) + (1−γ)·(team picks + 18·p0)/(team games + 18)
matchup factor = exp(3.2 × (avg win-rate vs opp picks − 0.5)) · synergy factor = exp(2.2 × (avg pair win-rate − 0.5))</div>
      <p><code>p0</code> is the league-wide pick share of that champion in that role (Dirichlet prior), <code>γ = player games / (player games + 25)</code> blends the starter's champion pool with the team's. Counts from a team's last 150 active days weigh double. Likelihood share = <code>share(c)^2.6 / Σ share^2.6</code>: raw model mass is spread over every legal flex pick, so the exponent only sharpens the head of the ranking for display (it does not change the order). It is a ranked likelihood, not a calibrated probability — the honest accuracy is the walk-forward backtest in §5.</p>
      <p><b>Draft order:</b> the corpus contains both orders. ${L.order_blue_first.toLocaleString()} games follow the blue-first order and ${L.order_red_first} games of the 2026 LCS/LEC feeds are <b>red-first</b> (red bans first, red picks first, blue has the last pick). DraftTrap mirrors the order with the BLUE 1ST / RED 1ST toggle and uses the order recorded in each game for replays.</p>
      <h3>2 · Trap pick (the bait alert)</h3>
      <p>A predicted pick is flagged as a <b>trap</b> when the opponent is likely to lock it (≥7% share, top of the radar) but their expected win rate with it is ≤46.2% — their own record with the champion blended with how it fares against your current composition. The advice is counter-intuitive on purpose: <em>don't ban it — let them have it</em>.</p>
      <h3>3 · Counter recommendations</h3>
      <p>Your pick list is ranked by the live win-probability delta from the trained model, plus the champion's head-to-head edge against the enemy composition, pair synergy with your own picks, and the starter's comfort on that champion. Ban recommendations use <b>availability dependence</b>: the difference between the opponent's win rate when a champion is available to them and when it is denied (banned or Fearless-locked), with sample sizes shown.</p>
      <h3>4 · Live win probability</h3>
      <p>A logistic model trained on all ${L.games.toLocaleString()} games (symmetric champion effects, within-team pair synergies, and a leave-one-out team-strength term):</p>
      <div class="formula">logit P(blue wins) = ${A.pack.model.b0} + ${A.pack.model.teamCoef}·(rating_blue − rating_red) + Σ champion values − Σ champion values + Σ pair values − Σ pair values</div>
      <div class="metric-grid">
        <div class="metric"><b>${(H.log_loss).toFixed(3)}</b><span>HOLDOUT LOG LOSS (base ${H.baseline_log_loss.toFixed(3)})</span></div>
        <div class="metric"><b>${(H.accuracy * 100).toFixed(1)}%</b><span>HOLDOUT ACCURACY (always-blue ${(H.baseline_accuracy_always_blue * 100).toFixed(1)}%)</span></div>
        <div class="metric"><b>${(H.brier).toFixed(3)}</b><span>HOLDOUT BRIER</span></div>
        <div class="metric"><b>${H.train_games}/${H.test_games}</b><span>TRAIN / TEST (${H.test_from} → ${H.test_to})</span></div>
      </div>
      <p class="f-note">Test set = the last 20% of games chronologically; features for the test games are built only from the vocabulary fitted on the training window. Blue side wins ${(L.blue_win_rate * 100).toFixed(1)}% of games in the corpus — the model's edge over the always-blue baseline is the draft signal itself.</p>
      ${btHtml}
      <h3>6 · Fearless validation</h3>
      <p>Across all ${L.series_parsed} parsed series, ${L.fearless_g2plus_games} games were played after Game 1 and <b>${L.fearless_repeat_pick_games}</b> of them re-used a champion picked earlier in the same series — the corpus is 100% consistent with Fearless rules, so the fearless-lock logic in the simulator mirrors how these teams actually draft. Teams use ${L.avg_distinct_champs_per_series} distinct champions per series on average.</p>
      <h3>7 · Limitations</h3>
      <ul>
        <li>Team profiles come from GRID's 2025–2026 LCK / LCS / LEC / LTA coverage (patches ${L.patches[0]}–${L.patches[L.patches.length - 1]}); a roster move or a new patch is only reflected once games are recorded.</li>
        <li>Matchup and synergy rates are observational pro-play frequencies (L2-shrunk toward 50%), not isolated causal counters.</li>
        <li>Champion→role affinity is hand-curated from pro-play conventions, then validated by maximum-likelihood role assignment on every game.</li>
        <li>The replay tab uses the full-season profile, so its hit rate is illustrative. The walk-forward backtest above is the honest predictor number.</li>
      </ul>
    </div>`;
  }

  function dataHtml() {
    const L = A.pack.meta.league;
    return `<div class="doc">
      <h3>Data source &amp; license</h3>
      <p>DraftTrap is built on the official <b>GRID esports data</b> released for <em>Cloud9 × JetBrains: Sky's The Limit 2026</em> (repository <code>cloud9esports/stl-hackathon-2026-grid-starter</code>). The raw feeds (${L.series_parsed} parsed LoL series, ${L.games.toLocaleString()} valid games with a complete 20-action draft, ${L.date_first} → ${L.date_last}) are licensed for hackathon use only and are <b>not</b> redistributed here.</p>
      <p>This repository ships only <b>aggregate results</b> — champion pick/ban counts, team and player tendency tables, matchup/synergy counts, model weights and role assignments — plus three short draft excerpts for the Replay tab, which the data license explicitly permits to demonstrate the project to judges. Rebuild everything locally:</p>
      <div class="formula">git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git
cd stl-hackathon-2026-grid-starter && git sparse-checkout set --no-cone '/meta/' '/lol/series.csv'
python scripts/fetch_grid_data.py          # streams the 745 LoL feeds next to the project (never committed)
python scripts/extract_drafts.py --out build/drafts.json
python scripts/build_pack.py               # writes web/data/pack.json + replays.json
python scripts/serve.py                    # http://localhost:8000</div>
      <h3>Corpus sanity</h3>
      <ul>
        <li>${L.series_parsed} series parsed · ${L.games.toLocaleString()} games with complete drafts · ${L.teams} teams · ${L.champions} champions</li>
        <li>Game-number split: ${Object.entries(L.game_number_counts).map(([k, v]) => `G${k} ${v}`).join(' · ')}</li>
        <li>Blue-side win rate ${(L.blue_win_rate * 100).toFixed(1)}% · Fearless compliance ${(L.fearless_compliance * 100).toFixed(1)}% (${L.fearless_repeat_pick_games} repeat picks in ${L.fearless_g2plus_games} post-G1 games)</li>
        <li>Coverage: ${L.events.join(' · ')}</li>
        <li>Patches: ${L.patches.join(', ')}</li>
      </ul>
      <h3>Live GRID adapter</h3>
      <p><code>scripts/grid_client.py</code> is the optional live-data adapter. With <code>GRID_API_KEY</code> set it calls GRID's File Download API (<code>api.grid.gg/file-download/list/{seriesId}</code> → events file) or the Series State GraphQL API, extracts the 20 draft actions of each game and emits the same JSON shape the app's Replay tab accepts. Without a key it falls back to the local starter-repo feeds, so the demo never depends on a key being present.</p>
      <h3>JetBrains tools</h3>
      <p>The project is configured for JetBrains IDEs / JetBrains Air / Junie (see <code>.idea/</code>, <code>.junie/guidelines.md</code> and <code>AI_SHOWCASE.md</code>). See AI_SHOWCASE.md in the repository for the full workflow story.</p>
    </div>`;
  }

  boot().catch((e) => {
    console.error(e);
    document.body.insertAdjacentHTML('beforeend', `<pre style="color:#ff5a76;padding:20px">Failed to load DraftTrap data: ${esc(e && e.message || e)}</pre>`);
  });
})();
