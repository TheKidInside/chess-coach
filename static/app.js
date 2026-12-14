import { Chess } from './vendor/chess.js';
import { OPENINGS, FAMILIES } from './openings.js';
import { STUDY } from './study.js';
import { MIDDLEGAMES } from './middlegames.js';
import './studies.js';   // appends the Lichess studies to OPENINGS / FAMILIES / STUDY
import {
  P, loadProfile, save, onEvent, addXp, levelOf, levelStart, todayXp, streakNow, INTERVALS, MASTERED_BOX,
  openingStat, recordOpening, dueOpenings, addMistake, dueMistakes, recordMistakeReview,
  recordPuzzle, puzzleDifficulty, moveAccuracy, recordGame, removeGame, newGameId, today, addDays, checkGoal,
} from './profile.js';
import { play as sfx, moveSound, setSound } from './sound.js';
import { renderProgress } from './progress.js';
import { renderGames } from './games.js';
import { openLessons as openEloLessons } from './elo.js';
import { api, isStatic } from './backend.js';
import { VALUE, PIECE, materialFor, passFen, threatIn, explainMove } from './why.js';
import { createReview, MARK, matePill, arrowKey, badgeOn, legendHtml } from './review-ui.js';
import { lineQuality, labelMove, LABEL } from './review.js';
import { userArrows } from './board-input.js';
import { initBuilder } from './builder.js';
import { createJudge } from './judge.js';
import { createPlacement, LEVEL_NAMES } from './placement.js';
import { createDiagnosis } from './diagnosis.js';
import { setStartTier } from './elo.js';
import { createRepertoire } from './repertoire.js';
import { configureMg } from './mg-training.js';
import { BOTS, botById } from './bots.js';
import { createLearn } from './learn.js';
import { REPERTOIRE } from './repertoire-config.js';

const $ = (s) => document.querySelector(s);
const boardEl = $('#board');
const myArrows = userArrows(boardEl.parentElement);   // right-drag to draw your own arrows
const FILES = 'abcdefgh';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Study links come from a PGN anyone can write: only plain lichess.org paths go into an href.
const lichessUrl = (u) => (/^https:\/\/lichess\.org\/[\w/-]+$/.test(u || '') ? u : 'https://lichess.org');

const S = {
  pick: null,         // Play: the opening picked in Next game (family id); Stockfish plays its book replies
  bot: null,          // Play Bots: the bot you are playing (bots.js); Stockfish at its Elo, opening from its book
  playStage: 'setup', // Play: 'setup' (pick a mode and press Start; the board is still) or 'game'
  verdicts: {},       // Play: ply -> judge() verdict of your move, for Show my worst / best move
  comments: true,     // Play: show the coach's verdict on each move (the bubble's Comments switch)
  game: new Chess(),
  orient: 'w',
  tab: 'openings',
  omode: 'study',          // study | learn | drill
  opening: OPENINGS[0],    // the line being trained
  family: FAMILIES[0],     // the main opening it belongs to
  reviewQueue: [],         // opening ids still to drill in this session (due review or a whole section)
  section: 'line',         // which section of the opening's branches is shown: line | trap | mistake
  sectionLine: null,       // line id the section was last matched to (browsing tabs survives a restart)
  colorPref: 'w',          // w | b | r(andom)
  playColor: 'w',
  elo: 1500,
  coachOn: true,
  selected: null,
  arrows: [],              // [{from, to, kind: good|bad|alt}]
  tags: {},                // ply index -> inaccuracy|mistake|blunder
  lossByPly: {},           // ply index -> winning chances lost (your moves in Play)
  recorded: false,         // current Play game already logged
  lastVerdict: null,
  epoch: 0,                // bumps on every reset; stale async results check it
  anaEpoch: 0,
  busy: false,             // waiting on engine / scripted reply
  paused: false,           // coach stopped the game after a mistake
  slips: 0,                // wrong moves in the current opening run
  evalLine: null,
  judgeId: 0,              // per drill attempt, so a slow verdict can't land on a newer one
  saved: {},               // tab -> game kept while you look at other tabs
  viewPly: null,           // null = live position; n = showing the position after n plies
  anim: null,              // {from, to} to slide on the next render
  flash: null,             // {sq, kind} to flash on the next render
  hint: null,              // square to pulse (puzzle hint)
  pz: { src: 'lichess', judge: null, p: null, mistake: null, color: 'w', step: 0, failed: false, done: false, next: null, pending: null, skipped: new Set() },
  lineDone: false,         // current opening run already recorded
  takebacks: 0,            // take-backs in the current Play game
  peek: null,              // Play: Stockfish's move on show { fen, san, reasons, ... }; why is null while it thinks
  peeks: {},               // ply index -> you looked at Stockfish's move before playing it
  chat: [],
  coachStyle: 'standard',  // standard | danya
  book: { name: null, ply: 0, shown: false, fen: null, next: [] },   // Play: where you are in your repertoire
  otab: 'train',           // Openings tab: train | lines | plan | about | coach
  studyPane: 'why',        // Study card: why (this move) | options (what can be played here)
  gameId: null,            // the Play game being saved
  gameSel: null,           // Games tab: the game on the board
  beforeGames: null,       // board state to put back when leaving the Games tab
  resumeId: null,          // Continue: the saved game the next Play game carries on
  planFrom: null,          // Study ply to return to when leaving the Plan pane
  opened: false,           // an opening has been opened this session
  flip: false,             // practise the opening from the other side: the computer plays it, you answer
  whatIf: null,            // Study: a move off the line being tried out (see enterWhatIf)
  repQuery: '',            // repertoire search box
  expect: null,            // flipped trap line: { ply, san } the move to play instead of the line's error
  checkedPly: -1,          // flipped trap line: last ply whose book move was engine-checked
  avoided: false,          // flipped trap line: the student sidestepped the trap
  pops: [],                // the opening card's most-played lines, as rendered
  review: null,            // Analyze: the game under review (see review-ui.js); locks the board
  boardColor: null,        // Analyze: your colour, when the board holds a game you played in Play
};

const other = (c) => (c === 'w' ? 'b' : 'w');
const mySide = (o = S.opening) => (S.flip ? other(o.side) : o.side);   // the colour the student has on the board

// ------------------------------------------------------------------ server ---

// api() lives in backend.js: it talks to server.py on the laptop, or answers in the
// browser (WASM Stockfish, Lichess, local Qwen) on static hosting like GitHub Pages.

const cache = new Map();
function analyse(fen, movetime = 700, multipv = 1, lane = 'main') {   // lane 'aux' = the server's second analyser
  const key = `${fen}|${multipv}${lane === 'aux' ? '|aux' : ''}`;
  if (cache.has(key)) return cache.get(key);
  if (cache.size > 400) cache.clear();
  const p = api('/api/analyse', lane === 'aux' ? { fen, movetime, multipv, lane } : { fen, movetime, multipv });
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

// ------------------------------------------------------------- chess utils ---

const Review = createReview({
  S, $, esc, openings: OPENINGS, api, ecoReady: () => ecoReady,
  render: () => render(), syncTools: () => syncToolButtons(), runAnalysis: () => runAnalysis(), setView: (p) => setView(p), drawArrows: (l) => drawArrows(l), updateEval: (l) => updateEval(l), evalText: (l) => evalText(l),
  toast: (h) => toast(h), switchTab: (t) => switchTab(t), go: (a) => goTrain(a),
  showLines: (box, fen) => analyse(fen, 1200, 3).then((r) => { if (box.dataset.fen === fen) fillLines(box, fen, r); }).catch(() => { if (box.dataset.fen === fen) { delete box.dataset.fen; box.classList.remove('stale'); box.textContent = 'Stockfish is busy. Step to another move to try again.'; } }),
});

function winPct(line) {             // White's winning chances, 0-100
  if (!line) return 50;
  if (line.mate !== undefined) return line.mate > 0 ? 100 : line.mate < 0 ? 0 : 50;
  const cp = Math.max(-1500, Math.min(1500, line.cp ?? 0));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function winPctFor(color, result, fen) {
  let w;
  const line = result.lines[0];
  if (line) w = winPct(line);
  else {                              // no moves: mate or stalemate
    const g = new Chess(fen);
    w = g.isCheckmate() ? (g.turn() === 'w' ? 0 : 100) : 50;
  }
  return color === 'w' ? w : 100 - w;
}

function evalText(line) {
  if (!line) return '–';
  if (line.mate !== undefined) return line.mate === 0 ? '#' : (line.mate > 0 ? 'M' : '-M') + Math.abs(line.mate);
  const v = (line.cp ?? 0) / 100;
  if (Math.abs(v) < 0.05) return '0.0';
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

function uciMove(game, uci) {
  return game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

function uciToSan(fen, uci) {
  if (!uci) return null;
  try { return uciMove(new Chess(fen), uci).san; } catch { return uci; }
}

function sanSquares(fen, san) {
  const m = new Chess(fen).move(san);
  return { from: m.from, to: m.to };
}

function pvToSan(fen, pv, max = 10) {
  const g = new Chess(fen);
  let num = parseInt(fen.split(' ')[5], 10);
  const out = [];
  for (const [i, uci] of pv.slice(0, max).entries()) {
    const white = g.turn() === 'w';
    let m;
    try { m = uciMove(g, uci); } catch { break; }
    if (white) out.push(`${num}. ${m.san}`);
    else out.push(i === 0 ? `${num}... ${m.san}` : m.san);
    if (!white) num++;
  }
  return out.join(' ');
}

function numberedLine(sans) {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');
}

function moveLabel(ply, san) {
  const n = Math.floor(ply / 2) + 1;
  return ply % 2 === 0 ? `${n}. ${san}` : `${n}... ${san}`;
}

function cloneGame(g) {   // PGN keeps a non-standard start position in its FEN header
  const c = new Chess();
  c.loadPgn(g.pgn());
  return c;
}

const colorName = (c) => (c === 'w' ? 'White' : 'Black');

// ------------------------------------------------------------ opening names ---

// eco.json: position (first 4 FEN fields) -> [ECO code, name], built from the
// Lichess chess-openings dataset by tools/build_eco.mjs. Keying by position
// means transpositions still get the right name.
let ECO = null;
const ecoReady = fetch('eco.json').then((r) => r.json()).then((j) => { ECO = j; render(); if (S.tab === 'openings' && S.opening) renderTrail(S.opening); return j; }).catch(() => ({}));

// Name each move that starts a new named variation, the way a repertoire video teaches:
// 3.Bb5 is the Ruy Lopez, 3...a6 the Morphy Defense, 4...b5 the Caro Variation.
// A name is "Family: Variation, Sub-variation"; `tail` is the part this move added.
// Returning to a parent name (a transposition back up the tree) adds nothing, so it is skipped.
const nameParts = (n) => n.split(/: |, /);
function nameTrail(fens) {   // fens: the position after each ply (FEN, any number of fields)
  if (!ECO) return [];
  const out = [];
  let prev = [];
  fens.forEach((fen, ply) => {
    const e = ECO[fen.split(' ').slice(0, 4).join(' ')];
    if (!e) return;
    const parts = nameParts(e[1]);
    let k = 0;
    while (k < parts.length && k < prev.length && parts[k] === prev[k]) k++;
    if (k === parts.length) return;   // same name, or an ancestor of the current one
    let cut = 0;   // where the shared parent name ends inside e[1]
    for (let j = 0; j < k; j++) cut = e[1].indexOf(parts[j], cut) + parts[j].length;
    const tail = e[1].slice(cut).replace(/^(: |, )/, '');
    out.push({ ply, eco: e[0], name: e[1], head: e[1].slice(0, e[1].length - tail.length), tail, depth: Math.min(parts.length - 1, 3) });
    prev = parts;
  });
  return out;
}
const sanLabel = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'}${san}`;
function lineTrail(o) {   // the trail of an opening line, from the start position
  const g = new Chess(), fens = [];
  for (const m of o.moves) { try { g.move(m); } catch { break; } fens.push(g.fen()); }
  return nameTrail(fens);
}
function renderTrail(o) {   // the line card: the names this line passes through, from the opening's own name on
  const el = $('#opening-trail');
  if (!el) return;
  const all = o ? lineTrail(o) : [];
  const f = o && familyOf(o), from = f ? famPrefix(f).length - 1 : 0;   // the move that defines the opening
  const trail = all.filter((t) => t.ply >= from);
  const shown = trail.length ? trail : all.slice(-1);
  el.innerHTML = shown.length ? '<span class="eyebrow">Names</span>' + shown.map((t) =>
    `<span class="tr-step" title="${esc(t.eco + ' · ' + t.name)}"><span class="tr-mv">${esc(sanLabel(t.ply, o.moves[t.ply]))}</span>${esc(t.tail)}</span>`)
    .join('<span class="tr-sep" aria-hidden="true">›</span>') : '';
}

// ------------------------------------------------------------ real games ---

// stats.json: how the repertoire scores in real Lichess games and how those games end,
// split by the players' average rating. Built by tools/stats/build_stats.mjs.
//   pos[key]  = [White wins, draws, Black wins] per rating band, flattened (key as in eco.json)
//   fam[id]   = per band: res, how (mate/resign/time/draw kinds), end (phase or endgame type), len
let STATS = null;
const statsReady = fetch('stats.json').then((r) => r.json()).then((j) => { STATS = j; }).catch(() => {});
const MIN_GAMES = 30;   // below this a percentage is noise
const HOW_LABEL = { mate: 'Checkmate', resign: 'Resignation', time: 'Ran out of time' };
const DRAW_LABEL = { agreed: 'agreed', repetition: 'repetition', stalemate: 'stalemate', insufficient: 'not enough material', fifty: '50-move rule' };
const PHASE_LABEL = {
  early: 'Over by move 20', middlegame: 'Middlegame', pawn: 'Pawn endgame', rook: 'Rook endgame', minor: 'Minor-piece endgame',
  rookMinor: 'Rook + minor endgame', queen: 'Queen endgame', queenOther: 'Queen + piece endgame', mixed: 'Other endgame',
};

const statsBand = () => P.data.settings.statsBand ?? -1;   // -1 = every rating
const bandName = (b = statsBand()) => (b < 0 ? 'all ratings' : `${STATS.meta.bands[b]} players`);
const sum3 = (t) => t[0] + t[1] + t[2];
const pct = (x, n) => (n ? Math.round((100 * x) / n) : 0);
// your score from a [White, draw, Black] triple: wins plus half the draws
const scoreFor = (side, t) => pct(side === 'w' ? t[0] + t[1] / 2 : t[2] + t[1] / 2, sum3(t));

function bandTriple(v, b = statsBand()) {   // per-band [w, d, b, w, d, b, ...] -> [w, d, b] for the chosen band (summed for "all")
  return b < 0 ? [0, 1, 2].map((i) => v.filter((_, j) => j % 3 === i).reduce((a, x) => a + x, 0)) : v.slice(b * 3, b * 3 + 3);
}

function posStats(fen) {   // [w, d, b] for the position in the chosen band, or null
  const v = STATS?.pos[posKey(fen)];
  return v ? bandTriple(v) : null;
}

// explorer.json: what real players play next in every common opening position, an offline
// opening explorer built from the same Lichess sample by tools/stats/build_explorer.mjs.
//   pos[key] = [[san, then w, d, b per rating band], ...] most played first
let EXPLORER = null;
const explorerReady = fetch('explorer.json').then((r) => r.json()).then((j) => { EXPLORER = j; }).catch(() => { S.explorerFailed = true; });

function explorerMoves(fen, band = statsBand()) {   // [{ san, t: [w, d, b], n, share }] in the chosen band, most played first
  const rows = EXPLORER?.pos[posKey(fen)];
  if (!rows) return [];
  const out = rows.map(([san, ...c]) => { const t = bandTriple(c, band); return { san, t, n: sum3(t) }; })
    .filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const total = out.reduce((a, r) => a + r.n, 0);
  for (const r of out) r.share = r.n / total;   // of the moves kept (each at least 1% of the games)
  return out;
}

function famStats(f) {   // the family block for the chosen band (summed for "all")
  const bands = STATS?.fam[f.id];
  if (!bands) return null;
  const pick = statsBand() < 0 ? bands : [bands[statsBand()]];
  if (!pick[0]) return null;   // a saved band the current stats.json doesn't have
  const add = (a, b) => a.map((x, i) => x + (b[i] || 0));
  const out = { res: [0, 0, 0], how: {}, end: {}, len: [] };
  for (const b of pick) {
    out.res = add(out.res, b.res);
    for (const [k, t] of Object.entries(b.how)) out.how[k] = add(out.how[k] || [0, 0, 0], t);
    for (const [k, t] of Object.entries(b.end)) out.end[k] = add(out.end[k] || [0, 0, 0], t);
    out.len = b.len.map((x, i) => x + (out.len[i] || 0)).concat(out.len.slice(b.len.length));
  }
  return out;
}

function wdbBar(t, thin = false) {
  const n = sum3(t), [w, d, b] = t.map((x) => (100 * x) / n);
  const lab = (p) => (thin || p < 9 ? '' : `${Math.round(p)}%`);
  return `<div class="wdb${thin ? ' thin' : ''}" title="White wins ${Math.round(w)}% · draws ${Math.round(d)}% · Black wins ${Math.round(b)}%">` +
    `<i class="w" style="width:${w}%">${lab(w)}</i><i class="d" style="width:${d}%">${lab(d)}</i><i class="b" style="width:${b}%">${lab(b)}</i></div>`;
}

function medianMoves(hist) {
  const n = hist.reduce((a, x) => a + x, 0);
  let acc = 0;
  for (let i = 0; i < hist.length; i++) { acc += hist[i]; if (acc >= n / 2) return i; }
  return 0;
}

// "In real games" on the opening card: score, then how and where the games end.
function renderRealGames() {
  const el = $('#realgames'), f = S.family;
  const s = f && famStats(f);
  el.classList.toggle('hidden', !s);
  if (!s) return;
  const side = f.side, n = sum3(s.res);
  const bands = `<div class="seg rg-bands" role="radiogroup" aria-label="Rating">${[-1, ...STATS.meta.bands.keys()].map((b) =>
    `<button class="seg-btn${b === statsBand() ? ' active' : ''}" data-band="${b}">${b < 0 ? 'All' : esc(STATS.meta.bands[b])}</button>`).join('')}</div>`;
  if (n < MIN_GAMES) {   // keep the band switch reachable even when this band is too thin
    $('#rg-sum').textContent = 'In real games: too few games at this rating';
    $('#rg-body').innerHTML = bands + `<div class="muted small">Only ${n} game${n === 1 ? '' : 's'} from ${esc(bandName())} in the sample. Pick another rating band.</div>`;
    return;
  }
  const row = (label, t, title = '', noScore = false) => {   // a draw always scores 50%: no score column
    const m = sum3(t);
    return `<span title="${esc(title)}">${esc(label)}</span><span class="share"><i style="width:${pct(m, n)}%"></i></span>` +
      `<span class="num">${pct(m, n)}%</span><span class="num">${m >= MIN_GAMES && !noScore ? `${scoreFor(side, t)}%` : '–'}</span>`;
  };
  const draws = Object.entries(s.how).filter(([k]) => DRAW_LABEL[k]);
  const drawT = draws.reduce((a, [, t]) => a.map((x, i) => x + t[i]), [0, 0, 0]);
  const drawDetail = draws.filter(([, t]) => sum3(t)).sort((a, b) => sum3(b[1]) - sum3(a[1]))
    .map(([k, t]) => `${DRAW_LABEL[k]} ${pct(sum3(t), sum3(drawT))}%`).join(', ');
  const how = [...['mate', 'resign', 'time'].map((k) => [HOW_LABEL[k], s.how[k] || [0, 0, 0], '']), ['Draw', drawT, drawDetail]]
    .sort((a, b) => sum3(b[1]) - sum3(a[1]));
  $('#rg-sum').textContent = `In real games: you score ${scoreFor(side, s.res)}% · most often ${how[0][0].toLowerCase()} (${pct(sum3(how[0][1]), n)}%)`;
  const where = Object.entries(s.end).filter(([, t]) => pct(sum3(t), n) >= 2).sort((a, b) => sum3(b[1]) - sum3(a[1]));
  const anchors = STATS.meta.anchors[f.id].map((a) => moveText(a.moves.split(' '))).join(' or ');
  $('#rg-sum').title = `Most common ending: ${how[0][0].toLowerCase()}; most common place: ${(PHASE_LABEL[where[0]?.[0]] || '').toLowerCase()}`;
  $('#rg-body').innerHTML = bands +
    `<div class="rg-head"><span>${n.toLocaleString()} games from ${esc(anchors)}</span><span class="muted">${medianMoves(s.len)} moves typical</span></div>` +
    wdbBar(s.res) + `<div class="wdb-key muted small"><span>White wins</span><span>draw</span><span>Black wins</span></div>` +
    `<div class="rg-rows"><span class="eyebrow">How games end</span><span></span><span class="num muted">Games</span><span class="num muted">You score</span>` +
    how.map(([l, t, d]) => row(l, t, d, l === 'Draw')).join('') +
    `<span class="eyebrow wide">Where they end</span>` + where.map(([k, t]) => row(PHASE_LABEL[k] || k, t)).join('') + '</div>' +
    `<div class="muted small">${draws.length && drawDetail ? `Draws: ${esc(drawDetail)}. ` : ''}` +
    `"You score" = your wins plus half the draws, as ${colorName(side)}. Source: ${esc(STATS.meta.source)}, rated blitz, rapid and classical games that were played out (abandoned games left out), ${esc(bandName())}.</div>`;
}

$('#rg-body').addEventListener('click', (e) => {
  const b = e.target.closest('[data-band]');
  if (!b) return;
  P.data.settings.statsBand = +b.dataset.band;
  save();
  fillOpeningList();
  renderRealGames();
  renderPopular(S.family);
  if (studying()) studyShow();
});

function moveText(sans) {   // ['e4','e5','Nf3'] -> "1.e4 e5 2.Nf3"
  return sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}.${s}`)).join(' ');
}

// Study: the position on the board in real games, and each branch's score.
function studyStatsHtml(o) {
  const t = posStats(S.game.fen());
  if (!t || sum3(t) < MIN_GAMES) return '';
  return `<div class="pos-stats"><div class="rg-head"><span class="eyebrow">This position in real games</span>` +
    `<span class="muted">${sum3(t).toLocaleString()} games · you score ${scoreFor(mySide(o), t)}%</span></div>${wdbBar(t)}</div>`;
}

function branchScore(o, x, n) {   // " · 52% of games, you score 49%" for the position after x's move n
  const here = posStats(S.game.fen());
  const g = new Chess(S.game.fen());
  try { g.move(x.moves[n]); } catch { return ''; }
  const t = posStats(g.fen());
  if (!t || !here || sum3(t) < MIN_GAMES) return '';
  return ` <span class="score" title="${pct(sum3(t), sum3(here))}% of games here go on with this move; you score ${scoreFor(mySide(o), t)}% after it">${pct(sum3(t), sum3(here))}% · you ${scoreFor(mySide(o), t)}%</span>`;
}

// coaches.json lists the coach styles. A style with "lessons": "<slug>" is a grandmaster's
// teaching, distilled into lessons/<slug>.json; their per-opening advice also shows under
// "From the masters". Adding a GM is a data change: a lessons file plus a style entry.
let COACHES = null;
const LIBS = {};   // slug -> lesson library
fetch('coaches.json').then((r) => r.json()).then(async (c) => {
  COACHES = c;
  await Promise.all(Object.values(c.styles).filter((s) => s.lessons).map((s) => fetch(`lessons/${s.lessons}.json`)
    .then((r) => r.json()).then((j) => { LIBS[s.lessons] = j; }).catch(() => {})));
  $('#coach-styles').innerHTML = Object.entries(c.styles)
    .map(([k, s]) => `<button class="seg-btn" data-style="${esc(k)}">${esc(s.label)}</button>`).join('');
  applyCoachStyle();
  if (S.tab === 'openings') renderFamily();
}).catch(() => {});

function gameOpening(g = S.game) {
  if (!ECO) return null;
  const hist = g.history({ verbose: true });
  let found = null, lastBook = -1;
  hist.forEach((m, i) => {
    const e = ECO[m.after.split(' ').slice(0, 4).join(' ')];
    if (e) { found = e; lastBook = i; }
  });
  const book = new Set(hist.slice(0, lastBook + 1).map((_, i) => i));   // everything up to the last named position is theory
  return found ? { eco: found[0], name: found[1], lastBook, book, total: hist.length } : null;
}

function renderBoardHead(info) {
  const el = $('#opening-name');
  // Play: the opponent sits above the board and you below it, as in a game client
  $('#you-tag').innerHTML = S.tab === 'play'
    ? `<img src="pieces/${S.playColor}K.svg" alt=""><span>You · ${colorName(S.playColor)}</span>` : '';
  if (S.tab === 'puzzles') {   // a prompt card: whose move, then #pz-status says what to find
    const z = S.pz, side = z.p || z.mistake || z.judge ? z.color : null;
    const sub = z.p ? `Rated ${Number(z.p.rating) || '?'}`
      : z.mistake ? `Your mistake from ${esc(z.mistake.date)}` : z.judge ? 'Who is better?' : '';
    el.innerHTML = side
      ? `<span class="pz-side ${side}" aria-hidden="true"><img src="pieces/${side}K.svg" alt=""></span><b class="pz-title">${colorName(side)} to move</b><span class="pz-rated">${sub}</span>`
      : '<span class="pz-side" aria-hidden="true"></span><b class="pz-title">Puzzles</b>';
    return;
  }
  const opp = S.tab !== 'play' ? ''
    : S.playStage !== 'game' ? `<span class="opp-tag muted">Choose ${narrow.matches ? 'below' : 'on the right'}, then Start</span>`
    : S.bot ? `<span class="opp-tag"><img class="bot-av" src="bots/${S.bot.id}.png" alt=""><b>${esc(oppLabel())}</b></span>`
    : `<span class="opp-tag"><img src="pieces/${S.playColor === 'w' ? 'b' : 'w'}N.svg" alt=""><b>${esc(oppLabel())}</b></span>`;
  const sans = S.game.history();
  if (!info) {
    el.innerHTML = opp + (!sans.length ? '<span class="muted">Starting position</span>'
      : ECO ? '<span class="muted">Opening not in the database</span>' : '');
    return;
  }
  const out = info.lastBook < info.total - 1 ? ` · out of book after ${moveLabel(info.lastBook, sans[info.lastBook])}` : '';
  el.innerHTML = `${opp}<b>${info.eco}</b>${esc(info.name)}<span class="muted small">${out}</span>`;
}

// ------------------------------------------------------------------- board ---

function viewGame() {        // the position on screen: live, or an earlier ply while browsing
  if (S.review?.preview) return S.review.preview.game;   // Game review: Stockfish's move, tried on a copy
  if (S.viewPly === null) return S.game;
  const g = cloneGame(S.game);
  for (let n = g.history().length; n > S.viewPly; n--) g.undo();
  return g;
}

function squareAt(x, y) {
  const r = boardEl.getBoundingClientRect();
  const col = Math.floor(((x - r.left) / r.width) * 8);
  const row = Math.floor(((y - r.top) / r.height) * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = S.orient === 'w' ? col : 7 - col;
  const rank = S.orient === 'w' ? 8 - row : row + 1;
  return FILES[file] + rank;
}

function squareCenter(sq) {
  const file = FILES.indexOf(sq[0]), rank = +sq[1];
  const col = S.orient === 'w' ? file : 7 - file;
  const row = S.orient === 'w' ? 8 - rank : rank - 1;
  return [col + 0.5, row + 0.5];
}

function render() {
  syncBook();
  $('#evalbar').classList.toggle('flipped', S.orient === 'b');   // your colour sits at the bottom, like the board
  const g = viewGame();
  const live = S.viewPly === null;
  const hist = g.history({ verbose: true });
  const last = hist[hist.length - 1];
  let checkSq = null;
  if (g.inCheck()) {
    for (const row of g.board()) for (const p of row) if (p && p.type === 'k' && p.color === g.turn()) checkSq = p.square;
  }
  const targets = live && S.selected ? g.moves({ square: S.selected, verbose: true }).map((m) => m.to) : [];

  const frag = document.createDocumentFragment();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const file = S.orient === 'w' ? col : 7 - col;
      const rank = S.orient === 'w' ? 8 - row : row + 1;
      const sq = FILES[file] + rank;
      const div = document.createElement('div');
      div.className = 'sq ' + ((file + rank) % 2 ? 'dark' : 'light');
      div.dataset.sq = sq;
      if (last && (sq === last.from || sq === last.to)) div.classList.add('last');
      if (live && sq === S.selected) div.classList.add('sel');
      if (sq === checkSq) div.classList.add('check');
      if (live && sq === S.hint) div.classList.add('hint');
      if (live && S.flash && S.flash.sq === sq) div.classList.add(`flash-${S.flash.kind}`);
      const piece = g.get(sq);
      if (targets.includes(sq)) div.classList.add('target', ...(piece ? ['occupied'] : []));
      if (row === 7) div.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[file]}</span>`);
      if (col === 0) div.insertAdjacentHTML('beforeend', `<span class="coord rank">${rank}</span>`);
      if (piece) {
        const img = document.createElement('img');
        img.className = 'piece';
        img.src = `pieces/${piece.color}${piece.type.toUpperCase()}.svg`;
        img.alt = piece.color + piece.type;
        img.draggable = false;
        div.appendChild(img);
      }
      frag.appendChild(div);
    }
  }
  boardEl.replaceChildren(frag);
  myArrows.sync(g.fen());
  S.flash = null;
  if (S.anim && (live || S.review?.preview)) slide(S.anim);
  S.anim = null;
  drawArrows(live);
  const info = gameOpening();
  renderBoardHead(info);
  renderMoves(info ? info.book : new Set());
  $('#live-pill').classList.toggle('hidden', live || !!S.review);
  if (S.review && S.tab === 'analyze') Review.decorateBoard();
  else if (S.tab === 'analyze') freeBadge();
  syncPeek();
  syncMistakeNav();
}

function slide({ from, to }) {
  const img = boardEl.querySelector(`.sq[data-sq="${to}"] .piece`);
  if (!img || !img.animate) return;
  const size = boardEl.clientWidth / 8;
  const [x1, y1] = squareCenter(from), [x2, y2] = squareCenter(to);
  img.style.zIndex = 3;
  img.animate([{ transform: `translate(${(x1 - x2) * size}px, ${(y1 - y2) * size}px)` }, { transform: 'none' }],
    { duration: 190, easing: 'cubic-bezier(.22, 1, .36, 1)' });
}

function syncLegend() {
  const box = $('#arrow-legend'), mode = !S.review ? 'free' : S.review.preview ? 'line' : 'review';
  if (box.dataset.mode !== mode) { box.dataset.mode = mode; box.innerHTML = legendHtml(mode); }   // only on a change, or an open Symbols list would shut
}

function drawArrows(live = S.viewPly === null) {
  const svg = $('#arrows');
  svg.querySelectorAll('line').forEach((l) => l.remove());
  syncLegend();
  if (!live && S.tab !== 'analyze') return;
  for (const a of S.arrows) {
    const [x1, y1] = squareCenter(a.from);
    const [x2, y2] = squareCenter(a.to);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const k = (len - 0.35) / len;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1);
    line.setAttribute('x2', x1 + (x2 - x1) * k); line.setAttribute('y2', y1 + (y2 - y1) * k);
    line.setAttribute('stroke', `var(--arrow-${a.kind})`);
    line.setAttribute('stroke-width', '0.17');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('marker-end', `url(#head-${a.kind})`);
    svg.appendChild(line);
  }
}

const TAG_MARK = MARK;
function renderMoves(book) {
  const verbose = S.game.history({ verbose: true });
  const sans = verbose.map((m) => m.san);
  const cur = (S.viewPly ?? sans.length) - 1;
  const box = $('#movelist');
  const named = new Map(nameTrail(verbose.map((m) => m.after)).map((t) => [t.ply, t]));
  let html = '';
  // A game from a position (a mistake's lead-in, a loaded FEN) keeps its real move numbers
  const start = verbose[0]?.before.split(' ') || [], off = start[1] === 'b' ? 1 : 0, num0 = parseInt(start[5], 10) || 1;
  for (let i = -off; i < sans.length; i += 2) {
    html += `<span class="num">${num0 + (i + off) / 2}.</span>`;
    for (const p of [i, i + 1]) {
      if (p < 0) { html += '<span class="muted">…</span>'; continue; }
      if (p >= sans.length) { html += '<span></span>'; continue; }
      const t = S.tags[p];
      const cls = ['mv', p === cur ? 'cur' : '', book.has(p) && !t ? 'book' : ''].filter(Boolean).join(' ');
      html += `<button class="${cls}" data-ply="${p + 1}"${book.has(p) && !t ? ' title="Book move (known opening theory)"' : ''}>${esc(sans[p])}` +
        (t ? `<span class="tag ${t}">${TAG_MARK[t]}</span>` : '') + '</button>';
    }
    for (const p of [i, i + 1]) {   // the variation this move pair entered, named under it
      const n = named.get(p);
      if (n) html += `<span class="vname" title="${esc(n.eco + ' · ' + n.name)}"><span class="tr-mv">${esc(sanLabel(p, sans[p]))}</span>` +
        (n.head ? `<span class="muted">${esc(n.head)}</span>` : '') + `<b>${esc(n.tail)}</b></span>`;
    }
  }
  box.innerHTML = html;
  const curEl = box.querySelector('.mv.cur');   // scroll only the list, never the page
  if (curEl) {
    const top = curEl.offsetTop - box.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + curEl.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + curEl.offsetHeight - box.clientHeight;
  }
}

$('#movelist').addEventListener('click', (e) => {
  const b = e.target.closest('.mv');
  if (b) { if (S.review) S.review.preview = null; navTo(+b.dataset.ply); }
});

function navTo(ply) {   // Study steps through its line; everywhere else this browses back through the game
  if (S.review?.preview && S.tab === 'analyze') return Review.lineNav(ply);
  if (studying() && S.whatIf) {   // forward plays the refutation, back returns to the line
    if (ply > S.game.history().length) whatIfStep();
    else studyGo(Math.min(ply, S.whatIf.base));
  } else if (studying()) studyGo(ply);
  else setView(ply);
}

function setView(ply) {
  const n = S.game.history().length;
  ply = Math.max(0, Math.min(n, ply));
  S.viewPly = ply >= n ? null : ply;
  S.selected = null;
  if (S.tab === 'analyze') S.arrows = [];
  if (S.review) S.review.preview = null;
  render();
  if (S.tab === 'analyze') runAnalysis();
}

function updateEval(line) {
  S.evalLine = line;
  const w = line ? winPct(line) : 50;
  $('#evalfill').style.height = `${w}%`;   // always White's share; render() anchors it to White's end of the board
  $('#evaltext').textContent = line ? evalText(line) : '–';
}

// Every programmatic move goes through here: slide animation, sound, back to live view.
function applyMove(move, { animate = true } = {}) {
  const mv = typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) ? uciMove(S.game, move) : S.game.move(move);
  if (S.tab === 'analyze') delete S.tags[S.game.history().length - 1];   // a new move: the old one's symbol is not its own
  S.viewPly = null;
  if (animate) S.anim = { from: mv.from, to: mv.to };
  moveSound(mv, S.game.inCheck());
  return mv;
}

// ------------------------------------------------------------------- input ---

function userColorCanMove(color) {
  if (S.tab === 'analyze') return true;
  if (S.tab === 'progress' || S.tab === 'games') return false;
  if (studying()) return color === S.game.turn();   // Study: try any move to see what it does
  const mine = S.tab === 'openings' ? mySide() : S.tab === 'puzzles' ? S.pz.color : S.playColor;
  return color === mine;
}

function inputLocked() {
  if (S.viewPly !== null || studying() || S.tab === 'games' || (S.review && S.tab === 'analyze')) return true;
  if (S.tab === 'puzzles' && (S.pz.done || (!S.pz.p && !S.pz.mistake))) return true;
  if (S.tab === 'play' && (S.recorded || S.playStage !== 'game')) return true;
  return S.busy || S.paused || S.game.isGameOver();
}

boardEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !e.isPrimary) return;   // right presses draw arrows (board-input.js)
  if (studying()) {   // Study: drag a piece to try a move (what-if); tap an empty square's half for Next / Back
    const sq = squareAt(e.clientX, e.clientY), piece = sq && S.game.get(sq);
    if (S.selected && sq && tryMove(S.selected, sq, true)) return;
    if (piece && piece.color === S.game.turn() && !S.game.isGameOver()) {
      S.selected = sq;
      render();
      startDrag(e, sq);
      return;
    }
    if (S.selected) { S.selected = null; render(); return; }
    const r = boardEl.getBoundingClientRect();
    const fwd = e.clientX > r.left + r.width / 2;
    return navTo(S.game.history().length + (fwd ? 1 : -1));
  }
  const sq = squareAt(e.clientX, e.clientY);
  if (!sq) return;
  if (S.review && S.tab === 'analyze') return;   // reading a review: the buttons and arrow keys drive it
  if (S.viewPly !== null) { setView(S.game.history().length); return; }   // clicking the board returns to live
  if (inputLocked()) return;
  const piece = S.game.get(sq);
  if (piece && piece.color === S.game.turn() && userColorCanMove(piece.color)) {
    S.selected = sq;
    render();
    startDrag(e, sq);
    return;
  }
  if (S.selected && tryMove(S.selected, sq, true)) return;
  S.selected = null;
  render();
});

function startDrag(e, from) {
  const img = boardEl.querySelector(`.sq[data-sq="${from}"] .piece`);
  if (!img) return;
  const r = img.getBoundingClientRect();
  const ox = r.left + r.width / 2, oy = r.top + r.height / 2;
  let moved = false;
  const onMove = (ev) => {
    moved = true;
    img.classList.add('dragging');
    img.style.transform = `translate(${ev.clientX - ox}px, ${ev.clientY - oy}px) scale(1.08)`;
  };
  const onUp = (ev) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    img.style.transform = '';
    img.classList.remove('dragging');
    const to = squareAt(ev.clientX, ev.clientY);
    if (moved && to && to !== from && !tryMove(from, to, false)) { S.selected = null; render(); }
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

function promotionFor(from, to) {   // auto-queen, except when the puzzle's answer under-promotes
  const z = S.pz;
  const want = S.tab === 'puzzles' && !z.done && (z.p ? z.p.solution[z.step] : z.mistake?.best);
  return want && want.length === 5 && want.startsWith(from + to) ? want[4] : 'q';
}

function tryMove(from, to, animate) {
  const legal = S.game.moves({ square: from, verbose: true }).find((m) => m.to === to);
  if (!legal) return false;
  const fenBefore = S.game.fen();
  pruneTags();
  if (S.tab === 'analyze') S.lastVerdict = null;
  const mv = applyMove({ from, to, promotion: legal.promotion ? promotionFor(from, to) : undefined }, { animate });
  S.selected = null;
  S.arrows = [];
  S.hint = null;
  render();
  if (S.tab === 'openings') onOpeningMove(mv, fenBefore);
  else if (S.tab === 'play') onPlayMove(mv, fenBefore);
  else if (S.tab === 'puzzles') onPuzzleMove(mv, fenBefore);
  else runAnalysis();
  refreshChips();
  return true;
}

// --------------------------------------------------------------- UI helpers ---

function banner(kind, html, actions = []) {
  const el = $('#banner');
  el.className = `banner ${kind}`;
  el.innerHTML = html;
  if (actions.length) {
    const box = document.createElement('div');
    box.className = 'actions';
    for (const [label, fn, primary] of actions) {
      const b = document.createElement('button');
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.onclick = fn;
      box.appendChild(b);
    }
    el.appendChild(box);
  }
}
function hideBanner() { $('#banner').className = 'banner hidden'; }

function toast(html, big = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (big ? ' big' : '');
  t.innerHTML = html;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, big ? 3200 : 1900);
}

const VERDICT_NAME = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };
function verdictCost(v) {   // what an inaccuracy, mistake or blunder gives away, and what was better
  return `costs about ${Math.round(v.loss)}% winning chances (eval ${v.evalBefore} → ${v.evalAfter}, White's view).` +
    (v.replySan ? ` It allows <b>${v.replySan}</b>.` : '') +
    (v.bestSan ? ` Better was <b>${v.bestSan}</b>.` : '');
}
function verdictText(v) {
  if (v.cls === 'best') return `<b>${v.label}</b>: Stockfish's top choice.`;
  if (v.cls === 'good') return `<b>${v.label}</b>: good move${v.loss >= 5 && v.bestSan ? ` (Stockfish slightly preferred <b>${v.bestSan}</b>)` : ''}.`;
  return `<b>${VERDICT_NAME[v.cls]}: ${v.label}${TAG_MARK[v.cls]}</b> ${verdictCost(v)}`;
}
// Play: the card the coach shows when it pauses the game (a bottom sheet on phones)
function stopCard(v) {
  return '<div class="stop-head"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>' +
    `<b>${VERDICT_NAME[v.cls]} · ${v.label}${TAG_MARK[v.cls]}</b><span>Coach paused the game</span></div>` +
    `<p class="stop-body">This move ${verdictCost(v)}</p>`;
}

// Compare the position before and after the student's move from their side.
async function judge(fenBefore, fenAfter, mv, multipv = 1) {   // Study passes 5 to share its explorer analysis
  const [before, after] = await Promise.all([analyse(fenBefore, 700, multipv), analyse(fenAfter, 700, multipv)]);
  const loss = Math.max(0, winPctFor(mv.color, before, fenBefore) - winPctFor(mv.color, after, fenAfter));
  const uci = mv.from + mv.to + (mv.promotion || '');
  const isBest = before.bestmove === uci;
  const cls = isBest ? 'best' : loss >= 30 ? 'blunder' : loss >= 20 ? 'mistake' : loss >= 10 ? 'inaccuracy' : 'good';
  const num = parseInt(fenBefore.split(' ')[5], 10);
  return {
    cls, loss: isBest ? 0 : loss, san: mv.san,
    label: mv.color === 'w' ? `${num}. ${mv.san}` : `${num}... ${mv.san}`,
    bestUci: isBest ? null : before.bestmove,
    bestSan: isBest ? null : uciToSan(fenBefore, before.bestmove),
    replySan: after.bestmove ? uciToSan(fenAfter, after.bestmove) : null,
    evalBefore: evalText(before.lines[0]),
    evalAfter: evalText(after.lines[0]),
    afterLine: after.lines[0],
    from: mv.from, to: mv.to,
  };
}

// --------------------------------------------------------------------- HUD ---

function updateHud() {
  const d = P.data;
  const s = streakNow();
  $('#streak-num').textContent = s;
  $('#hud-streak').classList.toggle('lit', s > 0 && d.streak.last === today());
  const x = todayXp();
  $('#goal-num').textContent = x;
  $('#goal-max').textContent = d.goal;
  $('#goal-ring').style.strokeDashoffset = 94.25 * (1 - Math.min(1, x / d.goal));
  $('#hud-goal').classList.toggle('done', x >= d.goal);
  const lvl = levelOf(d.xp), lo = levelStart(lvl), hi = levelStart(lvl + 1);
  $('#lvl-num').textContent = lvl;
  $('#lvl-xp').innerHTML = `${d.xp - lo}<span class="xp-of"> / </span><span class="xp-slash">/</span>${hi - lo}<span class="xp-unit"> XP</span>`;
  $('#xp-fill').style.width = `${((d.xp - lo) / (hi - lo)) * 100}%`;
  const due = dueOpenings(OPENINGS).length;
  for (const b of [$('#due-badge'), $('#due-badge-m')]) {   // header tab, and the phone's bottom bar
    b.textContent = due;
    b.classList.toggle('hidden', !due);
  }
  const mDue = dueMistakes().length;
  $('#mistake-count').textContent = mDue ? `(${mDue})` : '';
  $('#coll-count').textContent = coll().length ? `(${coll().length})` : '';
}

onEvent((ev) => {
  if (ev.type === 'xp') { sfx('xp'); toast(`<b>+${ev.amount} XP</b>${esc(ev.reason)}`); }
  if (ev.type === 'goal') { sfx('goal'); toast(`<b>Daily goal hit</b>Streak: ${ev.streak} day${ev.streak > 1 ? 's' : ''}. Come back tomorrow to keep it going.`, true); }
  if (ev.type === 'level') { sfx('level'); toast(`<b>Level ${ev.level}</b>Keep stacking reps.`, true); }
  if (ev.type === 'sync' && S.tab === 'games') paintGames();   // another window saved a game
  updateHud();
});

// ---------------------------------------------------------------- openings ---

// The repertoire is a list of main openings (FAMILIES); each is a main line plus
// branches (variations, transpositions). Every line is reviewed on its own schedule.
// Spell every line's moves the way chess.js does (e.g. Nb5, not Ndb5, when the other knight is
// pinned), so they match the engine, the explorer and what the student plays on the board.
for (const o of OPENINGS) {
  const g = new Chess();
  try { o.moves = o.moves.map((m) => g.move(m).san); } catch (e) { console.warn(`line ${o.id}: ${e.message}`); }
}
const LINE = new Map(OPENINGS.map((o) => [o.id, o]));
const FAMILY = new Map(FAMILIES.map((f) => [f.id, f]));
const familyOf = (o) => FAMILY.get(o.family);
const familyLines = (f) => f.lines.map((id) => LINE.get(id));
const mainOf = (f) => LINE.get(f.lines[0]);

const LEVELS = ['', 'Beginner', 'Intermediate', 'Sharp'];

// Each opening's branches are split into three sections so they can be learned apart.
const TOPICS = [
  { id: 'line', label: 'Main lines', one: 'line', many: 'lines', next: 'Next line',
    hint: 'The main line, its variations and other move orders: what you actually play.' },
  { id: 'trap', label: 'Traps', one: 'trap', many: 'traps', next: 'Next trap',
    hint: 'Tactics that win on the spot. Learn to set them, and to see them coming.' },
  { id: 'mistake', label: 'Mistakes', one: 'mistake', many: 'mistakes', next: 'Next mistake',
    hint: 'Common errors, yours or your opponent\'s, and how to avoid or punish them.' },
];
const TOPIC = new Map(TOPICS.map((t) => [t.id, t]));
// The Middlegame section is not a list of lines: it shows what to do once the opening is over
// (middlegames.js) and lets you play that out against Stockfish from where your lines end.
const MG = { id: 'middlegame', label: 'Middlegame',
  hint: 'What to do once the opening is over. Read the plan, then play it out against Stockfish from where your lines end.' };
const planOf = (f) => (f && (MIDDLEGAMES[f.id] || MIDDLEGAMES[f.topic])) || null;
// Plans are written from the repertoire side; facing the opening (or playing the other colour) swaps them.
const planSides = (f, plan, color) => (color === f.side ? [plan.you, plan.them] : [plan.them, plan.you]);
// A line's own sentence applies inside its opening, including the families split off from it,
// but not to a Lichess family borrowing the plan.
const linePlan = (f, o) => (f.source ? '' : MIDDLEGAMES[f.id]?.lines?.[o.id] || MIDDLEGAMES[f.topic]?.lines?.[o.id]) || '';
const mgLines = (f) => familyLines(f).filter((o) => inSection(o, 'line') && o.kind !== 'transposition');
// A line's sections: `topic` is one id or a list (a main-theory line that also carries a trap
// sits in Lines and Traps). Unknown ids fall back to Lines.
const topicsOf = (o) => { const ts = [].concat(o.topic || 'line').filter((t) => TOPIC.has(t)); return ts.length ? ts : ['line']; };
const inSection = (o, id) => topicsOf(o).includes(id);
const countWord = (n, t) => `${n} ${n === 1 ? t.one : t.many}`;
const topicSummary = (lines) => TOPICS.map((t) => [lines.filter((o) => inSection(o, t.id)).length, t])
  .filter(([n, t]) => n || t.id === 'line').map(([n, t]) => countWord(n, t)).join(' · ');

function pips(box) {
  return `<span class="pips${box >= MASTERED_BOX ? ' mastered' : ''}" title="Memory strength ${box}/5${box >= MASTERED_BOX ? ' (mastered)' : ''}">` +
    [1, 2, 3, 4, 5].map((i) => `<i class="${i <= box ? 'on' : ''}"></i>`).join('') + '</span>';
}

const isDue = (o) => { const st = openingStat(o.id); return !!st && st.due <= today(); };

function familyBar(f) {   // how well the whole opening is known: average memory box over its lines
  const lines = familyLines(f);
  const boxes = lines.map((o) => openingStat(o.id)?.box || 0);
  const mastered = boxes.filter((b) => b >= MASTERED_BOX).length;
  const pct = (boxes.reduce((a, b) => a + b, 0) / (5 * lines.length)) * 100;
  return `<span class="fbar${mastered === lines.length ? ' mastered' : ''}" title="${mastered} of ${lines.length} lines mastered"><i style="width:${pct}%"></i></span>`;
}

// ---------------------------------------------------------- my repertoire ---
// The openings you actually play, a list of family ids in settings.myRep. Starts as the London
// family; the star on an opening's header adds or removes it. "My repertoire" in the library
// shows only these, with a coverage check: which common replies none of your lines answer.

const SEED_REP = ['london', 'london-nf6', 'london-side', 'jobava'];
const myRep = () => P.data.settings.myRep || (P.data.settings.myRep = SEED_REP.filter((id) => FAMILY.has(id)));
const isMine = (f) => myRep().includes(f.id);
const STAR = '<svg viewBox="0 0 24 24" class="star" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';

function toggleMine(f) {
  P.data.settings.myRep = isMine(f) ? myRep().filter((id) => id !== f.id) : [...myRep(), f.id];
  save();
  renderMineToggle();
  fillOpeningList();
  toast(isMine(f) ? `<b>Added to your repertoire</b>${esc(f.name)}` : `<b>Removed from your repertoire</b>${esc(f.name)}`);
}

function renderMineToggle() {
  const f = S.family, b = $('#mine-toggle');
  if (!f) return;
  const on = isMine(f);
  b.classList.toggle('on', on);
  b.innerHTML = `${STAR}<span>${on ? 'In my repertoire' : 'Add to my repertoire'}</span>`;
  b.title = on ? 'Remove this opening from your repertoire' : 'Mark this as an opening you play';
}
$('#mine-toggle').addEventListener('click', () => S.family && toggleMine(S.family));

const COVER_MIN = 0.03;   // replies played in fewer games than this don't count as gaps
// Coverage goes by position, so a line reaching the same position by another move order counts.
// Your first moves (and the replies you choose as Black) come from your real lines only, not from
// transpositions: a Catalan reached via 1.Nf3 does not make 1.Nf3 one of your openings.
function coverage() {     // [{ side, label, ok, note, gaps: [{ moves, share, lib }] }]
  const lines = FAMILIES.filter(isMine).flatMap(familyLines);
  const own = (side) => lines.filter((o) => familyOf(o).side === side);
  const real = (side) => own(side).filter((o) => o.kind !== 'transposition');
  const reach = (set) => {   // every position the lines pass through
    const seen = new Set();
    for (const o of set) { const g = new Chess(); seen.add(posKey(g.fen())); for (const m of o.moves) { g.move(m); seen.add(posKey(g.fen())); } }
    return seen;
  };
  const W = reach(own('w')), B = reach(own('b'));
  const at = (moves) => { const g = new Chess(); for (const m of moves) g.move(m); return g; };
  const replies = (moves) => explorerMoves(at(moves).fen()).filter((r) => r.share >= COVER_MIN);
  // Does any line in the whole library start with these moves? Then a gap chip can search for it.
  const inLib = (side, moves) => FAMILIES.some((f) => f.side === side && familyLines(f).some((o) => moves.every((m, i) => o.moves[i] === m)));
  const gapsAt = (side, seen, moves) => replies(moves).filter((r) => { const g = at(moves); g.move(r.san); return !seen.has(posKey(g.fen())); })
    .map((r) => ({ moves: [...moves, r.san], share: r.share, lib: inLib(side, [...moves, r.san]) }));
  const rows = [];
  const firsts = [...new Set(real('w').map((o) => o.moves[0]))];
  if (!firsts.length) rows.push({ side: 'w', label: 'As White', ok: false, note: 'No White opening yet.', gaps: [] });
  for (const m of firsts) {
    const gaps = gapsAt('w', W, [m]);
    rows.push({ side: 'w', label: `As White · 1.${m}`, ok: !gaps.length, note: gaps.length ? 'No line against:' : 'Every common reply has a line.', gaps });
  }
  const start = replies([]);
  for (const m of ['e4', 'd4']) {
    const mine = real('b').filter((o) => o.moves[0] === m);
    const label = `As Black · against 1.${m}`;
    if (!mine.length) { rows.push({ side: 'b', label, ok: false, note: 'Nothing yet.', gaps: [{ moves: [m], share: start.find((r) => r.san === m)?.share || 0, lib: inLib('b', [m]) }] }); continue; }
    const gaps = [...new Set(mine.map((o) => o.moves[1]))].flatMap((r) => gapsAt('b', B, [m, r]));
    rows.push({ side: 'b', label, ok: !gaps.length, note: gaps.length ? 'No line against:' : 'Every common second move has a line.', gaps });
  }
  const others = start.filter((r) => r.san !== 'e4' && r.san !== 'd4' && !B.has(posKey(at([r.san]).fen())));
  rows.push({ side: 'b', label: 'As Black · other first moves', ok: !others.length, note: others.length ? 'No line against:' : 'Covered.', gaps: others.map((r) => ({ moves: [r.san], share: r.share, lib: inLib('b', [r.san]) })) });
  return rows;
}

function renderCoverage(show) {
  const box = $('#coverage');
  box.classList.toggle('hidden', !show);
  if (!show) return;
  if (!EXPLORER) {
    box.innerHTML = '<div class="muted small">Checking your coverage...</div>';
    if (!S.coverWait) S.coverWait = explorerReady.then(() => {
      if (box.classList.contains('hidden')) return;
      if (EXPLORER) renderCoverage(true);
      else box.innerHTML = '<div class="muted small">Coverage needs the opening explorer, which did not load. Check your connection and reload.</div>';
    });
    return;
  }
  const rows = coverage();
  const holes = rows.reduce((n, r) => n + (r.ok ? 0 : Math.max(1, r.gaps.length)), 0);
  const chip = (r, g) => {
    const pct = `${Math.max(1, Math.round(g.share * 100))}%`;
    return g.lib
      ? `<button class="cov-gap" data-side="${r.side}" data-moves="${esc(g.moves.join(' '))}" title="Played in ${Math.round(g.share * 100)}% of games here. Show the openings that answer it"><span class="mono">${esc(moveText(g.moves))}</span><span class="cov-share">${pct}</span></button>`
      : `<span class="cov-gap none" title="Played in ${Math.round(g.share * 100)}% of games here. No opening in the library answers it yet"><span class="mono">${esc(moveText(g.moves))}</span><span class="cov-share">${pct} · not in the library</span></span>`;
  };
  const tappable = rows.some((r) => r.gaps.some((g) => g.lib));
  box.innerHTML = `<div class="cov-head"><b>Coverage</b><span class="muted small">${holes ? `${holes} gap${holes > 1 ? 's' : ''} in your repertoire.${tappable ? ' Tap one to see the openings that answer it.' : ''}` : 'Every common reply has a line.'}</span></div>` +
    rows.map((r) => `<div class="cov-row${r.ok ? ' ok' : ''}"><span class="cov-mark" aria-hidden="true">${r.ok ? '&#10003;' : '!'}</span>` +
      `<span class="cov-text"><span class="cov-label">${esc(r.label)}</span> <span class="cov-note muted small">${esc(r.note)}</span></span>` +
      (r.gaps.length ? `<span class="cov-gaps">${r.gaps.map((g) => chip(r, g)).join('')}</span>` : '') +
      '</div>').join('');
}
$('#coverage').addEventListener('click', (e) => {   // a gap: search the whole library for openings that answer it
  const b = e.target.closest('button.cov-gap');   // a dashed "not in the library" chip is not a button
  if (!b) return;
  Object.assign(repFilter(), { mine: 'all', side: b.dataset.side, first: 'all', status: 'all' });
  S.repQuery = b.dataset.moves;
  $('#rep-search').value = S.repQuery;
  save();
  $('#opening-list').scrollTop = 0;
  fillOpeningList();
});

// "Build my repertoire" (builder.js): pick a player type and one opening per slot, from HighChess's video.
initBuilder({ FAMILY, FAMILIES, P, mainOf, famPrefix, myRep, save, fillOpeningList, toast, esc,
  selectFamily: (f) => selectFamily(f), switchTab: (t) => switchTab(t) });

// ------------------------------------------------------- repertoire picker ---
// Filter by your colour, the first move and progress; search by name, ECO code or moves;
// group by first move, difficulty or progress. Filters persist in settings.repFilter.

const FIRST_LABEL = { e4: '1.e4', d4: '1.d4', other: '1.c4 & others' };
const firstMove = (f) => { const m = mainOf(f).moves[0]; return m === 'e4' || m === 'd4' ? m : 'other'; };

function famPrefix(f) {   // the moves every line of the opening shares: what defines it
  const ls = familyLines(f).filter((o) => o.kind !== 'transposition');
  if (!ls.length) return mainOf(f).moves.slice(0, 1);
  let p = 0;
  while (ls.every((o) => o.moves[p] && o.moves[p] === ls[0].moves[p])) p++;
  return ls[0].moves.slice(0, Math.max(p, 1));
}

function famStatus(f) {   // due | started | new | mastered
  const ls = familyLines(f);
  if (ls.some(isDue)) return 'due';
  if (ls.every((o) => (openingStat(o.id)?.box || 0) >= MASTERED_BOX)) return 'mastered';
  return ls.some((o) => openingStat(o.id)) ? 'started' : 'new';
}

const STATUS = [
  ['all', 'All', () => true],
  ['due', 'Due', (s) => s === 'due'],
  ['started', 'In progress', (s) => s === 'due' || s === 'started'],
  ['new', 'Not started', (s) => s === 'new'],
  ['mastered', 'Mastered', (s) => s === 'mastered'],
];

const GROUPS = {   // group key -> [sort order, heading]
  first: (f) => {
    const w = f.side === 'w', m = firstMove(f);
    return [(w ? 0 : 3) + ['e4', 'd4', 'other'].indexOf(m), w ? `As White · ${FIRST_LABEL[m]}` : `As Black · against ${FIRST_LABEL[m]}`];
  },
  level: (f) => [mainOf(f).level, `${LEVELS[mainOf(f).level]} openings`],
  progress: (f) => {
    const s = famStatus(f);
    return [['due', 'started', 'new', 'mastered'].indexOf(s), { due: 'Due for review', started: 'In progress', new: 'Not started', mastered: 'Mastered' }[s]];
  },
};

function repFilter() {
  const d = { mine: 'mine', side: 'all', first: 'all', status: 'all', group: 'first' };
  return (P.data.settings.repFilter = { ...d, ...(P.data.settings.repFilter || {}) });
}

// "Caro", "B12" and "e4 c6" all work: a query made only of moves must start one of the lines.
const SAN_RE = /^([KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](x[a-h])?[1-8](=[QRBN])?|O-O(-O)?)[+#]?$/;
function searchMatch(f, q) {
  if (!q) return true;
  const toks = q.replace(/\d+\.+/g, ' ').trim().split(/\s+/).filter(Boolean)
    .map((t) => t.replace(/[+#!?]+$/, ''))
    .map((t) => (/^[nrqk][a-h1-8x]/.test(t) || /^b[a-h]?[a-h][1-8]$/.test(t) ? t[0].toUpperCase() + t.slice(1) : t));   // bxc4 stays a pawn capture
  if (toks.length && toks.every((t) => SAN_RE.test(t))) {
    return familyLines(f).some((o) => toks.every((t, i) => o.moves[i]?.replace(/[+#]$/, '') === t));
  }
  const hay = [f.name, ...familyLines(f).flatMap((o) => [o.name, o.branch, o.eco])].join(' | ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

function fillOpeningList() {
  const list = $('#opening-list');
  const scroll = list.scrollTop;
  const F = repFilter(), q = S.repQuery.trim();
  // every filter except progress decides the counts on the progress pills
  const scope = FAMILIES.filter((f) => F.mine === 'all' || isMine(f));
  const base = scope.filter((f) => (F.side === 'all' || f.side === F.side) && (F.first === 'all' || firstMove(f) === F.first) && searchMatch(f, q));
  const test = STATUS.find((s) => s[0] === F.status)?.[2] || (() => true);
  const shown = base.filter((f) => test(famStatus(f)));
  for (const [k, v] of [['#f-mine', F.mine], ['#f-side', F.side], ['#f-first', F.first]]) {
    document.querySelectorAll(`${k} [data-v]`).forEach((b) => { const on = b.dataset.v === v; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); });
  }
  $('#f-status').innerHTML = STATUS.map(([id, label, t]) => {
    const n = base.filter((f) => t(famStatus(f))).length;
    const off = !n && id !== F.status && id !== 'all';   // nothing to show: keep it visible but inert
    return `<button class="pill${id === F.status ? ' active' : ''}${id === 'due' && n ? ' due' : ''}" data-v="${id}" role="radio" aria-checked="${id === F.status}"${off ? ' disabled' : ''}>${label} <span class="count">${n}</span></button>`;
  }).join('');
  $('#f-group').value = F.group;
  const filtered = F.side !== 'all' || F.first !== 'all' || F.status !== 'all' || q;
  $('#filter-result').innerHTML = filtered
    ? `Showing ${shown.length} of ${scope.length} openings <button class="linkish" id="filter-clear">Clear filters</button>` : '';
  $('#mine-count').textContent = myRep().filter((id) => FAMILY.has(id)).length;
  document.body.dataset.mine = F.mine;   // labels the unfiltered list in CSS
  renderCoverage(F.mine === 'mine' && scope.length > 0 && !q);   // about the whole repertoire, so colour filters don't hide it

  list.innerHTML = '';
  if (!shown.length) {
    const fits = (f, side, first) => (side === 'all' || f.side === side) && (first === 'all' || firstMove(f) === first) && searchMatch(f, q);
    const nAll = F.mine === 'mine' && scope.length ? FAMILIES.filter((f) => fits(f, F.side, F.first) && test(famStatus(f))).length : 0;   // same search and filters, whole library
    const nClear = scope.length && (F.side !== 'all' || F.first !== 'all' || F.status !== 'all') ? scope.filter((f) => fits(f, 'all', 'all')).length : 0;   // same search and scope, filters off
    const hints = [];
    if (nAll) hints.push(`No match in My repertoire. ${nAll} in All openings: <button class="linkish" data-hint="all">Show them</button>`);
    if (nClear) hints.push(`${nClear} match with filters cleared: <button class="linkish" data-hint="clear">Clear filters</button>`);
    list.innerHTML = F.mine === 'mine' && !scope.length
      ? '<div class="bempty muted small">Your repertoire is empty. Switch to All openings, open one you play and tap Add to my repertoire.</div>'
      : `<div class="bempty muted small">${hints.length ? hints.join('<br>') : 'No opening matches these filters.'}</div>`;
  }
  const groups = new Map();
  for (const f of shown) {
    const [order, label] = GROUPS[F.group](f);
    if (!groups.has(label)) groups.set(label, { order, items: [] });
    groups.get(label).items.push(f);
  }
  for (const [label, g] of [...groups].sort((a, b) => a[1].order - b[1].order)) {
    const shut = !q && (P.data.settings.repShut || []).includes(label);   // a search looks inside folded groups
    list.insertAdjacentHTML('beforeend', `<button class="olist-group${shut ? ' shut' : ''}" data-group="${esc(label)}" aria-expanded="${!shut}"><span class="eyebrow">${esc(label)}</span><span class="count">${g.items.length}</span>` +
      '<svg viewBox="0 0 24 24" class="chev" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none"/></svg></button>');
    if (shut) continue;
    for (const f of g.items) {
      const lines = familyLines(f);
      const due = lines.filter(isDue).length;
      const fs = famStats(f), score = fs && sum3(fs.res) >= MIN_GAMES ? ` · you score ${scoreFor(f.side, fs.res)}%` : '';
      const row = document.createElement('button');
      row.className = 'orow' + (f === S.family ? ' active' : '');
      row.dataset.id = f.id;
      row.title = `${f.name}: you play ${colorName(f.side)}`;
      row.innerHTML = `<img class="oside" src="pieces/${f.side}K.svg" alt="${colorName(f.side)}">` +
        `<span class="omain"><span class="oname">${due ? '<span class="due">Due</span>' : ''}${isMine(f) && F.mine === 'all' ? `<span class="omine" title="In your repertoire">${STAR}</span>` : ''}${esc(f.name)}</span>` +
        `<span class="omoves">${esc(moveText(famPrefix(f)))}</span>` +
        `<span class="oeco">${topicSummary(lines)}${score}</span></span>` +
        `<span class="ometa"><span class="olvl l${mainOf(f).level}">${LEVELS[mainOf(f).level]}</span>${familyBar(f)}</span>`;
      row.onclick = () => selectFamily(f);
      list.appendChild(row);
    }
  }
  list.scrollTop = scroll;
  renderRepHead();
  renderReviewStrip();
}

$('#opening-list').addEventListener('click', (e) => {   // the empty-result hints
  const h = e.target.closest('[data-hint]');
  if (!h) return;
  if (h.dataset.hint === 'all') repFilter().mine = 'all';
  else Object.assign(repFilter(), { side: 'all', first: 'all', status: 'all' });
  save();
  $('#opening-list').scrollTop = 0;
  fillOpeningList();
});
$('#opening-list').addEventListener('click', (e) => {   // fold a group of openings away
  const b = e.target.closest('[data-group]');
  if (!b) return;
  const st = P.data.settings, label = b.dataset.group;
  st.repShut = (st.repShut || []).includes(label) ? st.repShut.filter((x) => x !== label) : [...(st.repShut || []), label];
  save();
  fillOpeningList();
  $(`#opening-list [data-group="${CSS.escape(label)}"]`)?.focus();
});

function setRepFilter(k, v) {
  const F = repFilter();
  if (F[k] === v) return;
  F[k] = v;
  save();
  $('#opening-list').scrollTop = 0;
  fillOpeningList();
}
for (const k of ['mine', 'side', 'first', 'status']) {
  $(`#f-${k}`).addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) setRepFilter(k, b.dataset.v); });
}
$('#f-group').addEventListener('change', (e) => setRepFilter('group', e.target.value));
$('#rep-search').addEventListener('input', (e) => { S.repQuery = e.target.value; $('#opening-list').scrollTop = 0; fillOpeningList(); });
$('#filter-result').addEventListener('click', (e) => {
  if (!e.target.closest('#filter-clear')) return;
  Object.assign(repFilter(), { side: 'all', first: 'all', status: 'all' });
  S.repQuery = ''; $('#rep-search').value = '';
  save();
  fillOpeningList();
});

function renderRepHead() {
  const open = !$('#repertoire').classList.contains('closed');
  const due = dueOpenings(OPENINGS).length;
  const mastered = OPENINGS.filter((o) => (openingStat(o.id)?.box || 0) >= MASTERED_BOX).length;
  $('#rep-label').textContent = open ? 'Choose an opening' : '← All openings';
  $('#mastery-count').textContent = open ? `${FAMILIES.length} openings · ${mastered} of ${OPENINGS.length} lines mastered` : due ? `${due} due` : '';
  $('#rep-back').textContent = open && S.opened ? `Back to ${S.family.name} →` : '';
  $('#lesson-review').classList.toggle('hidden', !due);
  $('#lesson-review').textContent = `Review ${due} due`;
}

function setRepOpen(open) {   // fold the repertoire away while you study one opening
  $('#repertoire').classList.toggle('closed', !open);
  $('#rep-toggle').setAttribute('aria-expanded', String(open));
  if (!open) S.opened = true;
  if (P.data.settings.repOpen !== open) { P.data.settings.repOpen = open; save(); }
  syncPage();
  renderRepHead();
  if (open) $('#opening-list .orow.active')?.scrollIntoView({ block: 'nearest' });
}
$('#rep-toggle').addEventListener('click', () => {
  const closed = $('#repertoire').classList.contains('closed');
  if (closed || S.opened) setRepOpen(closed);   // on a first visit there is no lesson to go back to yet
});
$('#lesson-review').addEventListener('click', () => startReview());
$('#lesson-all').addEventListener('click', () => switchTab('learn'));   // the Openings screen is opened from Learn: this is the way back

function selectFamily(f) {
  S.family = f;
  S.opening = familyLines(f).find(isDue) || mainOf(f);
  S.reviewQueue = [];
  setRepOpen(false);
  S.planFrom = null;
  setOTab('train');
  fillOpeningList();
  startOpening();
}

// Pick a line inside the current opening. In Study, `atPly` keeps you at the same
// point (a branch shares the moves so far; a transposition reaches the same position).
function selectLine(o, atPly = null) {
  if (!$('#repertoire').classList.contains('closed')) setRepOpen(false);
  S.planFrom = null;
  setOTab('train');
  S.opening = o;
  S.family = familyOf(o);
  S.reviewQueue = [];
  fillOpeningList();
  if (atPly === null || S.omode !== 'study') return startOpening();
  startOpening(atPly);
}

function divergence(a, b) {   // first ply where two lines part ways
  let i = 0;
  while (i < a.moves.length && i < b.moves.length && a.moves[i] === b.moves[i]) i++;
  return i;
}

const WALKS = { london: 'London', scotch: 'Scotch', qgd: "Queen's Gambit", najdorf: 'Najdorf', dragon: 'Dragon', friedliver: 'Fried Liver', kid: "King's Indian" };   // openings with a walkthrough in the Lessons tab
function renderFamily() {
  const f = S.family, main = mainOf(f);
  $('#family-title').textContent = f.name;
  $('#family-moves').innerHTML = `<img src="pieces/${f.side}K.svg" alt=""><span>Your repertoire as ${colorName(f.side)}</span><span class="mono">${esc(moveText(famPrefix(f)))}</span>`;
  $('#family-idea').textContent = f.idea;
  renderMineToggle();
  renderPopular(f);
  $('#masters').classList.toggle('hidden', !f.masters.length);
  const walk = WALKS[f.topic || f.id];
  $('#walk-family').classList.toggle('hidden', !walk);
  $('#walk-family').textContent = `Watch the ${walk} start to finish`;
  $('#masters-list').innerHTML = f.masters.map((m) => `<li>${esc(m)}</li>`).join('') +
    (f.source ? `<li class="gm-note"><span class="eyebrow">Lichess study</span> <a href="${lichessUrl(f.source.url)}" target="_blank" rel="noopener">${esc(f.source.study)}</a>${f.source.author ? ` by ${esc(f.source.author)}` : ''}</li>` : '');
  renderRealGames();
  const all = familyLines(f);
  $('#branch-count').textContent = `${all.length} in all`;
  $('#otab-lines').textContent = all.length;
  $('[data-otab="plan"]').classList.toggle('hidden', !planOf(f));
  const plan = planOf(f);
  if (S.section === MG.id && !plan) S.section = 'line';
  const t = S.section === MG.id ? MG : TOPIC.get(S.section) || TOPIC.get('line');
  $('#sections').innerHTML = TOPICS.map((x) => {
    const n = all.filter((o) => inSection(o, x.id)).length;
    return `<button class="seg-btn${x === t ? ' active' : ''}" data-section="${x.id}" aria-pressed="${x === t}">${x.label} <span class="count">${n}</span></button>`;
  }).join('');
  $('#branches').classList.toggle('hidden', t === MG);
  $('#mg').classList.toggle('hidden', t !== MG);
  if (t === MG) return renderMiddlegame(f, plan);
  const lines = all.filter((o) => inSection(o, t.id));
  $('#section-hint').innerHTML = `<span>${esc(t.hint)}</span>` +
    (lines.length > 1 ? `<button id="drill-section" title="Drill every ${t.one} in this section from memory, one after another">Drill all ${lines.length}</button>` : '');
  const box = $('#branches');
  box.innerHTML = lines.length ? '' : `<div class="bempty muted small">No ${t.many} for this opening yet.</div>`;
  // A long list folds by the first move after the opening's defining moves; the current line's group stays open.
  const at0 = famPrefix(f).length, foldBy = (o) => (o.moves[at0] ? moveLabel(at0, o.moves[at0]) : 'Other');
  const folds = new Map();
  if (lines.length > 12) for (const o of lines) folds.set(foldBy(o), (folds.get(foldBy(o)) || 0) + 1);
  const useFolds = folds.size > 1, holders = new Map();
  for (const o of lines) {
    const d = divergence(o, main);
    const at = o === main ? 'Main' : o.kind === 'transposition' ? 'Order' : d < o.moves.length ? moveLabel(d, o.moves[d]).replace(' ', '') : 'Main';
    const st = openingStat(o.id);
    const row = document.createElement('button');
    row.className = `brow ${o.kind}${o === S.opening ? ' active' : ''}`;
    row.title = o.kind === 'transposition' ? `Another move order into ${LINE.get(o.joins)?.branch || 'this opening'}` : o.name;
    row.innerHTML = `<span class="bmove">${esc(at)}</span><span class="bname">${isDue(o) ? '<span class="due">Due</span>' : ''}${esc(o.branch)}</span>` +
      `<span class="olvl l${o.level}">${LEVELS[o.level]}</span>` + pips(st ? st.box : 0);
    row.onclick = () => { setOTab('train'); if (o !== S.opening) selectLine(o); };
    if (!useFolds) { box.appendChild(row); continue; }
    const key = foldBy(o);
    if (!holders.has(key)) {
      const d2 = document.createElement('details');
      d2.className = 'bfold';
      d2.innerHTML = `<summary><b class="mono">${esc(key)}</b><span class="muted small">${folds.get(key)} line${folds.get(key) === 1 ? '' : 's'}</span></summary>`;
      holders.set(key, d2);
      box.appendChild(d2);
    }
    if (o === S.opening) holders.get(key).open = true;
    holders.get(key).appendChild(row);
  }
}

$('#sections').addEventListener('click', (e) => {
  const b = e.target.closest('[data-section]');
  if (!b || b.dataset.section === S.section) return;
  S.section = b.dataset.section;
  if (S.section === MG.id && S.omode === 'study' && !S.whatIf) startOpening(S.opening.moves.length);   // show where the line ends
  else renderFamily();
  refreshChips();
  $(`#sections [data-section="${S.section}"]`).focus();   // the redraw replaced the focused button
});
$('#section-hint').addEventListener('click', (e) => {
  if (!e.target.closest('#drill-section')) return;
  S.reviewQueue = familyLines(S.family).filter((o) => inSection(o, S.section)).map((o) => o.id);
  nextReview();
});

const bullets = (xs) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
const mgBlock = (label, xs, cls = '') => (xs?.length ? `<div class="mg-block${cls}"><span class="eyebrow">${label}</span>${bullets(xs)}</div>` : '');

function renderMiddlegame(f, plan) {
  const me = mySide(S.opening), them = me === 'w' ? 'b' : 'w';
  const [mine, theirs] = planSides(f, plan, me);
  $('#section-hint').innerHTML = `<span>${esc(MG.hint)}</span>`;
  const rows = mgLines(f).map((o) => {
    const own = linePlan(f, o), last = o.moves.length - 1;
    return `<div class="mg-pos${o === S.opening ? ' active' : ''}">` +
      `<div class="mg-pos-text"><b>${esc(o.branch)}</b> <span class="muted small mono">ends ${esc(moveLabel(last, o.moves[last]))}</span>` +
      (own ? `<p>${esc(own)}</p>` : '') + '</div>' +
      `<div class="mg-pos-btns"><button data-mg-view="${o.id}" title="Show where this line ends on the board">View</button>` +
      `<button class="primary" data-mg-play="${o.id}" title="Play on from the end of this line against Stockfish, as ${colorName(me)}">Play it out</button></div></div>`;
  }).join('');
  const fold = (label, body, open = false) => (body ? `<details class="mg-fold"${open ? ' open' : ''}><summary>${label}</summary>${body}</details>` : '');
  const list = (xs) => (xs?.length ? bullets(xs) : '');
  $('#mg').innerHTML = `<p class="mg-structure">${esc(plan.structure)}</p>` +
    fold(`Your plan · ${colorName(me)}`, list(mine), true) + fold(`Their plan · ${colorName(them)}`, list(theirs)) +
    fold('Piece routes and pawn breaks', list(plan.pieces)) + fold('Avoid', list(plan.avoid)) +
    fold(`Practise from your lines (${mgLines(f).length})`, `<div class="mg-list">${rows || '<div class="bempty muted small">No lines to start from yet.</div>'}</div>`, true);
}

$('#mg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mg-view], [data-mg-play]');
  const o = b && LINE.get(b.dataset.mgView || b.dataset.mgPlay);
  if (!o) return;
  if (b.dataset.mgPlay) return practiseMiddlegame(o);
  S.opening = o; S.family = familyOf(o); S.reviewQueue = []; S.planFrom = null;
  fillOpeningList();
  if (S.omode !== 'study') setOpeningMode('study');
  startOpening(o.moves.length);
});

function practiseMiddlegame(o) {
  const g = new Chess();
  for (const m of o.moves) g.move(m);
  startPlayFrom(g.history(), mySide(o), o);
}

function renderReviewStrip() {
  const el = $('#review-strip');
  const due = dueOpenings(OPENINGS);
  const started = OPENINGS.filter((o) => openingStat(o.id));
  if (due.length) {
    el.className = 'review-strip';
    el.innerHTML = `<div class="rs-text"><b>${due.length} line${due.length > 1 ? 's' : ''} due for review</b>Drill ${due.length > 1 ? 'them' : 'it'} from memory before ${due.length > 1 ? 'they fade' : 'it fades'}. Bonus XP for each.</div>`;
    const b = document.createElement('button');
    b.className = 'primary';
    b.textContent = 'Review now';
    b.onclick = startReview;
    el.appendChild(b);
  } else if (started.length) {
    const next = started.map((o) => openingStat(o.id).due).sort()[0];
    el.className = 'review-strip clear';
    el.innerHTML = `<div class="rs-text"><b>All caught up</b>Next review ${next <= today() ? 'later today' : next === addDays(today(), 1) ? 'tomorrow' : `on ${next}`}. Learn a new line to grow your repertoire.</div>`;
  } else {
    el.className = 'review-strip clear';
    el.innerHTML = '<div class="rs-text"><b>Start your repertoire</b>Pick a Beginner opening, Study its main line, then play it in Learn mode. It comes back for a memory drill tomorrow.</div>';
  }
}

function startReview() {
  S.flip = false;   // reviews are your repertoire, from your side
  const due = dueOpenings(OPENINGS);   // your repertoire's lines first, then the rest
  S.reviewQueue = [...due.filter((o) => isMine(familyOf(o))), ...due.filter((o) => !isMine(familyOf(o)))].map((o) => o.id);
  setRepOpen(false);
  nextReview();
}

function nextReview() {
  const id = S.reviewQueue.shift();
  if (!id) return;
  S.opening = LINE.get(id);
  S.family = familyOf(S.opening);
  setOTab('train');
  fillOpeningList();
  setOpeningMode('drill');
}

// `atPly` (Study only): start with that many moves of the line already on the board.
function startOpening(atPly = 0) {
  S.epoch++;
  S.game = new Chess();
  const o = S.opening;
  for (let i = 0; i < Math.min(atPly, o.moves.length); i++) S.game.move(o.moves[i]);
  S.viewPly = null;
  S.orient = mySide(o);
  S.tags = {}; S.slips = 0; S.busy = false; S.paused = false; S.arrows = []; S.lastVerdict = null; S.lineDone = false;
  S.whatIf = null; S.selected = null; S.expect = null; S.checkedPly = -1; S.avoided = false;
  const st = openingStat(o.id);
  const joins = o.kind === 'transposition' && LINE.get(o.joins);
  if (S.sectionLine !== o.id) {   // a new line: show a section it belongs to (keep the current one if it does)
    if (!(S.section === MG.id && (S.omode === 'study' || S.otab === 'plan')) && !inSection(o, S.section)) S.section = topicsOf(o)[0];
    S.sectionLine = o.id;
  }
  renderFamily();
  $('#opening-title').textContent = o.name;
  $('#opening-level').textContent = `${o.eco} · ${LEVELS[o.level]} · ${Math.ceil(o.moves.length / 2)} moves` +
    (st ? ` · practised ${st.runs}×` : '') + (joins ? ` · transposes into ${joins.branch}` : '');
  $('#opening-idea').textContent = o.idea;
  renderTrail(o);
  renderSideSeg();
  $('#study').classList.toggle('hidden', S.omode !== 'study');
  $('#opening-note').innerHTML = '';
  hideBanner();
  updateEval(null);
  if (S.omode === 'study') return studyShow();
  render();
  openingStep();
}

// ------------------------------------------------------------------- study ---
// Study: no board input. Next plays the next move of the line (both sides) and shows
// why it is played; Back undoes. The arrow keys, the move list and the nav buttons
// all step the same way (navTo), so there is one pointer: the moves on the board.

const studying = () => S.tab === 'openings' && S.omode === 'study';

// The phone layout (style.css) keys off these: the board sticks while an opening is open.
function syncPage() {
  const d = document.body.dataset;
  d.tab = S.tab; d.omode = S.omode; d.otab = S.otab; d.psrc = S.pz.src;
  d.rep = $('#repertoire').classList.contains('closed') ? 'closed' : 'open';
}
const narrow = matchMedia('(max-width: 960px)');

// The lesson is four panes, one at a time, instead of one long scroll.
function setOTab(t) {
  const wasPlan = S.otab === 'plan';
  S.otab = t;
  syncPage();
  document.querySelectorAll('[data-otab]').forEach((b) => { const on = b.dataset.otab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  if (t === 'coach') setCoachOpen(true);
  if (t === 'plan' && !wasPlan) {   // the plan is about where the line ends: Study shows that position, then goes back
    S.section = MG.id;
    S.planFrom = studying() && !S.whatIf ? S.game.history().length : null;
    if (S.planFrom !== null) startOpening(S.opening.moves.length);
    else renderFamily();
  } else if (wasPlan && t !== 'plan') {
    S.section = 'line';
    if (S.planFrom !== null && studying()) startOpening(S.planFrom);
    else renderFamily();
    S.planFrom = null;
  }
  if (t === 'plan' || wasPlan) refreshChips();
}
$('#otabs').addEventListener('click', (e) => { const b = e.target.closest('[data-otab]'); if (b) setOTab(b.dataset.otab); });
$('#to-lines').addEventListener('click', () => setOTab('lines'));

// Phone: keep the explanation (Study card, or the Learn/Drill note) right under the sticky board.
// On phones the page itself is fixed and `.layout` is what scrolls.
function keepStudyInView() {
  if (!narrow.matches || S.tab !== 'openings' || S.otab !== 'train' || document.body.dataset.rep !== 'closed') return;
  const el = studying() ? $('#study') : $('#opening-note');
  if (!el.innerHTML) return;
  const top = $('#otabs').getBoundingClientRect().bottom;
  const r = el.getBoundingClientRect();
  if (r.top < top || r.top > innerHeight - 160) $('.layout').scrollBy({ top: r.top - top - 8, behavior: 'smooth' });
}
const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');

let POSITIONS = null;   // position -> [{ o, ply }] for every line, built on first use
function positionIndex() {
  if (POSITIONS) return POSITIONS;
  POSITIONS = new Map();
  for (const o of OPENINGS) {
    const g = new Chess();
    o.moves.forEach((san, i) => {
      g.move(san);
      const k = posKey(g.fen());
      if (!POSITIONS.has(k)) POSITIONS.set(k, []);
      POSITIONS.get(k).push({ o, ply: i + 1 });
    });
  }
  return POSITIONS;
}

function studyGo(n) {
  const o = S.opening, wasWhatIf = !!S.whatIf, cur = S.game.history().length;
  n = Math.max(0, Math.min(o.moves.length, n));
  if (n === cur && !wasWhatIf) return;
  S.whatIf = null;
  S.epoch++;
  if (n === cur + 1 && !wasWhatIf) applyMove(o.moves[cur]);   // leaving a what-if always rebuilds
  else {
    S.game = new Chess();
    for (let i = 0; i < n; i++) S.game.move(o.moves[i]);
  }
  hideBanner();
  studyShow();
  const ll = S.learnLesson;
  if (ll && ll.line === o.id && n === o.moves.length) {   // Learn's Lesson step: done once you've stepped to the end of the line
    S.learnLesson = null;
    Learn.mark(ll.key, 'lesson');
    banner('ok', '<b>Lesson done.</b> The next step is the plan.', [['Back to the map', () => switchTab('learn'), true]]);
  }
}

// Lines that part ways from this one right here: same first n moves, a different next move.
// Your own opening's branches first, then other openings of yours that pass through.
function branchesAt(n) {
  const o = S.opening, seen = new Set([o.moves[n]]), out = [];
  const others = n >= 2 ? OPENINGS.filter((x) => x.family !== o.family && x.side === o.side) : [];   // not on move 1: every opening would list
  const pool = [...familyLines(S.family), ...others];
  for (const x of pool) {
    if (x === o || x.moves.length <= n || seen.has(x.moves[n]) || divergence(x, o) < n) continue;
    seen.add(x.moves[n]);
    out.push(x);
  }
  return out.slice(0, 4);
}

// Lines that reach the position on the board by a different move order.
function transpositionsHere() {
  const o = S.opening, n = S.game.history().length;
  if (!n) return [];
  const mine = o.moves.slice(0, n).join();
  return (positionIndex().get(posKey(S.game.fen())) || [])
    .filter((e) => e.o !== o && e.o.side === o.side && e.o.moves.slice(0, e.ply).join() !== mine)
    .slice(0, 2);
}

function studyShow() {
  if (S.whatIf) return whatIfShow();
  const o = S.opening, n = S.game.history().length, len = o.moves.length, me = mySide(o);
  const st = STUDY[o.id] || {};
  S.arrows = (st.show?.[n - 1] || []).map((a) => ({ from: a.slice(0, 2), to: a.slice(2, 4), kind: 'alt' }));
  S.selected = null;
  render();
  let html = `<div class="study-top"><span class="eyebrow">${n ? `Move ${n} of ${len}` : 'Before move 1'}</span>` +
    `<span class="study-bar"><i style="width:${(n / len) * 100}%"></i></span></div>` +
    `<div class="seg study-seg" role="group" aria-label="Study view">${[['why', n ? 'Why this move' : 'The idea'], ['options', 'Options here']].map(([v, t]) =>
      `<button class="seg-btn${S.studyPane === v ? ' active' : ''}" data-sp="${v}" aria-pressed="${S.studyPane === v}">${t}</button>`).join('')}</div><div class="spane" data-pane="why">`;
  $('#study').classList.toggle('sp-options', S.studyPane === 'options');
  if (!n) {
    html += `<p class="study-why">${esc(o.idea)}</p>` + (o.source
      ? `<p class="muted small">From ${o.source.game ? `the game ${esc(o.source.game)} in ` : ''}<a href="${lichessUrl(o.source.url)}" target="_blank" rel="noopener">${esc(o.source.chapter)}</a>, a chapter of a Lichess study. The notes are the author's.</p>` : '') + (S.flip
      ? `<p class="muted small">You are facing this line as ${colorName(me)}. The notes are written from the ${colorName(o.side)} player's side: read them as what your opponent is after. The "How to answer" list shows your best replies at every move.</p>`
      : `<p class="muted small">You play ${colorName(me)}. Press Next to see each move and the reasoning behind it. Drag any piece to ask "what if I play this instead?"</p>`);
  } else {
    const p = n - 1, yours = (p % 2 === 0 ? 'w' : 'b') === me;
    html += `<div class="study-move"><b>${esc(moveLabel(p, o.moves[p]))}</b><span class="who ${yours ? 'you' : 'them'}">${yours ? 'Your move' : 'Their move'}</span>` +
      `<span class="eng" id="eng-badge" title="Stockfish's opinion of this move"></span></div>` +
      `<p class="study-note">${esc(o.notes[p])}</p>` +
      (st.why?.[p] && st.why[p] !== o.notes[p] ? `<p class="study-why">${esc(st.why[p])}</p>` : '') +
      '<div id="eng-warn"></div>' +
      (st.gm?.[p] ? `<div class="gm"><span class="eyebrow">From the masters</span>${esc(st.gm[p])}</div>` : '');
    for (const t of transpositionsHere()) {
      html += `<button class="xlink" data-line="${t.o.id}" data-ply="${t.ply}"><span class="eyebrow">Transposition</span>` +
        `Same position as <b>${esc(t.o.branch)}</b>${t.o.family !== o.family ? ` (${esc(familyOf(t.o).name)})` : ''} after ${esc(moveLabel(t.ply - 1, t.o.moves[t.ply - 1]))}: a different move order, the same game.</button>`;
    }
  }
  if (n === len) {
    html += `<div class="study-end"><b>End of the line.</b> ${esc(o.idea)}</div>`;
  }
  html += `</div><div class="spane" data-pane="options">${studyStatsHtml(o)}<div id="explore" class="explore"></div></div>`;
  html += '<div class="study-nav">';
  if (n === len) {
    const sec = inSection(o, S.section) ? S.section : topicsOf(o)[0];   // stay in this section
    const lines = familyLines(S.family).filter((x) => inSection(x, sec));
    const next = lines[(lines.indexOf(o) + 1) % lines.length];
    html += '<button data-act="learn" class="primary">Learn it</button><button data-act="drill">Drill it</button>' +
      (next !== o ? `<button data-act="branch" data-line="${next.id}">${TOPIC.get(sec).next}: ${esc(next.branch)}</button>` : '') +
      '<button data-act="play">Play on vs Stockfish</button><button data-act="again">From the start</button>';
  } else {
    html += `<button data-act="back"${n ? '' : ' disabled'}>Back</button><span class="muted small kbd">← → or Space</span>` +
      `<button data-act="next" class="primary">${n ? 'Next' : 'Start'}</button>`;
  }
  $('#study').innerHTML = html + '</div>';
  fillExplore(o, n);
  engineBadge(o, n);
  refreshChips();
  keepStudyInView();
}

// Stockfish's verdict on the move just shown. On trap and mistake lines this is what flags
// the error the line is about; on theory lines it confirms the book move is sound.
const ENG_WORD = { best: 'Engine: best', good: 'Engine: good', inaccuracy: 'Engine: ?!', mistake: 'Engine: ?', blunder: 'Engine: ??' };
async function engineBadge(o, n) {
  if (!n) return;
  const ep = S.epoch, g = new Chess();
  for (let i = 0; i < n - 1; i++) g.move(o.moves[i]);
  const fenBefore = g.fen(), mv = g.move(o.moves[n - 1]);
  try {
    const v = await judge(fenBefore, g.fen(), mv, 5);
    const el = $('#eng-badge');
    if (ep !== S.epoch || S.whatIf || !el) return;
    el.className = `eng ${v.cls}`;
    el.textContent = ENG_WORD[v.cls];
    if (v.cls === 'mistake' || v.cls === 'blunder') {
      const yours = mv.color === mySide(o);
      $('#eng-warn').innerHTML = `<div class="eng-warn"><span class="eyebrow">${yours ? 'The error to avoid' : 'Their error: punish it'}</span><span>${verdictText(v)}</span></div>`;
    }
  } catch { /* the engine is optional here */ }
}

// ------------------------------------------------------------ explore panel ---
// At every Study position: what real players choose (explorer.json), your repertoire's branches,
// and Stockfish's top five, merged into one list. Tapping a move explains it: the book move steps
// on, one of your lines opens, anything else opens a what-if with the engine's refutation.

const VERDICT = { best: 'Best', good: 'Good', inaccuracy: 'Dubious ?!', mistake: 'Mistake ?', blunder: 'Blunder ??' };
const lossCls = (loss) => (loss >= 30 ? 'blunder' : loss >= 20 ? 'mistake' : loss >= 10 ? 'inaccuracy' : 'good');

function exploreRows(o, n) {
  const fen = S.game.fen(), book = n < o.moves.length ? o.moves[n] : null;
  const rows = explorerMoves(fen).slice(0, 7).map((r) => ({ ...r }));
  const row = (san) => rows.find((r) => r.san === san) || (rows.push({ san, n: 0, share: 0, t: null }), rows[rows.length - 1]);
  if (book) row(book).book = true;
  for (const x of n < o.moves.length ? branchesAt(n) : []) row(x.moves[n]).line = x;
  return rows;
}

function exploreHtml(o, n, rows, engine) {
  const turn = S.game.turn(), mine = turn === mySide(o);
  const title = mine ? (S.flip ? 'How to answer' : 'Your options') : 'Their options';
  const anyGames = rows.some((r) => r.n);
  const body = rows.map((r) => {
    const tags = (r.book ? '<span class="tag book">Book</span>' : '') +
      (r.line ? `<span class="tag rep" title="${esc(r.line.name)}">Your line: ${esc(r.line.branch)}</span>` : '') +
      (r.engineOnly ? '<span class="tag eng-pick">Engine pick</span>' : '');
    const v = engine === null ? '<span class="muted">…</span>'
      : r.cls ? `<span class="v ${r.cls}" title="Stockfish: ${esc(r.evalText)} (White's view)">${VERDICT[r.cls]}</span>`
        : '<span class="v unknown" title="Outside Stockfish\'s top five here: tap to see what it allows">Why not?</span>';
    return `<button class="ex-row${r.book ? ' book' : ''}" data-san="${esc(r.san)}">` +
      `<b class="ex-move">${esc(moveLabel(n, r.san))}</b><span class="ex-tags">${tags}</span>` +
      `<span class="ex-share" title="${r.n ? `${r.n.toLocaleString()} games` : 'Not in the real-game sample'}">${r.n ? `<i style="width:${Math.max(2, r.share * 100)}%"></i>` : ''}</span>` +
      `<span class="num">${r.n ? `${Math.round(r.share * 100)}%` : '–'}</span>` +
      `<span class="num" title="Score for ${colorName(turn)} after this move">${r.n >= MIN_GAMES ? `${scoreFor(turn, r.t)}%` : '–'}</span>${v}</button>`;
  }).join('');
  return `<div class="ex-hint small">${mine ? 'Tap any move to see why it is, or is not, the move to play.' : 'Tap a reply to see what it does and how to meet it.'}</div>` +
    `<div class="ex-head"><span class="eyebrow">${title}</span><span class="ex-cols muted"><span>Played</span><span>Score</span><span>Stockfish</span></span></div>` +
    `<div class="ex-rows">${body}</div>` +
    `<div class="muted small">${anyGames ? `Played = share of ${esc(bandName())} games (${EXPLORER.meta.games.toLocaleString()} on Lichess); Score = the mover's score after it.` : EXPLORER ? 'No real-game data this deep: Stockfish only.' : ''}</div>`;
}

async function fillExplore(o, n) {
  const el = $('#explore');
  if (!el || S.game.isGameOver()) return;
  const ep = S.epoch, fen = S.game.fen(), turn = S.game.turn();
  const rows = exploreRows(o, n);
  el.innerHTML = rows.length ? exploreHtml(o, n, rows, null) : '';
  try {
    const r = await analyse(fen, 700, 5);
    if (ep !== S.epoch || S.whatIf || !$('#explore')) return;
    const best = r.lines[0], bestW = best ? winPct(best) : 50;
    const view = (w) => (turn === 'w' ? w : 100 - w);
    const bySan = new Map(r.lines.map((l) => [uciToSan(fen, l.pv?.[0]), l]));
    for (const row of rows) {
      const l = bySan.get(row.san);
      if (!l) continue;
      row.cls = l === best ? 'best' : lossCls(Math.max(0, view(bestW) - view(winPct(l))));
      row.evalText = evalText(l);
    }
    for (const [san, l] of bySan) {   // good engine moves nobody in the sample plays
      if (rows.length >= 9 || !san || rows.some((x) => x.san === san)) continue;
      const cls = l === best ? 'best' : lossCls(Math.max(0, view(bestW) - view(winPct(l))));
      if (cls === 'best' || cls === 'good') rows.push({ san, n: 0, share: 0, t: null, cls, evalText: evalText(l), engineOnly: true });
    }
    $('#explore').innerHTML = exploreHtml(o, n, rows, r);
  } catch { /* keep the real-game list without verdicts */ }
}

$('#study').addEventListener('click', (e) => {
  const sp = e.target.closest('[data-sp]');
  if (sp) {
    S.studyPane = sp.dataset.sp;
    $('#study').classList.toggle('sp-options', S.studyPane === 'options');
    document.querySelectorAll('#study [data-sp]').forEach((x) => { const on = x === sp; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); });
    return;
  }
  const ex = e.target.closest('.ex-row');
  if (ex) { S.studyPane = 'why'; return exploreMove(ex.dataset.san); }
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.line && b.dataset.act !== 'branch') return selectLine(LINE.get(b.dataset.line), +b.dataset.ply);
  const n = S.game.history().length;
  ({
    next: () => studyGo(n + 1),
    back: () => studyGo(n - 1),
    again: () => studyGo(0),
    learn: () => setOpeningMode('learn'),
    drill: () => setOpeningMode('drill'),
    branch: () => selectLine(LINE.get(b.dataset.line), 0),
    play: continueOpeningInPlay,
    exit: exitWhatIf,
    refute: whatIfStep,
    ask: () => ask(b.dataset.q),
  })[b.dataset.act]?.();
});

function exploreMove(san) {
  const o = S.opening, n = S.game.history().length;
  if (o.moves[n] === san) return studyGo(n + 1);
  const x = n < o.moves.length && branchesAt(n).find((l) => l.moves[n] === san);
  if (x) return selectLine(x, n + 1);
  enterWhatIf([san]);
}

// ----------------------------------------------------------------- what-if ---
// Try a move the line doesn't play: drag it on the board, or tap it in the explore list.
// Shows Stockfish's verdict, a plain-words reason (material it loses, a mate it allows),
// how often real players choose it, and the refutation, which you can step through.

function whatIfReason(w, v, after, yours) {
  const line = after.lines[0], mover = w.mv.color;
  const [your, you] = yours ? ['your', 'you'] : ['their', 'they'];
  if (line?.mate !== undefined && (mover === 'w' ? line.mate < 0 : line.mate > 0)) {
    return `It allows a forced checkmate in ${Math.abs(line.mate)}: ${esc(pvToSan(w.fenAfter, line.pv || [], 2 * Math.abs(line.mate)))}.`;
  }
  if (v.cls === 'best' || v.cls === 'good') {
    return `Stockfish rates it as playable (${esc(v.evalAfter)}, White's view). It is a sideline, not an error; the line's move is the main road because it ${S.flip ? 'is the most reliable answer' : 'fits the opening\'s plan'}.`;
  }
  // play the refutation out a few moves and see what material changes hands
  const g = new Chess(w.fenBefore), start = materialFor(g, mover);
  g.move(w.sans[0]);
  let lost = null;
  for (const uci of (line?.pv || []).slice(0, 6)) {
    let m;
    try { m = uciMove(g, uci); } catch { break; }
    if (!lost && m.captured && m.color !== mover && VALUE[m.captured] >= 1) lost = m;
  }
  const delta = materialFor(g, mover) - start;
  if (delta <= -1 && lost) {
    const what = delta <= -8 ? 'the queen' : delta <= -5 ? 'a rook\'s worth of material' : delta <= -3 ? 'a piece' : delta <= -2 ? 'two pawns (or the exchange)' : 'a pawn';
    return `It drops material: after the best reply ${your} ${PIECE[lost.captured]} on ${lost.to} goes, and ${you} end up ${what} down with nothing to show for it.`;
  }
  return `No material goes at once, but the best reply leaves ${yours ? 'you' : 'them'} ${v.cls === 'inaccuracy' ? 'a little' : 'clearly'} worse off. That usually means lost time, a weaker centre or an exposed king; step through the refutation to see how.`;
}

function enterWhatIf(sans, base = S.game.history().length) {
  const o = S.opening, g = new Chess();
  for (let i = 0; i < base; i++) g.move(o.moves[i]);
  const fenBefore = g.fen();
  let mv;
  try { mv = g.move(sans[0]); for (const s of sans.slice(1)) g.move(s); } catch { return; }
  S.epoch++;
  S.game = g;
  S.viewPly = null;
  if (sans.length === 1) S.anim = { from: mv.from, to: mv.to };
  moveSound(mv, g.inCheck());
  startWhatIf({ base, sans: [...sans], fenBefore, mv });
}

function startWhatIf(w) {
  setOTab('train');
  const after = new Chess(w.fenBefore);
  after.move(w.sans[0]);
  // a multi-move what-if (from Most played) ends past the first move: the refutation no longer fits the board
  S.whatIf = { ...w, fenAfter: after.fen(), verdict: null, pv: [], pvAt: 0, reason: '', error: '', pvOff: w.sans.length > 1 };
  hideBanner();
  whatIfShow();
  runWhatIf(S.whatIf);
}

async function runWhatIf(w) {
  const ep = S.epoch, stale = () => S.whatIf !== w || ep !== S.epoch || !studying();
  try {
    const v = await judge(w.fenBefore, w.fenAfter, w.mv, 5);
    const after = await analyse(w.fenAfter, 700, 5);
    if (stale()) return;
    w.verdict = v;
    w.pv = after.lines[0]?.pv || [];
    w.reason = whatIfReason(w, v, after, w.mv.color === mySide(S.opening));
    S.lastVerdict = { ...v, takenBack: false };
  } catch (e) {
    if (stale()) return;
    w.error = e.message;
  }
  whatIfShow();
}

// Your move in Study: the line's own move steps on; anything else is a what-if.
function onStudyTry(mv, fenBefore) {
  if (S.otab !== 'train') setOTab('train');
  const o = S.opening, w = S.whatIf;
  if (w) {   // already off the line: keep exploring from here (the refutation no longer applies)
    w.sans.push(mv.san);
    w.pvOff = true;
    return whatIfShow();
  }
  const n = S.game.history().length - 1;
  if (o.moves[n] === mv.san) { S.epoch++; return studyShow(); }
  startWhatIf({ base: n, sans: [mv.san], fenBefore, mv });
}

function whatIfStep() {   // play the next move of Stockfish's refutation
  const w = S.whatIf;
  if (!w || w.pvOff || w.pvAt >= Math.min(w.pv.length, 8)) return;
  try { applyMove(w.pv[w.pvAt]); } catch { w.pvOff = true; return whatIfShow(); }
  w.pvAt++;
  whatIfShow();
}

function exitWhatIf() {
  const base = S.whatIf?.base ?? S.game.history().length;
  studyGo(base);
}

function whatIfShow() {
  const w = S.whatIf, o = S.opening, me = mySide(o), v = w.verdict;
  const label = moveLabel(w.base, w.sans[0]), book = o.moves[w.base];
  const pvLeft = !w.pvOff && w.pvAt < Math.min(w.pv.length, 8);
  S.arrows = pvLeft ? [{ ...uciSquares(w.pv[w.pvAt]), kind: v && (v.cls === 'best' || v.cls === 'good') ? 'alt' : 'bad' }] : [];
  S.selected = null;
  render();
  const yours = w.mv.color === me;
  const games = explorerMoves(w.fenBefore).find((r) => r.san === w.sans[0]);
  const known = (positionIndex().get(posKey(w.fenAfter)) || []).find((e) => e.o !== o && e.o.side === mySide(o));
  let html = `<div class="study-top"><span class="eyebrow">What if…</span><span class="study-bar"><i style="width:0"></i></span></div>` +
    `<div class="study-move"><b>${esc(label)}</b><span class="who ${yours ? 'you' : 'them'}">${yours ? 'Instead of your move' : 'If they play this'}</span>` +
    (v ? `<span class="eng ${v.cls}">${ENG_WORD[v.cls]}</span>` : '') + '</div>';
  if (book) html += `<p class="study-note">The line plays <b>${esc(moveLabel(w.base, book))}</b> here: ${esc(o.notes[w.base])}</p>`;
  if (w.error) html += `<p class="muted">Engine check failed: ${esc(w.error)}</p>`;
  else if (!v) html += '<p class="muted">Checking it with Stockfish…</p>';
  else {
    html += `<p class="study-why">${verdictText(v)}</p><p class="study-why">${w.reason}</p>`;
    if (!yours && (v.cls === 'inaccuracy' || v.cls === 'mistake' || v.cls === 'blunder') && v.replySan) {
      html += `<div class="eng-warn"><span class="eyebrow">How to punish it</span><span>Answer with <b>${esc(v.replySan)}</b>, Stockfish's best reply.</span></div>`;
    } else if (!yours && v.replySan) {
      html += `<div class="gm"><span class="eyebrow">Best answer</span><span><b>${esc(v.replySan)}</b> (Stockfish).</span></div>`;
    }
    const bad = v.cls === 'inaccuracy' || v.cls === 'mistake' || v.cls === 'blunder';
    if (bad && games && games.n >= MIN_GAMES && scoreFor(w.mv.color, games.t) >= 50) {
      html += `<div class="gm"><span class="eyebrow">A practical trap</span><span>Objectively dubious, yet it scores ${scoreFor(w.mv.color, games.t)}% in real games: natural-looking replies go wrong. Learn the refutation${yours ? ' before you try it' : ''}.</span></div>`;
    }
  }
  if (games) html += `<p class="muted small">In real games ${Math.round(games.share * 100)}% of players choose it here (${games.n.toLocaleString()} games)` +
    (games.n >= MIN_GAMES ? `, and ${colorName(w.mv.color)} scores ${scoreFor(w.mv.color, games.t)}% after it.` : '.') + '</p>';
  if (known) html += `<button class="xlink" data-line="${known.o.id}" data-ply="${known.ply}"><span class="eyebrow">In your repertoire</span>This position is in <b>${esc(known.o.branch)}</b>${known.o.family !== o.family ? ` (${esc(familyOf(known.o).name)})` : ''}. Study that line.</button>`;
  if (w.sans.length > 1 || w.pvAt) html += `<p class="small mono">${esc(pvToSanFrom(w.fenBefore, S.game.history().slice(w.base)))}</p>`;
  html += '<div class="study-nav"><button data-act="exit">Back to the line</button>';
  if (pvLeft) html += `<button data-act="refute" class="primary">${w.pvAt ? 'Next refutation move' : 'Show the refutation'} (${w.pvAt}/${Math.min(w.pv.length, 8)})</button>`;
  html += `<button data-act="ask" data-q="${esc(`Why is ${label} ${yours ? 'worse than' : 'answered by'} the line here? Explain in plain words.`)}">Ask the coach why</button></div>`;
  $('#study').innerHTML = html;
  refreshChips();
  keepStudyInView();
}

const uciSquares = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
function pvToSanFrom(fen, sans) {   // numbered move text for SAN moves played from fen
  const g = new Chess(fen);
  let num = parseInt(fen.split(' ')[5], 10), out = [];
  sans.forEach((s, i) => {
    const white = g.turn() === 'w';
    g.move(s);
    out.push(white ? `${num}. ${s}` : i === 0 ? `${num}... ${s}` : s);
    if (!white) num++;
  });
  return out.join(' ');
}

// ---------------------------------------------------------- popular lines ---
// The opening card's "Most played in real games": from the opening's defining moves, the top
// replies, each followed down its most played continuation, and whether your repertoire covers it.
function popularLines(f) {
  if (!EXPLORER) return [];
  const pre = famPrefix(f), g = new Chess();
  for (const s of pre) g.move(s);
  return explorerMoves(g.fen()).slice(0, 4).map((r) => {
    const seq = [...pre, r.san], h = new Chess(g.fen());
    h.move(r.san);
    for (let i = 0; i < 12; i++) {
      const next = explorerMoves(h.fen())[0];
      if (!next) break;
      h.move(next.san);
      seq.push(next.san);
    }
    let best = null, depth = 0;
    for (const o of OPENINGS.filter((x) => x.side === f.side)) {
      const d = divergence(o, { moves: seq });
      if (d > depth) { best = o; depth = d; }
    }
    return { seq, share: r.share, n: r.n, t: r.t, line: best, depth };
  });
}

function renderPopular(f) {
  const pops = popularLines(f);
  $('#popular').classList.toggle('hidden', !pops.length);
  if (!pops.length) return;
  const pre = famPrefix(f).length;
  $('#pop-sum').textContent = `Most played in real games (${bandName()})`;
  $('#pop-body').innerHTML = pops.map((p, i) => {
    const covered = p.line && p.depth > pre;
    const cov = !covered ? '<span class="tag gap">Not in your repertoire</span>'
      : p.depth >= p.seq.length ? `<span class="tag rep">Your line: ${esc(p.line.branch)}</span>`
        : `<span class="tag rep">Your line for ${Math.ceil(p.depth / 2)} moves: ${esc(p.line.branch)}</span>`;
    return `<button class="pop-row" data-pop="${i}"><span class="pop-share"><b>${Math.round(p.share * 100)}%</b>` +
      `${p.n >= MIN_GAMES ? `<span class="muted">${colorName(f.side)} ${scoreFor(f.side, p.t)}%</span>` : ''}</span>` +
      `<span class="pop-moves"><span class="mono">${esc(moveText(p.seq))}</span>${cov}</span></button>`;
  }).join('') + `<div class="muted small">Each row follows the most played moves after the top replies to ${esc(moveText(famPrefix(f)))}. Tap one to study it: your own line if it covers it, otherwise a what-if with Stockfish's view.</div>`;
  S.pops = pops;
}

$('#pop-body').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pop]');
  const p = b && S.pops?.[+b.dataset.pop];
  if (!p) return;
  if (S.omode !== 'study') setOpeningMode('study');
  const target = p.line && p.depth > 0 ? p.line : S.opening;
  const d = p.line ? p.depth : divergence(S.opening, { moves: p.seq });
  S.studyPane = 'why';
  selectLine(target, d);
  if (d < p.seq.length) enterWhatIf(p.seq.slice(d), d);
  else keepStudyInView();
});

// ------------------------------------------------------------- side switch ---
// "Play it" = your repertoire side. "Face it" = the other side: the computer plays the opening
// and you practise the answers (Study shows how to answer at each move; Learn/Drill quiz them).
function renderSideSeg() {
  const o = S.opening, own = o.side, opp = other(own);
  const [a, b] = document.querySelectorAll('#side-seg [data-flip]');
  a.innerHTML = `<img src="pieces/${own}K.svg" alt="">Play it`;
  b.innerHTML = `<img src="pieces/${opp}K.svg" alt="">Answer it`;
  a.title = `Play the opening as ${colorName(own)}: your repertoire side, which the reviews track`;
  b.title = `The computer plays the ${familyOf(o).name}; you practise the best answers as ${colorName(opp)}`;
  for (const x of [a, b]) {
    const on = (x.dataset.flip === '1') === S.flip;
    x.classList.toggle('active', on);
    x.setAttribute('aria-checked', String(on));
  }
  const hint = $('#flip-hint');
  const name = familyOf(o).name;
  hint.classList.remove('hidden');
  hint.classList.toggle('on', S.flip);
  hint.innerHTML = !S.flip ? `You play the ${esc(name)}'s moves as ${colorName(own)}; the computer answers. Switch to see it from the other side.`
    : `<b>The computer plays the ${esc(name)}; you answer as ${colorName(opp)}.</b> ` + (isTrapLine(o)
      ? 'On this line your side is the one that goes wrong: find the move that avoids it.'
      : 'Practice only: reviews track your own side.');
}
$('#side-seg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-flip]');
  if (!b || (b.dataset.flip === '1') === S.flip) return;
  S.flip = b.dataset.flip === '1';
  S.reviewQueue = [];
  startOpening(S.omode === 'study' && !S.whatIf ? S.game.history().length : 0);
});

// Learn / Drill. With the side flipped (S.flip) the computer plays the opening's own moves and
// you play the answers. On a flipped trap or mistake line your side is the one that errs, so
// before each of your moves the line's move is checked with Stockfish: if it is the mistake,
// you are asked for Stockfish's move instead, and playing it ends the line ("trap avoided").
const isTrapLine = (o) => inSection(o, 'trap') || inSection(o, 'mistake');
const expectedAt = (ply) => (S.expect?.ply === ply ? S.expect.san : S.opening.moves[ply]);

function openingNote() {
  const o = S.opening;
  const ply = S.game.history().length;
  let html = '';
  if (ply > 0) html += `<p><b>${moveLabel(ply - 1, o.moves[ply - 1])}</b>: ${esc(o.notes[ply - 1])}</p>`;
  if (ply < o.moves.length && S.game.turn() === mySide(o)) {
    if (S.checkedPly < ply && S.flip && isTrapLine(o)) html += '<p class="muted">Checking the next move with Stockfish…</p>';
    else if (S.expect?.ply === ply) {
      html += `<p><b>Careful.</b> The line goes on with <b>${esc(moveLabel(ply, o.moves[ply]))}</b>, and that is the error this line is about ` +
        `(Stockfish: ${esc(S.expect.cls)}). ${S.omode === 'learn' ? `Play <b>${esc(S.expect.san)}</b> instead (green arrow).` : 'Find the better move.'}</p>`;
    } else {
      html += S.omode === 'learn'
        ? `<p>Your move: <b>${esc(o.moves[ply])}</b> (green arrow). ${esc(o.notes[ply])}</p>`
        : '<p>Your move. Play the book move from memory.</p>';
    }
  }
  $('#opening-note').innerHTML = html;
  keepStudyInView();
}

function openingStep() {
  const o = S.opening;
  const ply = S.game.history().length;
  if (ply >= o.moves.length) return finishOpening();
  if (S.game.turn() !== mySide(o)) {          // scripted opponent reply
    S.busy = true;
    const ep = S.epoch;
    setTimeout(() => {
      if (ep !== S.epoch) return;
      applyMove(o.moves[ply]);
      S.busy = false;
      render();
      openingStep();
    }, 450);
    openingNote();
    return;
  }
  if (S.flip && isTrapLine(o) && S.checkedPly < ply) {   // is the line's move here the error?
    S.busy = true;
    S.arrows = [];
    render();
    openingNote();
    const ep = S.epoch, fen = S.game.fen(), g = new Chess(fen), mv = g.move(o.moves[ply]);
    judge(fen, g.fen(), mv).then((v) => {
      if (ep !== S.epoch) return;
      S.expect = (v.cls === 'mistake' || v.cls === 'blunder') && v.bestSan ? { ply, san: v.bestSan, cls: v.cls } : null;
    }).catch(() => {}).finally(() => {
      if (ep !== S.epoch) return;
      S.busy = false;
      S.checkedPly = ply;
      openingStep();
    });
    return;
  }
  S.arrows = S.omode === 'learn' ? [{ ...sanSquares(S.game.fen(), expectedAt(ply)), kind: 'good' }] : [];
  render();
  openingNote();
}

async function onOpeningMove(mv, fenBefore) {
  if (studying()) return onStudyTry(mv, fenBefore);
  const o = S.opening;
  const ply = S.game.history().length - 1;
  const expected = ply < o.moves.length ? expectedAt(ply) : undefined;
  if (expected === undefined) { S.game.undo(); render(); return; }   // line already finished
  const bare = (s) => s.replace(/[+#]$/, '');
  if (bare(mv.san) === bare(expected)) {
    hideBanner();
    if (S.expect?.ply === ply) { S.avoided = true; return finishOpening(); }
    return openingStep();
  }

  S.game.undo();
  S.slips++;
  sfx('bad');
  S.flash = { sq: mv.to, kind: 'bad' };
  const exp = sanSquares(fenBefore, expected);
  if (S.omode === 'learn') {
    S.arrows = [{ ...exp, kind: 'good' }];
    render();
    banner('warn', `Not this line. Follow the green arrow: <b>${esc(expected)}</b>.`);
    return;
  }
  S.arrows = [{ from: mv.from, to: mv.to, kind: 'bad' }, { ...exp, kind: 'good' }];
  render();
  const why = S.expect?.ply === ply ? `Stockfish's move, avoiding the line's ${esc(S.expect.cls)} ${esc(o.moves[ply])}.` : esc(o.notes[ply]);
  banner('warn', `<b>${esc(mv.san)}</b> isn't the move. Play <b>${esc(expected)}</b>: ${why}<br><span class="small">Checking your move with Stockfish…</span>`,
    [['Try again', () => { hideBanner(); S.arrows = []; render(); }, true]]);
  const ep = S.epoch, id = ++S.judgeId;
  try {
    const fenAfter = new Chess(fenBefore); fenAfter.move(mv.san);
    const v = await judge(fenBefore, fenAfter.fen(), mv);
    if (ep !== S.epoch || id !== S.judgeId || $('#banner').classList.contains('hidden')) return;
    v.takenBack = true;
    S.lastVerdict = v;
    const engineView = v.cls === 'best' || v.cls === 'good'
      ? `Stockfish says <b>${esc(mv.san)}</b> is playable (${v.evalAfter}): a sideline, not an error. Still, learn the main move.`
      : verdictText(v);
    const span = $('#banner .small');
    if (span) span.innerHTML = engineView;
  } catch (e) {
    const span = $('#banner .small');
    if (span && ep === S.epoch && id === S.judgeId) span.textContent = `Engine check failed: ${e.message}`;
  }
}

function finishOpening() {
  if (S.lineDone) return;
  S.lineDone = true;
  const o = S.opening;
  S.arrows = [];
  render();
  openingNote();
  if (S.flip) return finishFlipped();
  const before = openingStat(o.id);
  const boxBefore = before ? before.box : 0;
  const r = recordOpening(o.id, S.omode, S.slips);
  const slips = `${S.slips} slip${S.slips > 1 ? 's' : ''}`;
  let msg;
  if (S.omode === 'learn') {
    msg = `Line complete${S.slips ? ` (${slips})` : ''}. ${r.isNew ? 'It comes back tomorrow for a memory drill.' : 'Drill it from memory to lock it in.'}`;
    if (r.isNew) addXp(10, 'New line learned');
  } else if (r.ok && r.moved) {
    const days = INTERVALS[r.box];
    msg = `Clean drill. Next review in ${days} day${days > 1 ? 's' : ''}.`;
    addXp(r.wasDue ? 35 : 20, r.wasDue ? 'Review complete' : 'First clean drill');
    sfx('good');
    if (r.box >= MASTERED_BOX && boxBefore < MASTERED_BOX) toast(`<b>Mastered</b>${esc(o.name)}`, true);
  } else if (r.ok) {
    msg = `Clean run. It isn't due until ${r.due}, so this was practice: the review schedule doesn't change.`;
    if (r.firstToday) addXp(5, 'Practice');
    sfx('good');
  } else {
    msg = `${slips}. This line comes back tomorrow.`;
  }
  fillOpeningList();
  const actions = [];
  if (S.reviewQueue.length) actions.push([`Next line (${S.reviewQueue.length} left)`, nextReview, true]);
  actions.push(['Again', startOpening, !S.reviewQueue.length]);
  if (S.omode === 'learn') actions.push(['Drill it', () => setOpeningMode('drill')]);
  actions.push(['Play on vs Stockfish', continueOpeningInPlay]);
  banner(r.ok || S.omode === 'learn' ? 'ok' : 'warn', `<b>${msg}</b><br><span class="small">${esc(o.name)}: ${esc(o.idea)}</span>`, actions);
}

// Facing an opening from the other side is practice: it never moves the review schedule
// (that belongs to your own repertoire), but a clean run pays a little XP once a day per line.
function finishFlipped() {
  const o = S.opening, me = colorName(mySide(o));
  const faced = (P.data.faced ||= {});
  const clean = !S.slips;
  if (clean && faced[o.id] !== today()) { faced[o.id] = today(); save(); addXp(5, S.avoided ? 'Trap avoided' : 'Faced it'); }
  if (clean) sfx('good');
  const msg = S.avoided ? `Trap avoided. You found the move that sidesteps ${esc(o.branch)}.`
    : `You met the ${esc(familyOf(o).name)} as ${me}${clean ? ', no slips' : ` (${S.slips} slip${S.slips > 1 ? 's' : ''})`}.`;
  const actions = [];
  if (S.reviewQueue.length) actions.push([`Next line (${S.reviewQueue.length} left)`, nextReview, true]);
  actions.push(['Again', startOpening, !S.reviewQueue.length]);
  if (S.omode === 'learn') actions.push(['Drill it', () => setOpeningMode('drill')]);
  actions.push(['Play on vs Stockfish', continueOpeningInPlay]);
  banner(clean ? 'ok' : 'warn', `<b>${msg}</b><br><span class="small">Facing it is practice: your review schedule only tracks your own side.</span>`, actions);
}

function continueOpeningInPlay() {
  startPlayFrom(S.game.history(), mySide(), S.opening);
}

// Start a Play game from the position reached by `sans`. `line` is the opening line it came
// from: its middlegame plan is shown beside the game and handed to the coach.
function startPlayFrom(sans, color, line, resume = {}) {
  S.learnPlay = null;   // Learn's Play it out sets it again after this
  const parked = S.saved.play;
  if (parked && !parked.recorded && parked.game.history().length && !parked.game.isGameOver()
    && !confirm('You have a game in progress in Play. Abandon it and play on from this opening?')) return;
  S.playColor = color;
  switchTab('play', false);
  S.saved.play = null;
  S.epoch++;
  S.game = new Chess();
  for (const san of sans) S.game.move(san);
  S.pick = null; S.bot = resume.bot || null; S.elo = resume.elo ?? +$('#play-elo').value;
  S.custom = !resume.bot;   // a set start: Rematch can't replay it, so it reads New game
  resetPlayState();
  S.playStage = 'game'; syncStage();
  S.mg = line && planOf(familyOf(line)) ? { line: line.id, color } : null;
  renderPlayPlan();
  S.orient = S.playColor;
  hideBanner();
  if (S.mg) setPlayNote(`Middlegame practice from <b>${esc(line.branch)}</b>: you have ${colorName(color)} against ${oppLabel()}. The plan is below.`);
  render();
  refreshChips();
  afterPositionChange();
}

// Placement ("Which sounds most like you?") and the game scan ("What's costing you points").
const Place = createPlacement({
  dlg: $('#place-dlg'),
  get: () => P.data.settings.startTier ?? null,
  set: (t) => {
    P.data.settings.startTier = t; save(); setStartTier(t);
    toast(`<b>Lessons start at level ${LEVEL_NAMES[t]}</b>Lessons you've already opened keep their place.`);
    if (S.tab === 'progress') paintProgressExtras();
  },
  onScan: () => Diag.open(),
});
const Diag = createDiagnosis({
  dlg: $('#diag-dlg'), esc, P, ecoReady: () => ecoReady,
  search: (fen, movetime, multipv) => api('/api/analyse', { fen, movetime, multipv }),
  onDone: () => { if (S.tab === 'progress') paintProgressExtras(); },
  go: (a) => goTrain(a),
});
// A training action from the game scan or My mistake patterns: { puzzles: theme } | { judge } | { lesson: id } | { openings }
function goTrain(a) {
  if (a.puzzles || a.judge) {
    S.pz.src = a.judge ? 'judge' : 'lichess';
    if (a.puzzles) { $('#pz-theme').value = a.puzzles; S.pz.next = null; }
    document.querySelectorAll('[data-psrc]').forEach((x) => x.classList.toggle('active', x.dataset.psrc === S.pz.src));
    S.saved.puzzles = null; S.pz.p = null; S.pz.mistake = null; S.pz.judge = null;
    if (S.tab === 'puzzles') loadPuzzle(); else switchTab('puzzles');
  } else if (a.lesson) { S.eloAt = { id: a.lesson }; switchTab('elo'); }
  else if (a.openings) switchTab('openings');
}
$('#btn-scan').addEventListener('click', () => Diag.open());

// "Ask the coach" from a tab with its own board (Repertoire, Lessons › Middlegames): the tab's own
// context (line, reasons, position) plus Stockfish's top lines, unless an exercise is asking for the move.
async function coachAsk({ question, context, fen, hide, history }) {
  let ctx = context;
  if (!hide) {
    try {
      const r = await analyse(fen, 1000, 3);
      ctx += '\nStockfish top lines (eval from White\'s view):\n' + r.lines.map((l, i) => `  ${i + 1}) ${evalText(l)}  ${pvToSan(fen, l.pv || [], 10)}`).join('\n');
    } catch (e) { ctx += `\n(Stockfish unavailable: ${e.message})`; }
  }
  const r = await api('/api/ask', { question, history, context: ctx, provider: $('#provider').value, style: S.coachStyle });
  const who = r.provider + (S.coachStyle !== 'standard' && COACHES ? ` · ${COACHES.styles[S.coachStyle].label}` : '');
  return { answer: r.answer, html: mdToHtml(r.answer), who };
}

// Repertoire tab (repertoire.js): your openings by what Black plays, with off-book punishments to drill.
const Rep = createRepertoire({
  root: $('#panel-rep'), esc, P, save, toast, FAMILY, LINE, familyLines, planOf, planSides, inSection,
  explorerMoves, explorerReady, explorerLoaded: () => !!EXPLORER, explorerFailed: () => S.explorerFailed,
  bandNames: () => EXPLORER?.meta.bands, band: statsBand,
  setBand: (b) => { P.data.settings.statsBand = b; save(); fillOpeningList(); renderRealGames(); },
  narrow: () => narrow.matches,
  onStudy: (id) => { const o = LINE.get(id); if (!o) return; switchTab('openings'); selectLine(o); },
  onAdd: () => { switchTab('openings'); toast('<b>Star an opening to add it</b>The Repertoire tab covers the London and the Jobava today.'); },
  analyse: (fen) => analyse(fen, 700, 1),
  ask: coachAsk,
  onPlay: (famId) => {
    const f = FAMILY.get(famId); if (!f) return;
    const parked = S.saved.play;
    const busy = parked && !parked.recorded && parked.game.history().length && !parked.game.isGameOver();
    if (busy && !confirm('You have a game in progress in Play. Start a new one with this opening? The old one stays in Games as unfinished.')) return switchTab('play');
    P.data.settings.playOpening = f.id; P.data.settings.playMode = 'opening'; P.data.settings.color = f.side; S.colorPref = f.side; save();
    document.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x.dataset.color === f.side));
    S.saved.play = null;
    switchTab('play');
    newGame();
  },
});
// Lessons › Middlegames (mg-training.js): its exercises use the same coach and Play it out.
configureMg({ ask: coachAsk, playFrom: (fen, color) => startPlayFromFen(fen, color), esc });

// Learn tab (learn.js): home, one reply map per opening, and the Lines / Traps drills.
// Lesson, Plan and Play it out reuse the Openings screen and the Play tab; these hooks open them.
function playFamily(f) {
  const parked = S.saved.play;
  const busy = parked && !parked.recorded && parked.game.history().length && !parked.game.isGameOver();
  if (busy && !confirm('You have a game in progress in Play. Start a new one with this opening? The old one stays in Games as unfinished.')) return switchTab('play');
  P.data.settings.playOpening = f.id; P.data.settings.color = f.side; S.colorPref = f.side; save();
  document.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x.dataset.color === f.side));
  S.saved.play = null;
  switchTab('play');
  newGame();
}
function openFromLearn(o, tabName, mode) {
  S.flip = false;
  S.learnLesson = null;
  switchTab('openings', false);
  setRepOpen(false);
  S.omode = mode;
  document.querySelectorAll('[data-omode]').forEach((b) => b.classList.toggle('active', b.dataset.omode === mode));
  $('#omode-hint').textContent = OMODE_HINTS[mode];
  selectLine(o);
  if (tabName !== 'train') setOTab(tabName);
  syncToolButtons();
  refreshChips();
}
const Learn = createLearn({
  root: $('#panel-learn'), esc, P, save, toast, LINE, FAMILY, FAMILIES, familyLines, mainOf, isMine, searchMatch, today,
  stat: (id) => openingStat(id),
  explorerMoves: (fen) => explorerMoves(fen), explorerMovesAll: (fen) => explorerMoves(fen, -1),
  explorerLoaded: () => !!EXPLORER, explorerFailed: () => !!S.explorerFailed, band: statsBand,
  bandName: () => (statsBand() >= 0 && EXPLORER ? EXPLORER.meta.bands[statsBand()] : ''),
  analyse: (fen, movetime, multipv) => analyse(fen, movetime, multipv),
  ask: coachAsk,
  hasPlan: (o) => !!planOf(familyOf(o)),
  dueCount: () => dueOpenings(OPENINGS).length,
  repHas: (id) => REPERTOIRE.some((r) => r.id === id),
  study: (o, key) => { openFromLearn(o, 'train', 'study'); S.learnLesson = { key, line: o.id }; },
  plan: (o) => openFromLearn(o, 'plan', 'study'),
  play: (o, key) => {
    startPlayFrom(o.moves, o.side, o);
    // startPlayFrom stops if you keep a game in progress: only a game that really starts from the line counts
    if (S.tab === 'play' && !S.saved.play && S.game.history().join(' ') === o.moves.join(' ')) S.learnPlay = key;
  },
  playMoves: (moves, side) => startPlayFrom(moves, side, null),
  playFamily,
  allLines: (f) => { switchTab('openings', false); S.flip = false; selectFamily(f); setOTab('lines'); },
  punish: (id) => { switchTab('rep'); Rep.select(id); },
  lessons: (at = null) => { S.eloAt = at; if (S.tab === 'elo') switchTab('learn'); switchTab('elo'); },
  editRep: () => $('#rep-build').click(),
  startReview: () => { switchTab('openings', false); startReview(); },
  toggleMine: (c) => {
    const on = c.fams.some(isMine), ids = new Set(c.fams.map((f) => f.id));
    P.data.settings.myRep = on ? myRep().filter((id) => !ids.has(id)) : [...myRep(), ...c.fams.map((f) => f.id).filter((id) => !myRep().includes(id))];
    save(); fillOpeningList();
    toast(on ? `<b>Removed from your repertoire</b>${esc(c.name)}` : `<b>Added to your repertoire</b>${esc(c.name)}`);
  },
  recordLine: (o, slips) => {
    const before = openingStat(o.id), boxBefore = before ? before.box : 0;
    const r = recordOpening(o.id, 'drill', slips);
    let msg;
    if (r.ok && r.moved) {
      const days = INTERVALS[r.box];
      msg = `It comes back for review in ${days} day${days > 1 ? 's' : ''}.`;
      addXp(r.wasDue ? 35 : 20, r.wasDue ? 'Review complete' : 'First clean drill');
      sfx('good');
      if (r.box >= MASTERED_BOX && boxBefore < MASTERED_BOX) toast(`<b>Mastered</b>${esc(o.name)}`, true);
    } else if (r.ok) {
      msg = `It isn't due until ${r.due}, so this was practice: the review schedule doesn't change.`;
      if (r.firstToday) addXp(5, 'Practice');
      sfx('good');
    } else msg = 'This line comes back tomorrow. Run it again to make it stick.';
    fillOpeningList(); updateHud();
    return { ok: r.ok, msg };
  },
});
$('#builder-dlg')?.addEventListener('close', () => Learn.refresh());
// Progress gets a card for both: where lessons start, and the last scan.
// Progress tab: one card per repertoire family (this file owns FAMILY, familyLines, isDue, famStats).
function repProgress() {
  const cards = myRep().map((id) => FAMILY.get(id)).filter(Boolean).map((f) => {
    const lines = familyLines(f);
    const fs = famStats(f);
    return {
      id: f.id, name: f.name, side: f.side, sideName: colorName(f.side), total: lines.length,
      mastered: lines.filter((o) => (openingStat(o.id)?.box || 0) >= MASTERED_BOX).length,
      started: lines.filter((o) => openingStat(o.id)).length,
      due: lines.filter(isDue).length,
      score: fs && sum3(fs.res) >= MIN_GAMES ? scoreFor(f.side, fs.res) : null,
    };
  });
  return { cards, onOpen: (id) => { if (FAMILY.get(id)) { switchTab('learn'); Learn.openCourse(id); } } };
}

function paintProgressExtras() {
  const el = $('#panel-progress');
  el.querySelector('.blend-card')?.remove();
  const t = P.data.settings.startTier, last = Diag.last();
  const card = document.createElement('div');
  card.className = 'blend-card';
  card.innerHTML = `<div><span class="eyebrow">Lessons start at</span><b>${t == null ? 'Not set' : `Level ${LEVEL_NAMES[t]}`}</b><button type="button" class="linkish small" data-act="place">Change</button></div>
    <div><span class="eyebrow">Game scan</span><b>${last ? `${last.games} games, accuracy ${last.score ?? '–'}` : 'Not run yet'}</b><button type="button" class="linkish small" data-act="scan">${last ? 'Scan again' : 'Scan my games'}</button></div>`;
  card.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) (b.dataset.act === 'place' ? Place.open() : Diag.open()); });
  el.prepend(card);
}

// Play on from any position (the "Who is better?" drill's Play it out). Not a repertoire game.
function startPlayFromFen(fen, color) {
  const parked = S.saved.play;
  if (parked && !parked.recorded && parked.game.history().length && !parked.game.isGameOver()
    && !confirm('You have a game in progress in Play. Abandon it and play on from this position?')) return;
  S.playColor = color;
  switchTab('play', false);
  S.saved.play = null;
  S.epoch++;
  S.game = new Chess(fen);
  S.pick = null; S.bot = null; S.elo = +$('#play-elo').value;
  S.custom = true;
  resetPlayState();
  S.playStage = 'game'; syncStage();
  S.mg = null;
  renderPlayPlan();
  S.orient = S.playColor;
  hideBanner();
  setPlayNote(`Play it out: you have ${colorName(color)} against ${oppLabel()}. Practice only, no XP. ${S.coachOn ? 'The coach checks every move.' : ''}`);
  render();
  refreshChips();
  afterPositionChange();
}

function renderPlayPlan() {
  const el = $('#play-plan');
  const o = S.mg && LINE.get(S.mg.line), f = o && familyOf(o), plan = f && planOf(f);
  el.classList.toggle('hidden', !plan);
  if (!plan) { el.innerHTML = ''; return; }
  const [mine, theirs] = planSides(f, plan, S.mg.color), own = linePlan(f, o);
  const general = mgBlock('Your plan', mine) + mgBlock('Watch for', theirs) + mgBlock('Avoid', plan.avoid, ' avoid');
  // a line with its own plan leads with it; the opening's general plan may not fit it move for move
  el.innerHTML = `<summary><span class="eyebrow">Middlegame plan</span> <span class="muted small">${esc(o.branch)}</span></summary>` +
    (own ? `<p class="mg-structure"><b>In this line.</b> ${esc(own)}</p><details class="mg-more"><summary class="small">The ${esc(f.name)}'s general plan</summary><p class="small muted">${esc(plan.structure)}</p>${general}</details>`
      : `<p class="mg-structure">${esc(plan.structure)}</p>${general}`);
}

// The plan as plain text for the coach.
function planText(o, color) {
  const f = familyOf(o), plan = planOf(f);
  if (!plan) return '';
  const [mine, theirs] = planSides(f, plan, color), own = linePlan(f, o);
  return `Middlegame plan for this opening (the student plays ${colorName(color)}): ${plan.structure}` +
    (own ? ` In this line: ${own}` : '') +
    ` Student's plan: ${mine.join(' ')} Opponent's plan: ${theirs.join(' ')} Piece routes and breaks: ${(plan.pieces || []).join(' ')} Avoid: ${(plan.avoid || []).join(' ')}`;
}

const OMODE_HINTS = {
  study: 'Next steps through the line; every move comes with its reasoning, and blue arrows show the idea. Drag any piece (or tap a move in the list below) to see why another move is or is not good.',
  learn: 'Arrows show every move. Read the note, then play it.',
  drill: 'No arrows. Play the line from memory; a clean run moves it up a review box.',
};

function setOpeningMode(mode) {
  S.omode = mode;
  document.querySelectorAll('[data-omode]').forEach((b) => b.classList.toggle('active', b.dataset.omode === mode));
  $('#omode-hint').textContent = OMODE_HINTS[mode];
  syncPage();
  syncToolButtons();
  startOpening();
}

// ----------------------------------------------------------------- puzzles ---

function pzStatus(kind, html) {
  const el = $('#pz-status');
  el.className = `pz-status${kind ? ' ' + kind : ''}`;
  el.innerHTML = html;
}

function renderPuzzleStats(delta) {
  const p = P.data.puzzles;
  $('#pz-rating').textContent = p.rating;
  $('#pz-run').textContent = p.run;
  $('#pz-best').textContent = p.bestRun;
  $('#pz-solved').textContent = p.solved;
  const total = p.solved + p.failed;
  $('#pz-rate').textContent = total ? `${Math.round((p.solved / total) * 100)}% first try` : '';
  const d = $('#pz-delta');
  if (delta === undefined) { d.textContent = ''; return; }
  d.textContent = delta >= 0 ? `+${delta}` : `${delta}`;
  d.className = `delta ${delta >= 0 ? 'up' : 'down'}`;
}

function puzzleButtons() {
  const z = S.pz;
  const active = (z.p || z.mistake) && !z.done;
  $('#pz-hint').disabled = !active || S.busy;
  $('#pz-solution').disabled = !active || S.busy;
  $('#pz-next .lbl').textContent = z.src === 'mistakes' ? 'Next mistake' : z.src === 'judge' ? 'Skip' : z.src === 'collection' ? 'Next saved' : 'Next puzzle';
  syncStar();
  $('#pz-judge').classList.toggle('hidden', z.src !== 'judge');
  syncPage();
  $('#pz-theme-field').classList.toggle('hidden', z.src !== 'lichess');
  syncThemeChips();
  syncMistakeNav();
}

// Theme chips: one per option of the (hidden) #pz-theme select, which stays the source of truth
$('#pz-chips').innerHTML = [...$('#pz-theme').options].map((o) =>
  `<button class="pz-chip" role="radio" data-theme="${o.value}" aria-checked="false">${esc(o.textContent)}</button>`).join('');
function syncThemeChips() {
  const v = $('#pz-theme').value;
  document.querySelectorAll('#pz-chips [data-theme]').forEach((b) => {
    const on = b.dataset.theme === v;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
}
$('#pz-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme]');
  if (!b || b.dataset.theme === $('#pz-theme').value) return;
  $('#pz-theme').value = b.dataset.theme;
  syncThemeChips();
  $('#pz-theme').dispatchEvent(new Event('change'));
});
$('#pz-chips').addEventListener('keydown', (e) => {   // a radio group: arrows move between themes
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  e.stopPropagation();   // the document's arrow keys step through moves
  const chips = [...document.querySelectorAll('#pz-chips [data-theme]')];
  const i = chips.findIndex((b) => b.dataset.theme === $('#pz-theme').value);
  const next = chips[(i + step + chips.length) % chips.length];
  next.click();
  next.focus();
});

async function fetchPuzzle() {
  const theme = $('#pz-theme').value;
  for (let i = 0; i < 3; i++) {
    const p = await api(`/api/puzzle?difficulty=${puzzleDifficulty()}&angle=${theme}`);
    if ((!P.data.puzzles.seen.includes(p.id) && p.id !== S.pz.p?.id) || i === 2) return { ...p, theme };
  }
  return null;
}

function prefetchPuzzle() {
  if (S.pz.src !== 'lichess') return;
  S.pz.next = fetchPuzzle().catch(() => null);
}

async function loadPuzzle() {
  const z = S.pz;
  const ep = ++S.epoch;
  if (z.mistake && !z.done) z.skipped.add(z.mistake.id);   // skipping rotates to the next due mistake
  Object.assign(z, { p: null, mistake: null, judge: null, judgeAnswered: false, step: 0, failed: false, done: false, pending: null, retry: false, lines: null, showing: null, practice: false });
  S.viewPly = null; S.arrows = []; S.hint = null; S.tags = {}; S.lastVerdict = null; S.busy = false;
  $('#pz-meta').innerHTML = '';
  hideBanner();
  updateEval(null);
  refreshChips();
  renderColl();
  if (z.src === 'mistakes') return loadMistake();
  if (z.src === 'judge') return loadJudge(ep);
  if (z.src === 'collection') return loadCollection(ep);
  pzStatus('', 'Loading a puzzle…');
  puzzleButtons();
  let p = null;
  try {
    const pre = z.src === 'lichess' && z.next && (await z.next);
    p = pre && pre.theme === $('#pz-theme').value ? pre : await fetchPuzzle();
    if (!p) throw new Error('No puzzles loaded');
  } catch (e) {
    if (ep !== S.epoch) return;
    pzStatus('bad', `<b>Couldn't reach Lichess.</b> ${esc(e.message)}. Check the internet connection, or train on your own mistakes meanwhile.`);
    return;
  }
  if (ep !== S.epoch || S.tab !== 'puzzles') return;
  z.next = null;
  setupPuzzle(p, ep, false);
}

// Puts a Lichess puzzle on the board. practice = replayed from My collection: no rating, no XP.
function setupPuzzle(p, ep, practice) {
  const z = S.pz;
  const g = new Chess();
  try { for (const san of p.pgn.split(' ')) g.move(san); } catch { if (practice) { pzStatus('bad', "<b>This puzzle couldn't be set up.</b>"); return; } return loadPuzzle(); }
  z.practice = practice;
  const last = g.undo();                         // replay the opponent's last move on screen
  z.p = p;
  z.color = last.color === 'w' ? 'b' : 'w';
  z.pending = { kind: 'replay', move: last.san };
  S.game = g;
  S.orient = z.color;
  S.busy = true;
  render();
  puzzleButtons();
  // the prompt card above the board already says whose move it is
  const themeName = p.theme && p.theme !== 'mix' ? $(`#pz-theme option[value="${p.theme}"]`)?.textContent : '';
  pzStatus('', `Find the best move.${themeName ? ` Theme: ${esc(themeName)}` : ''}`);
  setTimeout(() => {
    if (ep !== S.epoch) return;
    settlePuzzle();
    S.busy = false;
    render();
    puzzleButtons();
  }, 500);
  if (!practice) prefetchPuzzle();
}

// "Who is better?": the board shows the position, the side panel takes the answer (judge.js).
const Judge = createJudge({
  esc,
  addXp: (n, why) => { addXp(n, why); updateHud(); },
  onPlay: (fen, color) => startPlayFromFen(fen, color),
  onAnswer: () => { S.pz.judgeAnswered = true; pzStatus('', 'Read what stands out, then Next for another position.'); refreshChips(); },
});
async function loadJudge(ep) {
  const z = S.pz;
  pzStatus('', 'Loading a position…');
  puzzleButtons();
  let item;
  try { item = await Judge.next(); } catch (e) {
    if (ep === S.epoch) pzStatus('bad', `<b>Couldn't load the positions.</b> ${esc(e.message)}`);
    return;
  }
  if (ep !== S.epoch || S.tab !== 'puzzles') return;
  z.judge = item;
  z.color = item.fen.split(' ')[1];
  S.game = new Chess(item.fen);
  S.orient = 'w';
  pzStatus('', `Who stands better here? Pick one ${narrow.matches ? 'below' : 'on the right'}.`);
  const box = $('#pz-judge');
  box.innerHTML = Judge.html();
  Judge.bind(box, loadPuzzle);
  render();
  puzzleButtons();
}

function loadMistake() {
  const z = S.pz;
  const allDue = dueMistakes();
  let due = allDue.filter((m) => !z.skipped.has(m.id));
  if (!due.length && allDue.length) { z.skipped.clear(); due = allDue; }
  if (!due.length) {
    S.game = new Chess();
    render();
    puzzleButtons();
    pzStatus('', P.data.mistakes.length
      ? '<b>No mistakes due.</b> Reviewed ones come back on a schedule. Play more games, or switch to Lichess puzzles.'
      : '<b>Your mistake deck is empty.</b> Play games in the Play tab: every mistake or blunder you make lands here, so you can fix it for good.');
    return;
  }
  startMistake(due[0], false);
}

// Sets the board up at a mistake. The game's moves before it lead in (step back with Back), so the
// opponent's last move is highlighted; the move you played is the red arrow. retry = another go at a
// mistake already done this time: nothing is scheduled and no XP is paid.
function startMistake(m, retry, head = retry ? 'Try again. ' : '') {
  const z = S.pz;
  Object.assign(z, { mistake: m, retry, step: 0, failed: false, done: false, pending: null, lines: null, showing: null });
  S.game = mistakeGame(m);
  z.base = S.game.history().length;   // ply of the mistake in S.game
  z.color = S.game.turn();
  S.orient = z.color;
  S.viewPly = null; S.hint = null; S.tags = {};
  const mine = playedMove(m);
  S.arrows = mine ? [{ from: mine.from, to: mine.to, kind: 'bad' }] : [];
  $('#pz-meta').innerHTML = '';
  render();
  puzzleButtons();
  pzStatus('', `<b>${head}You played ${esc(m.played)}${TAG_MARK[m.cls] || ''} here${mine ? ' (red arrow)' : ''}.</b> ` +
    `${z.base ? 'Their last move is highlighted. ' : ''}Find a better move.`);
}

// The game moves that led to a mistake. New deck entries carry them (ctx); older ones are looked up
// once in the saved games and reviews. Without them the board starts from the bare position.
function mistakeGame(m) {
  if (m.ctx === undefined) {
    m.ctx = null;
    for (const g of [...(P.data.games || []), ...(P.data.reviews || [])]) {
      if (!g.pgn) continue;
      const c = new Chess();
      try { c.loadPgn(g.pgn); } catch { continue; }
      const h = c.history({ verbose: true }), i = h.findIndex((x) => x.after === m.fen);
      if (i >= 0) { m.ctx = ctxOf(h, i + 1); break; }
    }
  }
  if (m.ctx) {
    try {
      const g = new Chess(m.ctx.fen);
      for (const san of m.ctx.moves) g.move(san);
      if (g.fen() === m.fen) return g;
    } catch {}
  }
  return new Chess(m.fen);
}

// After a fix or a shown solution: Stockfish's line after the better move, and what the move you
// played in the game ran into. Either can be played out on the board and stepped through.
async function mistakeLines(betterUci) {
  const z = S.pz, m = z.mistake, ep = S.epoch;
  const mine = playedMove(m);
  const lineFrom = async (uci) => {
    if (!uci) return null;
    const g = new Chess(m.fen);
    try { uciMove(g, uci); } catch { return null; }
    const r = g.isGameOver() ? null : await analyse(g.fen(), 900);
    const pv = r?.lines?.[0]?.pv || [];
    return { ucis: [uci, ...pv.slice(0, 9)], eval: r ? evalText(r.lines[0]) : g.isCheckmate() ? '#' : '' };
  };
  $('#pz-meta').innerHTML = '<p class="mx-wait">Stockfish is working out the lines…</p>';
  let better = null, yours = null;
  try { [better, yours] = await Promise.all([lineFrom(betterUci), lineFrom(mine && mine.from + mine.to + (mine.promotion || ''))]); } catch {}
  if (ep !== S.epoch || z.mistake !== m) return;
  z.lines = { better, yours };
  renderMistakeLines();
}

function renderMistakeLines() {
  const z = S.pz, l = z.lines;
  if (!l || (!l.better && !l.yours)) { $('#pz-meta').innerHTML = ''; return; }
  const row = (kind, head) => !l[kind] ? '' :
    `<button class="mx-line${z.showing === kind ? ' active' : ''}" data-mxline="${kind}"><span class="mx-head">${head}<span class="mono">${esc(l[kind].eval)}</span></span>` +
    `<span class="mx-moves mono">${esc(pvToSan(z.mistake.fen, l[kind].ucis, 10))}</span></button>`;
  $('#pz-meta').innerHTML = `<div class="mx-lines"><span class="eyebrow">Lines</span>` +
    row('better', z.found ? 'Your fix' : 'Better move') + row('yours', `Your game move ${esc(z.mistake.played)}`) +
    `<p class="mx-tip">Tap a line to play it on the board, then step with Back and Forward (or the arrow keys).</p></div>`;
}

function showMistakeLine(kind) {
  const z = S.pz, l = z.lines?.[kind];
  if (!l || S.busy) return;
  const g = mistakeGame(z.mistake);
  for (const u of l.ucis) { try { uciMove(g, u); } catch { break; } }
  S.game = g;
  z.showing = kind;
  S.tags = kind === 'yours' ? { [z.base]: z.mistake.cls } : {};
  S.arrows = [];
  setView(z.base + 1);
  renderMistakeLines();
}

$('#pz-meta').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mxline]');
  if (b) showMistakeLine(b.dataset.mxline);
});

function syncMistakeNav() {
  const on = S.tab === 'puzzles' && !!S.pz.mistake;
  $('#pz-back').classList.toggle('hidden', !on);
  $('#pz-fwd').classList.toggle('hidden', !on);
  $('#pz-retry').classList.toggle('hidden', !on || !S.pz.done);
  $('#pz-hint').classList.toggle('hidden', on && S.pz.done);
  $('#pz-solution').classList.toggle('hidden', on && S.pz.done);
  if (!on) return;
  const n = S.game.history().length, cur = S.viewPly ?? n;
  $('#pz-back').disabled = cur <= 0 || S.busy;
  $('#pz-fwd').disabled = cur >= n || S.busy;
}
$('#pz-back').addEventListener('click', () => navTo((S.viewPly ?? S.game.history().length) - 1));
$('#pz-fwd').addEventListener('click', () => navTo((S.viewPly ?? S.game.history().length) + 1));
$('#pz-retry').addEventListener('click', () => {
  if (!S.pz.mistake || S.busy) return;
  ++S.epoch;
  startMistake(S.pz.mistake, true);
});

// The move you played, from its label ("12. Nxe5" or "12... Nxe5")
function playedMove(m) {
  try { return new Chess(m.fen).move(String(m.played).split(' ').pop()); } catch { return null; }
}

async function onPuzzleMove(mv, fenBefore) {
  const z = S.pz;
  if (z.mistake) return onMistakeMove(mv, fenBefore);
  const uci = mv.from + mv.to + (mv.promotion || '');
  const expected = z.p.solution[z.step];
  if (uci === expected || z.p.accept?.includes(uci) || S.game.isCheckmate()) {
    z.step++;
    S.flash = { sq: mv.to, kind: 'good' };
    render();
    if (z.step >= z.p.solution.length || S.game.isCheckmate()) return puzzleSolved();
    sfx('good');
    pzStatus('ok', '<b>Best move.</b> Keep going.');
    S.busy = true;
    z.pending = { kind: 'reply' };
    puzzleButtons();
    const ep = S.epoch;
    setTimeout(() => {
      if (ep !== S.epoch) return;
      settlePuzzle();
      S.busy = false;
      render();
      puzzleButtons();
      pzStatus('', "What's the follow-up?");
    }, 380);
    return;
  }
  sfx('bad');
  S.flash = { sq: mv.to, kind: 'bad' };
  S.busy = true;
  render();
  puzzleFailed();
  pzStatus('bad', '<b>Not it.</b> Try again, or show the solution.');
  z.pending = { kind: 'undo' };
  puzzleButtons();
  const ep = S.epoch;
  setTimeout(() => {
    if (ep !== S.epoch) return;
    settlePuzzle();
    S.busy = false;
    render();
    puzzleButtons();
  }, 450);
}

// Finish whatever scripted step was in flight (also runs when you come back from another tab mid-step).
function settlePuzzle() {
  const z = S.pz, pend = z.pending;
  z.pending = null;
  if (!pend) return;
  if (pend.kind === 'replay') applyMove(pend.move);
  else if (pend.kind === 'reply') { applyMove(z.p.solution[z.step]); z.step++; }
  else if (pend.kind === 'undo') { S.game.undo(); S.viewPly = null; }
}

function puzzleFailed() {   // the first miss (or a hint) is what the rating counts
  const z = S.pz;
  if (z.failed) return;
  z.failed = true;
  if (z.practice) return;   // a saved puzzle replayed from My collection doesn't move the rating
  const delta = recordPuzzle(z.p, false);
  renderPuzzleStats(delta);
}

function puzzleSolved() {
  const z = S.pz;
  z.done = true;
  S.hint = null;
  puzzleButtons();
  const themes = `<div class="themes">${z.p.themes.map((t) => `<span>${esc(t.replace(/([A-Z])/g, ' $1').toLowerCase())}</span>`).join('')}</div>`;
  $('#pz-meta').innerHTML = `Puzzle ${esc(z.p.id)} · rated ${Number(z.p.rating) || '?'} · <a href="https://lichess.org/training/${encodeURIComponent(z.p.id)}" target="_blank" rel="noopener">open on Lichess</a>${themes}`;
  if (z.practice) {
    if (!z.failed) sfx('good');
    pzStatus(z.failed ? '' : 'ok', `<b>${z.failed ? 'Solved after a miss.' : 'Solved.'}</b> Press Enter for the next one in your collection.`);
  } else if (!z.failed) {
    const delta = recordPuzzle(z.p, true);
    renderPuzzleStats(delta);
    sfx('good');
    const run = P.data.puzzles.run;
    pzStatus('ok', `<b>Solved.</b> ${run > 1 ? `${run} in a row. ` : ''}Press Enter for the next one.`);
    addXp(12 + Math.min(12, (run - 1) * 2), run > 2 ? `Puzzle run ×${run}` : 'Puzzle solved');
  } else {
    pzStatus('', '<b>Solved after a miss.</b> The miss already counted. Press Enter for the next one.');
    addXp(3, 'Puzzle finished');
  }
  refreshChips();
}

function showSolution() {
  const z = S.pz;
  if (z.done || S.busy) return;
  if (z.mistake) {
    if (!z.retry) recordMistakeReview(z.mistake.id, false);
    z.done = true; z.found = false;
    const best = z.mistake.best;
    S.arrows = [...S.arrows.filter((a) => a.kind === 'bad'), { from: best.slice(0, 2), to: best.slice(2, 4), kind: 'good' }];
    S.hint = null;
    render();
    puzzleButtons();
    pzStatus('', `<b>Best was ${esc(uciToSan(z.mistake.fen, best))} (green arrow).</b> ${z.retry ? '' : 'Back tomorrow. '}Try again to play it yourself.`);
    updateHud();
    refreshChips();
    mistakeLines(best);
    return;
  }
  puzzleFailed();
  S.busy = true;
  S.hint = null;
  puzzleButtons();
  const ep = S.epoch;
  const stepOnce = () => {
    if (ep !== S.epoch) return;
    if (z.step >= z.p.solution.length) {
      S.busy = false;
      z.done = true;
      puzzleButtons();
      pzStatus('', '<b>That was the solution.</b> Step back through it with the arrow keys, or press Enter for the next puzzle.');
      refreshChips();
      return;
    }
    applyMove(z.p.solution[z.step]);
    z.step++;
    render();
    setTimeout(stepOnce, 650);
  };
  stepOnce();
}

function showHint() {
  const z = S.pz;
  if (z.done || S.busy) return;
  const target = z.mistake ? z.mistake.best : z.p.solution[z.step];
  S.hint = target.slice(0, 2);
  if (z.mistake) z.failed = true; else puzzleFailed();
  render();
  pzStatus('', `<b>Hint:</b> move the highlighted piece. ${z.mistake ? (z.retry ? '' : 'Hinted fixes come back tomorrow.') : z.practice ? '' : 'Hints count as a miss for your rating.'}`);
}

async function onMistakeMove(mv, fenBefore) {
  const z = S.pz, m = z.mistake;
  const uci = mv.from + mv.to + (mv.promotion || '');
  let ok = uci === m.best, reply = null;
  const ep = S.epoch;
  if (!ok) {
    S.busy = true;
    z.pending = { kind: 'undo' };
    puzzleButtons();
    pzStatus('', 'Checking with Stockfish…');
    try {
      const v = await judge(fenBefore, S.game.fen(), mv);
      ok = v.loss <= 8;
      reply = v.replySan;
    } catch { ok = false; }
    if (ep !== S.epoch) return;
    z.pending = null;
    S.busy = false;
  }
  if (ok) {
    z.done = true;
    S.hint = null;
    S.flash = { sq: mv.to, kind: 'good' };
    if (uci !== m.best) S.arrows = [...S.arrows.filter((a) => a.kind === 'bad'), { from: m.best.slice(0, 2), to: m.best.slice(2, 4), kind: 'alt' }];
    z.found = true;
    render();
    sfx('good');
    const how = uci === m.best ? 'The engine move.' : "That works too; blue arrow = Stockfish's first choice.";
    if (z.retry) pzStatus('ok', `<b>Fixed.</b> ${how}`);
    else {
      recordMistakeReview(m.id, !z.failed);
      const days = INTERVALS[m.box];
      pzStatus('ok', z.failed ? '<b>Got it after a miss.</b> It comes back tomorrow.'
        : `<b>Fixed.</b> ${how} Back in ${days} day${days > 1 ? 's' : ''}.`);
      if (!z.failed) addXp(15, 'Mistake fixed');
    }
    puzzleButtons();
    updateHud();
    refreshChips();
    mistakeLines(uci);
    return;
  }
  sfx('bad');
  S.flash = { sq: mv.to, kind: 'bad' };
  z.failed = true;
  S.game.undo();
  S.viewPly = null;
  render();
  puzzleButtons();
  pzStatus('bad', `<b>Still not the move.</b> ${reply ? `Stockfish would answer ${esc(mv.san)} with ${esc(reply)}. ` : ''}Look for checks, captures and threats first.`);
}

// ------------------------------------------------------------ My collection ---
// Puzzles and mistakes you star are copied into P.data.collection, so they stay even after the
// mistake deck trims or reschedules the original. Replaying one never touches rating, XP or schedule.
function coll() { return (P.data.collection ||= []); }
function collKeyNow() { return S.pz.p ? `p:${S.pz.p.id}` : S.pz.mistake ? `m:${S.pz.mistake.id}` : null; }
function isSaved(key) { return coll().some((c) => c.key === key); }
function starSvg() { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/></svg>'; }

function mistakeSnap(m) {
  mistakeGame(m);   // fills in the lead-in moves when the game can still be found
  const { id, fen, best, played, cls, ctx, date } = m;
  return { id, fen, best, played, cls, ctx: ctx || null, date };
}

function toggleSaved(key, item) {
  const list = coll(), i = list.findIndex((c) => c.key === key);
  if (i >= 0) list.splice(i, 1);
  else list.unshift({ key, at: today(), ...item });
  save();
  updateHud();
  syncStar();
  renderColl();
  return i < 0;
}

function starCurrent() {
  const z = S.pz, key = collKeyNow();
  if (!key) return;
  const item = z.p
    ? { kind: 'puzzle', p: { id: z.p.id, pgn: z.p.pgn, solution: z.p.solution, rating: z.p.rating, themes: z.p.themes || [], theme: z.p.theme } }
    : { kind: 'mistake', m: mistakeSnap(z.mistake) };
  const added = toggleSaved(key, item);
  toast(added ? '<b>Saved</b>to My collection' : '<b>Removed</b>from My collection');
}

function syncStar() {
  const key = S.tab === 'puzzles' && collKeyNow(), on = !!key && isSaved(key);
  const b = $('#pz-star');
  b.classList.toggle('hidden', !key);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Saved in My collection (click to remove)' : 'Save to My collection';
}
$('#pz-star').addEventListener('click', starCurrent);

function themeLabel(t) { return $(`#pz-theme option[value="${t}"]`)?.textContent || t.replace(/([A-Z])/g, ' $1').toLowerCase(); }
function collRows() {   // what the list shows under the current filter
  const f = S.pz.cf || 'all';
  if (f === 'deck') return P.data.mistakes.map((m) => ({ key: `m:${m.id}`, kind: 'mistake', m, deck: true }));
  return coll().filter((c) => f === 'all' || c.kind === f);
}

function renderColl() {
  const box = $('#pz-coll');
  box.classList.toggle('hidden', S.pz.src !== 'collection');
  if (S.pz.src !== 'collection') return;
  const f = S.pz.cf || 'all';
  box.querySelectorAll('[data-cf]').forEach((b) => b.classList.toggle('active', b.dataset.cf === f));
  const rows = collRows();
  const star = (key, on) => `<button class="coll-star${on ? ' on' : ''}" data-cstar="${esc(key)}" aria-pressed="${on}" title="${on ? 'Remove from' : 'Add to'} My collection">${starSvg()}</button>`;
  $('#coll-list').innerHTML = rows.length ? rows.map((c) => {
    const title = c.kind === 'puzzle'
      ? `Puzzle · rated ${Number(c.p.rating) || '?'}`
      : `${esc(c.m.played)}<span class="tag ${esc(c.m.cls)}">${TAG_MARK[c.m.cls] || ''}</span>`;
    const sub = c.kind === 'puzzle'
      ? esc((c.p.themes || []).filter((x) => !/^(short|long|veryLong|oneMove|middlegame|opening|endgame|master|masterVsMaster|superGM|advantage|crushing|equality|mate)$/.test(x)).slice(0, 3).map(themeLabel).join(', ') || 'Lichess puzzle')
      : `Your game, ${esc(c.m.date)}`;
    const cur = c.key === collKeyNow() ? ' cur' : '';
    return `<div class="coll-row${cur}"><button class="coll-play" data-cplay="${esc(c.key)}"><span class="coll-kind ${c.kind}">${c.kind === 'puzzle' ? 'Puzzle' : 'Mistake'}</span>` +
      `<span class="coll-title">${title}</span><span class="coll-sub">${sub}</span></button>${star(c.key, c.deck ? isSaved(c.key) : true)}</div>`;
  }).join('') : `<p class="coll-empty">${f === 'deck' ? 'No mistakes yet. Every mistake or blunder from your games lands here.'
    : 'Nothing saved yet. Press the star next to the board on any puzzle or mistake, or open <b>Add mistakes</b> to pick from your whole deck.'}</p>`;
}

function loadCollection(ep) {
  const z = S.pz, rows = collRows();
  if (!rows.length) {
    z.collKey = null;
    S.game = new Chess();
    render();
    puzzleButtons();
    renderColl();
    pzStatus('', (z.cf || 'all') === 'deck' ? '<b>Your mistake deck is empty.</b>' : '<b>My collection is empty.</b> Star puzzles and mistakes to keep them here.');
    return;
  }
  let it = z.collPick && rows.find((r) => r.key === z.collPick);
  if (!it) { const i = rows.findIndex((r) => r.key === z.collKey); it = rows[(i + 1) % rows.length]; }
  z.collPick = null;
  z.collKey = it.key;
  if (it.kind === 'mistake') startMistake(it.m, true, '');
  else setupPuzzle(it.p, ep, true);
  renderColl();
}

$('#pz-coll').addEventListener('click', (e) => {
  const f = e.target.closest('[data-cf]'), st = e.target.closest('[data-cstar]'), pl = e.target.closest('[data-cplay]');
  if (f) { S.pz.cf = f.dataset.cf; S.pz.collKey = null; loadPuzzle(); return; }
  if (st) {
    const key = st.dataset.cstar, m = key.startsWith('m:') && P.data.mistakes.find((x) => `m:${x.id}` === key);
    const saved = coll().find((c) => c.key === key);
    toggleSaved(key, saved || (m ? { kind: 'mistake', m: mistakeSnap(m) } : null));
    return;
  }
  if (pl) { S.pz.collPick = pl.dataset.cplay; loadPuzzle(); }
});

$('#pz-next').addEventListener('click', loadPuzzle);
$('#pz-hint').addEventListener('click', showHint);
$('#pz-solution').addEventListener('click', showSolution);
$('#walk-family').addEventListener('click', () => {
  S.eloAt = { id: `walk-${S.family.topic || S.family.id}` };
  switchTab('elo');
});
// A walkthrough's last screen sends you to that opening's Plan or Train pane.
for (const [type, pane] of [['chess:open-plan', 'plan'], ['chess:open-train', 'train']]) {
  document.addEventListener(type, (e) => {
    const f = FAMILY.get(e.detail);
    if (!f) return;
    S.flip = false;   // the walkthrough teaches your repertoire, from your side
    switchTab('openings');
    selectFamily(f);
    setOTab(pane);
    if (pane === 'train') setOpeningMode('drill');
  });
}
// A walkthrough without an opening family ends with a game against the engine from its first moves.
document.addEventListener('chess:play-from', (e) => startPlayFrom(e.detail.moves.split(' '), e.detail.side));
$('#pz-theme').addEventListener('change', () => { S.pz.next = null; $('#pz-lesson').classList.add('hidden'); loadPuzzle(); });
document.querySelectorAll('[data-psrc]').forEach((b) => b.addEventListener('click', () => {
  S.pz.src = b.dataset.psrc;
  document.querySelectorAll('[data-psrc]').forEach((x) => x.classList.toggle('active', x === b));
  $('#pz-lesson').classList.add('hidden');
  loadPuzzle();
}));

// -------------------------------------------------------------------- play ---

function setPlayNote(html) { $('#play-note').innerHTML = html; }

// The coach bubble also says whether you are still in your repertoire. "Book move" draws your own
// line's next move. It is your preparation, not Stockfish's, so it costs no XP.
const START_BOARD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
function fromPosition(g) {   // started from a set-up position (Who is better? Play it out), not move 1
  const v = g.history({ verbose: true });
  return (v.length ? v[0].before : g.fen()).split(' ')[0] !== START_BOARD;
}
// A game started with an opening picked in Play's "Next game" settings (S.pick = family id):
// Stockfish plays that opening's book replies, the coach shows your book move and explains each one,
// and once the line ends (or someone leaves it) Stockfish plays for real and the plan appears.
// Pure "mistake" lines (a blunder by the opening's own side) are never steered into.
const pickFamily = (id) => { const f = FAMILY.get(id || ''); return f && !f.source && f.lines?.length ? f : null; };
const pickable = (o) => o.kind !== 'transposition' && (inSection(o, 'line') || inSection(o, 'trap'));
function pickLines() {
  const f = S.pick && FAMILY.get(S.pick);
  if (!f || fromPosition(S.game)) return [];
  const h = S.game.history();
  return familyLines(f).filter((o) => o && pickable(o) && h.length <= o.moves.length && h.every((m, i) => o.moves[i] === m));
}
// Stockfish's book reply: main lines weigh 3, other lines 2, traps 1 (so you sometimes get to punish one).
function pickBookReply(lines = pickLines()) {
  const h = S.game.history(), w = new Map();
  for (const o of lines) {
    const m = o.moves[h.length];
    if (!m) continue;
    w.set(m, (w.get(m) || 0) + (o.kind === 'main' ? 3 : inSection(o, 'line') ? 2 : 1));
  }
  if (!w.size) return null;
  let r = Math.random() * [...w.values()].reduce((a, b) => a + b, 0);
  for (const [m, n] of w) { r -= n; if (r < 0) return m; }
  return [...w.keys()][0];
}
// Play Bots: the bot opens with its favourite families for the colour it has, any that still match.
function botBookReply() {
  if (!S.bot || fromPosition(S.game)) return null;
  const h = S.game.history();
  const lines = (S.bot.book[other(S.playColor)] || []).map((id) => FAMILY.get(id)).filter(Boolean).flatMap(familyLines)
    .filter((o) => o && pickable(o) && o.moves.length > h.length && h.every((m, i) => o.moves[i] === m));
  return pickBookReply(lines);
}
function pickNoteFor(ply) {   // the book's explanation of the move at `ply`, from a line that reached it
  const h = S.game.history();
  const o = familyLines(FAMILY.get(S.pick)).find((x) => x && x.moves.length > ply && h.slice(0, ply + 1).every((m, i) => x.moves[i] === m) && x.notes?.[ply]);
  return o ? `<b>${esc(moveLabel(ply, h[ply]))}</b>: ${esc(o.notes[ply])}` : '';
}
function pickPlan() {   // the opening is over: show the middlegame plan of the line you reached, once
  if (S.mg || !S.book.line) return;
  const o = LINE.get(S.book.line);
  if (!o || !planOf(familyOf(o))) return;
  S.mg = { line: o.id, color: S.playColor, fromPick: true };
  renderPlayPlan();
}
function fillPlayOpenings() {
  const sel = $('#play-opening');
  const fams = FAMILIES.filter((f) => pickFamily(f.id));
  const opt = (f) => `<option value="${esc(f.id)}">${esc(f.name)} (${colorName(f.side)})</option>`;
  const mine = fams.filter(isMine), rest = fams.filter((f) => !isMine(f));
  sel.innerHTML = (mine.length ? `<optgroup label="My repertoire">${mine.map(opt).join('')}</optgroup>` : '') +
    `<optgroup label="White openings">${rest.filter((f) => f.side === 'w').map(opt).join('')}</optgroup>` +
    `<optgroup label="Black openings">${rest.filter((f) => f.side === 'b').map(opt).join('')}</optgroup>`;
  const cur = P.data.settings.playOpening;
  sel.value = pickFamily(cur) ? cur : (fams.find(isMine) || fams[0])?.id || '';
  $('#play-opening-hint').classList.toggle('hidden', !sel.value);
}
$('#play-opening').addEventListener('change', (e) => {
  const f = pickFamily(e.target.value);
  P.data.settings.playOpening = f ? f.id : '';
  // you play the opening's side; pick the other colour afterwards to face it instead
  if (f) {
    S.colorPref = f.side; P.data.settings.color = f.side;
    document.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x.dataset.color === f.side));
  }
  save();
  $('#play-opening-hint').classList.toggle('hidden', !f);
  if (S.tab === 'play' && S.playStage === 'setup') toSetup();   // the board turns to your colour
});

// ------------------------------------------------- Play: what to do (rail), setup, then the game
// The rail picks a mode; the right column shows its setup until Start. Fix mistakes opens the
// mistake deck in Puzzles. A finished game offers Pick something else, which comes back here.
const RAIL_ICONS = {
  fix: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  opening: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  stockfish: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 9h6v6H9z"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  bots: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
};
const PLAY_MODES = [
  { group: 'Practise', items: [{ id: 'fix', name: 'Fix mistakes', sub: 'From your games' }] },
  { group: 'Play', items: [
    { id: 'opening', name: 'Play from an opening', sub: 'Book replies, then real play' },
    { id: 'stockfish', name: 'Play Stockfish', sub: 'Plain engine, any strength' },
    { id: 'bots', name: 'Play Bots', sub: 'Named bots by Elo' },
  ] },
];
const SETUP_TEXT = {
  opening: ['Play from an opening', 'Pick an opening. Stockfish answers from its book, then plays for real once the line ends.'],
  stockfish: ['Play Stockfish', 'The plain engine at the strength you choose.'],
  bots: ['Play Bots', 'Stockfish at a set strength, with a face and favourite openings.'],
};
const playMode = () => (SETUP_TEXT[P.data.settings.playMode] ? P.data.settings.playMode : 'bots');
const currentBot = () => botById(P.data.settings.playBot) || BOTS[1];
function renderRail() {
  const due = dueMistakes().length, mode = playMode();
  $('#play-rail').innerHTML = '<div class="rail-eyebrow">What to do</div>' + PLAY_MODES.map((g) => `<div class="rail-group">${g.group}</div>` +
    g.items.map((it) => {
      const on = it.id === mode, badge = it.id === 'fix' && due ? `<span class="rail-badge">${due}</span>` : '';
      return `<button type="button" class="rail-item${on ? ' on' : ''}" data-mode="${it.id}" title="${esc(it.name)}" aria-pressed="${on}">` +
        `<span class="rail-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${RAIL_ICONS[it.id]}</svg></span>` +
        `<span class="rail-txt"><b>${esc(it.name)}</b><small>${esc(it.sub)}</small></span>${badge}</button>`;
    }).join('')).join('');
}
function syncSetup() {
  const mode = playMode(), bot = currentBot();
  [$('#setup-title').textContent, $('#setup-sub').textContent] = SETUP_TEXT[mode];
  $('#setup-opening').classList.toggle('hidden', mode !== 'opening');
  $('#setup-elo').classList.toggle('hidden', mode === 'bots');
  $('#setup-bots').classList.toggle('hidden', mode !== 'bots');
  $('#setup-bots').innerHTML = mode !== 'bots' ? '' : BOTS.map((b) =>
    `<button type="button" class="bot" role="radio" aria-checked="${b === bot}" data-bot="${b.id}"><img src="bots/${b.id}.png" alt="">` +
    `<span class="bot-txt"><span class="bot-name"><b>${esc(b.name)}</b><span>${b.elo ?? 'Full'}</span></span>` +
    `<small>${esc(b.style)}</small><span class="plays">Plays: ${esc(b.plays)}</span></span></button>`).join('');
  $('#btn-start').textContent = mode === 'bots' ? `Play ${bot.name}${bot.elo ? ` (${bot.elo})` : ''}` : 'Start';
}
function syncStage() {
  document.body.dataset.stage = S.tab === 'play' ? (S.playStage === 'game' && S.recorded ? 'over' : S.playStage) : '';
  renderRail();
  if (S.playStage === 'setup') syncSetup();
}
function toSetup() {   // back to the mode's setup: a fresh board that waits for Start
  S.saved.play = null;
  S.epoch++;
  S.game = new Chess();
  S.pick = null; S.bot = null;
  resetPlayState();
  S.mg = null;
  renderPlayPlan();
  S.playStage = 'setup';
  const pf = playMode() === 'opening' ? pickFamily($('#play-opening').value) : null;
  S.playColor = S.colorPref === 'r' ? (pf ? pf.side : 'w') : S.colorPref;
  S.orient = S.playColor;
  hideBanner();
  setPlayNote('');
  updateEval(null);
  syncStage();
  render();
  refreshChips();
}
function openMistakeDeck() {
  S.pz.src = 'mistakes'; S.saved.puzzles = null;
  document.querySelectorAll('[data-psrc]').forEach((x) => x.classList.toggle('active', x.dataset.psrc === 'mistakes'));
  switchTab('puzzles');
}
function chooseMode(mode) {
  if (mode === 'fix') return openMistakeDeck();
  if (gameInProgress() && !confirm('Leave this game? It stays in Games as unfinished.')) return;
  P.data.settings.playMode = mode; save();
  toSetup();
}
$('#play-rail').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) chooseMode(b.dataset.mode); });
$('#setup-bots').addEventListener('click', (e) => {
  const b = e.target.closest('[data-bot]');
  if (!b) return;
  P.data.settings.playBot = b.dataset.bot; save();
  syncSetup();
});
$('#btn-start').addEventListener('click', () => newGame());

function repLinesNow() {
  const h = S.game.history();
  if (fromPosition(S.game)) return [];   // a game from a position (Who is better?) has no book
  if (S.pick) return pickLines().filter((o) => o.moves.length > 0);
  return OPENINGS.filter((o) => {
    const f = familyOf(o);
    return f && f.side === S.playColor && isMine(f) && h.length <= o.moves.length && h.every((m, i) => o.moves[i] === m);
  });
}
function syncBook() {
  const el = $('#play-book');
  if (S.tab !== 'play' || S.recorded) { el.innerHTML = ''; return; }
  const h = S.game.history(), lines = repLinesNow();
  // the family most of the matching lines belong to
  const tally = new Map();
  for (const o of lines) { const n = familyOf(o).name; tally.set(n, (tally.get(n) || 0) + 1); }
  const fams = [...tally.keys()].sort((a, b) => tally.get(b) - tally.get(a));
  const myTurn = S.game.turn() === S.playColor && !S.game.isGameOver() && S.viewPly == null;
  const next = myTurn ? [...new Set(lines.map((o) => o.moves[h.length]).filter(Boolean))] : [];
  if (S.book.shown && S.book.fen !== S.game.fen()) { S.book.shown = false; S.arrows = []; }
  if (fams.length) { S.book.ply = h.length; if (h.length) S.book.name = fams[0]; else S.book.start = true; }
  const pf = S.pick && FAMILY.get(S.pick), whose = pf && pf.side !== S.playColor ? 'the' : 'your';
  // the line whose plan fits best: the main line while it still matches, else the longest that does
  // taken back into the book: the plan card waits until the opening is over again
  if (pf && S.mg?.fromPick && lines.some((o) => o.moves.length > h.length)) { S.mg = null; renderPlayPlan(); }
  if (pf && lines.length) S.book.line = (lines.find((o) => o.kind === 'main') || lines.reduce((a, o) => (o.moves.length > a.moves.length ? o : a))).id;
  let html = '';
  if (fams.length) {
    const ended = !next.length && myTurn && lines.every((o) => o.moves.length === h.length);
    const title = h.length ? `Still in ${whose} ${esc(fams[0])}` : fams.length === 1 ? `${pf ? 'The' : 'Your'} ${esc(fams[0])} starts here` : 'Your repertoire starts here';
    html = `<b class="say-t">${title}</b>` +
      (next.length ? `<span class="small"> Next: ${next.map(esc).join(' or ')}.</span> <button class="linkish small" id="book-show" aria-pressed="${S.book.shown}">${S.book.shown ? 'Hide book move' : 'Book move'}</button>`
        : ended ? `<span class="small"> End of ${pf ? 'the book line' : 'your prepared line'}. Play on with the plan.</span>` : '');
    if (pf && h.length) {   // explain the last two book moves: yours and the reply
      const ns = [h.length - 2, h.length - 1].filter((p) => p >= 0).map(pickNoteFor).filter(Boolean);
      if (ns.length) html += ns.map((n) => `<div class="small say-why">${n}</div>`).join('');
    }
    if (pf && ended) pickPlan();
  } else if (S.book.name || S.book.start) {
    const where = S.book.ply ? `after move ${Math.ceil(S.book.ply / 2)}` : 'from move 1';
    html = `<b class="say-t">${S.book.name ? `Out of ${pf ? 'the' : 'your'} ${esc(S.book.name)} ${pf ? 'book' : 'lines'}` : 'Not in your repertoire'}</b><span class="small"> ${where}. From here ${pf ? 'Stockfish plays for real' : "it's your own plan"}.</span>`;
    if (pf && S.book.ply < h.length) {   // say what the book had at the move that left it
      const p = S.book.ply, pre = h.slice(0, p);
      const had = [...new Set(familyLines(pf).filter((o) => o && pickable(o) && o.moves.length > p && pre.every((m, i) => o.moves[i] === m)).map((o) => o.moves[p]))];
      if (had.length && had[0] !== h[p]) html += `<div class="small say-why">${S.game.history({ verbose: true })[p].color === S.playColor ? 'You' : 'Stockfish'} played ${esc(moveLabel(p, h[p]))}; the book has ${had.map((m) => esc(moveLabel(p, m))).join(' or ')}.</div>`;
    }
    if (pf) pickPlan();
  }
  el.innerHTML = html;
  S.book.next = next;
}
$('#play-book').addEventListener('click', (e) => {
  if (!e.target.closest('#book-show')) return;
  S.book.shown = !S.book.shown;
  S.book.fen = S.game.fen();
  S.arrows = S.book.shown ? S.book.next.map((san) => { const m = new Chess(S.game.fen()).move(san); return { from: m.from, to: m.to, kind: 'good' }; }) : [];
  drawArrows();
  syncBook();
  $('#book-show')?.focus();
});

function resetPlayState() {
  S.tags = {}; S.lossByPly = {}; S.verdicts = {}; S.recorded = false; S.takebacks = 0; S.peek = null; S.peeks = {};
  S.paused = false; S.busy = false; S.arrows = []; S.lastVerdict = null; S.viewPly = null;
  S.book = { name: null, start: false, ply: 0, shown: false, fen: null, next: [], line: null };
  S.gameId = S.resumeId;   // null for a new game
  S.resumeId = null;
}

// Save the Play game as it goes, from your first move: abandoned or closed, it is still in Games.
function logLiveGame() {
  if (S.recorded || !S.game.history().length) return;
  S.gameId ||= newGameId();
  recordGame({ id: S.gameId, result: 'unfinished', resigned: false, color: S.playColor, elo: S.elo, bot: S.bot?.id, oppLabel: oppLabel(), acc: null,
    takebacks: S.takebacks, peeks: Object.keys(S.peeks).length, moves: S.game.history().length, pgn: S.game.pgn(), opening: fromPosition(S.game) ? null : savedOpening(S.game), fromFen: fromPosition(S.game) || undefined });
}
function savedOpening(g) {
  const o = gameOpening(g);
  return o ? { eco: o.eco, name: o.name } : null;
}

function oppLabel(elo = S.elo, bot = S.bot) {
  if (bot) return `${bot.name} · ${bot.elo ?? 'full strength'}`;
  const max = +$('#play-elo').max;
  if (elo >= max) return 'Stockfish · full strength';
  const tier = elo < 1500 ? 'Casual' : elo < 1800 ? 'Club' : elo < 2100 ? 'Strong club' : elo < 2500 ? 'Expert' : 'Master';
  return `${tier} · ${elo}`;
}

function gameInProgress() {
  return S.tab === 'play' && !S.recorded && S.game.history().length > 0 && !S.game.isGameOver();
}

function resumePlay() {
  const saved = S.saved.play;
  S.saved.play = null;
  if (!saved || saved.game.isGameOver() || saved.game.history().length === 0 || saved.recorded) return toSetup();
  S.game = saved.game; S.tags = saved.tags; S.verdicts = saved.verdicts || {}; S.bot = saved.bot || null;
  if (saved.elo) S.elo = saved.elo;
  S.custom = !!saved.custom;
  S.playStage = 'game'; syncStage(); S.lossByPly = saved.lossByPly; S.lastVerdict = saved.verdict; S.recorded = false; S.takebacks = saved.takebacks || 0; S.peek = null; S.peeks = saved.peeks || {};
  S.orient = S.playColor; S.arrows = []; S.viewPly = null;
  S.mg = saved.mg || null;
  S.pick = saved.pick || null;
  if (saved.book) S.book = saved.book;
  renderPlayPlan();
  setPlayNote('Game resumed.');
  render();
  afterPositionChange();
}

function newGame() {
  S.learnPlay = null;
  S.saved.play = null;
  S.epoch++;
  S.game = new Chess();
  const mode = playMode();
  const pf = mode === 'opening' ? pickFamily($('#play-opening').value || P.data.settings.playOpening) : null;
  S.pick = pf ? pf.id : null;
  S.bot = mode === 'bots' ? currentBot() : null;
  S.custom = false;
  S.elo = S.bot ? (S.bot.elo ?? +$('#play-elo').max) : +$('#play-elo').value;
  S.playColor = S.colorPref === 'r' ? (pf ? pf.side : Math.random() < 0.5 ? 'w' : 'b') : S.colorPref;
  S.orient = S.playColor;
  resetPlayState();
  S.mg = null;
  S.playStage = 'game'; syncStage();
  renderPlayPlan();
  hideBanner();
  updateEval(null);
  const opening = pf ? (pf.side === S.playColor ? ` Opening: <b>${esc(pf.name)}</b>. Stockfish answers from the book; "Book move" shows yours.` : ` You are facing the <b>${esc(pf.name)}</b>: Stockfish plays it from the book.`) : '';
  setPlayNote(`You have ${colorName(S.playColor)} against ${oppLabel()}.${opening} ${S.coachOn ? 'The coach checks every move.' : 'Coach is off; accuracy is still scored.'}`);
  render();
  refreshChips();
  afterPositionChange();
}

function afterPositionChange() {
  if (gameOver()) return;
  if (S.game.turn() !== S.playColor) return engineReply();
  const fen = S.game.fen();   // prefetch so the verdict is instant
  analyse(fen).then((r) => { if (S.game.fen() === fen) updateEval(r.lines[0]); }).catch(() => {});
  if (S.tab === 'play' && !isStatic() && peekAllowed()) peekSearches(fen).catch(() => {});   // so Show Stockfish's move is instant
}

function accuracy(lossByPly = S.lossByPly, peeks = S.peeks) {   // a move you were shown is not your move
  const losses = Object.entries(lossByPly).filter(([ply]) => !peeks[ply]).map(([, l]) => l);
  if (!losses.length) return null;
  return Math.round(losses.reduce((a, l) => a + moveAccuracy(l), 0) / losses.length);
}

function gameOver() {
  const g = S.game;
  if (!g.isGameOver()) return false;
  let msg, result;
  if (g.isCheckmate()) {
    result = g.turn() === S.playColor ? 'loss' : 'win';
    msg = result === 'win' ? 'Checkmate. You win.' : 'Checkmate. Stockfish wins.';
  } else {
    result = 'draw';
    msg = g.isStalemate() ? 'Stalemate. Draw.' : g.isThreefoldRepetition() ? 'Draw by repetition.'
      : g.isInsufficientMaterial() ? 'Draw: insufficient material.' : 'Draw by the 50-move rule.';
  }
  if (S.tab === 'play') finishGame(result, msg, false);
  return true;
}

async function finishGame(result, msg, resigned) {
  if (S.recorded) return;
  S.recorded = true;
  const learnKey = S.learnPlay;   // Learn's Play it out: read before the awaits below
  S.learnPlay = null;
  if (S.peek) { S.peek = null; S.arrows = []; drawArrows(); }
  syncPeek();
  const ep = S.epoch;
  // snapshot now: a new game or tab switch while we wait must not lose this one
  const peeks = Object.keys(S.peeks).length;
  const snap = { game: S.game, tags: S.tags, lossByPly: S.lossByPly, verdicts: S.verdicts, color: S.playColor, elo: S.elo, opp: oppLabel(), takebacks: S.takebacks, peeks: S.peeks, id: S.gameId };
  await waitForJudging();
  const acc = accuracy(snap.lossByPly, snap.peeks);
  const counts = { inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const t of Object.values(snap.tags)) counts[t]++;
  const myMoves = Object.keys(snap.lossByPly).length;
  const fromFen = fromPosition(snap.game);
  if (learnKey) Learn.mark(learnKey, 'play');
  recordGame({ id: snap.id, opening: fromFen ? null : savedOpening(snap.game), result, resigned, color: snap.color, elo: snap.elo, bot: S.bot?.id, oppLabel: snap.opp, acc, counts, takebacks: snap.takebacks, peeks, moves: snap.game.history().length, pgn: snap.game.pgn(), fromFen: fromFen || undefined });
  // XP for finished games only: resigning or a very short game pays nothing, take-backs and looking at Stockfish's move halve it
  let xp = !resigned && myMoves >= 10 ? 15 + (result === 'win' ? 25 : result === 'draw' ? 10 : 0) + Math.round((acc || 0) / 10) : 0;
  if (snap.takebacks || peeks) xp = Math.floor(xp / 2);
  if (fromFen) xp = 0;   // practice from a set-up position, often a won one: no XP
  if (xp) addXp(xp, result === 'win' ? 'Game won' : 'Game finished');
  updateHud();
  if (S.tab === 'games') paintGames();
  if (ep !== S.epoch || S.tab !== 'play') return;
  sfx(result === 'win' ? 'good' : result === 'loss' ? 'bad' : 'move');
  syncStage();   // the rail's Fix mistakes count may have gone up; Resign and Take back go
  const actions = [
    [S.custom ? 'New game' : S.bot ? `Rematch ${S.bot.name}` : 'Rematch', newGame, true],
    ['Review the game', () => Review.reviewGame(snap.game.pgn(), snap.color)],
    ['Show my worst move', () => showWorstMove(snap)],
    ['Show my best move', () => showBestMove(snap)],
    ['Pick something else', toSetup],
  ];
  banner(result === 'loss' ? 'bad' : 'ok',
    `<b>${msg}</b>${xpNote(resigned, myMoves, snap.takebacks, peeks)}
     <div class="summary two">
       <div><b>${acc ?? '–'}${acc === null ? '' : '%'}</b><span>Accuracy</span></div>
       <div><b>+${xp}</b><span>XP</span></div>
     </div>
     <div class="sum-rows"><div><span>Inaccuracies</span><b>${counts.inaccuracy}</b></div><div><span>Mistakes</span><b>${counts.mistake}</b></div><div><span>Blunders</span><b>${counts.blunder}</b></div></div>`, actions);
  setPlayNote('');
  updateHud();
}

// Game over: put a move of yours on the board. Worst = the one that cost the most (red arrow, with
// Stockfish's better move in green). Best = of your out-of-book moves that matched Stockfish's top
// choice, the one where the next-best move was furthest behind (multipv 2 on the aux lane).
function myPlies(snap) {
  const n = snap.game.history().length;
  return Object.keys(snap.lossByPly).map(Number).filter((p) => p < n);
}
function showGameMove(snap, ply, arrows, note) {
  if (S.game !== snap.game || S.tab !== 'play') return;
  setView(ply);
  S.arrows = arrows;
  drawArrows();
  setPlayNote(note);
}
function showWorstMove(snap) {
  const worst = myPlies(snap).sort((a, b) => snap.lossByPly[b] - snap.lossByPly[a])[0];
  if (worst === undefined) return toast('<b>No moves yet</b>Play a few moves first.');
  const h = snap.game.history({ verbose: true })[worst], v = snap.verdicts[worst];
  const small = snap.lossByPly[worst] < 5;
  const arrows = [{ from: h.from, to: h.to, kind: 'bad' }];
  if (v?.bestUci) arrows.push({ from: v.bestUci.slice(0, 2), to: v.bestUci.slice(2, 4), kind: 'good' });
  showGameMove(snap, worst, arrows, `<b>Your worst move: ${esc(moveLabel(worst, h.san))}</b> ${small ? `Nothing serious: it gave away only ${Math.round(snap.lossByPly[worst])}% winning chances.${v?.bestSan ? ` Stockfish preferred <b>${esc(v.bestSan)}</b>.` : ''}` : v ? verdictCost(v) : ''}`);
}
async function showBestMove(snap) {
  const hist = snap.game.history({ verbose: true }), lastBook = gameOpening(snap.game)?.lastBook ?? -1;
  let mine = myPlies(snap).filter((p) => p > lastBook);
  if (!mine.length) mine = myPlies(snap);   // the whole game was book: pick from all of it
  let cands = mine.filter((p) => snap.verdicts[p]?.cls === 'best').slice(-10);
  if (!cands.length) cands = mine.sort((a, b) => snap.lossByPly[a] - snap.lossByPly[b]).slice(0, 1);
  if (!cands.length) return toast('<b>No moves yet</b>Play a few moves first.');
  setPlayNote('Finding your best move…');
  const lane = isStatic() ? 'main' : 'aux';
  const win = (l) => (snap.color === 'w' ? winPct(l) : 100 - winPct(l));
  const scored = await Promise.all(cands.map(async (p) => {
    const r = await analyse(hist[p].before, 500, 2, lane).catch(() => null);
    return { p, gap: r && r.lines.length > 1 ? win(r.lines[0]) - win(r.lines[1]) : 0 };
  }));
  const best = scored.sort((a, b) => b.gap - a.gap)[0], h = hist[best.p];
  const top = snap.verdicts[best.p]?.cls === 'best';
  const why = !top ? 'Your most accurate move after the opening.'
    : best.gap >= 10 ? `Stockfish's top choice, and the only good one: the next-best move was ${Math.round(best.gap)}% worse.`
    : "Stockfish's top choice.";
  showGameMove(snap, best.p, [{ from: h.from, to: h.to, kind: 'good' }], `<b>Your best move: ${esc(moveLabel(best.p, h.san))}</b> ${why}`);
}

function xpNote(resigned, myMoves, takebacks, peeks) {
  const helped = [takebacks && `${takebacks} take-back${takebacks > 1 ? 's' : ''}`, peeks && `${peeks} Stockfish move${peeks > 1 ? 's' : ''} shown`].filter(Boolean).join(', ');
  const why = resigned ? 'Resigned games earn no XP.' : myMoves < 10 ? 'Short games (under 10 of your moves) earn no XP.'
    : helped ? `${helped}: XP halved.` : '';
  return why ? `<br><span class="small">${why}</span>` : '';
}

// Show Stockfish's move: an arrow on the board plus why it works. It always asks for the
// full-strength analyser, not the Elo-limited opponent. The move itself comes from the same search
// as judge() (multipv 1), so playing it is then marked as Stockfish's top choice.
function peekAllowed() {
  return S.tab === 'play' && S.viewPly === null && !S.busy && !S.paused && !S.recorded
    && !S.game.isGameOver() && S.game.turn() === S.playColor;
}

function syncPeek() {
  if (S.peek && S.peek.fen !== S.game.fen()) S.peek = null;
  const p = S.peek, btn = $('#btn-sf'), card = $('#sf-card');
  btn.textContent = p ? "Hide Stockfish's move" : "Show Stockfish's move";
  btn.setAttribute('aria-pressed', String(!!p));   // drawn as a checkbox row
  btn.disabled = !p && !peekAllowed();
  $('#sf-note').classList.toggle('hidden', !!p || !peekAllowed());
  card.classList.toggle('hidden', !p);
  if (!p) { card.innerHTML = ''; return; }
  if (p.rendered) return;
  p.rendered = !!p.reasons || !!p.error;
  if (p.error) { card.innerHTML = `<p class="muted">Stockfish didn't answer: ${esc(p.error)}</p>`; return; }
  if (!p.reasons) { card.innerHTML = '<p class="muted">Stockfish is thinking…</p>'; return; }
  card.innerHTML = `<div class="study-move"><b>${esc(p.san)}</b><span class="eng best" title="White's view">${esc(p.evalText)}</span></div>` +
    `<ul class="sf-why">${p.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` +
    (p.line ? `<div class="sf-line"><span class="eyebrow">Likely play</span><span>${esc(p.line)}</span></div>` : '') +
    '<div class="actions"><button id="sf-ask">Ask the coach to explain more</button></div>';
  $('#sf-ask').onclick = () => ask(`Why does ${p.san} work in this position? Explain the idea, using Stockfish's line.`);
}

// The searches behind Show Stockfish's move. The move itself is the analyser's multipv-1 search
// (the same one judge() and the eval prefetch use); the alternatives and the threat checks run on
// the aux lane, beside it. afterPositionChange() starts all of this on your turn, so the button
// usually answers from cache. The hosted version has one WASM engine, so it stays on one lane.
const peekLine = (main) => (main.lines[0].pv?.[0] === main.bestmove ? main.lines[0] : { ...main.lines[0], pv: [main.bestmove] });
function peekSearches(fen) {
  const lane = isStatic() ? 'main' : 'aux';
  const main = analyse(fen, 700, 1), wide = analyse(fen, 900, 3, lane);
  const threatOf = async (f) => {
    const pass = passFen(f);
    return pass ? threatIn(pass, await analyse(pass, 500, 1, lane).catch(() => null)) : null;
  };
  const now = threatOf(fen);   // needs no move, so it starts at once
  const next = main.then((m) => {
    if (!m.bestmove || !m.lines[0]) throw new Error('no move found');
    const afterFen = new Chess(fen);
    uciMove(afterFen, m.bestmove);
    return threatOf(afterFen.fen());
  });
  return Promise.all([main, wide, now, next]).then(([m, w, threatNow, threatNext]) => ({ main: m, wide: w, threatNow, threatNext }));
}

async function togglePeek() {
  if (S.peek) {
    S.peek = null; S.arrows = [];
    drawArrows();
    return syncPeek();
  }
  if (!peekAllowed()) return;
  const fen = S.game.fen(), ply = S.game.history().length, ep = S.epoch, me = S.playColor;
  const peek = S.peek = { fen };
  syncPeek();
  const stale = () => ep !== S.epoch || S.peek !== peek;
  try {
    const { main, wide, threatNow, threatNext } = await peekSearches(fen);
    const best = main.bestmove, line = peekLine(main);
    if (stale()) return;
    const winOf = (l) => (me === 'w' ? winPct(l) : 100 - winPct(l));
    const next = wide.lines.find((l) => l.pv?.[0] && l.pv[0] !== best);
    peek.san = uciToSan(fen, best);
    peek.evalText = evalText(line);
    peek.reasons = explainMove({
      fen, line, winNow: winOf(line), threatNow, threatNext,
      last: S.game.history({ verbose: true }).at(-1) || null,
      alt: next ? { san: uciToSan(fen, next.pv[0]), evalText: evalText(next), gap: Math.max(0, winOf(line) - winOf(next)) } : null,
    });
    peek.line = pvToSan(fen, line.pv, 8);
    S.peeks[ply] = true;   // counted only once it has actually been shown
    S.arrows = [{ from: best.slice(0, 2), to: best.slice(2, 4), kind: 'good' }];
    drawArrows();
  } catch (e) {
    if (stale()) return;
    peek.error = e.message;
  }
  syncPeek();
}

// The moves (up to 8 plies) before ply n of a verbose history, so a deck entry can replay its lead-in
function ctxOf(h, n) {
  const from = Math.max(0, n - 8);
  return n > 0 && h[from] ? { fen: h[from].before, moves: h.slice(from, n).map((x) => x.san) } : null;
}
let judging = Promise.resolve();
function waitForJudging() { return judging.catch(() => {}); }

async function onPlayMove(mv, fenBefore) {
  logLiveGame();
  const ep = S.epoch;
  const ply = S.game.history().length - 1;
  const fenAfter = S.game.fen();
  const game = S.game, tags = S.tags, losses = S.lossByPly, verdicts = S.verdicts;
  const p = judge(fenBefore, fenAfter, mv).then((v) => {
    const h = game.history({ verbose: true })[ply];
    if (!h || h.before !== fenBefore || h.san !== mv.san) return null;   // move taken back
    losses[ply] = v.loss;
    verdicts[ply] = v;
    if (['inaccuracy', 'mistake', 'blunder'].includes(v.cls)) tags[ply] = v.cls;
    if ((v.cls === 'mistake' || v.cls === 'blunder') && v.bestUci) addMistake({ fen: fenBefore, best: v.bestUci, played: v.label, cls: v.cls, ctx: ctxOf(game.history({ verbose: true }), ply) });
    return v;
  });
  judging = p;
  if (game.isGameOver()) {   // your move ended it: record it now, not after the coach's pause or a tab switch
    S.busy = false;
    gameOver();
    return;
  }
  if (!S.coachOn) {
    p.then((v) => { if (v) { S.lastVerdict = v; render(); refreshChips(); updateHud(); } }).catch(() => {});
    if (!gameOver()) engineReply();
    return;
  }
  S.busy = true;
  setPlayNote(S.comments ? 'Coach is checking your move…' : '');
  try {
    const v = await p;
    if (!v || ep !== S.epoch) return;
    S.lastVerdict = v;
    updateEval(v.afterLine);
    render();
    refreshChips();
    updateHud();
    if (v.cls === 'mistake' || v.cls === 'blunder') {
      S.busy = false;
      S.paused = true;
      sfx('bad');
      setPlayNote('Game paused: the coach caught something. It is saved to your mistake deck.');
      banner('bad stop', stopCard(v), [
        ['Take back', takeBack, true],
        ['Show better move', () => { S.arrows = [{ from: v.from, to: v.to, kind: 'bad' }, ...(v.bestUci ? [{ from: v.bestUci.slice(0, 2), to: v.bestUci.slice(2, 4), kind: 'good' }] : [])]; drawArrows(); }],
        ['Ask the coach why', () => ask(`Why is ${v.label} a ${v.cls}? What was I missing, and why is ${v.bestSan || 'the engine move'} better?`)],
        ['Play on', () => { S.paused = false; hideBanner(); S.arrows = []; drawArrows(); engineReply(); }],
      ]);
      return;
    }
    if (v.cls === 'inaccuracy' && S.comments) banner('warn', verdictText(v));
    else hideBanner();
    const acc = accuracy();
    setPlayNote(S.comments ? verdictText(v) + (acc !== null ? `<br><span class="muted small">Accuracy so far: ${acc}%</span>` : '') : '');
  } catch (e) {
    if (ep !== S.epoch) return;
    setPlayNote(`Coach unavailable: ${esc(e.message)}`);
  }
  S.busy = false;
  if (!gameOver()) engineReply();
}

async function engineReply() {
  if (gameOver()) return;
  const ep = S.epoch;
  S.busy = true;
  const started = Date.now();
  try {
    const movetime = Math.round(300 + (S.elo - 1320) / 2);
    const book = S.pick ? pickBookReply() : S.bot ? botBookReply() : null;   // the opening you picked, or the bot's own: book replies first
    const r = book ? { bestmove: book } : await api('/api/move', { fen: S.game.fen(), elo: S.elo, movetime });
    const wait = 350 - (Date.now() - started);   // a beat, so instant replies don't feel robotic
    if (wait > 0) await new Promise((res) => setTimeout(res, wait));
    if (ep !== S.epoch) return;
    if (r.bestmove) applyMove(r.bestmove);
    if (S.gameId) logLiveGame();
  } catch (e) {
    if (ep !== S.epoch) return;
    S.busy = false;
    banner('bad', `Stockfish didn't answer: ${esc(e.message)}`, [['Retry', () => { hideBanner(); engineReply(); }, true]]);
    return;
  }
  S.busy = false;
  render();
  afterPositionChange();
}

function resign() {
  if (!gameInProgress()) return;
  if (!confirm('Resign this game? It counts as a loss.')) return;
  S.epoch++;
  S.busy = false; S.paused = false;
  finishGame('loss', 'You resigned.', true);
}

// ----------------------------------------------------------------- analyze ---

async function runAnalysis() {
  const ep = ++S.anaEpoch;
  if (S.review) return Review.sync();
  const g = viewGame();
  const fen = g.fen();
  const box = $('#lines');
  if (g.isGameOver()) {
    box.textContent = g.isCheckmate() ? 'Checkmate.' : 'Draw.';
    S.arrows = []; drawArrows();
    labelPlayed(g, null, ep).catch(() => {});
    return;
  }
  box.innerHTML = '<div class="muted small">Stockfish is thinking…</div>';
  try {
    const r = await analyse(fen, 1200, 3);
    if (ep !== S.anaEpoch || S.tab !== 'analyze') return;
    fillLines(box, fen, r, (line) => {
      if (S.viewPly !== null || !line.pv || !line.pv[0]) return;
      applyMove(line.pv[0]);
      S.arrows = [];
      render();
      runAnalysis();
    });
    S.arrows = r.lines.slice(0, 2).filter((l) => l.pv && l.pv[0])
      .map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), kind: i === 0 ? 'good' : 'alt' }));
    drawArrows();
    updateEval(r.lines[0]);
    labelPlayed(g, r, ep).catch(() => {});
  } catch (e) {
    if (ep === S.anaEpoch) box.textContent = `Engine error: ${e.message}`;
  }
}

// One row per Stockfish line: its symbol, whether it mates, and the moves. With onPick the rows are
// the free board's, which also key each line to its arrow.
function fillLines(box, fen, r, onPick) {
  const marks = lineQuality(r.lines, fen);
  box.classList.remove('stale');
  box.replaceChildren(...r.lines.map((line, i) => {
    const row = document.createElement(onPick ? 'button' : 'div');
    row.className = 'line';
    const key = onPick && i < 2 ? arrowKey(i === 0 ? 'good' : 'alt') : '';
    const plies = line.mate ? Math.max(10, 2 * Math.abs(line.mate)) : 10;   // a mating line reads through to the mate
    row.innerHTML = `<span class="ev">${evalText(line)}</span><span class="rv-badge ${marks[i]}" title="${LABEL[marks[i]]}">${MARK[marks[i]]}</span><span class="line-moves">${key}${matePill(line)}${pvToSan(fen, line.pv || [], plies)}</span>`;
    if (onPick) row.onclick = () => onPick(line);
    return row;
  }));
}

// The free board's move symbol: the move that led here, judged once Stockfish has seen both sides of it.
async function labelPlayed(g, after, ep) {
  const hist = g.history({ verbose: true }), moves = hist.slice(-2);
  if (!moves.length) return;
  const [before, eco] = await Promise.all([Promise.all(moves.map((m) => analyse(m.before, 1200, 3))), ecoReady]);
  if (ep !== S.anaEpoch || S.review || S.tab !== 'analyze') return;
  S.tags[hist.length - 1] = labelMove(moves, [...before, after], eco).cls;
  const info = gameOpening();
  renderMoves(info ? info.book : new Set());
  freeBadge();
}

function freeBadge() {
  const k = S.viewPly ?? S.game.history().length, cls = S.tags[k - 1];
  if (cls && k) badgeOn(S.game.history({ verbose: true })[k - 1].to, cls);
}

$('#btn-load').addEventListener('click', () => {
  const text = $('#load-text').value.trim();
  if (!text) return;
  const g = new Chess();
  let isGame = false;
  try {
    if (/^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7} [wb] /.test(text)) g.load(text);
    else { g.loadPgn(text); isGame = g.history().length > 0; }
  } catch (e) {
    $('#lines').textContent = `Could not load: ${e.message}`;
    return;
  }
  S.game = g; S.tags = {}; S.selected = null; S.viewPly = null; S.boardColor = null;
  render();
  runAnalysis();
  if (isGame) Review.offerSave(text); else Review.show('home');
});

function copy(text, what) {
  navigator.clipboard.writeText(text).then(() => toast(`<b>Copied</b>${what}`), () => toast(`<b>Copy failed</b>${what}`));
}
$('#btn-copyfen').addEventListener('click', () => copy(viewGame().fen(), 'FEN'));
$('#btn-copypgn').addEventListener('click', () => copy(S.game.pgn(), 'PGN'));

// ---------------------------------------------------------------- controls ---

function pruneTags() {   // drop ?/?? marks for plies that are no longer on the board
  const n = S.game.history().length;
  for (const k of Object.keys(S.tags)) if (+k >= n) delete S.tags[k];
  for (const k of Object.keys(S.lossByPly)) if (+k >= n) delete S.lossByPly[k];
  for (const k of Object.keys(S.verdicts)) if (+k >= n) delete S.verdicts[k];
}

function takeBack() {
  if (S.tab === 'puzzles' || S.tab === 'progress' || S.tab === 'games' || (S.tab === 'analyze' && S.review)) return;
  if (S.tab === 'play' && S.recorded) return;
  if (S.tab === 'openings' && S.lineDone) return;   // finished lines are recorded; use Again
  if (studying()) return S.whatIf ? exitWhatIf() : studyGo(S.game.history().length - 1);
  if (S.game.history().length === 0) return;   // nothing to undo; don't cancel a pending first reply
  if (S.tab === 'play') S.takebacks++;
  S.epoch++;
  S.busy = false; S.paused = false; S.arrows = []; S.selected = null; S.viewPly = null;
  hideBanner();
  if (S.tab === 'analyze') {
    S.game.undo();
    pruneTags();
    render();
    return runAnalysis();
  }
  const mine = S.tab === 'openings' ? mySide() : S.playColor;
  S.game.undo();
  while (S.game.history().length && S.game.turn() !== mine) S.game.undo();
  pruneTags();
  for (const k of Object.keys(S.peeks)) if (+k >= S.game.history().length) delete S.peeks[k];   // the take-back already halves XP
  if (S.tab === 'play' && S.gameId) {   // no move of yours left on the board: there is no game to keep
    if (S.game.history().length < (S.playColor === 'w' ? 1 : 2)) { removeGame(S.gameId); S.gameId = null; }
    else logLiveGame();
  }
  if (S.lastVerdict) S.lastVerdict.takenBack = true;
  render();
  if (S.tab === 'openings') openingStep();
  else { setPlayNote('Took back. Your move.'); afterPositionChange(); }
}

function flip() {
  S.orient = S.orient === 'w' ? 'b' : 'w';
  render();
  updateEval(S.evalLine);
}

function restart() {
  if (S.tab === 'openings') startOpening();
  else if (S.tab === 'play') { if (!gameInProgress() || confirm('Start a new game? This one stays in Games as unfinished.')) newGame(); }
  else if (S.tab === 'puzzles') loadPuzzle();
  else if (S.tab === 'analyze') { if (S.review) Review.exit(); S.game = new Chess(); S.tags = {}; S.arrows = []; S.viewPly = null; S.boardColor = null; render(); runAnalysis(); Review.dropAsk(); Review.show(); }
}

$('#btn-undo').addEventListener('click', takeBack);
$('#btn-flip').addEventListener('click', flip);
$('#btn-reset').addEventListener('click', restart);
const navEnd = () => (studying() ? S.opening.moves.length : S.game.history().length);
$('#nav-first').addEventListener('click', () => navTo(0));
$('#nav-prev').addEventListener('click', () => navTo((S.viewPly ?? S.game.history().length) - 1));
$('#nav-next').addEventListener('click', () => navTo((S.viewPly ?? S.game.history().length) + 1));
$('#nav-last').addEventListener('click', () => navTo(navEnd()));
$('#live-pill').addEventListener('click', () => setView(S.game.history().length));

function syncToolButtons() {
  const t = S.tab;
  $('#btn-undo').classList.toggle('hidden', t === 'puzzles' || t === 'progress' || t === 'games' || studying() || (t === 'analyze' && !!S.review));
  $('#btn-reset').classList.toggle('hidden', t === 'puzzles' || t === 'progress' || t === 'games');   // puzzles: Next puzzle skips
  $('#moves-card').classList.toggle('hidden', t === 'progress');
}

// Phones: the bottom bar's More sheet holds Lessons, Games, Progress, and the header's streak,
// goal, sound and theme (moved there so the phone header keeps only the level).
function setMore(open) {
  $('#more-sheet').hidden = !open;
  $('#more-btn').setAttribute('aria-expanded', String(open));
}
$('#more-btn').addEventListener('click', () => setMore($('#more-sheet').hidden));
$('#more-sheet').addEventListener('click', (e) => { if (e.target.closest('.tab')) setMore(false); });   // also when it is the current tab
document.addEventListener('click', (e) => { if (!$('#more-sheet').hidden && !e.target.closest('#more-sheet, #more-btn')) setMore(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#more-sheet').hidden) { setMore(false); $('#more-btn').focus(); } });
function placeHud() {
  (narrow.matches ? $('#more-hud') : $('.hud')).appendChild($('#hud-extra'));
  if (!narrow.matches) setMore(false);
}
narrow.addEventListener('change', placeHud);
placeHud();

function switchTab(tab, reset = true) {
  if (S.tab === tab && reset) return;
  if (S.tab === 'analyze' && tab !== S.tab) Review.dropAsk();
  if (S.tab === 'analyze' && tab !== S.tab && S.review) { Review.leave(); S.tags = {}; S.arrows = []; }
  if ((S.tab === 'play' || S.tab === 'puzzles') && tab !== S.tab) {
    // keep this game to come back to; other tabs work on a copy
    if (S.tab === 'play') S.saved.play = { game: S.game, tags: S.tags, lossByPly: S.lossByPly, verdicts: S.verdicts, verdict: S.lastVerdict, recorded: S.recorded, takebacks: S.takebacks, peeks: S.peeks, mg: S.mg, pick: S.pick, bot: S.bot, elo: S.elo, custom: S.custom, book: S.book };
    else S.saved.puzzles = S.game;
    S.game = cloneGame(S.game);
    S.tags = { ...S.tags }; S.lossByPly = {};
  }
  if (tab === 'games' && S.tab !== 'games') S.beforeGames = { game: S.game, tags: S.tags, boardColor: S.boardColor, orient: S.orient };
  else if (S.tab === 'games' && tab !== 'games' && S.beforeGames) {   // Games borrows the board: give it back
    ({ game: S.game, tags: S.tags, boardColor: S.boardColor, orient: S.orient } = S.beforeGames);
    S.beforeGames = null;
  }
  S.tab = tab;
  syncPage();
  syncStage();
  const navTab = ['openings', 'rep', 'elo'].includes(tab) ? 'learn' : tab;   // Learn holds the Openings, Repertoire and Lessons screens
  document.querySelectorAll('.tab').forEach((b) => {
    const on = b.dataset.tab === navTab;
    b.classList.toggle('active', on);
    if (b.closest('.tabs')) b.setAttribute('aria-selected', String(on));
    else if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $('#more-btn').classList.toggle('active', ['analyze', 'games', 'progress'].includes(tab));
  setMore(false);
  if (narrow.matches) $('.layout').scrollTop = 0;   // phones share one scroller: a new tab starts at its top
  for (const t of ['learn', 'openings', 'puzzles', 'play', 'games', 'analyze', 'progress', 'elo', 'rep']) $(`#panel-${t}`).classList.toggle('hidden', t !== tab);
  S.epoch++;
  S.busy = false; S.paused = false; S.selected = null; S.hint = null; S.viewPly = null; S.whatIf = null;
  hideBanner();
  syncToolButtons();
  refreshChips();
  if (!reset) return;
  if (tab === 'openings') startOpening();
  else if (tab === 'learn') { S.arrows = []; Learn.open(); }
  else if (tab === 'play') { fillPlayOpenings(); resumePlay(); }
  else if (tab === 'puzzles') {
    renderPuzzleStats();
    if (S.saved.puzzles && (S.pz.p || S.pz.mistake || S.pz.judge)) {
      S.game = S.saved.puzzles; S.saved.puzzles = null;
      S.orient = S.pz.color; S.arrows = []; S.tags = {};   // Analyze may have put its symbols on the copy
      settlePuzzle();   // finish a reply/undo that the tab switch interrupted
      render(); puzzleButtons();
    } else loadPuzzle();
  } else if (tab === 'analyze') { Review.restore(); S.arrows = []; render(); runAnalysis(); Review.show(); }
  else if (tab === 'elo') { openEloLessons($('#panel-elo'), S.eloAt); S.eloAt = null; }   // has its own board; the main layout is hidden
  else if (tab === 'rep') Rep.open();   // own mini board too
  else if (tab === 'games') openGames();
  else { S.arrows = []; render(); renderProgress($('#panel-progress'), OPENINGS, () => { checkGoal(); updateHud(); paintProgressExtras(); }, openLoggedGame, () => switchTab('games'), repProgress()); paintProgressExtras(); }
}

// Games tab: the chosen game sits on the main board, and the arrow keys step through it.
function showSavedGame(g) {
  S.gameSel = g?.id ?? null;
  const game = new Chess();
  if (g) try { game.loadPgn(g.pgn); } catch { toast('<b>Could not open</b>that game'); }
  S.game = game; S.tags = {}; S.lastVerdict = null; S.arrows = []; S.viewPly = null; S.selected = null;
  if (g) S.orient = g.color;
  updateEval(null);
  render();
}

function openGames() {
  const games = P.data.games;
  showSavedGame(games.find((g) => g.id === S.gameSel) || games[0]);
  paintGames();
}

// Carry on a game left unfinished, against the same opponent, under the same record.
function continueSavedGame(g) {
  if (S.saved.play && !S.saved.play.recorded && S.gameId === g.id) return switchTab('play');   // it is simply parked
  const c = new Chess();
  try { c.loadPgn(g.pgn); } catch { toast('<b>Could not open</b>that game'); return; }
  S.resumeId = g.id;
  startPlayFrom(c.history(), g.color, null, { elo: g.elo || undefined, bot: botById(g.bot) });
  S.resumeId = null;   // the start was cancelled, or already used
}

function paintGames() {
  renderGames($('#panel-games'), {
    selected: () => S.gameSel,
    onSelect: showSavedGame,
    onContinue: continueSavedGame,
    onAnalyze: (g) => openLoggedGame(g.pgn, g.color),
    onReview: (g) => Review.reviewGame(g.pgn, g.color),
    onCopy: (g) => copy(g.pgn, 'PGN'),
    openingOf: (pgn) => { const c = new Chess(); try { c.loadPgn(pgn); } catch { return null; } return savedOpening(c); },
  });
}

function openLoggedGame(pgn, color = null) {
  const g = new Chess();
  try { g.loadPgn(pgn); } catch { toast('<b>Could not open</b>that game'); return; }
  if (S.review) Review.exit();
  S.boardColor = color || P.data.games.find((x) => x.pgn === pgn)?.color || null;
  S.beforeGames = null;   // this game replaces whatever the board held
  S.game = g; S.tags = {}; S.lastVerdict = null;
  switchTab('analyze');
}

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
document.querySelectorAll('[data-omode]').forEach((b) => b.addEventListener('click', () => { S.reviewQueue = []; setOpeningMode(b.dataset.omode); }));
document.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => {
  if (gameInProgress() && !confirm('Start a new game? This one stays in Games as unfinished.')) return;
  S.colorPref = b.dataset.color;
  P.data.settings.color = S.colorPref; save();
  document.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x === b));
  if (S.tab === 'play') toSetup();   // Start begins the game
}));
$('#play-elo').addEventListener('input', (e) => {
  S.elo = +e.target.value;
  $('#elo-label').textContent = oppLabel(S.elo, null);
});
$('#play-elo').addEventListener('change', () => { P.data.settings.elo = S.elo; save(); });
$('#coach-on').addEventListener('change', (e) => { S.coachOn = e.target.checked; P.data.settings.coach = S.coachOn; save(); });
$('#coach-comments').addEventListener('change', (e) => {
  S.comments = e.target.checked; P.data.settings.coachComments = S.comments; save();
  if (!S.comments) { setPlayNote(''); if ($('#banner').classList.contains('warn')) hideBanner(); }
  else if (S.lastVerdict && !S.lastVerdict.takenBack && S.playStage === 'game' && !S.recorded) setPlayNote(verdictText(S.lastVerdict));
});
$('#btn-resign').addEventListener('click', resign);
$('#btn-sf').addEventListener('click', togglePeek);

document.addEventListener('keydown', (e) => {
  if (S.tab === 'elo' || S.tab === 'rep' || (S.tab === 'openings' && document.body.dataset.rep === 'open') || e.target.closest('input, textarea, select') || e.ctrlKey || e.altKey || e.metaKey) return;
  const cur = S.viewPly ?? S.game.history().length;
  if (e.key === 'ArrowLeft') { navTo(cur - 1); e.preventDefault(); }
  else if (e.key === 'ArrowRight' || (e.key === ' ' && studying() && !e.target.closest('button'))) { navTo(cur + 1); e.preventDefault(); }
  else if (e.key === 'Home') { navTo(0); e.preventDefault(); }
  else if (e.key === 'End') { navTo(navEnd()); e.preventDefault(); }
  else if (e.key === ' ' && S.review && S.tab === 'analyze' && !e.target.closest('button')) { Review.togglePlay(); e.preventDefault(); }
  else if (e.key === 'f') flip();
  else if (e.key === 'Escape') { S.selected = null; render(); }
  else if (e.key === 'Enter' && S.tab === 'puzzles' && (S.pz.done || (!S.pz.p && !S.pz.mistake && !S.pz.judge)) && !e.target.closest('button')) loadPuzzle();
});

// ------------------------------------------------------------------- coach ---

function mdToHtml(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  let html = '', inList = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = line.match(/^([-*]|\d+\.)\s+(.*)/);
    if (bullet) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline(bullet[2])}</li>`;
      continue;
    }
    if (inList) { html += '</ul>'; inList = false; }
    if (!line) continue;
    const h = line.match(/^#+\s+(.*)/);
    html += h ? `<p><b>${inline(h[1])}</b></p>` : `<p>${inline(line)}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}

function addMsg(kind, html, who) {
  const div = document.createElement('div');
  div.className = `msg ${kind}`;
  div.innerHTML = (who ? `<div class="who">${esc(who)}</div>` : '') + html;
  $('#chat').appendChild(div);
  $('#chat').scrollTop = $('#chat').scrollHeight;
  return div;
}

function refreshChips() {
  const v = S.lastVerdict;
  const chips = {
    openings: S.section === MG.id ? ['What is the plan in this position?', 'Which pawn break should I aim for?']
      : S.omode === 'study' && S.game.history().length
      ? (S.whatIf ? ['Why is this move worse than the line?', 'What is the idea behind the refutation?'] : ['Explain the last move in more depth', 'Why not a different move here?', 'What are the typical plans here?'])
      : ["Explain this opening's ideas", 'What are the typical plans here?', 'What if my opponent deviates?'],
    puzzles: !S.pz.p && !S.pz.mistake ? [] : S.pz.done ? ['Explain the solution', 'What pattern should I remember?'] : ['Give me a hint without the answer'],
    play: [...(S.mg ? ['Am I following the plan?'] : []), "What's the plan here?", 'What should I watch out for?', ...(v && !v.takenBack && ['inaccuracy', 'mistake', 'blunder'].includes(v.cls) ? ['Why was my last move bad?'] : [])],
    analyze: S.review ? ['Explain this move in more depth', 'What should I have been thinking here?', "What's the plan here?"] : ["What's the plan here?", 'Explain the top engine line'],
    progress: ['What should I train next?'],
    elo: [],
    rep: [],
    learn: [],
    games: [],
  }[S.tab];
  const box = $('#chips');
  box.innerHTML = '';
  for (const c of chips) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = c;
    b.onclick = () => ask(c);
    box.appendChild(b);
  }
}

async function buildContext() {
  const g = viewGame();
  const fen = g.fen();
  const out = [`FEN: ${fen}`, `Side to move: ${colorName(g.turn())}`];
  if (S.tab === 'openings') {
    const o = S.opening, f = familyOf(o);
    out.push(`Mode: opening training (${S.omode}) — ${o.name} (${o.eco}), the "${o.branch}" branch of the student's ${f.name} repertoire. ` +
      (S.flip ? `The student is FACING this opening from the other side: they play ${colorName(mySide(o))} against it; the computer plays the opening's ${colorName(o.side)} moves.` : `Student plays ${colorName(o.side)}.`),
      `Line being taught: ${numberedLine(o.moves)}`, `Opening idea: ${o.idea}`,
      `Other branches in this opening: ${familyLines(f).filter((x) => x !== o).map((x) => `${x.branch} (${numberedLine(x.moves)})`).join('; ') || 'none'}`);
    const p = g.history().length - 1;
    if (S.whatIf) out.push(`The student is trying a move OFF the line: ${moveLabel(S.whatIf.base, S.whatIf.sans[0])} instead of the line's ${S.whatIf.base < o.moves.length ? moveLabel(S.whatIf.base, o.moves[S.whatIf.base]) : '(line ended)'}. Explain concretely why it is worse (or fine), using the Stockfish lines below.`);
    else if (S.omode === 'study' && p >= 0 && p < o.moves.length) out.push(`Study commentary on the last move ${moveLabel(p, o.moves[p])}: ${o.notes[p]} ${STUDY[o.id]?.why?.[p] || ''}`);
    if (S.section === MG.id) out.push(`The student is reading this opening's MIDDLEGAME section. ${planText(o, mySide(o))}`);
  } else if (S.tab === 'play') {
    out.push(`Mode: practice game vs Stockfish (${oppLabel()}). Student plays ${colorName(S.playColor)}.`);
    const mo = S.mg && LINE.get(S.mg.line);
    const pf = S.pick && FAMILY.get(S.pick);
    if (pf) out.push(`The student picked the ${pf.name} (a ${colorName(pf.side)} opening) to learn by playing it${pf.side === S.playColor ? '' : ', facing it from the other side'}. Stockfish plays its book replies until the line ends. Book lines: ${familyLines(pf).filter((o) => o && pickable(o)).slice(0, 8).map((o) => `${o.branch} (${numberedLine(o.moves)})`).join('; ')}. When asked about a move in the opening, explain the idea behind the book move.`);
    if (mo && S.mg.fromPick) out.push(`The opening phase is over (the game reached or left the book line "${mo.branch}"). ${planText(mo, S.mg.color)} When relevant, say whether the student's moves follow this plan.`);
    else if (mo) out.push(`This game started from the end of the student's opening line "${mo.branch}" (${numberedLine(mo.moves)}) to practise the middlegame. ${planText(mo, S.mg.color)} When relevant, say whether the student's moves follow this plan.`);
    if (S.peek?.reasons) out.push(`The student asked to see Stockfish's move here: ${S.peek.san}. Reasons worked out from the engine's lines: ${S.peek.reasons.join(' ')}`);
  } else if (S.tab === 'puzzles') {
    const z = S.pz;
    if (z.judge) out.push(`Mode: "Who is better?" judgement drill. The student must say whether White, Black or neither stands better. ${z.judgeAnswered ? `Answer: ${({ w: 'White is better', e: 'level', b: 'Black is better' })[z.judge.answer]} (Stockfish ${z.judge.cp} cp). Explain why in plain words.` : 'Do NOT reveal the answer or the evaluation. Nudge: material, pawn structure, king safety, piece activity.'}`);
    else if (!z.done) out.push('Mode: tactics puzzle the student is still solving. Do NOT reveal the solution move or name the moving piece. Give a nudge: what to look at (checks, loose pieces, the theme).');
    else out.push(`Mode: tactics puzzle, already finished.${z.p ? ` Solution (UCI): ${z.p.solution.join(' ')}. Themes: ${z.p.themes.join(', ')}.` : ''} Explain why the solution works.`);
  } else if (S.tab === 'progress') {
    const d = P.data;
    const weak = OPENINGS.filter((o) => d.openings[o.id] && d.openings[o.id].box < 2).map((o) => o.name);
    out.push(`Mode: training advice. Puzzle rating ${d.puzzles.rating}; ${d.games.length} games, recent accuracy ${d.games.filter((x) => x.acc != null).slice(0, 5).map((x) => x.acc).join('/') || 'n/a'}; mistake deck ${d.mistakes.length}; weak opening lines: ${weak.join(', ') || 'none'}.`);
  } else if (S.tab === 'analyze' && Review.context().length) {
    out.push(...Review.context());
  } else {
    out.push('Mode: free analysis board (student moves both sides).');
  }
  const sans = g.history();
  out.push(`Moves so far: ${sans.length ? numberedLine(sans) : '(none — starting position or loaded FEN)'}`);
  const named = gameOpening(g);
  if (named) out.push(`Opening (ECO database): ${named.eco} ${named.name}` +
    (named.lastBook < named.total - 1 ? ` — left known theory after ${moveLabel(named.lastBook, sans[named.lastBook])}` : ''));
  if (S.lastVerdict && S.tab !== 'puzzles') {
    const v = S.lastVerdict;
    out.push((v.takenBack ? '(The student has since TAKEN BACK this move; it is no longer on the board.) ' : '') +
      `Coach check of the student's most recent move ${v.label}: ${v.cls}, lost ~${Math.round(v.loss)}% winning chances (eval ${v.evalBefore} -> ${v.evalAfter}).` +
      (v.bestSan ? ` Stockfish's best was ${v.bestSan}.` : '') + (v.replySan ? ` Stockfish's best reply to the student's move: ${v.replySan}.` : ''));
  }
  if (g.isGameOver()) out.push(`Game over: ${g.isCheckmate() ? 'checkmate' : 'draw'}.`);
  else if (!(S.tab === 'puzzles' && !S.pz.done)) {
    try {
      const r = await analyse(fen, 1000, 3);
      out.push('Stockfish top lines (eval from White\'s view):');
      r.lines.forEach((l, i) => out.push(`  ${i + 1}) ${evalText(l)}  ${pvToSan(fen, l.pv || [], 10)}`));
    } catch (e) {
      out.push(`(Stockfish unavailable: ${e.message})`);
    }
  }
  return out.join('\n');
}

async function ask(question) {
  if (S.tab === 'openings') setOTab('coach');
  setCoachOpen(true);
  addMsg('user', mdToHtml(question));
  const pending = addMsg('ai', '<p class="muted">Thinking…</p>');
  try {
    const context = await buildContext();
    const r = await api('/api/ask', { question, history: S.chat, context, provider: $('#provider').value, style: S.coachStyle });
    const who = r.provider + (S.coachStyle !== 'standard' && COACHES ? ` · ${COACHES.styles[S.coachStyle].label}` : '');
    pending.innerHTML = `<div class="who">${esc(who)}</div>` + mdToHtml(r.answer);
    S.chat.push({ role: 'user', content: question }, { role: 'assistant', content: r.answer });
    S.chat = S.chat.slice(-12);
  } catch (e) {
    pending.className = 'msg err';
    pending.textContent = e.message;
  }
  $('#chat').scrollTop = $('#chat').scrollHeight;
}

$('#ask-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#ask-input').value.trim();
  if (!q) return;
  $('#ask-input').value = '';
  ask(q);
});

function setCoachOpen(open) {
  $('#coach').classList.toggle('closed', !open);
  $('#coach-toggle').setAttribute('aria-expanded', String(open));
  if (P.data.settings.coachOpen !== open) { P.data.settings.coachOpen = open; save(); }
}
$('#coach-toggle').addEventListener('click', () => setCoachOpen($('#coach').classList.contains('closed')));

// Coach style (coaches.json): the server/backend builds the system prompt from it, and a
// grandmaster style brings that GM's lesson library (Lessons button).
const styleLib = () => LIBS[COACHES?.styles[S.coachStyle]?.lessons] || null;
function applyCoachStyle() {   // UI only; COACHES may still be loading
  if (COACHES && !COACHES.styles[S.coachStyle]) S.coachStyle = 'standard';
  document.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('active', b.dataset.style === S.coachStyle));
  $('#btn-lessons').classList.toggle('hidden', !styleLib());
}
function setCoachStyle(style) {
  S.coachStyle = style;
  applyCoachStyle();
  if (P.data.settings.coachStyle !== S.coachStyle) { P.data.settings.coachStyle = S.coachStyle; save(); }
}
$('#coach-styles').addEventListener('click', (e) => { const b = e.target.closest('[data-style]'); if (b) setCoachStyle(b.dataset.style); });

const sourceLinks = (sources = []) => sources.map((s) =>
  `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title)}">${esc(s.label || 'video')}</a>`).join(' · ');

// A lesson can be practised three ways: a walk-through level, puzzles on its theme, or a game with it pinned.
const lessonActions = (l) => {
  const walk = l.walk ? `<button class="primary" data-walk="${esc(l.walk[0])}" data-level="${Number(l.walk[1])}">Step through it on the board</button>` : '';
  const label = l.try === 'game' ? 'Play a game with this in mind'
    : l.try ? `Try it: ${esc($(`#pz-theme option[value="${l.try}"]`)?.textContent.toLowerCase() || l.try)}${l.try === 'mix' ? ' puzzles' : ''}` : '';
  const go = l.try ? `<button data-try="${esc(l.try)}">${label}</button>` : '';
  return walk || go ? `<div class="btnrow lesson-try">${walk}${go}</div>` : '';
};

function practiseLesson(btn) {
  const item = btn.closest('.lesson-item');
  const title = item.querySelector('b').textContent, text = item.querySelector('p').textContent;
  const pinned = `<b>${esc(title)}</b> ${esc(text)}`;
  $('#lessons-dlg').close();
  if (btn.dataset.walk) {
    S.eloAt = { id: btn.dataset.walk, tier: Number(btn.dataset.level) };
    return switchTab('elo');
  }
  if (btn.dataset.try === 'game') {
    switchTab('play');
    if (!gameInProgress() || confirm('Start a new game? This one stays in Games as unfinished.')) newGame();
    return setPlayNote(`Lesson to keep in mind: ${pinned}`);
  }
  S.pz.src = 'lichess';
  document.querySelectorAll('[data-psrc]').forEach((x) => x.classList.toggle('active', x.dataset.psrc === 'lichess'));
  $('#pz-theme').value = btn.dataset.try;
  syncThemeChips();
  S.pz.next = null;
  switchTab('puzzles');
  $('#pz-lesson').innerHTML = pinned;
  $('#pz-lesson').classList.remove('hidden');
  loadPuzzle();
}
$('#lessons-body').addEventListener('click', (e) => { const b = e.target.closest('[data-try], [data-walk]'); if (b) practiseLesson(b); });

function openLessons() {
  const lib = styleLib();
  if (!lib) return;
  $('#lessons-title').textContent = `Lessons from ${lib.short}'s videos`;
  $('#lessons-source').textContent = lib.source || '';
  $('#lessons-body').innerHTML = !lib.themes.length ? '<p class="empty">No lessons distilled yet.</p>'
    : lib.themes.map((t) => `<section><h3>${esc(t.name)}</h3>${t.lessons.map((l) =>
      `<div class="lesson-item"><b>${esc(l.title)}</b><p>${esc(l.text)}</p><span class="small">${sourceLinks(l.sources)}</span>${lessonActions(l)}</div>`).join('')}</section>`).join('');
  $('#lessons-dlg').showModal();
}
$('#btn-lessons').addEventListener('click', openLessons);
$('#lessons-close').addEventListener('click', () => $('#lessons-dlg').close());
$('#lessons-dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });   // click outside closes

// --------------------------------------------------------- sound + theme ---

function applySound() {
  const on = P.data.settings.sound;
  setSound(on);
  $('#btn-sound').classList.toggle('off', !on);
  $('#btn-sound').title = `Sound (${on ? 'on' : 'off'})`;
  $('#btn-sound').setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
}
$('#btn-sound').addEventListener('click', () => { P.data.settings.sound = !P.data.settings.sound; save(); applySound(); });

const THEME_ICONS = {
  system: '<circle cx="12" cy="12" r="8" fill="none"/><path d="M12 4a8 8 0 0 1 0 16z"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" fill="none"/>',
  dark: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
};
function applyTheme() {
  const t = P.data.settings.theme;
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try { localStorage.setItem('chess-coach-theme', t); } catch { /* ignore */ }
  $('#btn-theme').title = `Theme: ${t}`;
  $('#btn-theme').setAttribute('aria-label', `Theme: ${t}`);
  $('#btn-theme svg').innerHTML = THEME_ICONS[t];
}
$('#btn-theme').addEventListener('click', () => {
  const order = ['system', 'light', 'dark'];
  P.data.settings.theme = order[(order.indexOf(P.data.settings.theme) + 1) % 3];
  save();
  applyTheme();
});

// -------------------------------------------------------------------- boot ---

async function boot() {
  await loadProfile();
  setStartTier(P.data.settings.startTier ?? 0);
  applySound();
  applyTheme();
  setCoachOpen(P.data.settings.coachOpen);
  S.coachStyle = P.data.settings.coachStyle;
  applyCoachStyle();
  S.colorPref = P.data.settings.color;
  document.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x.dataset.color === S.colorPref));
  S.coachOn = P.data.settings.coach;
  $('#coach-on').checked = S.coachOn;
  S.comments = P.data.settings.coachComments ?? true;
  $('#coach-comments').checked = S.comments;
  S.elo = P.data.settings.elo;
  updateHud();
  Object.assign(repFilter(), { mine: 'mine', side: 'all', first: 'all', status: 'all' });   // filters last a session; group and folds stay saved
  fillOpeningList();
  fillPlayOpenings();
  renderPuzzleStats();
  // A brand-new profile gets the one placement question first.
  if (P.data.settings.startTier == null && !P.data.settings.placeAsked && !P.data.xp && !P.data.games.length) {
    P.data.settings.placeAsked = true; save();   // asked once; Progress has it after that
    setTimeout(() => Place.open(), 400);
  }
  syncToolButtons();
  refreshChips();
  try {
    const st = await api('/api/status');
    // Claude is the coach on this computer; local Qwen only when picked here (and started by hand).
    const ai = st.claude ? `Claude (${st.claudeModel})` : st.hosted ? (st.local ? 'local Qwen' : 'no AI running') : 'Claude not set up';
    $('#coach-ai').textContent = ai;
    const prov = $('#provider');
    prov.innerHTML = st.hosted
      ? `<option value="local">Local Qwen${st.local ? '' : ' (not running)'}</option>`
      : `<option value="claude" selected>Claude${st.claude ? '' : ' (not set up)'}</option>` +
        `<option value="local">Local Qwen${st.local ? '' : ' (start it yourself)'}</option>`;
    const elo = $('#play-elo');
    elo.min = st.eloMin; elo.max = st.eloMax;
    elo.value = P.data.settings.elo;
    elo.dispatchEvent(new Event('input'));
    if (st.hosted && !st.local) addMsg('ai', mdToHtml('Online version: Stockfish runs in your browser. The coach chat works on a computer that has the local Qwen model running (`tools\\llm\\start-qwen.cmd`); it isn\'t available on a phone.'), 'setup');
    else if (!st.hosted && !st.claude) addMsg('ai', mdToHtml('Claude is not set up yet: install Claude Code, run `claude` once in a terminal to sign in, then restart the server.'), 'setup');
  } catch {
    if (isStatic()) {
      $('#coach-ai').textContent = 'engine failed';
      banner('bad', '<b>Couldn\'t start the in-browser engine.</b> Reload, or try an up-to-date Chrome, Edge, Firefox or Safari.');
    } else {
      $('#coach-ai').textContent = 'server offline';
      banner('bad', '<b>Server offline.</b> Start it with start-chess.cmd, then reload.');
    }
  }
  // Heartbeat: the server shuts itself down a while after the last app window closes.
  const ping = () => { if (!isStatic()) fetch('/api/ping').catch(() => {}); };
  setInterval(ping, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
  ping();
  // Land on what's most worth doing: due reviews first.
  const due = dueOpenings(OPENINGS);
  const dueMine = due.find((o) => isMine(familyOf(o)));
  const firstRep = myRep().map((id) => FAMILY.get(id)).find(Boolean);
  if (dueMine) S.opening = dueMine;
  else if (firstRep) S.opening = mainOf(firstRep);   // nothing of yours is due: start at the top of your repertoire, not someone else's review
  else if (due.length) S.opening = due[0];
  S.family = familyOf(S.opening);
  setRepOpen(P.data.settings.repOpen);
  fillOpeningList();
  setOTab(S.otab);
  setOpeningMode(S.omode);
  switchTab('play');   // the app opens on Play (Kevin, 14 Dec 2026)
  statsReady.then(() => {   // real-game numbers arrive after the first paint
    if (!STATS) return;
    fillOpeningList();
    renderRealGames();
    if (studying()) studyShow();
  });
  explorerReady.then(() => {   // the offline opening explorer is the biggest file: it arrives last
    Learn.refresh();
    if (!EXPLORER || S.tab !== 'openings') return;
    renderPopular(S.family);
    if (studying()) studyShow();
  });
}

boot();
