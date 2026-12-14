// Learn tab: one home for openings, your repertoire and lessons (design: Claude Design canvas
// "Chess Coach Learn tab", artboards A1 / B2 / B3; plan C:/Artificial/plans/chess-coach-learn-tab.md).
//   home   (A1) Continue card, Your repertoire on three shelves, Find a new opening, Beyond the opening
//   browse      the courses that answer one of the four questions
//   map    (B2) one course as a reply map: your house -> the opponent's first moves -> their setups,
//               each box sized by how often it is played and coloured by progress; click one for its 5 steps
//   step   (B3) Lines or Traps & punish: drill the reply's lines one move at a time on our own board
// A course is a family plus the families that name it as their `topic` (London = 3 families);
// Jobava stays its own. Lichess-study families are left out (they stay in All lines).
// Progress: P.data.learn["<course>/<node>"] = { lesson, plan, play } (dates); Lines and Traps come
// from the shared review store (a line counts as learned after one clean drill).
import { Chess } from './vendor/chess.js';
import { followDrag } from './board-input.js';
import { play as sfx, moveSound } from './sound.js';
import { LEARN_MAPS, TOPICS, DEEPER } from './learn-config.js';

const FILES = 'abcdefgh';
const STEPS = [
  { id: 'lesson', name: 'Lesson' }, { id: 'plan', name: 'Plan' }, { id: 'lines', name: 'Lines' },
  { id: 'traps', name: 'Traps & punish' }, { id: 'play', name: 'Play it out' },
];
const QUESTIONS = [
  { id: 'w', title: 'Something to play as White', body: 'Openings you steer from move one.', fen: [], flip: false, marks: ['e2', 'e4', 'd2', 'd4'] },
  { id: 'e4', title: 'An answer to 1.e4', body: null, fen: ['e4'], flip: true, marks: ['e2', 'e4'] },
  { id: 'd4', title: 'An answer to 1.d4', body: null, fen: ['d4'], flip: true, marks: ['d2', 'd4'] },
  { id: 'other', title: 'An answer to 1.c4, 1.Nf3 and others', body: null, fen: [], flip: true, marks: [] },
];
const label = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}${san}`;
const moveText = (sans, from = 0) => {
  let out = '';
  for (let i = from; i < sans.length; i++) out += (i % 2 === 0 ? `${out ? ' ' : ''}${Math.floor(i / 2) + 1}.` : (i === from ? `${Math.floor(i / 2) + 1}…` : ' ')) + sans[i];
  return out;
};
const pct = (x) => (x == null ? '' : x >= 0.0095 ? `${(x * 100).toFixed(1)}%` : x > 0 ? '<1%' : '–');
const starts = (moves, pre) => pre.length <= moves.length && pre.every((m, i) => moves[i] === m);
const hash = (s) => { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) | 0; return x >>> 0; };
const topics = (o) => [].concat(o.topic || []);
const isTrap = (o) => topics(o).includes('trap');   // the opponent falls in: drill your punishment
// a "mistake" line shows an error, sometimes your own (London 1...e5 6.Bc3??): never drilled as the answer
const isMistakeOnly = (o) => topics(o).includes('mistake') && !topics(o).includes('trap') && !topics(o).includes('line');
const isLine = (o) => !o.topic || topics(o).includes('line');
const title = (o) => { const n = o.branch || o.name, i = n.indexOf(': '); return i > 0 ? n.slice(i + 2) : n; };   // the name without its moves (they are the answers)

export function createLearn(h) {
  const { root, esc } = h;
  const L = { view: 'home', course: null, node: null, q: null, search: '', drill: null, chat: [] };
  const fenCache = new Map();
  const fenOf = (moves) => {
    const k = moves.join(' ');
    if (!fenCache.has(k)) { const g = new Chess(); for (const m of moves) g.move(m); fenCache.set(k, g.fen()); }
    return fenCache.get(k);
  };
  const store = () => (h.P.data.learn ||= {});
  const rec = (key) => store()[key] || {};
  const stat = (o) => h.stat(o.id);
  const learned = (o) => (stat(o)?.clean || 0) >= 1;

  // ------------------------------------------------------------- courses ---
  let COURSES = null;
  function courses() {
    if (COURSES) return COURSES;
    const by = new Map();
    for (const f of h.FAMILIES) {
      if (f.source) continue;   // Lichess studies: All lines only
      const key = f.id === 'jobava' || !f.topic || !h.FAMILY.has(f.topic) ? f.id : f.topic;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(f);
    }
    COURSES = [...by.entries()].map(([id, fams]) => {
      const head = h.FAMILY.get(id) || fams[0];
      const lines = fams.flatMap((f) => h.familyLines(f)).filter(Boolean);
      return { id, name: head.name, side: head.side, fams, head, lines };
    }).filter((c) => c.lines.length);
    return COURSES;
  }
  const courseById = (id) => courses().find((c) => c.id === id);
  const courseOfFamily = (fid) => courses().find((c) => c.fams.some((f) => f.id === fid));
  const isMineCourse = (c) => c.fams.some((f) => h.isMine(f));
  const isOpp = (c, ply) => (ply % 2 === 0) === (c.side === 'b');

  // share of the opponent's moves along `moves` (your own moves count as played); null = no data
  function pathShare(c, moves) {
    if (!h.explorerLoaded()) return null;
    let s = 1;
    for (let i = 0; i < moves.length; i++) {
      if (!isOpp(c, i)) continue;
      const r = h.explorerMoves(fenOf(moves.slice(0, i))).find((x) => x.san === moves[i]);
      if (!r) return 0;
      s *= r.share;
    }
    return s;
  }

  // ---------------------------------------------------------------- maps ---
  const MAPS = new Map();   // `${course}|${band}` -> map
  function mapOf(c) {
    const k = `${c.id}|${h.band()}|${h.explorerLoaded() ? 1 : 0}`;
    if (!MAPS.has(k)) MAPS.set(k, LEARN_MAPS[c.id] ? configMap(c, LEARN_MAPS[c.id]) : autoMap(c));
    return MAPS.get(k);
  }
  function finishNode(c, n) {
    const seeds = n.seeds.map((s) => (Array.isArray(s) ? s : s.split(' ')));
    const lines = c.lines.filter((o) => seeds.some((sd) => starts(o.moves, sd)));
    const prefix = seeds[0];
    const g = new Chess(fenOf(prefix.slice(0, -1)));
    let marks = n.marks ? n.marks.split(',') : [];
    try { const m = g.move(prefix.at(-1)); if (!n.marks) marks = [m.from, m.to]; } catch { /* a seed that isn't legal shows no marks */ }
    const share = n.share ?? (h.explorerLoaded() ? seeds.reduce((a, sd) => a + (pathShare(c, sd) || 0), 0) : null);
    const main = lines.find((o) => o.kind === 'main') || lines[0] || null;
    const main2 = lines.find((o) => o.kind === 'main' && !isMistakeOnly(o)) || lines.find((o) => !isMistakeOnly(o)) || main;
    return { ...n, seeds, prefix, lines, share, marks, main: main2, key: `${c.id}/${n.id}`,
      title: n.title || n.name, blurb: n.blurb || main?.idea || 'No lines for this reply yet.' };
  }
  function configMap(c, cfg) {
    const groups = cfg.groups.map((g) => {
      const nodes = g.nodes.map((n) => finishNode(c, n));
      const share = g.seeds.length ? (h.explorerLoaded() ? g.seeds.reduce((a, s) => a + (pathShare(c, s.split(' ')) || 0), 0) : null)
        : (h.explorerLoaded() ? nodes.reduce((a, n) => a + (n.share || 0), 0) : null);
      return { move: g.move, share, nodes };
    });
    // Lines no hand-set box covers still get a box, so the whole course is drillable from the map:
    // inside a group they split at the same depth as its boxes, otherwise at the opponent's first move.
    const covered = new Set(groups.flatMap((g) => g.nodes.flatMap((n) => n.lines.map((o) => o.id))));
    const extra = new Map();
    for (const o of c.lines) {
      if (covered.has(o.id) || isMistakeOnly(o)) continue;
      const gi = cfg.groups.findIndex((g) => g.seeds.some((sd) => starts(o.moves, sd.split(' '))));
      const depth = gi >= 0 ? cfg.groups[gi].nodes[0].seeds[0].split(' ').length : 2;
      if (o.moves.length < depth) continue;
      const pre = o.moves.slice(0, depth), k = pre.join(' ');
      if (!extra.has(k)) extra.set(k, { gi: gi >= 0 ? gi : cfg.groups.length - 1, pre });
    }
    for (const { gi, pre } of extra.values()) {
      const ply = pre.length - 1;
      groups[gi].nodes.push(finishNode(c, { id: pre.join('_'), name: label(ply, pre[ply]), moves: label(ply, pre[ply]), seeds: [pre] }));
    }
    return { groups, house: cfg.house.split(' '), houseText: cfg.houseText };
  }
  function autoMap(c) {
    const from = (pre) => c.lines.filter((o) => starts(o.moves, pre) && o.moves.length > pre.length);
    const book = (pre) => {
      const n = new Map();
      for (const o of from(pre)) n.set(o.moves[pre.length], (n.get(o.moves[pre.length]) || 0) + 1);
      return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    };
    const ex = (pre) => (h.explorerLoaded() ? h.explorerMovesAll(fenOf(pre)) : []);   // structure: every rating, so box ids don't change with the band
    const rootM = [];
    for (;;) {
      const ply = rootM.length, ls = from(rootM);
      if (!ls.length || ply > 12) break;
      if (!isOpp(c, ply)) { rootM.push(book(rootM)); continue; }
      const set = new Set(ls.map((o) => o.moves[ply]));
      if (ply === 0 && set.size === 1) { rootM.push(...set); continue; }
      break;
    }
    const p = rootM.length;
    const cands = (pre, ply, min) => {
      const fromLines = new Set(from(pre).map((o) => o.moves[ply]));
      const e = ex(pre);
      const out = new Map();
      for (const r of e) if (fromLines.has(r.san) || r.share >= min) out.set(r.san, r.share);
      for (const s of fromLines) if (!out.has(s)) out.set(s, h.explorerLoaded() ? 0 : null);
      return [...out.entries()];
    };
    const mk = (moves) => {   // its share is worked out for the chosen band in finishNode
      const ply = moves.length - 1;
      return finishNode(c, { id: moves.slice(p).join('_') || 'root', name: label(ply, moves[ply]), moves: label(ply, moves[ply]), seeds: [moves] });
    };
    const groups = cands(rootM, p, 0.03).map(([san, s]) => {
      const gm = [...rootM, san];
      let q = gm.slice(), share = s;
      let split = null;
      while (q.length < p + 12) {
        const ls = c.lines.filter((o) => starts(o.moves, q) && o.moves.length > q.length);
        if (ls.length < 2) break;
        const ply = q.length;
        if (!isOpp(c, ply)) { q.push(book(q)); continue; }
        const opts = cands(q, ply, 0.05);
        if (opts.length >= 2) { split = { q: q.slice(), share, opts }; break; }
        const only = opts[0];
        if (!only) break;
        share = share == null || only[1] == null ? share : share * (only[1] || 1);
        q.push(only[0]);
      }
      const lines = c.lines.filter((o) => starts(o.moves, gm));
      return { san, gm, share: s, lines, split };
    }).sort((a, b) => (b.share || 0) - (a.share || 0));
    const expand = groups.filter((g) => g.split && g.share != null && g.share >= 0.1).slice(0, 2);
    const rows = expand.map((g) => ({
      move: label(p, g.san), share: pathShare(c, g.gm),
      nodes: g.split.opts.map(([san, s]) => ({ n: mk([...g.split.q, san]), s: g.split.share == null || s == null ? 0 : g.split.share * s }))
        .filter((x) => x.n.lines.length || x.s >= 0.03).map((x) => x.n).sort((a, b) => (b.share || 0) - (a.share || 0)).slice(0, 5),
    }));
    // Another first move with no lines is the course's gap only when you're Black (KID vs 2.Bf4);
    // for a White opening it is a different opening (the Italian doesn't answer 1...c5)
    const rest = groups.filter((g) => !expand.includes(g)).map((g) => ({ n: mk(g.gm), s: g.share || 0 }))
      .filter((x) => x.n.lines.length || (c.side === 'b' && x.s >= 0.03)).map((x) => x.n).sort((a, b) => (b.share || 0) - (a.share || 0)).slice(0, 6);
    if (rest.length) rows.push({ move: rows.length ? 'Other' : 'Replies', share: h.explorerLoaded() ? rest.reduce((a, n) => a + (n.share || 0), 0) : null, nodes: rest });
    const main = h.mainOf(c.head);
    return { groups: rows, house: main.moves, houseText: null, root: rootM };
  }
  const allNodes = (c) => mapOf(c).groups.flatMap((g) => g.nodes);
  const courseOf = (n) => courseById(n.key.split('/')[0]);
  const nodeById = (c, id) => allNodes(c).find((n) => n.id === id);

  // ------------------------------------------------------------ progress ---
  function progress(n) {
    const r = rec(n.key);
    const asks = (o) => o.moves.slice(n.prefix.length).some((_, k) => !isOpp(courseOf(n), n.prefix.length + k));
    const lines = n.lines.filter((o) => isLine(o) && !isMistakeOnly(o) && asks(o)), traps = n.lines.filter((o) => isTrap(o) && asks(o));
    const hasPlan = !!(n.main && h.hasPlan(n.main));
    const auto = [false, !hasPlan, !lines.length, !traps.length, false];   // nothing to do here: counts as done, shows as skipped
    const done = [!!r.lesson, !!r.plan || !hasPlan, lines.every(learned), traps.every(learned), !!r.play];
    const real = done.map((d, i) => d && !auto[i]);
    const started = real.some(Boolean) || lines.some(learned) || traps.some(learned);
    const cur = done.indexOf(false);
    return { done, auto, real, started, count: done.filter(Boolean).length, cur: cur < 0 ? 5 : cur, lines, traps, hasPlan,
      linesLearned: lines.filter(learned).length, trapsLearned: traps.filter(learned).length };
  }
  const state = (n) => { if (!n.lines.length) return 'gap'; const pr = progress(n); return pr.count >= 5 ? 'done' : pr.started ? 'learn' : 'new'; };
  function courseProgress(c) {
    const ns = allNodes(c).filter((n) => n.lines.length);
    const total = ns.reduce((a, n) => a + progress(n).auto.filter((x) => !x).length, 0);
    const done = ns.reduce((a, n) => a + progress(n).real.filter(Boolean).length, 0);
    const next = ns.slice().sort((a, b) => (b.share || 0) - (a.share || 0)).find((n) => progress(n).cur < 5);
    return { pct: total ? Math.round((done / total) * 100) : 0, next, nodes: ns.length };
  }
  function mark(key, step) {
    const s = store();
    (s[key] ||= {})[step] = h.today();
    h.save();
  }
  const stepNote = (n, i, pr) => [
    'What they want, in a few minutes',
    pr.hasPlan ? 'Where your pieces go' : 'No plan written yet',
    `${pr.lines.length} line${pr.lines.length === 1 ? '' : 's'} to drill`,
    pr.traps.length ? `${pr.traps.length} trap${pr.traps.length === 1 ? '' : 's'} + their slips` : 'No traps for this reply yet',
    'vs Stockfish from here',
  ][i];

  // --------------------------------------------------------------- board ---
  function board(fen, o = {}) {
    const { flip = false, size = 200, marks = [], bad = [], live = false, sel = null, dests = [], coords = false, last = null } = o;
    const g = new Chess(fen);
    let sqs = '';
    for (let vr = 0; vr < 8; vr++) for (let vc = 0; vc < 8; vc++) {
      const r = flip ? 7 - vr : vr, c = flip ? 7 - vc : vc;
      const sq = FILES[c] + (8 - r), p = g.get(sq), light = (c + r) % 2 === 0;
      const cls = ['rb-sq', light ? 'l' : 'd', marks.includes(sq) || (last && (last.from === sq || last.to === sq)) ? 'last' : '',
        bad.includes(sq) ? 'bad' : '', sel === sq ? 'sel' : '', dests.includes(sq) ? 'dest' : ''].filter(Boolean).join(' ');
      const img = p ? `<img class="piece" src="pieces/${p.color}${p.type.toUpperCase()}.svg" alt="" draggable="false">` : '';
      const co = coords ? (vr === 7 ? `<span class="rb-c f">${FILES[c]}</span>` : '') + (vc === 0 ? `<span class="rb-c r">${8 - r}</span>` : '') : '';
      sqs += live
        ? `<button type="button" class="${cls}" data-sq="${sq}" aria-label="${sq}${p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''}">${img}${co}</button>`
        : `<div class="${cls}">${img}${co}</div>`;
    }
    return `<div class="rb-board lr-board${live ? ' live' : ''}" style="--rb:${size}px"${live ? ' role="group" aria-label="Board"' : ' aria-hidden="true"'}>${sqs}</div>`;
  }

  // ---------------------------------------------------------------- home ---
  function shelves() {
    const mine = courses().filter(isMineCourse);
    const firstOf = (c) => (c.side === 'b' ? (mapOf(c).root?.[0] || h.mainOf(c.head).moves[0]) : h.mainOf(c.head).moves[0]);
    const startEx = h.explorerLoaded() ? h.explorerMoves(fenOf([])) : [];
    const exShare = (san) => startEx.find((r) => r.san === san)?.share;
    const defs = [
      { id: 'w', title: 'When I’m White', fen: [], flip: false, test: (c) => c.side === 'w' },
      { id: 'e4', title: 'When they open 1.e4', fen: ['e4'], flip: true, test: (c) => c.side === 'b' && firstOf(c) === 'e4' },
      { id: 'd4', title: 'When they open 1.d4', fen: ['d4'], flip: true, test: (c) => c.side === 'b' && firstOf(c) === 'd4' },
    ];
    const other = mine.filter((c) => c.side === 'b' && !['e4', 'd4'].includes(firstOf(c)));
    if (other.length) defs.push({ id: 'other', title: 'When they open something else', fen: [], flip: true, test: (c) => other.includes(c) });
    return defs.map((d) => {
      const cs = mine.filter(d.test);
      const firsts = [...new Set(cs.map(firstOf))];
      const sub = d.id === 'w' ? (firsts.length ? `Your first move: ${firsts.map((m) => `1.${m}`).join(' or ')}` : 'No White opening yet')
        : d.id === 'other' ? 'Rarer first moves' : exShare(d.fen[0]) != null ? `${Math.round(exShare(d.fen[0]) * 100)}% of games you face as Black` : 'Games you face as Black';
      const covered = (n) => cs.some((c) => c.lines.some((o) => starts(o.moves, n.prefix)));
      const gaps = cs.flatMap((c) => allNodes(c).filter((n) => !covered(n) && (n.share || 0) >= 0.05).map((n) => ({ n, c })))
        .sort((a, b) => b.n.share - a.n.share).slice(0, 3);
      const gap = !cs.length ? 'No opening here yet. Pick one under Find a new opening.'
        : gaps.length ? `No lines yet against ${gaps.map(({ n }) => `${n.name} (${pct(n.share)})`).join(', ')}.` : '';
      return { ...d, cs, sub, gap };
    });
  }
  function courseCard(c, big = false) {
    const cp = courseProgress(c), m = mapOf(c);
    const fen = fenOf(m.house);
    if (big) {
      return `<button class="lr-ccard${isMineCourse(c) ? ' mine' : ''}" data-act="course" data-id="${esc(c.id)}">${board(fen, { flip: c.side === 'b', size: 176 })}
        <span class="lr-cname">${esc(c.name)}</span><span class="lr-ctag">${isMineCourse(c) ? 'In your repertoire' : `${c.lines.length} lines`}${cp.pct ? ` · ${cp.pct}%` : ''}</span></button>`;
    }
    return `<button class="lr-course" data-act="course" data-id="${esc(c.id)}">${board(fen, { flip: c.side === 'b', size: 84 })}
      <span class="lr-course-text"><b>${esc(c.name)}</b><span class="lr-meta">${c.lines.length} lines · ${cp.nodes} opponent setup${cp.nodes === 1 ? '' : 's'}</span>
      <span class="lr-bar"><span style="width:${cp.pct}%"></span></span>
      <span class="lr-next">${cp.next ? `Next: ${esc(STEPS[progress(cp.next).cur].name)} vs ${esc(cp.next.name)}` : 'All done: reviews when due'}</span></span></button>`;
  }
  function continueTarget() {
    const last = store()._last;
    let c = last && courseById(last.course), n = c && nodeById(c, last.node);
    if (!n || !n.lines.length) {
      c = courses().find(isMineCourse);
      n = c && courseProgress(c).next;
    }
    return c && n ? { c, n } : null;
  }
  function stepPills(n, pr, dark = false) {
    return STEPS.map((s, i) => {
      const cls = pr.auto[i] ? 'todo' : pr.done[i] ? 'done' : i === pr.cur ? 'now' : 'todo';
      const txt = pr.real[i] || pr.auto[i] ? s.name : i === 2 && i === pr.cur ? `${i + 1} · Lines ${pr.linesLearned}/${pr.lines.length}` : `${i + 1} · ${s.name}`;
      return `<li class="lr-pill ${cls}${dark ? ' dark' : ''}"${i === pr.cur ? ' aria-current="step"' : ''}>${pr.real[i] ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>' : ''}${esc(txt)}</li>`;
    }).join('');
  }
  function homeHtml() {
    const due = h.dueCount();
    const q = L.search.trim();
    let body = '';
    if (q) {
      const cs = courses().filter((c) => c.fams.some((f) => h.searchMatch(f, q)) || c.name.toLowerCase().includes(q.toLowerCase()));
      const ts = TOPICS.filter((t) => `${t.title} ${t.body}`.toLowerCase().includes(q.toLowerCase()));
      body = `<section class="lr-sec"><div class="lr-sec-head"><h2>Results</h2><span class="muted">${cs.length + ts.length} for “${esc(q)}”</span></div>
        ${cs.length ? `<div class="lr-cgrid">${cs.map((c) => courseCard(c, true)).join('')}</div>` : ''}
        ${ts.length ? `<div class="lr-topics">${ts.map(topicHtml).join('')}</div>` : ''}
        ${cs.length + ts.length ? '' : '<p class="muted">Nothing matches. Try a name (Caro), an ECO code (B12) or moves (e4 c6).</p>'}</section>`;
    } else {
      const t = continueTarget();
      let cont = '';
      if (t) {
        const pr = progress(t.n);
        const share = t.n.share != null ? ` · ${pct(t.n.share)} of ${esc(t.c.name)} games${h.bandName() ? ` (${esc(h.bandName())})` : ''}` : '';
        cont = `<section class="lr-continue" aria-labelledby="lr-cont">
          ${board(fenOf(t.n.prefix), { flip: t.c.side === 'b', size: 216, marks: t.n.marks })}
          <div class="lr-cont-text"><div class="lr-eyebrow amber" id="lr-cont">Continue · ${esc(t.c.name)}</div>
          <h2>${esc(t.n.title)}</h2>
          <p><span class="mono">${esc(moveText(t.n.prefix))}</span>${share}</p>
          <ol class="lr-pills" aria-label="Course steps">${stepPills(t.n, pr, true)}</ol>
          <div class="lr-btnrow"><button class="lr-btn primary" data-act="resume">${pr.cur >= 5 ? 'Open it' : pr.cur === 2 ? `Resume line ${pr.linesLearned + 1}` : `Resume: ${esc(STEPS[pr.cur].name)}`}</button>
          ${due ? `<button class="lr-btn ghost-dark" data-act="review">Review ${due} due line${due > 1 ? 's' : ''} first</button>` : ''}</div></div></section>`;
      }
      const sh = shelves();
      body = `${cont}
      <section class="lr-sec" aria-labelledby="lr-rep"><div class="lr-sec-head"><h2 id="lr-rep">Your repertoire</h2><span class="muted">Three shelves, one for each moment a game can start.</span><span class="sp"></span><button class="linkish" data-act="edit-rep">Edit repertoire</button></div>
      <div class="lr-shelves">${sh.map((s) => `<div class="lr-shelf"><div class="lr-shelf-head">${board(fenOf(s.fen), { flip: s.flip, size: 48 })}<div><b>${esc(s.title)}</b><span class="muted">${esc(s.sub)}</span></div></div>
        ${s.cs.map((c) => courseCard(c)).join('')}
        ${s.gap ? `<div class="lr-gap"><b>Gap:</b> ${esc(s.gap)}</div>` : ''}</div>`).join('')}</div></section>
      <section class="lr-sec" aria-labelledby="lr-exp"><div class="lr-sec-head"><h2 id="lr-exp">Find a new opening</h2><span class="muted">Start with the question you need answered. No filters to set.</span></div>
      <div class="lr-qgrid">${questions().map((x) => `<button class="lr-q" data-act="browse" data-id="${x.id}">${board(fenOf(x.fen), { flip: x.flip, size: 224, marks: x.marks })}
        <span class="lr-qtitle">${esc(x.title)}</span><span class="muted">${esc(x.body)}</span><span class="lr-qcount${x.n ? '' : ' none'}">${x.n ? `${x.n} opening${x.n > 1 ? 's' : ''}` : 'Not in the library yet'}</span></button>`).join('')}</div></section>
      <section class="lr-sec" aria-labelledby="lr-top"><div class="lr-sec-head"><h2 id="lr-top">Beyond the opening</h2><span class="muted">The lessons that aren’t tied to one opening.</span><span class="sp"></span><button class="linkish" data-act="all-lessons">All lessons</button></div>
      <div class="lr-topics">${TOPICS.map(topicHtml).join('')}</div></section>`;
    }
    return `<div class="lr-page"><div class="lr-head"><div><h1>Learn</h1><p class="muted">Openings, your repertoire and lessons in one place. Pick up where you left off.</p></div>
      <label class="lr-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><span class="sr">Search</span>
      <input type="search" data-act="search" value="${esc(L.search)}" placeholder="Search openings, lessons or moves (Caro, e4 c6)" autocomplete="off"></label></div>${body}</div>`;
  }
  const topicHtml = (t) => `<button class="lr-topic" data-act="topic" data-id="${esc(t.title)}"><span class="lr-tag">${esc(t.tag)}</span><b>${esc(t.title)}</b><span class="muted">${esc(t.body)}</span></button>`;
  function questions() {
    const startEx = h.explorerLoaded() ? h.explorerMoves(fenOf([])) : [];
    const share = (san) => startEx.find((r) => r.san === san)?.share;
    const rest = startEx.filter((r) => r.san !== 'e4' && r.san !== 'd4').reduce((a, r) => a + r.share, 0);
    return QUESTIONS.map((x) => {
      const n = coursesFor(x.id).length;
      const body = x.body || (x.id === 'other' ? (startEx.length ? `About ${Math.round(rest * 100)}% of games. Rare, but they come.` : 'Rare, but they come.')
        : share(x.fen[0]) != null ? `1.${x.fen[0]} starts ${Math.round(share(x.fen[0]) * 100)}% of games${h.bandName() ? ` (${h.bandName()})` : ''}.` : '');
      return { ...x, n, body };
    });
  }
  function coursesFor(qid) {
    const first = (c) => h.mainOf(c.head).moves[0];
    return courses().filter((c) => (qid === 'w' ? c.side === 'w' : c.side === 'b' && (qid === 'other' ? !['e4', 'd4'].includes(first(c)) : first(c) === qid)))
      .sort((a, b) => Number(isMineCourse(b)) - Number(isMineCourse(a)) || b.lines.length - a.lines.length);
  }
  function browseHtml() {
    const x = QUESTIONS.find((q) => q.id === L.q) || QUESTIONS[0];
    const cs = coursesFor(x.id);
    return `<div class="lr-page"><div class="lr-crumbs"><button class="linkish" data-act="home">← Learn</button></div>
      <div class="lr-sec-head"><h1>${esc(x.title)}</h1><span class="muted">${cs.length} opening${cs.length === 1 ? '' : 's'}. Yours first.</span></div>
      ${cs.length ? `<div class="lr-cgrid">${cs.map((c) => courseCard(c, true)).join('')}</div>` : '<p class="muted">Not in the library yet.</p>'}</div>`;
  }

  // ----------------------------------------------------------------- map ---
  function mapHtml() {
    const c = courseById(L.course);
    if (!LEARN_MAPS[c.id] && !h.explorerLoaded() && !h.explorerFailed()) {
      return `<div class="lr-page"><div class="lr-maphead"><button class="linkish" data-act="home">← Learn</button><h1>${esc(c.name)}</h1></div><p class="muted">Loading how often each reply is played…</p></div>`;
    }
    const m = mapOf(c);
    const nodes = m.groups.flatMap((g) => g.nodes);
    const sel = nodes.find((n) => n.id === L.node) || nodes.find((n) => n.lines.length) || nodes[0];
    L.node = sel?.id || null;
    const wide = (s) => Math.round(128 + (s || 0) * 450);
    const groupHtml = (g) => {
      const has = g.nodes.includes(sel);
      return `<div class="lr-grow${has ? ' on' : ''}"><span class="lr-wire" aria-hidden="true"></span>
        <div class="lr-gpill"><span class="mono">${esc(g.move)}</span><span>${g.share != null ? `${pct(g.share)} of games` : ''}</span></div>
        <span class="lr-wire short" aria-hidden="true"></span>
        <div class="lr-nodes">${g.nodes.map((n) => {
          const st = state(n), pr = progress(n);
          const dots = [0, 1, 2, 3, 4].map((i) => `<span class="${(pr.real[i] || (pr.auto[i] && st === 'done')) && st !== 'gap' ? 'on' : ''}"></span>`).join('');
          return `<button class="lr-node ${st}${n === sel ? ' sel' : ''}" data-act="node" data-id="${esc(n.id)}" aria-pressed="${n === sel}" style="width:${wide(n.share)}px">
            <span class="lr-node-top"><b>${esc(n.name)}</b><span>${pct(n.share)}</span></span>
            <span class="mono lr-node-moves">${esc(n.moves)}</span>
            ${st === 'gap' ? '<span class="lr-node-gap">No lines yet</span>' : `<span class="lr-dots">${dots}</span>`}</button>`;
        }).join('')}</div></div>`;
    };
    const deeper = DEEPER[c.id] || {};
    const mine = isMineCourse(c);
    return `<div class="lr-page"><div class="lr-maphead"><button class="linkish" data-act="home">← Learn</button><h1>${esc(c.name)}</h1>
      <span class="muted">What ${c.side === 'w' ? 'Black throws at you' : 'White tries against you'}, sized by how often${h.bandName() ? ` (games ${esc(h.bandName())})` : ''}. Click any box.</span><span class="sp"></span>
      <button class="lr-star${mine ? ' on' : ''}" data-act="star" aria-pressed="${mine}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>${mine ? 'In your repertoire' : 'Add to repertoire'}</button>
      <div class="lr-legend" role="list" aria-label="Legend"><span role="listitem"><i class="done"></i>Mastered</span><span role="listitem"><i class="learn"></i>Learning</span><span role="listitem"><i class="new"></i>Not started</span><span role="listitem"><i class="gap"></i>No lines yet</span></div></div>
      ${!h.explorerLoaded() ? '<p class="muted small">Loading how often each reply is played…</p>' : ''}
      <section class="lr-map" aria-label="Reply map"><div class="lr-root">${board(fenOf(m.house), { flip: c.side === 'b', size: 180 })}<b>Your house</b><span class="mono">${esc(m.houseText || moveText(m.house))}</span></div>
        <span class="lr-wire root" aria-hidden="true"></span><div class="lr-tree">${m.groups.map(groupHtml).join('')}</div></section>
      ${sel ? panelHtml(c, sel) : ''}
      <div class="lr-deeper"><span class="muted">More for this opening:</span>
        ${deeper.walk ? '<button class="lr-chip" data-act="walk">Full walkthrough</button>' : ''}
        ${deeper.lesson ? '<button class="lr-chip" data-act="lesson">Every-level lesson</button>' : ''}
        <button class="lr-chip" data-act="all-lines">All ${c.lines.length} lines</button>
        ${h.repHas(c.id) ? '<button class="lr-chip" data-act="punish">Punish off-book</button>' : ''}
        <button class="lr-chip" data-act="play-course">Play it vs Stockfish</button></div></div>`;
  }
  function panelHtml(c, n) {
    const pr = progress(n), gap = !n.lines.length;
    const group = mapOf(c).groups.find((g) => g.nodes.includes(n));
    const path = `Your house  ›  ${group && group.move !== 'Other' && group.move !== 'Replies' ? `${group.move}  ›  ` : ''}${n.name}`;
    const traps = pr.traps.length ? `${pr.traps.length} trap${pr.traps.length === 1 ? '' : 's'}` : 'no traps yet';
    let steps = '', coach, cta;
    if (gap) {
      coach = 'Your course has no lines for this reply yet. Play it out to see what happens, or ask the coach.';
      cta = '<button class="lr-btn primary" data-act="play-gap">Play it out from here</button>';
    } else {
      steps = `<ol class="lr-steps">${STEPS.map((s, i) => {
        const k = pr.auto[i] ? 'todo skip' : pr.done[i] ? 'done' : i === pr.cur ? 'now' : 'todo';
        const locked = i > pr.cur;
        const st = pr.auto[i] ? 'Nothing to do yet' : pr.done[i] ? 'Done ✓' : i === pr.cur ? (i === 2 && pr.linesLearned ? `${pr.linesLearned} of ${pr.lines.length} → Continue` : 'Start →') : `Opens after step ${i}`;
        return `<li><button class="lr-step ${k}" data-act="step" data-i="${i}"${locked ? ' aria-disabled="true"' : ''}>
          <span class="lr-step-n">Step ${i + 1}</span><span class="lr-step-name">${esc(s.name)}</span><span class="lr-step-note">${esc(stepNote(n, i, pr))}</span><span class="lr-step-state">${esc(st)}</span></button></li>`;
      }).join('')}</ol>`;
      coach = pr.cur >= 5 ? 'You’ve mastered this one. It comes back for a quick review when it’s due.'
        : pr.count === 0 ? 'New for you. Start with the lesson: what the opponent wants, and the one thing to watch.'
          : `Pick up at step ${pr.cur + 1}: ${STEPS[pr.cur].name}.`;
      cta = `<button class="lr-btn primary" data-act="step" data-i="${Math.min(pr.cur, 4)}">${pr.cur >= 5 ? 'Review it' : pr.count === 0 ? 'Start the lesson' : `Continue: ${esc(STEPS[pr.cur].name)}`}</button>`;
    }
    return `<section class="lr-panel" aria-labelledby="lr-sel">
      <div class="lr-panel-board">${board(fenOf(n.prefix), { flip: c.side === 'b', size: 340, marks: n.marks })}<span class="mono">${esc(moveText(n.prefix))}</span></div>
      <div class="lr-panel-body"><span class="lr-eyebrow">${esc(path)}</span>
        <div class="lr-panel-title"><h2 id="lr-sel">${esc(n.title)}</h2><span class="muted">${n.share != null ? `${pct(n.share)} of ${esc(c.name)} games · ` : ''}${n.lines.length} line${n.lines.length === 1 ? '' : 's'} · ${traps}</span></div>
        <p class="muted">${esc(n.blurb)}</p>${steps}
        <div class="lr-coach"><span class="lr-avatar" aria-hidden="true"><img src="pieces/wN.svg" alt=""></span><div>${esc(coach)}</div>${cta}</div></div></section>`;
  }

  // ---------------------------------------------------------------- step ---
  function openStep(c, n, i) {
    const pr = progress(n);
    if (i > pr.cur) return h.toast(`<b>Not yet</b>Finish ${esc(STEPS[pr.cur].name)} first.`);
    store()._last = { course: c.id, node: n.id }; h.save();
    const line = n.main;
    if (i === 0 || i === 1 || i === 4) { L.view = 'map'; L.drill = null; }   // they open other screens; Learn comes back to the map
    if (i === 0) return h.study(line, n.key);
    if (i === 1) {
      if (!pr.hasPlan) { mark(n.key, 'plan'); return render(); }
      mark(n.key, 'plan');
      return h.plan(line);
    }
    if (i === 4) return h.play(line, n.key);
    const list = (i === 2 ? pr.lines : pr.traps);
    if (!list.length) { h.toast('<b>Nothing to drill here yet</b>This reply has no traps in the course.'); return; }
    L.view = 'step';
    L.chat = [];
    L.drill = { kind: i === 2 ? 'lines' : 'traps', key: n.key, ids: list.map((o) => o.id), start: n.prefix.length };
    const first = list.find((o) => !learned(o)) || list[0];
    startLine(first.id);
    root.scrollTop = 0;
  }
  const curCourse = () => courseById(L.course);
  const curNode = () => { const c = curCourse(); return c && nodeById(c, L.node); };
  const D = () => L.drill;
  const lineOf = () => h.LINE.get(D().cur);
  const side = () => curCourse().side;

  function startLine(id) {
    const d = D();
    d.cur = id; d.slips = 0; d.done = null; d.verdict = null; d.shown = null; d.sel = null; d.hinted = -1; d.slipped = -1; d.ep = (d.ep || 0) + 1;
    const o = lineOf();
    d.game = new Chess();
    const start = Math.min(d.start, o.moves.length);
    for (let i = 0; i < start; i++) d.game.move(o.moves[i]);
    d.qTotal = o.moves.slice(start).filter((_, k) => !isOpp(curCourse(), start + k)).length;
    toQuestion();
  }
  function toQuestion() {
    const d = D(), o = lineOf(), c = curCourse();
    d.verdict = null; d.shown = null; d.sel = null;
    let ply = d.game.history().length;
    if (ply < o.moves.length && isOpp(c, ply)) { const m = d.game.move(o.moves[ply]); moveSound(m); ply++; }
    if (ply >= o.moves.length) return finishLine();
    d.qIndex = o.moves.slice(d.start, ply).filter((_, k) => !isOpp(c, d.start + k)).length + 1;
    d.book = o.moves[ply];
    d.answers = answersFor(d.game.fen(), d.book, `${o.id}|${ply}`);
    render();
  }
  function answersFor(fen, book, seed) {
    const d = D();
    const ex = h.explorerMoves(fen).map((r) => r.san).filter((s) => s !== book).slice(0, 3);
    const order = (xs) => xs.map((s) => [hash(seed + s), s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    if (ex.length < 3) {
      const ep = d.ep, ply = d.game.history().length;
      h.analyse(fen, 400, 5).then((r) => {
        if (D() !== d || d.ep !== ep || d.game.history().length !== ply) return;
        const more = r.lines.map((l) => uciSan(fen, l.pv?.[0])).filter((s) => s && s !== book && !d.answers.includes(s));
        const keep = d.answers.filter((s) => s !== book);
        d.answers = order([book, ...keep, ...more].slice(0, 4).filter((v, i, a) => a.indexOf(v) === i));
        render();
      }).catch(() => {});
    }
    return order([book, ...ex]);
  }
  function uciSan(fen, uci) {
    if (!uci) return null;
    try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return null; }
  }
  function pvSan(fen, pv, max = 4) {
    const g = new Chess(fen), out = [];
    const ply0 = Number(fen.split(' ')[5]) * 2 - (fen.split(' ')[1] === 'w' ? 2 : 1);
    for (const u of (pv || []).slice(0, max)) { try { out.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
    return moveText([...Array(ply0).fill(''), ...out], ply0);
  }
  const userCp = (line) => {
    if (!line) return 0;
    const v = line.mate !== undefined ? (line.mate > 0 ? 10000 - line.mate : line.mate < 0 ? -10000 - line.mate : 0) : line.cp ?? 0;
    return side() === 'w' ? v : -v;
  };
  const evalTxt = (line) => {
    if (!line) return '';
    if (line.mate !== undefined && line.mate !== 0) { const m = side() === 'w' ? line.mate : -line.mate; return m > 0 ? `you mate in ${Math.abs(m)}` : `mated in ${Math.abs(m)}`; }
    const v = userCp(line) / 100;
    return Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
  };
  function pick(san) {
    const d = D();
    if (!d || d.done || d.verdict?.kind === 'good' || d.verdict?.kind === 'pending') return;
    const o = lineOf(), fen = d.game.fen(), ply = d.game.history().length;
    const g = new Chess(fen);
    let mv;
    try { mv = g.move(san); } catch { return; }
    san = mv.san;
    const ep = d.ep;
    if (san === d.book) {
      d.game.move(san); moveSound(mv); sfx('good');
      d.verdict = { kind: 'good', san, head: 'Correct. That’s the book move.', body: o.notes?.[ply] || '', eval: '…' };
      render();
      h.analyse(d.game.fen(), 500, 1).then((r) => { if (d.ep === ep && d.verdict?.san === san) { d.verdict.eval = evalTxt(r.lines[0]); render(); } }).catch(() => { if (d.verdict?.san === san) { d.verdict.eval = ''; render(); } });
      return;
    }
    d.shown = { fen: g.fen(), last: mv };
    d.verdict = { kind: 'pending', san, head: 'Checking with Stockfish…', body: '', eval: '' };
    moveSound(mv);
    render();
    const bookFen = (() => { const b = new Chess(fen); b.move(d.book); return b.fen(); })();
    Promise.all([h.analyse(bookFen, 600, 1), h.analyse(g.fen(), 600, 1)]).then(([rb, ra]) => {
      if (d.ep !== ep || d.verdict?.san !== san) return;
      const loss = userCp(rb.lines[0]) - userCp(ra.lines[0]);
      const ev = evalTxt(ra.lines[0]);
      const ref = ra.lines[0]?.pv?.length ? pvSan(g.fen(), ra.lines[0].pv, 4) : '';
      if (loss <= 35) {
        d.verdict = { kind: 'ok', san, eval: ev, head: 'Also good, but not the course line.', body: `Stockfish rates it about the same as the book move. The line you’re learning plays something else: try again to keep the line.` };
      } else {
        if (d.slipped !== ply) { d.slips++; d.slipped = ply; }
        sfx('bad');
        d.verdict = { kind: 'bad', san, eval: ev,
          head: loss >= 300 ? 'Ouch. That loses material.' : loss >= 100 ? 'That’s a mistake here.' : 'Not the best here.',
          body: ref ? `After ${label(ply, san)}, Stockfish’s best answer runs ${ref}.` : '' };
      }
      render();
    }).catch(() => { if (d.ep === ep && d.verdict?.san === san) { d.verdict = { kind: 'bad', san, eval: '', head: 'Not the course move.', body: 'Stockfish is busy, so no verdict this time. Try again.' }; render(); } });
  }
  function next() {
    const d = D();
    if (d.verdict?.kind !== 'good') return;
    toQuestion();
  }
  function retry() {
    const d = D();
    if (!d || d.done || d.verdict?.kind === 'good' || d.verdict?.kind === 'pending') return;
    d.verdict = null; d.shown = null; d.sel = null; render();
  }
  function hint() {
    const d = D();
    if (!d || d.done || d.verdict?.kind === 'good') return;
    const ply = d.game.history().length;
    if (d.hinted !== ply && d.slipped !== ply) { d.slips++; d.slipped = ply; }
    d.hinted = ply;
    d.verdict = null; d.shown = null;
    const m = new Chess(d.game.fen()).move(d.book);
    d.sel = m.from;
    render();
  }
  function finishLine() {
    const d = D(), o = lineOf();
    const r = h.recordLine(o, d.slips);
    d.done = r;
    render();
  }
  function nextLine() {
    const d = D();
    const i = d.ids.indexOf(d.cur);
    const after = [...d.ids.slice(i + 1), ...d.ids.slice(0, i + 1)];
    const id = after.find((x) => !learned(h.LINE.get(x))) || after[0];
    startLine(id);
  }
  function onSquare(sq) {
    const d = D();
    if (!d || d.done || d.shown || d.verdict?.kind === 'good' || d.verdict?.kind === 'pending') return;
    const g = d.game;
    const p = g.get(sq);
    if (d.sel && d.sel !== sq) {
      const mv = g.moves({ square: d.sel, verbose: true }).find((m) => m.to === sq);
      if (mv) { d.sel = null; return pick(mv.san); }
    }
    d.sel = p && p.color === g.turn() && d.sel !== sq ? sq : null;
    render();
  }
  function stepHtml() {
    const c = curCourse(), n = curNode(), d = D(), o = lineOf();
    const pr = progress(n);
    const g = d.shown ? new Chess(d.shown.fen) : d.game;
    const last = d.shown ? d.shown.last : d.game.history({ verbose: true }).at(-1);
    const dests = d.sel && !d.shown ? d.game.moves({ square: d.sel, verbose: true }).map((m) => m.to) : [];
    const group = mapOf(c).groups.find((x) => x.nodes.includes(n));
    const kindIdx = d.kind === 'lines' ? 2 : 3;
    const list = d.ids.map((id) => h.LINE.get(id));
    const tot = list.length, got = list.filter(learned).length;
    const strip = STEPS.map((s, i) => {
      const k = i === kindIdx ? 'now' : pr.real[i] ? 'done' : 'todo';
      const txt = i === kindIdx ? `${s.name} ${got}/${tot}` : s.name;
      return `<li><button class="lr-pill ${k}" data-act="step" data-i="${i}"${i === kindIdx ? ' aria-current="step"' : ''}${i > pr.cur && i !== kindIdx ? ' aria-disabled="true"' : ''}>${pr.real[i] && i !== kindIdx ? '✓ ' : ''}${esc(txt)}</button></li>`;
    }).join('');
    const lastNote = (() => { const ply = d.game.history().length; return ply > 0 ? (o.notes?.[ply - 1] || '') : ''; })();
    const q = d.done ? null : lastNote && lastNote.length <= 90 ? `${lastNote.replace(/\s*$/, '')} What do you play?` : 'What do you play?';
    const v = d.verdict;
    const K = (s) => (v && v.san === s ? ` ${v.kind}` : '');
    const card = d.done ? `<div class="lr-qhead"><span class="lr-eyebrow">${esc(title(o))}</span></div>
        <div class="lr-fb ${d.done.ok ? 'good' : 'bad'}"><b>${d.done.ok ? 'Line complete, no slips.' : `Line complete, ${d.slips} slip${d.slips > 1 ? 's' : ''}.`}</b><div>${esc(d.done.msg)}</div></div>
        <div class="lr-btnrow"><button class="lr-btn" data-act="again">Again</button><button class="lr-btn" data-act="back-map">Back to map</button><span class="sp"></span>
        <button class="lr-btn primary" data-act="next-line">Next line →</button></div>`
      : `<div class="lr-qhead"><span class="lr-eyebrow">Line ${d.ids.indexOf(d.cur) + 1} · ${esc(title(o))}</span><span class="muted small">Your move ${d.qIndex} of ${d.qTotal}</span></div>
        <div class="lr-bar"><span style="width:${Math.round(((d.qIndex - 1) / Math.max(1, d.qTotal)) * 100)}%"></span></div>
        <div class="lr-ask"><span class="lr-avatar" aria-hidden="true"><img src="pieces/wN.svg" alt=""></span><div class="lr-bubble"><h2 id="lr-q">${esc(q)}</h2><span class="muted">Move a piece on the board, or pick one.</span></div></div>
        <div class="lr-answers">${d.answers.map((s) => `<button class="lr-ans${K(s)}" data-act="ans" data-san="${esc(s)}">${esc(s)}</button>`).join('')}</div>
        ${v ? `<div class="lr-fb ${v.kind}" role="status"><div class="lr-fb-head"><b>${esc(v.head)}</b><span class="sp"></span>${v.eval ? `<span class="mono">Stockfish ${esc(v.eval)}</span>` : ''}</div>${v.body ? `<div>${esc(v.body)}</div>` : ''}</div>` : ''}
        <div class="lr-btnrow"><button class="lr-btn" data-act="retry"${v && v.kind !== 'good' && v.kind !== 'pending' ? '' : ' disabled'}>Try again</button><button class="lr-btn" data-act="hint"${v?.kind === 'good' ? ' disabled' : ''}>Hint</button><span class="sp"></span>
        <button class="lr-btn primary" data-act="next"${v?.kind === 'good' ? '' : ' disabled'}>${(() => { const ply = d.game.history().length; return v?.kind === 'good' && ply >= o.moves.length - (isOpp(c, ply) ? 1 : 0) ? 'Finish line' : 'Next move'; })()} →</button></div>`;
    return `<div class="lr-page lr-steppage">
      <nav class="lr-strip" aria-label="Where you are"><button class="lr-btn sm" data-act="back-map">← Map</button><span class="lr-wire s" aria-hidden="true"></span>
        <span class="lr-crumb">Your house</span>${group && group.move !== 'Other' && group.move !== 'Replies' ? `<span class="lr-wire s on" aria-hidden="true"></span><span class="lr-crumb on mono">${esc(group.move)}</span>` : ''}
        <span class="lr-wire s on" aria-hidden="true"></span><span class="lr-crumb on sel">${esc(n.name)}</span><span class="lr-wire m" aria-hidden="true"></span>
        <ol class="lr-pills" aria-label="Steps">${strip}</ol></nav>
      <div class="lr-steprow">
        <aside class="lr-lines" aria-labelledby="lr-ll"><h2 id="lr-ll">The ${tot} ${d.kind === 'lines' ? `line${tot === 1 ? '' : 's'}` : `trap${tot === 1 ? '' : 's'}`}</h2>
          ${list.map((x, i) => { const ok = learned(x), now = x.id === d.cur; return `<button class="lr-li${now ? ' now' : ''}" data-act="line" data-id="${esc(x.id)}"><span class="lr-li-dot${ok ? ' ok' : now ? ' now' : ''}">${ok ? '✓' : i + 1}</span><span>${esc(ok ? (x.branch || x.name) : title(x))}</span></button>`; }).join('')}</aside>
        <section class="lr-stepboard" aria-label="Board">${board(g.fen(), { flip: c.side === 'b', size: 480, live: true, sel: d.sel, dests, coords: true, last, bad: v?.kind === 'bad' && last ? [last.to] : [] })}
          <div class="mono small">${esc(moveText(g.history()))}</div></section>
        <section class="lr-stepcard" aria-labelledby="lr-q"><div class="lr-card">${card}</div>
          <form class="lr-chat" data-act="ask"><label class="sr" for="lr-ask">Ask the coach</label><input id="lr-ask" autocomplete="off" placeholder="Ask the coach about this position"><button class="lr-btn sm primary">Ask</button></form>
          ${L.chat.map((m) => `<div class="lr-msg ${m.who}">${m.html}</div>`).join('')}</section>
      </div></div>`;
  }
  async function askCoach(question) {
    const d = D(), o = lineOf(), c = curCourse(), n = curNode();
    const slot = { who: 'ai', html: '<span class="muted">Thinking…</span>' }, chat = L.chat;
    chat.push({ who: 'me', html: esc(question) }, slot);
    render();
    const reveal = d.done || d.verdict?.kind === 'good';
    const ctx = `Course: ${c.name}, you play ${c.side === 'w' ? 'White' : 'Black'}. Opponent setup: ${n.title} (${moveText(n.prefix)}).\nLine: ${o.name}.\nMoves so far: ${moveText(d.game.history())}.\n` +
      (reveal ? `Book move just played: ${d.verdict?.san || ''}. Note: ${d.verdict?.body || ''}` : 'The student is being quizzed: do not give the book move away; explain the ideas instead.');
    try {
      const r = await h.ask({ question, context: ctx, fen: d.game.fen(), hide: !reveal, history: [] });
      slot.html = r.html;
    } catch (e) { slot.html = `<span class="muted">The coach isn’t available: ${esc(e.message)}</span>`; }
    if (L.view === 'step' && L.chat === chat) render();
  }

  // -------------------------------------------------------------- render ---
  function render() {
    const keepSearch = document.activeElement?.dataset?.act === 'search';
    const pos = keepSearch ? document.activeElement.selectionStart : null;
    root.innerHTML = L.view === 'map' && courseById(L.course) ? mapHtml()
      : L.view === 'step' && L.drill && curNode() ? stepHtml()
        : L.view === 'browse' ? browseHtml() : homeHtml();
    if (keepSearch) { const i = root.querySelector('[data-act="search"]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch { /* ignore */ } } }
  }
  function go(view, extra = {}) {
    Object.assign(L, { view }, extra);
    render();
    root.scrollTop = 0;
    window.scrollTo?.(0, 0);
  }

  root.addEventListener('input', (e) => { if (e.target.dataset.act === 'search') { L.search = e.target.value; render(); } });
  root.addEventListener('submit', (e) => {
    if (e.target.dataset.act !== 'ask') return;
    e.preventDefault();
    const i = e.target.querySelector('input'), q = i.value.trim();
    if (q) { i.value = ''; askCoach(q); }
  });
  root.addEventListener('pointerdown', (e) => {
    const sq = e.target.closest('.lr-board.live [data-sq]');
    if (!sq || !D() || D().done || D().shown || D().verdict?.kind === 'good') return;
    const g = D().game, p = g.get(sq.dataset.sq);
    if (!p || p.color !== g.turn()) return;
    const from = sq.dataset.sq;
    e.preventDefault();
    followDrag(e, sq.closest('.lr-board'), from, (to) => {
      const mv = g.moves({ square: from, verbose: true }).find((m) => m.to === to);
      if (mv) pick(mv.san);
    }, () => onSquare(from));
  });
  root.addEventListener('click', (e) => {
    const sq = e.target.closest('.lr-board.live [data-sq]');
    if (sq) {
      const g = D()?.game, p = g?.get(sq.dataset.sq);
      if (!(p && p.color === g.turn()) || e.detail === 0) onSquare(sq.dataset.sq);   // own pieces: pointerdown (tap or drag); Enter/Space comes here
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b || b.tagName === 'INPUT' || b.tagName === 'FORM') return;
    const a = b.dataset.act, id = b.dataset.id;
    const c = curCourse(), n = curNode();
    switch (a) {
      case 'home': return go('home');
      case 'browse': return go('browse', { q: id });
      case 'course': return go('map', { course: id, node: null });
      case 'node': {
        L.node = id;
        if (curNode()?.lines.length) { store()._last = { course: L.course, node: id }; h.save(); }
        render();
        if (matchMedia('(max-width: 960px)').matches) root.querySelector('.lr-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      case 'step': if (c && n) openStep(c, n, Number(b.dataset.i)); return;
      case 'resume': { const t = continueTarget(); if (!t) return; L.course = t.c.id; L.node = t.n.id; L.view = 'map'; const pr = progress(t.n); if (pr.cur >= 5) return render(); return openStep(t.c, t.n, pr.cur); }
      case 'review': return h.startReview();
      case 'edit-rep': return h.editRep();
      case 'all-lessons': return h.lessons();
      case 'topic': { const t = TOPICS.find((x) => x.title === id); return t && h.lessons(t.at); }
      case 'star': h.toggleMine(c); return render();
      case 'walk': return h.lessons({ id: DEEPER[c.id].walk });
      case 'lesson': return h.lessons({ id: DEEPER[c.id].lesson });
      case 'all-lines': return h.allLines(c.head);
      case 'punish': return h.punish(c.id);
      case 'play-course': return h.playFamily(c.head);
      case 'play-gap': return h.playMoves(n.prefix, c.side);
      case 'back-map': L.drill = null; return go('map');
      case 'ans': return pick(b.dataset.san);
      case 'retry': return retry();
      case 'hint': return hint();
      case 'next': return next();
      case 'again': return startLine(D().cur);
      case 'next-line': return nextLine();
      case 'line': return startLine(id);
    }
  });
  root.addEventListener('keydown', (e) => {
    if (L.view !== 'step' || !D() || e.target.tagName === 'INPUT') return;
    if (e.key === 'Enter' && D().verdict?.kind === 'good') { next(); e.preventDefault(); }
  });

  return {
    open() {
      if (L.view === 'step' && (!L.drill || !curNode())) L.view = 'map';
      if (L.view === 'map' && !courseById(L.course)) L.view = 'home';
      render();
    },
    refresh() { MAPS.clear(); if (document.body.dataset.tab === 'learn') render(); },
    mark(key, step) { mark(key, step); },
    openCourse(familyId) { const c = courseOfFamily(familyId); if (c) go('map', { course: c.id, node: null }); },
    courseOfFamily: (fid) => courseOfFamily(fid)?.id || null,
  };
}
