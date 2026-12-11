// Builds static/repertoire-data.json for the Repertoire tab from static/repertoire-config.js:
//  - how often each section comes up (Lichess games under 1800, static/explorer.json),
//  - its "Punish off-book" list: moves Black really plays there that lose 1+ pawn, most played first,
//    with Stockfish's punishment, its continuation (10 plies, deeper search) and why it works:
//    sentences from static/why.js (board + engine lines, never an LLM), per move of the continuation.
// The walk follows your book moves (any line of the repertoire families) plus White's two most
// played moves, so the positions are ones London players actually reach.
// Usage: node tools/repertoire/build_repertoire.mjs [--ms 150] [--cp 100] [--games 15] [--share 0.03]
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const imp = (p) => import(pathToFileURL(root + p).href);
const { Chess } = await imp('static/vendor/chess.js');
const { REPERTOIRE } = await imp('static/repertoire-config.js');
const { OPENINGS, FAMILIES } = await imp('static/openings.js');
const { explainMove, threatIn, passFen, PIECE } = await imp('static/why.js');
const ex = JSON.parse(readFileSync(root + 'static/explorer.json', 'utf8'));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? +args[i + 1] : d; };
const DEEP = opt('deep', 1200), MS = opt('ms', 150), CP = opt('cp', 100), GAMES = opt('games', 8), SHARE = opt('share', 0.03), MAX = 8;
const key = (f) => f.split(' ').slice(0, 4).join(' ');
const u18 = (r) => r.slice(1, 7).reduce((a, x) => a + x, 0);   // bands Under 1400 + 1400-1799
const rowsAt = (fen) => ex.pos[key(fen)] || null;

// every repertoire line, spelled the way chess.js spells it
const lines = [];
for (const r of REPERTOIRE) for (const s of r.sections) for (const id of FAMILIES.find((f) => f.id === s.fam)?.lines || []) {
  const o = OPENINGS.find((x) => x.id === id), g = new Chess();
  try { lines.push(o.moves.map((m) => g.move(m).san)); } catch { /* bad line: skip */ }
}
const bookNext = (path) => [...new Set(lines.filter((l) => l.length > path.length && path.every((m, i) => l[i] === m)).map((l) => l[path.length]))];

// ---- Stockfish
const sf = spawn(root + 'engine/stockfish/stockfish-windows-x86-64-universal.exe', [], { stdio: ['pipe', 'pipe', 'ignore'] });
let buf = '', waiter = null;
sf.stdout.on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (waiter) waiter(l); }
});
const send = (s) => sf.stdin.write(s + '\n');
const until = (pred) => new Promise((res) => { waiter = (l) => { if (pred(l)) { waiter = null; res(l); } }; });
const seen = new Map();
async function evalFen(fen, ms = MS) {   // side to move's view, cp (mate = +-10000; `mate` = moves, + = side to move mates), with the principal variation
  const ck = `${ms} ${fen}`;
  if (seen.has(ck)) return seen.get(ck);
  const g = new Chess(fen);
  if (g.isCheckmate()) return { score: -10000, pv: [], mate: 0 };
  if (g.isGameOver()) return { score: 0, pv: [] };
  let score = 0, pv = [], mate;
  send(`position fen ${fen}`); send(`go movetime ${ms}`);
  await until((l) => {
    const m = l.match(/ score (cp|mate) (-?\d+)/);
    if (m && !/bound/.test(l)) {
      mate = m[1] === 'mate' ? +m[2] : undefined;
      score = m[1] === 'cp' ? +m[2] : (+m[2] > 0 ? 10000 : -10000);
      const p = l.match(/ pv (.+)$/); if (p) pv = p[1].split(' ');
    }
    return l.startsWith('bestmove');
  });
  const out = { score, pv, mate }; seen.set(ck, out); return out;
}
const pvSan = (fen, pv, n) => {
  const g = new Chess(fen), out = [];
  for (const u of pv.slice(0, n)) { try { out.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
  return out;
};
send('uci'); await until((l) => l === 'uciok');
send('setoption name Threads value 6'); send('isready'); await until((l) => l === 'readyok');

// share of the seed's last Black move among all Black moves in that position
function seedShare(seed) {
  const ms = seed.split(' '), lastB = ms.length % 2 === 0 ? ms.length - 1 : ms.length - 2;
  const g = new Chess(); ms.slice(0, lastB).forEach((m) => g.move(m));
  const rows = rowsAt(g.fen()); if (!rows) return null;
  const tot = rows.reduce((a, r) => a + u18(r), 0), row = rows.find((r) => r[0] === ms[lastB]);
  return row && tot ? u18(row) / tot : null;
}

async function punishList(seeds) {
  const found = [], visited = new Set();
  const queue = seeds.map((s) => { const g = new Chess(); const p = s.split(' '); p.forEach((m) => g.move(m)); return { fen: g.fen(), path: p }; });
  while (queue.length) {
    const { fen, path } = queue.shift();
    const k = key(fen);
    if (visited.has(k)) continue;
    visited.add(k);
    const rows = rowsAt(fen);
    if (!rows) continue;
    const tot = rows.reduce((a, r) => a + u18(r), 0);
    if (fen.split(' ')[1] === 'w') {   // your move: book moves, else the two most played
      const top = [...rows].sort((a, b) => u18(b) - u18(a)).slice(0, 2).map((r) => r[0]);
      const pick = [...new Set([...bookNext(path), ...top])];
      for (const san of pick) { const g = new Chess(fen); try { g.move(san); } catch { continue; } queue.push({ fen: g.fen(), path: [...path, san] }); }
      continue;
    }
    const before = await evalFen(fen);
    for (const r of rows) {
      const n = u18(r);
      if (n < GAMES) continue;
      const g = new Chess(fen);
      try { g.move(r[0]); } catch { continue; }
      if (n / tot >= SHARE) {
        const after = await evalFen(g.fen());
        const loss = before.score + after.score;   // Black's loss: before (Black's view) minus after (Black's view = -White's)
        if (loss >= CP) found.push({ moves: [...path, r[0]], n, share: +(n / tot).toFixed(3), loss, eval: after.score, best: pvSan(fen, before.pv, 1)[0], bestEval: -before.score });
      }
      queue.push({ fen: g.fen(), path: [...path, r[0]] });
    }
  }
  // most played first; one entry per position + move
  const uniq = new Map();
  for (const f of found.sort((a, b) => b.n - a.n)) { const id = f.moves.join(' '); if (!uniq.has(id)) uniq.set(id, f); }
  const top = [...uniq.values()].slice(0, MAX);
  for (const f of top) await explain(f);
  return top.filter((f) => f.loss >= CP);   // the deeper search can clear a move the quick one flagged
}

// ---- the continuation and why it punishes (all from White's side, the repertoire side)
const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
const lineOf = (r) => ({ pv: r.pv, cp: r.score, ...(r.mate !== undefined ? { mate: r.mate } : {}) });   // why.js wants White's view at White's turn
async function whyAt(fen, pv, last, prior) {   // reasons for White's move pv[0] in fen; pv = the stored (displayed) line
  const r = await evalFen(fen, 500);   // only its score: the words must describe the line the student steps through
  const line = { pv, cp: r.score, ...(r.pv[0] === pv[0] && r.mate !== undefined ? { mate: r.mate } : {}) };
  const g = new Chess(fen); g.move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] });
  const pf = passFen(g.fen());
  const threatNext = pf ? threatIn(pf, { lines: [lineOf(await evalFen(pf, 300))] }) : null;
  let out;
  try { out = explainMove({ fen, line, alt: null, winNow: winPct(r.score), last, threatNow: null, threatNext }); } catch { return []; }
  return out.map((t) => tidy(t, fen, line.pv, prior));
}
// why.js names the biggest piece White takes; after a queen trade that reads as "takes the queen",
// so when Black took the same kind of piece in the same stretch (or earlier in the line: `prior`),
// say "after the trades" instead.
function tidy(t, fen, pv, prior = []) {
  t = t.replace('and the line below shows the idea', 'and the continuation shows the idea').replace('and the line below shows how', 'and the continuation shows how');
  const m = t.match(/Stockfish's line takes the (\w+) on \w\d, and you end up/);
  if (!m) return t;
  const g = new Chess(fen), black = [...prior];
  for (const u of pv.slice(0, 12)) { let mv; try { mv = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; } if (mv.color === 'b' && mv.captured) black.push(PIECE[mv.captured]); }
  return black.includes(m[1]) ? t.replace(m[0], "after the trades in Stockfish's line you end up").replace(' ahead on the trades.', ' ahead.') : t;
}
function blackNote(fen, san) {   // a plain line for Black's replies in the continuation
  const m = new Chess(fen).move(san);
  if (m.san.startsWith('O-O')) return 'Black castles to get the king out of the centre.';
  const bits = [];
  if (m.captured) bits.push(`Black takes the ${PIECE[m.captured]} on ${m.to}`);
  else bits.push(`Black's best try: the ${PIECE[m.piece]} goes to ${m.to}`);
  if (m.san.includes('+')) bits.push('with check');
  return bits.join(' ') + '.';
}
async function explain(f) {
  const g = new Chess(); f.moves.forEach((m) => g.move(m));
  const last = g.history({ verbose: true }).at(-1), fen = g.fen();
  const deep = await evalFen(fen, DEEP);
  // loss and Black's better move from the same deep search as the shown eval, so the card's numbers agree
  const g0 = new Chess(); f.moves.slice(0, -1).forEach((m) => g0.move(m));
  const before = await evalFen(g0.fen(), DEEP);
  f.eval = deep.score;
  f.loss = before.score + deep.score;
  f.best = pvSan(g0.fen(), before.pv, 1)[0];
  f.bestEval = -before.score;
  f.refute = pvSan(fen, deep.pv, 10);
  const uci = deep.pv.slice(0, f.refute.length);
  f.notes = [];
  const w = new Chess(fen), prior = last.captured ? [PIECE[last.captured]] : [];
  for (let i = 0; i < f.refute.length; i++) {
    const at = w.fen();
    if (i % 2 === 0) f.notes.push((await whyAt(at, uci.slice(i), i === 0 ? last : w.history({ verbose: true }).at(-1), prior)).join(' '));
    else f.notes.push(blackNote(at, f.refute[i]));
    const mv = w.move(f.refute[i]);
    if (mv.color === 'b' && mv.captured) prior.push(PIECE[mv.captured]);
  }
  f.why = f.notes[0];
}

const out = { built: new Date().toISOString().slice(0, 10), source: ex.meta.source, band: 'Under 1800', sections: {} };
for (const r of REPERTOIRE) for (const s of r.sections) {
  const shares = s.seeds.map(seedShare).filter((x) => x != null);
  const t0 = Date.now();
  const punish = await punishList(s.seeds);
  out.sections[`${r.id}/${s.id}`] = { share: shares.length ? +shares.reduce((a, b) => a + b, 0).toFixed(3) : null, punish };
  console.log(`${r.id}/${s.id}: share ${shares.map((x) => (x * 100).toFixed(0) + '%').join('+')}, ${punish.length} to punish (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const p of punish) console.log(`   ${p.n}g ${(p.share * 100).toFixed(0)}% -${p.loss}cp | ${p.moves.join(' ')} | ${p.refute.join(' ')}
      ${p.why}`);
}
// the "After 1...Nf6 2.Bf4" heading: how often 1...Nf6 comes after 1.d4
out.groups = { 'After 1...Nf6 2.Bf4': +seedShare('d4 Nf6').toFixed(3) };
writeFileSync(root + 'static/repertoire-data.json', JSON.stringify(out, null, 1) + '\n');
send('quit');
console.log('wrote static/repertoire-data.json');
