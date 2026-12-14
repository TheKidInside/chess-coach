// Repertoire tab: each repertoire opening as a sub-tab, split by what Black plays (repertoire-config.js).
// Per section: Punish off-book (common non-theory moves, the move that punishes each, how the
// punishment continues and why it works, from repertoire-data.json + the video patterns in attacks.js), Replies (your book lines), Traps (trap
// lines + attacking patterns) and Attack plan (the middlegame plan + themes). Its own mini board,
// like the Lessons tab: the main board and layout are hidden while it is open. Under the board,
// "Ask the coach" sends a question with the position, the line and the reasons (h.ask).
import { Chess } from './vendor/chess.js';
import { play as sfx, moveSound } from './sound.js';
import { REPERTOIRE } from './repertoire-config.js';
import { ATTACKS, THEMES, THEME_SOURCES } from './attacks.js';
import { rankReplies, oneIn } from './rank.js';

const FILES = 'abcdefgh';
const PANES = [
  { id: 'meet', label: "Who you'll meet", short: 'Meet' },
  { id: 'punish', label: 'Punish off-book', short: 'Punish' },
  { id: 'replies', label: 'Replies', short: 'Replies' },
  { id: 'traps', label: 'Traps', short: 'Traps' },
  { id: 'attack', label: 'Attack plan', short: 'Attack' },
];
let dataP = null;
// a failed fetch is forgotten, so the next visit to the tab tries again
const loadData = () => (dataP ||= fetch('repertoire-data.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => { if (!d) dataP = null; return d; }));

// "6...Nxh5" for the move at ply index i (0 = White's first move)
const label = (i, san) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}${san}`;
function lineText(sans, from = 0) {   // numbered SAN from ply `from`: "5.h4 O-O 6.h5"
  let out = '';
  for (let i = from; i < sans.length; i++) out += (i % 2 === 0 ? `${out ? ' ' : ''}${Math.floor(i / 2) + 1}.` : (i === from ? `${Math.floor(i / 2) + 1}...` : ' ')) + sans[i];
  return out;
}
const fmtEval = (cp) => (Math.abs(cp) >= 9000 ? (cp > 0 ? 'mate' : '-mate') : `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`);
const plyOf = (sans, lab) => sans.findIndex((s, i) => label(i, s) === lab);

export function createRepertoire(h) {
  const { root, esc } = h;
  const R = { op: REPERTOIRE[0].id, sec: null, pane: 'meet', view: null, item: null, drill: null, queue: null, sel: null, boardOpen: false, chat: [] };
  let data = null, loaded = false;
  const rep = () => (h.P.data.rep ||= { cleared: {} });

  const opening = () => REPERTOIRE.find((o) => o.id === R.op) || REPERTOIRE[0];
  const section = () => opening().sections.find((s) => s.id === R.sec) || opening().sections[0];
  const secKey = (s = section()) => `${opening().id}/${s.id}`;
  const seedsOf = (s) => s.seeds.map((x) => x.split(' '));
  const startsWithSeed = (s, moves) => seedsOf(s).some((sd) => sd.every((m, i) => moves[i] === m));
  const famLines = (s) => (h.FAMILY.get(s.fam) ? h.familyLines(h.FAMILY.get(s.fam)).filter(Boolean) : []);

  // ---- section content
  function punishItems(s) {
    const key = secKey(s), items = [];
    for (const p of ATTACKS) {
      if (!p.punish || !(p.sections || []).includes(key)) continue;
      const all = p.moves.split(' '), at = plyOf(all, p.punish.at), upto = plyOf(all, p.punish.upto);
      if (at < 0 || upto < at) continue;
      const moves = all.slice(0, at + 1);
      items.push({ id: `v:${p.id}`, moves, punish: all.slice(at + 1), core: upto - at, freq: p.punish.freq, evalText: p.punish.eval,
        mistake: `${label(at, all[at])} walks into a known pattern.${p.when ? ` ${p.when}` : ''}`, why: p.punish.why,
        note: (i) => p.notes?.[label(i, all[i])] || '', source: p.source?.name });
    }
    for (const d of (data?.sections?.[key]?.punish || []).filter((x) => x.refute?.length)) {
      const id = `d:${d.moves.join(' ')}`;
      const same = items.find((x) => x.moves.join(' ') === d.moves.join(' '));
      if (same) { same.freq = `${Math.round(d.share * 100)}% of games here`; continue; }   // a video pattern Black really falls into
      const pawns = (d.loss / 100).toFixed(1), at = d.moves.length - 1;
      const best = d.best && d.best !== d.moves.at(-1) ? ` ${label(at, d.best)} was the move${d.bestEval != null ? ` (Stockfish ${fmtEval(d.bestEval)})` : ''}.` : '';
      items.push({ id, moves: d.moves, punish: d.refute, core: d.notes ? 1 : Math.min(3, d.refute.length), freq: `${Math.round(d.share * 100)}% of games here`, evalText: fmtEval(d.eval),
        mistake: `${label(at, d.moves[at])} is not theory and gives away about ${pawns} pawn${pawns === '1.0' ? '' : 's'}.${best} Seen in ${d.n} games under 1800.`,
        why: d.why || '', note: (i) => d.notes?.[i - d.moves.length] || '' });
    }
    return items;
  }
  const replyLines = (s) => famLines(s).filter((o) => h.inSection(o, 'line') && o.kind !== 'transposition' && startsWithSeed(s, o.moves));
  const trapLines = (s) => famLines(s).filter((o) => h.inSection(o, 'trap') && startsWithSeed(s, o.moves));
  const patterns = (s) => ATTACKS.filter((p) => (p.sections || []).includes(secKey(s)));

  // ---- Who you'll meet: the opening's opponent setups ranked at the chosen rating (rank.js)
  const posOf = (moves) => { const g = new Chess(); for (const m of moves) g.move(m); return g.fen().split(' ').slice(0, 4).join(' '); };
  function ranked() {   // null until the explorer has loaded
    if (!h.explorerLoaded()) return null;
    const op = opening();
    const repliesAt = (moves) => { const g = new Chess(); for (const m of moves) g.move(m); return h.explorerMoves(g.fen()); };
    const { leaves, rare } = rankReplies(op, repliesAt);
    // every position your book lines for this opening pass through, and how many lines pass each
    const through = new Map();
    const fams = [...new Set(op.sections.map((x) => x.fam))];
    for (const f of fams) {
      const fam = h.FAMILY.get(f); if (!fam) continue;
      for (const o of h.familyLines(fam).filter(Boolean)) {
        const g = new Chess(), seen = new Set();
        for (const m of o.moves) { try { if (!g.move(m)) break; } catch { break; } seen.add(g.fen().split(' ').slice(0, 4).join(' ')); }
        for (const k of seen) through.set(k, (through.get(k) || 0) + 1);
      }
    }
    for (const l of leaves) l.lines = through.get(posOf(l.moves)) || 0;
    return { leaves, rare };
  }

  // ---- the board view: a line of moves, stepped through
  function setView(v) { R.view = v; R.sel = null; R.boardOpen = true; R.chat = []; }
  function showItem(it, drill = false) {
    R.item = it.id;
    setView({ moves: [...it.moves, ...it.punish], at: it.moves.length, min: Math.max(0, it.moves.length - 6), item: it, notes: it.note });
    R.drill = drill ? { item: it, done: false, wrong: null } : null;
    render();
    scrollBoard();
  }
  function showLine(moves, at, notes, title) {
    R.item = null; R.drill = null;
    setView({ moves, at, min: 0, notes, title });
    render(); scrollBoard();
  }
  const scrollBoard = () => { if (h.narrow()) root.querySelector('.rep-board')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };

  function viewGame(v = R.view) {
    const g = new Chess();
    for (const m of v.moves.slice(0, v.at)) g.move(m);
    return g;
  }

  // ---- drill: play the punishing move yourself
  function onSquare(sq) {
    const d = R.drill;
    if (!d || d.done) return;
    const g = viewGame();
    if (R.sel) {
      const mv = g.moves({ square: R.sel, verbose: true }).find((m) => m.to === sq);
      if (mv) {
        R.sel = null;
        const want = d.item.punish[0];
        if (mv.san === want) return passDrill(d, mv, null);
        // another move may win just as well: ask Stockfish before calling it wrong
        d.checking = mv.san; render();
        const after = new Chess(g.fen()); after.move(mv.san);
        h.analyse(after.fen()).then((r) => {
          if (R.drill !== d || d.done) return;
          d.checking = null;
          const l = r?.lines?.[0], cp = l ? (l.mate !== undefined ? (l.mate > 0 ? 10000 : -10000) : l.cp ?? 0) : -99999;
          const target = Math.min(evalCp(d.item.evalText) - 60, 300);   // keeps most of the win, and at least +3
          if (cp >= Math.max(100, target)) return passDrill(d, mv, mv.san);
          d.wrong = mv.san; sfx('bad'); render();
        }).catch(() => { if (R.drill === d) { d.checking = null; d.wrong = mv.san; sfx('bad'); render(); } });
        return;
      }
    }
    const p = g.get(sq);
    R.sel = p && p.color === g.turn() ? (R.sel === sq ? null : sq) : null;
    render();
  }
  function passDrill(d, mv, other) {
    d.done = true; d.wrong = null; d.other = other;
    rep().cleared[d.item.id] = new Date().toISOString().slice(0, 10); h.save();
    if (other) { R.view = { ...R.view, moves: [...R.view.moves.slice(0, R.view.at), other], at: R.view.at + 1 }; }
    else R.view.at++;
    moveSound(mv, false); sfx('good');
    render();
  }
  const evalCp = (t) => (/mate/.test(t) ? 10000 : Math.round(parseFloat(t) * 100) || 0);
  function drillAll() {
    const items = punishItems(section());
    if (!items.length) return;
    R.queue = items.map((x) => x.id);
    showItem(items[0], true);
  }
  function nextInQueue() {
    if (!R.queue) return;
    const items = punishItems(section());
    const i = R.queue.indexOf(R.item), next = items.find((x) => x.id === R.queue[i + 1]);
    if (next) showItem(next, true);
    else { R.queue = null; R.drill = null; h.toast(`<b>All ${items.length} punishments drilled</b>Come back tomorrow and they will stick.`); render(); }
  }

  // ---- rendering
  function boardHtml(g, v) {
    const last = v.at > 0 ? g.history({ verbose: true }).at(-1) : null;
    const dests = R.sel ? g.moves({ square: R.sel, verbose: true }).map((m) => m.to) : [];
    let sqs = '';
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const sq = FILES[c] + (8 - r), p = g.get(sq), light = (c + r) % 2 === 0;
      const cls = ['rb-sq', light ? 'l' : 'd', last && (last.from === sq || last.to === sq) ? 'last' : '', R.sel === sq ? 'sel' : '', dests.includes(sq) ? 'dest' : ''].filter(Boolean).join(' ');
      sqs += `<button type="button" class="${cls}" data-sq="${sq}" aria-label="${sq}${p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''}"${R.drill && !R.drill.done ? '' : ' tabindex="-1"'}>` +
        (p ? `<img src="pieces/${p.color}${p.type.toUpperCase()}.svg" alt="" draggable="false">` : '') +
        (r === 7 ? `<span class="rb-c f">${FILES[c]}</span>` : '') + (c === 0 ? `<span class="rb-c r">${8 - r}</span>` : '') + '</button>';
    }
    // arrow: the punishing move (shown, or after a wrong try in a drill), else nothing
    let arrow = '';
    const it = v.item;
    const showArrow = it && v.at === it.moves.length && (!R.drill || R.drill.wrong);
    if (showArrow && it.punish[0]) {
      const m = new Chess(g.fen()).move(it.punish[0]);
      const xy = (s) => [FILES.indexOf(s[0]) + 0.5, 8 - Number(s[1]) + 0.5];
      const [x1, y1] = xy(m.from), [x2, y2] = xy(m.to), len = Math.hypot(x2 - x1, y2 - y1), k = (len - 0.32) / len;
      arrow = `<svg class="rb-arrows" viewBox="0 0 8 8" aria-hidden="true"><defs><marker id="rb-ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="var(--arrow-good)"/></marker></defs>` +
        `<line x1="${x1}" y1="${y1}" x2="${x1 + (x2 - x1) * k}" y2="${y1 + (y2 - y1) * k}" stroke="var(--arrow-good)" stroke-width=".2" stroke-linecap="round" marker-end="url(#rb-ah)"/></svg>`;
    }
    return `<div class="rb-board${R.drill && !R.drill.done ? ' live' : ''}" role="group" aria-label="Board">${sqs}${arrow}</div>`;
  }

  function coachHtml(g, v) {
    const it = v.item, h2 = v.moves;
    if (R.drill) {
      const d = R.drill;
      if (d.checking) return `Checking <b>${esc(d.checking)}</b> with Stockfish…`;
      if (d.done && d.other) return `<b>${esc(label(it.moves.length, d.other))} also wins.</b> Stockfish's choice was <b>${esc(label(it.moves.length, it.punish[0]))}</b>: ${esc(it.why)}`;
      if (d.done && v.at > it.moves.length + 1) return afterNote(v, it);
      if (d.done) return `<b>Right: ${esc(label(it.moves.length, it.punish[0]))}!</b> ${esc(it.why)} Stockfish: <b>${esc(it.evalText)}</b>.` +
        (it.punish.length > 1 ? ` Step on with › to see how it continues.` : '');
      if (d.wrong) return `<b>Not that: ${esc(d.wrong)}.</b> The punishment is <b>${esc(label(it.moves.length, it.punish[0]))}</b> (green arrow). Play it.`;
      return `<b>Your move.</b> Black just played <b>${esc(label(it.moves.length - 1, it.moves.at(-1)))}</b>. Find the move that punishes it.`;
    }
    if (it && v.at === it.moves.length) return `<b>Why it's a mistake:</b> ${esc(it.mistake)} <b>Punish it with ${esc(label(it.moves.length, it.punish[0]))}</b>${it.why ? `: ${esc(it.why)}` : '.'} Stockfish: <b>${esc(it.evalText)}</b>. Step on with › to see how it continues.`;
    if (it && v.at > it.moves.length) return afterNote(v, it);
    if (v.at > 0) {
      const note = v.notes ? v.notes(v.at - 1) : '';
      return `<b>${esc(label(v.at - 1, h2[v.at - 1]))}</b>${note ? `: ${esc(note)}` : ''}`;
    }
    return 'Step through with ›.';
  }

  function afterNote(v, it) {   // a move of the punishment's continuation
    const i = v.at - 1, k = i - it.moves.length, note = v.notes ? v.notes(i) : '';
    const tag = k < it.core ? 'The punishment' : 'How it continues';
    const end = v.at === v.moves.length ? ` <b>End of the line.</b> Stockfish rated the position after Black's mistake ${esc(it.evalText)} for White.` : '';
    return `<span class="rep-step">${tag}</span><b>${esc(label(i, v.moves[i]))}</b>${note ? `: ${esc(note)}` : ''}${end}`;
  }

  // ---- ask the coach about what is on the board
  const QUICK = {
    drill: ['Give me a hint', "What is Black's move doing wrong?"],
    item: ["Why is Black's move a mistake?", 'Why does the punishment work?', 'What if Black defends differently?'],
    line: ['Why this move?', 'What is the plan from here?', "What are Black's best options here?"],
  };
  function askContext() {
    const v = R.view, op = opening(), s = section(), it = v?.item, out = [];
    out.push(`Mode: the Repertoire tab. The student plays the ${op.name} (${op.moves}) as White and is studying "${s.title || s.label}" (${s.setup || ''}).`);
    const hide = !!(R.drill && !R.drill.done);
    if (it) {
      out.push(`Black's off-book move: ${label(it.moves.length - 1, it.moves.at(-1))} after ${lineText(it.moves)}. How often: ${it.freq}.`);
      out.push(`Why it's a mistake: ${it.mistake}`);
    }
    if (it && !hide) {   // a drill must not carry the answer, whatever the prompt says
      out.push(`The punishment and its continuation (Stockfish): ${lineText([...it.moves, ...it.punish], it.moves.length)}. Eval after the mistake: ${it.evalText} (White's view).`);
      if (it.why) out.push(`Why the punishment works (worked out from the board and Stockfish's line): ${it.why}`);
      const notes = it.punish.map((m, k) => [label(it.moves.length + k, m), it.note(it.moves.length + k)]).filter((x) => x[1]);
      if (notes.length) out.push(`Move-by-move notes: ${notes.map(([l, n]) => `${l}: ${n}`).join(' | ')}`);
      if (it.source) out.push(`This pattern is from ${it.source}.`);
    } else if (v && !it) {
      out.push(`Line on the board: "${v.title || 'line'}": ${lineText(v.moves)}.`);
      if (v.at > 0 && v.notes?.(v.at - 1)) out.push(`Note on ${label(v.at - 1, v.moves[v.at - 1])}: ${v.notes(v.at - 1)}`);
    }
    if (hide) out.push('The student is in a DRILL and must find the punishing move. Do NOT name the move or the piece that makes it. Give a nudge: what Black left loose, which squares or lines to look at.');
    out.push(`Position on the board now (after ${v && v.at ? label(v.at - 1, v.moves[v.at - 1]) : 'the start'}): ${v ? viewGame(v).fen() : ''}. Moves so far: ${v && v.at ? lineText(v.moves.slice(0, v.at)) : '(none)'}.`);
    out.push('Answer for a club player under 1800: concrete, short, name the squares and pieces. Engine lines are the source of truth.');
    return out.join('\n');
  }
  async function askCoach(q) {
    q = q.trim();
    if (!q || !R.view || R.chat.some((m) => m.pending)) return;
    const msg = { q, pending: true }, chat = R.chat;
    chat.push(msg);
    render();
    try {
      const history = chat.filter((m) => m.a).flatMap((m) => [{ role: 'user', content: m.q }, { role: 'assistant', content: m.a }]).slice(-8);
      const r = await h.ask({ question: q, context: askContext(), fen: viewGame().fen(), hide: !!(R.drill && !R.drill.done), history });
      Object.assign(msg, { a: r.answer, html: r.html, who: r.who });
    } catch (e) { msg.err = e.message || 'The coach did not answer.'; }
    msg.pending = false;
    if (R.chat === chat) { render(); root.querySelector('.rep-chat .rep-msg:last-child')?.scrollIntoView({ block: 'nearest' }); }
  }
  function chatHtml() {
    const kind = R.drill && !R.drill.done ? 'drill' : R.view?.item ? 'item' : 'line';
    const busy = R.chat.some((m) => m.pending);
    return '<div class="rep-ask">' +
      (R.chat.length ? `<div class="rep-chat">${R.chat.map((m) => `<div class="rep-msg user">${esc(m.q)}</div>` +
        (m.pending ? '<div class="rep-msg ai muted">Thinking…</div>' : m.err ? `<div class="rep-msg err">${esc(m.err)}</div>` : `<div class="rep-msg ai"><div class="who">${esc(m.who || 'Coach')}</div>${m.html}</div>`)).join('')}</div>` : '') +
      `<div class="rep-chips rep-quick">${QUICK[kind].map((x) => `<button type="button" data-ask="${esc(x)}"${busy ? ' disabled' : ''}>${esc(x)}</button>`).join('')}</div>` +
      `<form class="rep-ask-form"><input type="text" name="q" placeholder="Ask the coach why…" aria-label="Ask the coach about this position" autocomplete="off"${busy ? ' disabled' : ''}><button type="submit" class="primary"${busy ? ' disabled' : ''}>Ask</button></form></div>`;
  }

  function render() {
    const inp = root.querySelector('.rep-ask-form input'), typed = inp?.value || '', chatTop = root.querySelector('.rep-chat')?.scrollTop;
    if (inp && document.activeElement === inp) R.wantFocus = true;   // kept while the field is disabled for a pending answer
    else if (inp && !inp.disabled) R.wantFocus = false;
    if (!R.sec || !opening().sections.some((s) => s.id === R.sec)) R.sec = opening().sections[0].id;
    const op = opening(), s = section(), secData = data?.sections?.[secKey(s)];
    const items = punishItems(s), replies = replyLines(s), traps = trapLines(s), pats = patterns(s);
    const counts = { meet: null, punish: items.length, replies: replies.length, traps: traps.length + pats.length, attack: null };
    if (!R.view && items[0]) { R.item = items[0].id; R.chat = []; R.view = { moves: [...items[0].moves, ...items[0].punish], at: items[0].moves.length, min: Math.max(0, items[0].moves.length - 6), item: items[0], notes: items[0].note }; }

    // sub-tabs
    const tabs = REPERTOIRE.map((o) => `<button type="button" role="tab" class="rep-op${o.id === op.id ? ' on' : ''}" aria-selected="${o.id === op.id}" data-op="${o.id}">${esc(o.name)} <span class="mono">${esc(o.moves)}</span></button>`).join('') +
      '<button type="button" class="rep-op add" data-act="add">+ Add an opening</button>';

    // Black plays list (desktop) and select (phone)
    let list = '', lastGroup;
    const pct = (x) => (x == null ? '' : `${Math.round(x * 100)}%`);
    for (const x of op.sections) {
      if (x.group !== lastGroup && x.group) {
        const gs = data?.groups?.[x.group];
        list += `<div class="rep-group">${esc(x.group)}${gs ? ` (${pct(gs)} of games; shares below are of this group)` : ''}</div>`;
      }
      lastGroup = x.group;
      const on = x.id === s.id;
      list += `<button type="button" class="rep-sec${on ? ' on' : ''}" data-sec="${x.id}"${on ? ' aria-current="true"' : ''}><span>${esc(x.label)}${x.note ? ` <i>${esc(x.note)}</i>` : ''}</span><span class="mono">${pct(data?.sections?.[`${op.id}/${x.id}`]?.share)}</span></button>`;
    }
    const select = `<label class="rep-pick"><span class="eyebrow">Black plays</span><select data-act="sec">${op.sections.map((x) => `<option value="${x.id}"${x.id === s.id ? ' selected' : ''}>${esc(x.label)}${data?.sections?.[`${op.id}/${x.id}`]?.share != null ? ` · ${pct(data.sections[`${op.id}/${x.id}`].share)}` : ''}</option>`).join('')}</select></label>`;

    // board card
    let board = '';
    const v = R.view;
    if (v) {
      const g = viewGame(v);
      const head = v.item && v.at === v.item.moves.length && !(R.drill && R.drill.done)
        ? `<span class="eyebrow">Black just played</span><span class="mono bad">${esc(label(v.item.moves.length - 1, v.item.moves.at(-1)))}?</span>`
        : `<span class="eyebrow">${esc(v.title || (R.drill ? 'Drill' : 'Line'))}</span><span class="mono">${v.at ? esc(label(v.at - 1, v.moves[v.at - 1])) : 'start'}</span>`;
      const queueNote = R.queue ? `<span class="muted small">${R.queue.indexOf(R.item) + 1} of ${R.queue.length}</span>` : '';
      board = `<section class="rep-board card${R.boardOpen ? ' open' : ''}"><div class="rep-board-head">${head}${queueNote}</div>${boardHtml(g, v)}` +
        `<div class="rep-steps"><button type="button" data-act="prev" aria-label="Previous move"${v.at <= v.min || (R.drill && !R.drill.done) ? ' disabled' : ''}>‹</button><button type="button" data-act="next" aria-label="Next move"${v.at >= v.moves.length || (R.drill && !R.drill.done) ? ' disabled' : ''}>›</button></div>` +
        `<div class="rep-coach"><span class="coach-av" aria-hidden="true"></span><p>${coachHtml(g, v)}</p></div>` +
        (R.drill?.wrong ? '<button type="button" class="rep-wide" data-act="retry">Try again</button>' : '') +
        (R.drill?.done && R.queue ? `<button type="button" class="rep-wide primary" data-act="nextq">${R.queue.indexOf(R.item) + 1 < R.queue.length ? 'Next punishment' : 'Finish'}</button>` : '') +
        chatHtml() + '</section>';
    }

    // pane content
    const segs = PANES.map((p) => `<button type="button" role="tab" class="seg-btn${p.id === R.pane ? ' active' : ''}" aria-selected="${p.id === R.pane}" data-pane="${p.id}"><span class="wide">${p.label}</span><span class="narrow">${p.short}</span>${counts[p.id] != null ? ` <span class="count${p.id === 'punish' ? ' hot' : ''}">${counts[p.id]}</span>` : ''}</button>`).join('');
    let body = '';
    if (R.pane === 'punish') {
      const cleared = rep().cleared;
      const full = (it) => [...it.moves, ...it.punish], cut = (it) => it.moves.length + it.core;
      body = (items.length ? `<div class="rep-actions"><button type="button" class="ink" data-act="drillall">Drill all ${items.length} punishments</button><button type="button" data-act="play">Play this opening vs Stockfish</button></div>` : '') +
        `<p class="rep-hint">Moves Black really plays here that are <b>not theory</b>, most common first: why each is a mistake, the move that punishes it and how the punishment continues. Tap <b>Show</b> and step through with ›, or ask the coach under the board.</p>` +
        (items.length ? `<div class="rep-cards">${items.map((it, i) => `<article class="rep-card${it.id === R.item ? ' on' : ''}">` +
          `<div class="rep-rank">${cleared[it.id] ? '<svg viewBox="0 0 24 24" aria-label="Drilled"><path d="m5 12 5 5 9-10"/></svg>' : i + 1}</div>` +
          `<div class="rep-card-body"><div class="rep-line"><span class="mono muted">${esc(lineText(it.moves.slice(0, -1), Math.max(0, it.moves.length - 4)))}</span><span class="mono bad">${esc(label(it.moves.length - 1, it.moves.at(-1)))}?</span><span class="rep-freq">${esc(it.freq)}</span></div>` +
          `<div class="rep-line"><span class="rep-tag">Punish</span><span class="mono good">${esc(lineText(full(it).slice(0, cut(it)), it.moves.length))}</span>` +
          (it.punish.length > it.core ? `<span class="mono muted rep-cont">${esc(lineText(full(it), cut(it)))}</span>` : '') + `<span class="mono muted small">Stockfish ${esc(it.evalText)}</span></div>` +
          `<p class="rep-why"><b>Why it's a mistake.</b> ${esc(it.mistake)}</p>` +
          (it.why ? `<p class="rep-why"><b>Why ${esc(label(it.moves.length, it.punish[0]))} punishes it.</b> ${esc(it.why)}</p>` : '') + '</div>' +
          `<div class="rep-card-btns"><button type="button" data-show="${esc(it.id)}">Show</button><button type="button" class="primary" data-drill="${esc(it.id)}">Drill</button></div></article>`).join('')}</div>`
          : `<div class="bempty muted small">${data ? 'No common off-book mistakes found here in games under 1800.' : loaded ? 'Could not load the real-game data. Open the tab again to retry.' : 'Loading the real-game data…'}</div>`);
    } else if (R.pane === 'meet') {
      const rk = ranked();
      const bands = h.bandNames() || [];
      const cur = h.band();
      const seg = `<div class="seg rep-bands" role="radiogroup" aria-label="Your opponents' rating">${[-1, ...bands.keys()].map((b) =>
        `<button type="button" role="radio" class="seg-btn${b === cur ? ' active' : ''}" aria-checked="${b === cur}" data-band="${b}">${b < 0 ? 'All' : esc(bands[b])}</button>`).join('')}</div>`;
      if (!rk) {
        body = seg + `<div class="bempty muted small">${h.explorerFailed() ? 'The opening explorer did not load. Check your connection and reload.' : 'Loading the real-game data…'}</div>`;
        if (!h.explorerFailed() && !R.meetWait) R.meetWait = h.explorerReady.then(() => { R.meetWait = null; if (R.pane === 'meet') render(); });
      } else {
        const top = rk.leaves[0]?.share || 1;
        const covered = rk.leaves.filter((l) => l.lines).reduce((a, l) => a + l.share, 0);
        const gaps = rk.leaves.filter((l) => !l.lines);
        const gap = gaps[0];
        const who = cur < 0 ? 'all ratings' : `players rated ${bands[cur]}`;
        body = seg +
          `<p class="rep-hint">Every way Black meets your ${esc(op.name)}, ranked by how often ${esc(who)} choose it: share of <b>all</b> your games with this opening. Learn from the top down.</p>` +
          `<div class="rep-meet-sum"><b>Your lines reach ${Math.round(covered * 100)}% of these games.</b>` +
          (gap ? ` Biggest gap: <span class="mono">${esc(lineText(gap.moves))}</span>, about 1 in ${oneIn(gap.share)} games, with no line yet.` : ' Every common reply has a line.') + '</div>' +
          `<div class="rep-rows">${rk.leaves.map((l, i) => `<div class="rep-row rep-meet${l.lines ? '' : ' gap'}"><div class="rep-rank">${i + 1}</div>` +
            `<div><span class="mono"><b>${esc(lineText(l.moves))}</b></span>` +
            `<span class="rep-meet-bar" aria-hidden="true"><span style="width:${Math.max(2, Math.round((l.share / top) * 100))}%"></span></span>` +
            `<span class="small"><b>${(l.share * 100).toFixed(1)}%</b> · about 1 in ${oneIn(l.share)} games · ` +
            (l.lines ? `${l.lines} line${l.lines > 1 ? 's' : ''} in your book` : '<span class="bad">no line yet</span>') +
            (l.sec ? ` · section <i>${esc(l.sec.label)}</i>` : ' · outside this opening&rsquo;s sections') + '</span></div>' +
            `<div class="rep-card-btns"><button type="button" data-meet="${i}">Show</button>${l.sec ? `<button type="button" data-meetsec="${esc(l.sec.id)}">Open</button>` : ''}</div></div>`).join('')}</div>` +
          `<p class="small muted">Rarer replies (under 3% at their branch): ${(rk.rare * 100).toFixed(1)}% of games. Source: the offline opening explorer, Lichess rated blitz, rapid and classical games. The rating switch also sets the Openings tab's real-game numbers.</p>`;
      }
    } else if (R.pane === 'replies') {
      body = `<p class="rep-hint">Your book lines in this section. Show steps through one here; Study opens it in Openings with the full notes and drills.</p>` +
        `<div class="rep-rows">${replies.map((o) => `<div class="rep-row"><div><b>${esc(o.branch)}</b><span class="mono muted small">${esc(lineText(o.moves, Math.min(...seedsOf(s).map((x) => x.length))))}</span></div>` +
        `<div class="rep-card-btns"><button type="button" data-line="${esc(o.id)}">Show</button><button type="button" data-study="${esc(o.id)}">Study</button></div></div>`).join('') || '<div class="bempty muted small">No book lines start here yet.</div>'}</div>`;
    } else if (R.pane === 'traps') {
      body = `<p class="rep-hint">Traps you can set in this section, and attacking patterns to aim for.</p>` +
        (pats.length ? `<div class="rep-rows">${pats.map((p) => `<div class="rep-row"><div><span class="rep-theme">${esc(p.theme)}</span><b>${esc(p.title)}</b><span class="small muted">${esc(p.when)}</span><span class="small">${esc(p.idea)}</span><span class="small muted">From <a href="${esc(p.source.url)}" target="_blank" rel="noopener">${esc(p.source.name)}</a>. Stockfish ${esc(p.eval)}.</span></div>` +
          `<div class="rep-card-btns"><button type="button" class="primary" data-pat="${esc(p.id)}">Show</button></div></div>`).join('')}</div>` : '') +
        (traps.length ? `<div class="rep-sub">Trap lines</div><div class="rep-rows">${traps.map((o) => `<div class="rep-row"><div><b>${esc(o.branch)}</b><span class="mono muted small">${esc(lineText(o.moves, Math.min(...seedsOf(s).map((x) => x.length))))}</span></div>` +
          `<div class="rep-card-btns"><button type="button" data-line="${esc(o.id)}">Show</button><button type="button" data-study="${esc(o.id)}">Study</button></div></div>`).join('')}</div>` : '') +
        (!pats.length && !traps.length ? '<div class="bempty muted small">No traps written for this section yet.</div>' : '');
    } else {
      const f = h.FAMILY.get(s.fam), plan = f && h.planOf(f), side = f?.side || 'w';
      const [mine, theirs] = plan ? h.planSides(f, plan, side) : [[], []];
      const ul = (xs) => (xs?.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
      const themes = THEMES[op.id] || [];
      body = '<div class="rep-actions"><button type="button" data-act="play">Play this opening vs Stockfish</button></div>' +
        (plan ? `<p class="rep-hint">${esc(plan.structure)}</p><div class="rep-sub">Your plan</div>${ul(mine)}<div class="rep-sub">Watch for</div>${ul(theirs)}${plan.avoid?.length ? `<div class="rep-sub">Avoid</div>${ul(plan.avoid)}` : ''}` : '') +
        (themes.length ? `<div class="rep-sub">Attacking themes</div><ul>${themes.map((t) => `<li><b>${esc(t.t)}.</b> ${esc(t.d)}</li>`).join('')}</ul>` : '') +
        (pats.length ? `<div class="rep-sub">Patterns in this section</div><div class="rep-chips">${pats.map((p) => `<button type="button" data-pat="${esc(p.id)}">${esc(p.title)}</button>`).join('')}</div>` : '') +
        `<p class="small muted">Read more: ${THEME_SOURCES.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(' · ')}</p>`;
    }

    root.innerHTML = `<div class="rep-ops" role="tablist" aria-label="My repertoire">${tabs}</div>` +
      `<div class="rep-cols"><aside class="rep-list card"><span class="eyebrow">Black plays</span><span class="small muted">Share of games under 1800 on Lichess</span>${list}</aside>` +
      `${select}${board}<section class="rep-main"><div>${R.pane === 'meet'
        ? `<h2 class="rep-title">${esc(op.name)}: who you'll meet</h2><p class="mono muted small">${esc(op.moves)} · every reply, most common first</p>`
        : `<h2 class="rep-title">${esc(s.title || s.label)}</h2><p class="mono muted small">${esc(lineText(seedsOf(s)[0]))} · ${esc(s.setup || '')}</p>`}</div>` +
      `<div class="seg rep-panes" role="tablist" aria-label="Section">${segs}</div>${body}</section></div>`;
    const ni = root.querySelector('.rep-ask-form input');
    if (ni && typed) ni.value = typed;
    if (ni && R.wantFocus && !ni.disabled) ni.focus({ preventScroll: true });
    const nc = root.querySelector('.rep-chat');
    if (nc && chatTop != null) nc.scrollTop = chatTop;
  }

  // ---- events
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button, a');
    if (!t || !root.contains(t) || t.tagName === 'A') return;
    const d = t.dataset;
    const items = () => punishItems(section());
    if (d.sq) return onSquare(d.sq);
    if (d.ask) return askCoach(d.ask);
    if (d.op) { R.op = d.op; R.sec = null; R.view = null; R.drill = null; R.queue = null; R.boardOpen = false; return render(); }
    if (d.sec) { R.sec = d.sec; R.view = null; R.drill = null; R.queue = null; R.boardOpen = false; return render(); }
    if (d.pane) { R.pane = d.pane; return render(); }
    if (d.band != null) { h.setBand(+d.band); return render(); }
    if (d.meet != null) {
      const l = ranked()?.leaves[+d.meet]; if (!l) return;
      return showLine(l.moves, l.moves.length, () => '', `${(l.share * 100).toFixed(1)}% of games`);
    }
    if (d.meetsec) { R.sec = d.meetsec; R.pane = 'replies'; R.view = null; R.drill = null; R.queue = null; R.boardOpen = false; return render(); }
    if (d.show) { R.queue = null; const it = items().find((x) => x.id === d.show); if (it) showItem(it); return; }
    if (d.drill) { R.queue = null; const it = items().find((x) => x.id === d.drill); if (it) showItem(it, true); return; }
    if (d.line) {
      const o = h.LINE.get(d.line); if (!o) return;
      return showLine(o.moves, Math.min(o.moves.length, Math.max(...seedsOf(section()).map((x) => x.length)) + 1), (i) => o.notes?.[i] || '', o.branch);
    }
    if (d.study) return h.onStudy(d.study);
    if (d.pat) {
      const p = ATTACKS.find((x) => x.id === d.pat); if (!p) return;
      const all = p.moves.split(' '), from = Math.max(0, plyOf(all, p.from));
      return showLine(all, from + 1, (i) => p.notes?.[label(i, all[i])] || '', p.title);
    }
    switch (d.act) {
      case 'add': return h.onAdd();
      case 'prev': if (R.view && R.view.at > R.view.min) { R.view.at--; render(); } return;
      case 'next': if (R.view && R.view.at < R.view.moves.length) { R.view.at++; const mv = viewGame().history({ verbose: true }).at(-1); if (mv) moveSound(mv, false); render(); } return;
      case 'retry': if (R.drill) { R.drill.wrong = null; render(); } return;
      case 'nextq': return nextInQueue();
      case 'drillall': return drillAll();
      case 'play': return h.onPlay(section().fam);
    }
  });
  root.addEventListener('submit', (e) => {
    if (!e.target.matches('.rep-ask-form')) return;
    e.preventDefault();
    const inp = e.target.elements.q, q = inp.value;
    inp.value = '';
    askCoach(q);
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-act="sec"]')) { R.sec = e.target.value; R.view = null; R.drill = null; R.queue = null; R.boardOpen = false; render(); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.target.closest('select, input, textarea, form') || !R.view || (R.drill && !R.drill.done)) return;
    if (e.key === 'ArrowLeft' && R.view.at > R.view.min) { R.view.at--; render(); root.querySelector('[data-act="prev"]')?.focus(); }
    else if (e.key === 'ArrowRight' && R.view.at < R.view.moves.length) { R.view.at++; render(); root.querySelector('[data-act="next"]')?.focus(); }
  });

  return {
    select(id) {   // Learn's "Punish off-book": open one repertoire opening
      if (!REPERTOIRE.some((o) => o.id === id)) return;
      R.op = id; R.sec = null; R.pane = 'punish'; R.view = null; R.drill = null; R.queue = null; R.chat = [];
      render();
    },
    async open() {
      render();
      root.focus({ preventScroll: true });   // so the arrow keys step the board straight away
      if (!data) {
        loaded = false;
        data = await loadData();
        loaded = true;
        if (!R.drill) R.view = null;   // the first item becomes the board's position, unless a drill is under way
        render();
      }
    },
  };
}
