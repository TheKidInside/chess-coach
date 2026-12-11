// Builds static/repertoire-data.json for the Repertoire tab from static/repertoire-config.js:
//  - how often each section comes up (Lichess games under 1800, static/explorer.json),
//  - its "Punish off-book" list: moves Black really plays there that lose 1+ pawn, most played first,
//    with Stockfish's punishment.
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
const ex = JSON.parse(readFileSync(root + 'static/explorer.json', 'utf8'));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? +args[i + 1] : d; };
const MS = opt('ms', 150), CP = opt('cp', 100), GAMES = opt('games', 8), SHARE = opt('share', 0.03), MAX = 8;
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
async function evalFen(fen) {   // side to move's view, cp (mate = +-10000), with the principal variation
  if (seen.has(fen)) return seen.get(fen);
  const g = new Chess(fen);
  if (g.isCheckmate()) return { score: -10000, pv: [] };
  if (g.isGameOver()) return { score: 0, pv: [] };
  let score = 0, pv = [];
  send(`position fen ${fen}`); send(`go movetime ${MS}`);
  await until((l) => {
    const m = l.match(/ score (cp|mate) (-?\d+)/);
    if (m && !/bound/.test(l)) { score = m[1] === 'cp' ? +m[2] : (+m[2] > 0 ? 10000 : -10000); const p = l.match(/ pv (.+)$/); if (p) pv = p[1].split(' '); }
    return l.startsWith('bestmove');
  });
  const out = { score, pv }; seen.set(fen, out); return out;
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
        if (loss >= CP) found.push({ moves: [...path, r[0]], n, share: +(n / tot).toFixed(3), loss, eval: after.score, refute: pvSan(g.fen(), after.pv, 7), best: pvSan(fen, before.pv, 1)[0] });
      }
      queue.push({ fen: g.fen(), path: [...path, r[0]] });
    }
  }
  // most played first; one entry per position + move
  const uniq = new Map();
  for (const f of found.sort((a, b) => b.n - a.n)) { const id = f.moves.join(' '); if (!uniq.has(id)) uniq.set(id, f); }
  return [...uniq.values()].slice(0, MAX);
}

const out = { built: new Date().toISOString().slice(0, 10), source: ex.meta.source, band: 'Under 1800', sections: {} };
for (const r of REPERTOIRE) for (const s of r.sections) {
  const shares = s.seeds.map(seedShare).filter((x) => x != null);
  const t0 = Date.now();
  const punish = await punishList(s.seeds);
  out.sections[`${r.id}/${s.id}`] = { share: shares.length ? +shares.reduce((a, b) => a + b, 0).toFixed(3) : null, punish };
  console.log(`${r.id}/${s.id}: share ${shares.map((x) => (x * 100).toFixed(0) + '%').join('+')}, ${punish.length} to punish (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const p of punish) console.log(`   ${p.n}g ${(p.share * 100).toFixed(0)}% -${p.loss}cp | ${p.moves.join(' ')} | ${p.refute.join(' ')}`);
}
// the "After 1...Nf6 2.Bf4" heading: how often 1...Nf6 comes after 1.d4
out.groups = { 'After 1...Nf6 2.Bf4': +seedShare('d4 Nf6').toFixed(3) };
writeFileSync(root + 'static/repertoire-data.json', JSON.stringify(out, null, 1) + '\n');
send('quit');
console.log('wrote static/repertoire-data.json');
