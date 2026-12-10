// Game scan: "What's costing you points". Four steps in one dialog:
//   1 Games    your saved games, or the last games of a Lichess / Chess.com username (public, no password)
//   2 Overview Stockfish goes through every game (review.js, at the quick "scan" speed); then accuracy and results
//   3 Skills   your bad moves grouped by what went wrong, ranked by the winning chances they cost per game
//   4 Plan     the drills for the top three, each one tap into Puzzles, Lessons or Openings
// Per-game results are cached in localStorage, so a second scan only analyses new games.
import { parsePgnFile, gameFromPgn, analyseGame, classifyGame, summarise, BAD } from './review.js';

const KEY = 'chess-coach-diag-v1';
const MAX_PLIES = 100;      // long games: the first 50 moves are plenty for a pattern
const STEPS = ['Games', 'Overview', 'Skills', 'Plan'];

// What went wrong, by review.js theme. 'positional' (no tactic involved) splits by phase.
const SKILLS = {
  loose: { name: 'Loose pieces', why: 'left something to be taken, forked, or ignored a threat', themes: ['hung-material', 'allowed-fork', 'ignored-threat', 'allowed-mate'] },
  tactics: { name: 'Spotting tactics', why: 'had a winning shot and played something else', themes: ['missed-fork', 'missed-pin', 'missed-material', 'missed-mate', 'missed-chance'] },
  opening: { name: 'The opening', why: 'quiet slips in the first moves' },
  middlegame: { name: 'Middlegame plans', why: 'quiet slips once the pieces are out: no tactic, just a worse plan' },
  endgame: { name: 'Endgames', why: 'slips with few pieces left' },
  convert: { name: 'Winning won games', why: 'games you were winning and did not win' },
};
// Where each skill is trained in the app (actions are run by app.js)
const PLAN = {
  loose: [['Hanging-piece puzzles', { puzzles: 'hangingPiece' }], ["Danya's lesson: Loose pieces", { lesson: 'danya-loose' }]],
  tactics: [['Fork puzzles', { puzzles: 'fork' }], ['Mixed tactics', { puzzles: 'mix' }]],
  opening: [['Review your repertoire lines', { openings: true }]],
  middlegame: [['"Who is better?" positions', { judge: true }], ['Pawn structures lesson', { lesson: 'structures' }]],
  endgame: [['Endgame puzzles', { puzzles: 'endgame' }], ["Danya's lesson: The king in endgames", { lesson: 'danya-king' }]],
  convert: [['Finish a won position', { puzzles: 'crushing' }]],
};

function skillOf(p) {
  for (const [k, s] of Object.entries(SKILLS)) if (s.themes?.includes(p.theme)) return k;
  return p.phase === 'endgame' || p.theme === 'endgame-technique' ? 'endgame' : p.phase === 'opening' ? 'opening' : 'middlegame';
}

export function createDiagnosis({ dlg, esc, P, search, ecoReady, go, onDone }) {
  const body = dlg.querySelector('[data-diag-body]');
  const st = { step: 0, src: 'saved', user: '', count: 10, busy: null, error: '', res: null };
  let cache = readCache();

  function readCache() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
  function writeCache() {
    const ids = Object.keys(cache.games || {});
    if (ids.length > 150) for (const id of ids.slice(0, ids.length - 150)) delete cache.games[id];
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch {}
  }

  const savedGames = () => (P.data.games || []).filter((g) => g.result !== 'unfinished' && g.pgn && !g.fromFen && !/\[FEN /.test(g.pgn));

  // ------------------------------------------------------------ fetching ---
  async function fetchGames() {
    const n = st.count;
    if (st.src === 'saved') {
      return savedGames().slice(0, n).map((g) => {
        try { return { game: gameFromPgn(g.pgn), you: g.color, result: g.result }; } catch { return null; }
      }).filter(Boolean);
    }
    const u = st.user.trim();
    if (!/^[\w-]{2,30}$/.test(u)) throw new Error('That does not look like a username.');
    if (st.src === 'lichess') {
      const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(u)}?max=${n}&rated=true&perfType=blitz,rapid,classical&clocks=false&evals=false`, { headers: { Accept: 'application/x-chess-pgn' } });
      if (r.status === 404) throw new Error(`No Lichess player called ${u}.`);
      if (r.status === 429) throw new Error('Lichess says too many requests. Wait a minute and try again.');
      if (!r.ok) throw new Error(`Lichess answered ${r.status}.`);
      return withSide(parsePgnFile(await r.text()).games, u);
    }
    const base = `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}/games`;
    const a = await fetch(`${base}/archives`);
    if (a.status === 404) throw new Error(`No Chess.com player called ${u}.`);
    if (!a.ok) throw new Error(`Chess.com answered ${a.status}.`);
    const months = ((await a.json()).archives || []).slice().reverse();
    const pgns = [];
    for (const m of months.slice(0, 6)) {
      if (pgns.length >= n) break;
      if (typeof m !== 'string' || !m.startsWith('https://api.chess.com/')) continue;
      const r = await fetch(m);
      if (!r.ok) continue;
      const list = ((await r.json()).games || []).filter((g) => g.rules === 'chess' && g.pgn && ['blitz', 'rapid', 'daily'].includes(g.time_class)).reverse();
      for (const g of list) { if (pgns.length < n) pgns.push(g.pgn); }
    }
    return withSide(pgns.map((p) => { try { return gameFromPgn(p); } catch { return null; } }).filter(Boolean), u);
  }
  function withSide(games, u) {
    const me = u.toLowerCase();
    return games.map((game) => {
      const h = game.headers, you = (h.White || '').toLowerCase() === me ? 'w' : (h.Black || '').toLowerCase() === me ? 'b' : null;
      if (!you) return null;
      const res = h.Result === '1/2-1/2' ? 'draw' : h.Result === (you === 'w' ? '1-0' : '0-1') ? 'win' : h.Result === '*' ? null : 'loss';
      return res ? { game, you, result: res } : null;
    }).filter(Boolean);
  }

  // ------------------------------------------------------------ analysing ---
  async function scan() {
    st.error = '';
    if (st.busy) st.busy.cancelled = true;   // a second scan stops the first
    const token = st.busy = { done: 0, total: 0, game: 0, games: 0, cancelled: false };
    paint();
    let list;
    try { list = await fetchGames(); } catch (e) { if (st.busy === token) { st.busy = null; st.error = e.message; paint(); } return; }
    if (st.busy !== token) return;
    if (!list.length) { st.busy = null; st.error = st.src === 'saved' ? 'No finished games saved yet. Play a game, or use a username.' : 'No rated blitz, rapid or classical games found.'; paint(); return; }
    token.games = list.length;
    const eco = await ecoReady();
    cache.games ||= {};
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      if (token.cancelled) return;
      token.game = i + 1;
      const { game, you, result } = list[i];
      const key = `${game.id}|${you}`;
      if (!cache.games[key]) {
        const short = { ...game, moves: game.moves.slice(0, MAX_PLIES) };
        let evals;
        try {
          evals = await analyseGame(short, search, { speed: 'scan', eco, cancelled: () => token.cancelled,
            onProgress: (d, t) => { token.done = d; token.total = t; if (st.busy === token) paintRun(); } });
        } catch (e) {
          if (st.busy === token) { st.busy = null; st.error = `Stockfish stopped answering: ${e.message}. Games already read are remembered; try again.`; paint(); }
          return;
        }
        if (!evals) return;
        const plies = classifyGame(short, evals, { eco });
        const sum = summarise(plies)[you];
        const mine = plies.filter((p) => p.color === you);
        cache.games[key] = {
          you, result, acc: sum.acc, phases: sum.phases, counts: { mistake: sum.counts.mistake + sum.counts.miss, blunder: sum.counts.blunder },
          maxWin: Math.round(Math.max(0, ...mine.map((p) => p.win))),
          bad: mine.filter((p) => BAD.has(p.cls) && p.cls !== 'inaccuracy').map((p) => ({ k: skillOf(p), loss: Math.round(p.loss), ply: p.ply })),
        };
        writeCache();
      }
      rows.push(cache.games[key]);
    }
    if (st.busy !== token) return;
    st.busy = null;
    st.res = summariseAll(rows);
    cache.last = { date: new Date().toISOString().slice(0, 10), games: rows.length, score: st.res.score, top: st.res.skills.filter((s) => s.impact !== 'Strength').slice(0, 3).map((s) => s.k) };
    writeCache();
    st.step = 1;
    paint();
    onDone?.();
  }

  function summariseAll(rows) {
    const n = rows.length;
    const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? Math.round(v.reduce((a, x) => a + x, 0) / v.length) : null; };
    const res = { n, score: avg(rows.map((r) => r.acc)), win: 0, draw: 0, loss: 0, phases: {}, blunders: 0, mistakes: 0 };
    for (const r of rows) { res[r.result]++; res.blunders += r.counts.blunder; res.mistakes += r.counts.mistake; }
    for (const ph of ['opening', 'middlegame', 'endgame']) res.phases[ph] = avg(rows.map((r) => r.phases?.[ph]));
    const sk = Object.fromEntries(Object.keys(SKILLS).map((k) => [k, { k, loss: 0, events: 0, games: 0 }]));
    for (const r of rows) {
      const seen = new Set();
      for (const b of r.bad) { sk[b.k].loss += b.loss; sk[b.k].events++; seen.add(b.k); }
      for (const k of seen) sk[k].games++;
      if (r.maxWin >= 85 && r.result !== 'win') {   // was winning, didn't win
        sk.convert.loss += r.maxWin - (r.result === 'draw' ? 50 : 0);
        sk.convert.events++; sk.convert.games++;
      }
    }
    const list = Object.values(sk).map((s) => ({ ...s, perGame: s.loss / n }));
    const top = Math.max(1, ...list.map((s) => s.perGame));
    for (const s of list) s.impact = !s.events ? 'Strength' : s.perGame >= top * 0.6 ? 'High' : s.perGame >= top * 0.3 ? 'Medium' : 'Low';
    list.sort((a, b) => b.perGame - a.perGame);
    res.skills = list;
    return res;
  }

  // ------------------------------------------------------------ painting ---
  const sayHtml = (title, text, tone = '') => `<div class="say ${tone}"><span class="coach-av" aria-hidden="true"></span><div class="say-b">${title ? `<b class="say-t">${title}</b>` : ''}${text}</div></div>`;
  const stepper = () => `<ol class="stepper" aria-label="Steps">${STEPS.map((s, i) => `<li class="${i < st.step ? 'done' : i === st.step ? 'now' : ''}"${i === st.step ? ' aria-current="step"' : ''}><span class="dot">${i < st.step ? '✓' : i + 1}<span>${s}</span></span></li>`).join('')}</ol>`;

  function paintRun() {
    const t = st.busy, el = body.querySelector('[data-run]');
    if (!el || !t) return;
    const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
    el.innerHTML = t.games ? `<b>Game ${t.game} of ${t.games}</b> <span class="muted small">position ${t.done} of ${t.total}</span><div class="diag-bar"><span style="width:${(((t.game - 1) + pct / 100) / t.games) * 100}%"></span></div>`
      : '<b>Fetching your games…</b>';
  }

  function paint() {
    let html = stepper();
    if (st.busy) {
      html += `<h2 class="h-display">Reading your games</h2>${sayHtml('', 'Stockfish is going through every move. Games already scanned are remembered, so the next scan is quicker.')}<div class="diag-run" data-run></div><button type="button" data-diag-cancel>Stop</button>`;
      body.innerHTML = html;
      paintRun();
      return;
    }
    if (st.step === 0) {
      const saved = savedGames().length;
      const src = [['saved', 'My saved games', `${saved} finished game${saved === 1 ? '' : 's'} in this app`], ['lichess', 'Lichess', 'Your last rated games'], ['chesscom', 'Chess.com', 'Your last games']];
      html += `<h2 class="h-display">What's costing you points</h2>
        ${sayHtml('', "Give me some games and I'll rank what costs you the most, then point you at the drills for it.")}
        <div class="tapcards" role="radiogroup" aria-label="Which games">${src.map(([v, t, s]) => `<button type="button" class="tapcard" role="radio" aria-checked="${st.src === v}" data-src="${v}"><span><b>${t}</b><small>${s}</small></span></button>`).join('')}</div>
        ${st.src !== 'saved' ? `<label class="field">Username<input type="text" data-user value="${esc(st.user)}" autocomplete="off" spellcheck="false" placeholder="${st.src === 'lichess' ? 'Lichess' : 'Chess.com'} username"></label><p class="muted small">Public games only. No password needed. Not linked to or endorsed by Lichess or Chess.com.</p>` : ''}
        <label class="field">How many games<select data-count>${[5, 10, 20].map((n) => `<option ${n === st.count ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${st.error ? `<p class="diag-err" role="alert">${esc(st.error)}</p>` : ''}
        <button type="button" class="primary big-cta" data-scan>Scan my games</button>
        <p class="muted small">About 15–30 seconds a game. ${cache.last ? `Last scan ${esc(cache.last.date)}: ${cache.last.games} games.` : ''}</p>`;
    } else if (st.step === 1) {
      const r = st.res, ph = (k, t) => `<div class="diag-ph"><span>${t}</span><div class="diag-bar"><span style="width:${r.phases[k] ?? 0}%"></span></div><b>${r.phases[k] ?? '–'}</b></div>`;
      html += `<h2 class="h-display">Your ${r.n} games</h2>
        <div class="diag-score"><b>${r.score ?? '–'}</b><span>average accuracy<br><span class="muted small">out of 100, Lichess's scale</span></span></div>
        <div class="diag-wdl"><span><b>${r.win}</b> won</span><span><b>${r.draw}</b> drawn</span><span><b>${r.loss}</b> lost</span><span><b>${(r.blunders / r.n).toFixed(1)}</b> blunders a game</span></div>
        <div class="diag-phs"><span class="eyebrow">Accuracy by phase</span>${ph('opening', 'Opening')}${ph('middlegame', 'Middlegame')}${ph('endgame', 'Endgame')}</div>
        <button type="button" class="primary big-cta" data-step="2">See what's costing you points</button>`;
    } else if (st.step === 2) {
      const r = st.res, top = r.skills[0];
      html += `<h2 class="h-display">What's costing you points</h2>
        ${top && top.impact !== 'Strength' ? sayHtml('', `Most of your lost chances come from <b>${esc(SKILLS[top.k].name.toLowerCase())}</b>: you ${esc(SKILLS[top.k].why)}. Start there.`) : sayHtml('', 'Clean games: nothing stands out. Try more games.')}
        <div class="diag-skills">${r.skills.map((s, i) => `
          <div class="diag-skill"><span class="n">${i + 1}</span><div class="grow"><div class="row"><b>${esc(SKILLS[s.k].name)}</b><span class="imp ${s.impact.toLowerCase()}">${s.impact}</span></div>
            <div class="diag-bar ${s.impact.toLowerCase()}"><span style="width:${Math.max(3, Math.round((s.perGame / Math.max(1, r.skills[0].perGame)) * 100))}%"></span></div>
            <span class="muted small">${s.events ? (s.k === 'convert' ? `${s.games} of ${r.n} games were won on the board and not won` : `${s.events} slip${s.events > 1 ? 's' : ''} in ${s.games} of ${r.n} games`) : 'No slips here'}</span></div></div>`).join('')}</div>
        <button type="button" class="primary big-cta" data-step="3">Build my plan</button>`;
    } else {
      const picks = st.res.skills.filter((s) => s.impact !== 'Strength').slice(0, 3);
      html += `<h2 class="h-display">Your plan</h2>
        ${sayHtml('', picks.length ? 'One thing at a time: work down this list, then scan again in a week to see what moved.' : 'Nothing to fix from these games. Keep playing and scan again later.')}
        <div class="diag-plan">${picks.map((s, i) => `<div class="diag-step"><span class="eyebrow">${i + 1}. ${esc(SKILLS[s.k].name)}</span>${PLAN[s.k].map(([label], j) => `<button type="button" class="tapcard" data-go="${s.k}.${j}"><span><b>${esc(label)}</b></span></button>`).join('')}</div>`).join('')}</div>
        <button type="button" data-step="0">Scan other games</button>`;
    }
    if (st.step > 0) html += `<button type="button" class="linkish small diag-back" data-step="${st.step - 1}">Back</button>`;
    body.innerHTML = html;
  }

  dlg.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-diag-close]')) { dlg.close(); return; }
    const src = t.closest('[data-src]');
    if (src) { st.src = src.dataset.src; st.error = ''; paint(); body.querySelector('[data-user]')?.focus(); return; }
    if (t.closest('[data-scan]')) { scan(); return; }
    if (t.closest('[data-diag-cancel]')) { if (st.busy) st.busy.cancelled = true; st.busy = null; paint(); return; }
    const step = t.closest('[data-step]');
    if (step) { st.step = +step.dataset.step; paint(); return; }
    const g = t.closest('[data-go]');
    if (g) { const [k, j] = g.dataset.go.split('.'); dlg.close(); go(PLAN[k][+j][1]); }
  });
  // Closing stops the scan, so Stockfish is free for the rest of the app. Finished games stay cached.
  dlg.addEventListener('close', () => { if (st.busy) { st.busy.cancelled = true; st.busy = null; st.error = 'Scan stopped. Games already read are remembered, so the next scan picks up from there.'; } });
  dlg.addEventListener('input', (e) => { if (e.target.matches('[data-user]')) st.user = e.target.value; });
  dlg.addEventListener('change', (e) => { if (e.target.matches('[data-count]')) st.count = +e.target.value; });
  dlg.addEventListener('keydown', (e) => {
    e.stopPropagation();   // the board's arrow keys stay out of the dialog
    if (e.key === 'Enter' && e.target.matches('[data-user]')) scan();
  });

  return {
    open(src) {
      if (src) st.src = src;
      if (!st.busy && !st.res) st.step = 0;
      paint();
      if (!dlg.open) dlg.showModal();
    },
    last: () => cache.last || null,
  };
}
