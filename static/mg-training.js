// Lessons › Middlegames: plans by pawn structure, practised on your own.
// Layout and the four formats are modelled on ChessMind's Middlegame Training (no content taken):
// structure tabs, format and status filters, rows of positions; Who's better (3 buttons),
// Explain it (your words, marked against a checklist), Pick the plan (options), Play the plan
// (moves on the board, Stockfish-close alternatives accepted, hint arrow). Each structure opens
// with a plan card. Data: mg-training.json from tools/middlegames/build_mg.py (every claim
// Stockfish-checked). Progress lives in localStorage; a miss comes back as due, like opening drills.
// Its own board and state: nothing here touches the trainer's game or XP.
import { Chess } from './vendor/chess.js';
import { play as sfx, moveSound } from './sound.js';

const KEY = 'chess-coach-mg-v1';
const GAPS = [1, 3, 7, 21];   // days until the next review, by box (box 1 = solved once)
const FMT = {
  eval: { label: "Who's better", what: 'White, equal or Black' },
  explain: { label: 'Explain it', what: 'Say why in your own words' },
  pick: { label: 'Pick the plan', what: 'Choose between plans' },
  play: { label: 'Play the plan', what: 'Play the moves on the board' },
};
const STATUS = [['all', 'All'], ['new', 'Not done'], ['due', 'Due for review'], ['done', 'Done']];
const FILES = 'abcdefgh';
const SVGNS = 'http://www.w3.org/2000/svg';

let H = {
  esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  ask: null, playFrom: null,
};
export function configureMg(h) { H = { ...H, ...h }; }

const M = {
  root: null, data: null, loading: null, err: '',
  view: 'list', fmt: 'all', status: 'all', struct: 'all',
  prog: {}, last: null,
  queue: [], qi: 0, ex: null, run: null, flip: false, sel: null, chat: [],
  host: null, live: null, tok: 0, askDraft: '',
};
// A new token each time an exercise opens or is left: late timers and coach replies check it.
const leave = () => { M.tok++; };
export function leaveMg() { leave(); M.view = 'list'; }   // a pending opponent reply dies with the token, so don't come back mid-exercise

// ---- progress
const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayStr(d); };
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    M.prog = raw.prog || {};
    M.last = raw.last || null;
    if (FMT[raw.fmt]) M.fmt = raw.fmt;
    if (STATUS.some(([k]) => k === raw.status)) M.status = raw.status;
    if (typeof raw.struct === 'string') M.struct = raw.struct;
  } catch { /* storage blocked: start fresh */ }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ prog: M.prog, last: M.last, fmt: M.fmt, status: M.status, struct: M.struct })); } catch {}
}
function statusOf(id) {
  const p = M.prog[id];
  if (!p) return 'new';
  if (p.due && p.due <= dayStr()) return 'due';
  return p.box >= 1 ? 'done' : 'new';
}
// Only the first answer of the day counts, so repeating an exercise can't farm it to "done".
function record(id, ok) {
  const p = M.prog[id] || { box: 0, miss: 0 };
  const today = dayStr();
  if (p.day === today) return;
  p.day = today;
  if (ok) { p.box = Math.min(p.box + 1, GAPS.length); p.due = addDays(GAPS[p.box - 1]); }
  else { p.box = 0; p.miss = (p.miss || 0) + 1; p.due = addDays(1); }
  M.prog[id] = p;
  save();
}

// ---- data
function loadData() {
  M.loading ||= fetch('mg-training.json')
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((d) => {
      M.data = d;
      M.err = '';
      for (const s of d.structures) for (const x of s.exercises) x.struct = s;
      if (M.struct !== 'all' && !d.structures.some((s) => s.id === M.struct)) M.struct = 'all';   // a saved structure that no longer exists
    })
    .catch((e) => {
      M.loading = null;   // try again next visit
      M.err = e instanceof TypeError ? 'The exercises could not be reached. On this computer the app server has probably stopped: run start-chess.cmd, then reopen the app. On the website, check your internet connection.' : String(e.message || e);
    });
  return M.loading;
}
const structs = () => M.data?.structures || [];
const allEx = () => structs().flatMap((s) => s.exercises);
const findEx = (id) => allEx().find((x) => x.id === id);
function filtered({ fmt = M.fmt, status = M.status, struct = M.struct } = {}) {
  return allEx().filter((x) => (fmt === 'all' || x.type === fmt) && (status === 'all' || statusOf(x.id) === status) && (struct === 'all' || x.struct.id === struct));
}

// ---- small helpers
const e = (s) => H.esc(s);
const turnOf = (fen) => fen.split(' ')[1];
const sideName = (c) => (c === 'w' ? 'White' : 'Black');
const fmtCp = (cp) => (Math.abs(cp) >= 9000 ? (cp > 0 ? 'White mates' : 'Black mates') : `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`);
const verdict = (a) => ({ w: 'White is better', e: 'Equal', b: 'Black is better' }[a]);

function squaresOf(fen, orient) {
  const rows = fen.split(' ')[0].split('/');
  const out = [];
  rows.forEach((row, ri) => {
    let fi = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { for (let k = 0; k < Number(ch); k++) out.push({ sq: FILES[fi] + (8 - ri), dark: (ri + fi) % 2 === 1, p: '' }), fi++; }
      else { out.push({ sq: FILES[fi] + (8 - ri), dark: (ri + fi) % 2 === 1, p: (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase() }); fi++; }
    }
  });
  return orient === 'b' ? out.reverse() : out;
}
function miniBoard(x) {
  const last = x.last || [];
  return `<span class="mg-mini" aria-hidden="true">${squaresOf(x.fen, x.orient).map((c) =>
    `<i class="${c.dark ? 'd' : 'l'}${last.includes(c.sq) ? ' last' : ''}">${c.p ? `<img src="pieces/${c.p}.svg" alt="">` : ''}</i>`).join('')}</span>`;
}

// ---- list view
function renderList() {
  const counts = (k, v) => filtered({ [k]: v }).length;
  const resume = M.last && findEx(M.last);
  const fmts = [['all', 'All formats', 'Mixed, due first'], ...Object.entries(FMT).map(([k, f]) => [k, f.label, f.what])];
  const shown = filtered();
  const sections = structs().filter((s) => M.struct === 'all' || s.id === M.struct).map((s) => {
    const list = shown.filter((x) => x.struct === s);
    const done = s.exercises.filter((x) => statusOf(x.id) === 'done').length;
    return `<section class="mg-sec" aria-labelledby="mg-h-${e(s.id)}">
      <div class="mg-sec-head"><h3 id="mg-h-${e(s.id)}">${e(s.name)}</h3><span class="mg-side ${s.side}">${s.side === 'w' ? 'You, White' : s.side === 'b' ? 'You, Black' : 'Both sides'}</span><span class="muted small">${e(s.from)}</span><span class="mg-count small">${done} of ${s.exercises.length} done</span></div>
      <div class="mg-grid">
        <article class="mg-plan-card"><span class="mg-pill">The plan · 2 min</span><p>${e(s.plan.plan)}</p><p class="mg-honest">${e(s.plan.honest)}</p>
          <button type="button" class="mg-btn light" data-plan="${e(s.id)}">${done ? 'Review the plan' : 'Learn the plan'}</button></article>
        ${list.map((x) => `<button type="button" class="mg-card${statusOf(x.id) === 'done' ? ' faded' : ''}" data-open="${e(x.id)}" aria-label="${e(`${FMT[x.type].label}, ${s.name}, ${sideName(turnOf(x.fen))} to move`)}">
          ${miniBoard(x)}
          <span class="mg-card-row"><span class="mg-tag ${x.type}">${FMT[x.type].label}</span><span class="small muted">${sideName(turnOf(x.fen))} to move</span>${stateLabel(x.id)}</span></button>`).join('')}
        ${list.length ? '' : '<p class="muted small mg-none">Nothing here with these filters.</p>'}
      </div></section>`;
  }).join('');
  M.host.innerHTML = `
    <div class="mg-top">
      <p class="muted">Middlegame plans by pawn structure. Learn the one plan, then find it yourself. Every answer is checked with Stockfish 19.</p>
      ${resume ? `<div class="mg-resume"><div><b>Continue: ${e(resume.struct.name)}</b><span class="small muted">${e(FMT[resume.type].label)}</span></div><button type="button" class="mg-btn primary" data-open="${e(resume.id)}">Resume</button></div>` : ''}
    </div>
    <div class="mg-body">
      <aside class="mg-side-panel" aria-label="Filters">
        <h3>Practice format</h3>
        <div class="mg-filters">${fmts.map(([k, label, what]) => `<button type="button" class="mg-filter${M.fmt === k ? ' on' : ''}" data-fmt="${k}" aria-pressed="${M.fmt === k}"><span class="mg-dot ${k}"></span><span class="mg-ft"><b>${label}</b><small>${what}</small></span><span class="mg-n">${counts('fmt', k)}</span></button>`).join('')}</div>
        <h3>Status</h3>
        <div class="mg-filters">${STATUS.map(([k, label]) => `<button type="button" class="mg-filter${M.status === k ? ' on' : ''}" data-status="${k}" aria-pressed="${M.status === k}"><span class="mg-ft"><b>${label}</b></span><span class="mg-n${k === 'due' && counts('status', 'due') ? ' warn' : ''}">${counts('status', k)}</span></button>`).join('')}</div>
        <p class="small muted">A miss comes back as due tomorrow. Solved ones come back after 1, 3, 7 and 21 days.</p>
      </aside>
      <div class="mg-main">
        <nav class="mg-structs" aria-label="Structures">
          <button type="button" class="${M.struct === 'all' ? 'on' : ''}" data-struct="all" aria-pressed="${M.struct === 'all'}">All ${structs().length}</button>
          ${structs().map((s) => `<button type="button" class="${M.struct === s.id ? 'on' : ''}" data-struct="${e(s.id)}" aria-pressed="${M.struct === s.id}">${e(s.name)}</button>`).join('')}
        </nav>
        ${sections}
      </div>
    </div>
    <p class="el-credit">Layout and formats modelled on ChessMind's Middlegame Training; the plans, exercises and explanations are ours. "Who's better" positions come from real Lichess games (players 1500-2400, Sept 2026 sample). Every eval and every accepted move is checked with Stockfish 19.</p>`;
}
function stateLabel(id) {
  const s = statusOf(id);
  return s === 'done' ? '<span class="mg-state ok">Done</span>' : s === 'due' ? '<span class="mg-state due">Due</span>' : M.prog[id] ? '<span class="mg-state miss">Missed</span>' : '';
}

// ---- plan view
function renderPlan(s) {
  const first = s.exercises[0];
  M.host.innerHTML = `
    <div class="mg-crumbs"><button type="button" class="mg-link" data-act="list">Middlegames</button><span aria-hidden="true">›</span><span>${e(s.name)}</span><span aria-hidden="true">›</span><span>The plan</span></div>
    <div class="mg-planview">
      ${first ? miniBoard(first) : ''}
      <div class="mg-plan-text">
        <h2>${e(s.name)}: the plan</h2>
        <p class="muted">${e(s.from)}</p>
        <h3>The structure</h3><p>${e(s.plan.structure)}</p>
        <h3>The one plan</h3><p>${e(s.plan.plan)}</p>
        <h3>Target squares</h3><ul>${s.plan.targets.map((t) => `<li>${e(t)}</li>`).join('')}</ul>
        <h3>The one mistake</h3><p>${e(s.plan.mistake)}</p>
        <p class="mg-honest-box">${e(s.plan.honest)}</p>
        <div class="mg-actions"><button type="button" class="mg-btn primary" data-start="${e(s.id)}">Start the ${s.exercises.length} exercises</button><button type="button" class="mg-btn" data-act="list">Back</button></div>
      </div>
    </div>`;
}

// ---- exercise view
function openExercise(id, queue) {
  const x = findEx(id);
  if (!x) return;
  M.queue = queue && queue.includes(id) ? queue : [id];
  M.qi = M.queue.indexOf(id);
  M.ex = x;
  M.flip = false;
  M.sel = null;
  M.chat = [];
  M.askDraft = '';
  leave();
  M.last = id;
  save();
  M.run = { game: new Chess(x.fen), step: 0, missed: false, hinted: false, done: false, feed: [], arrow: null, lastMove: x.last || [], answer: null, wrong: null };
  M.view = 'ex';
  render();
}
function nextExercise() {
  if (M.qi + 1 < M.queue.length) return openExercise(M.queue[M.qi + 1], M.queue);
  leave();
  M.view = 'list';
  render();
}
const orient = () => (M.flip ? (M.ex.orient === 'w' ? 'b' : 'w') : M.ex.orient);

function boardHtml() {
  const r = M.run, g = r.game;
  const dests = new Set();
  if (M.sel) for (const mv of g.moves({ square: M.sel, verbose: true })) dests.add(mv.to);
  const sqs = squaresOf(g.fen(), orient());
  return `<div class="mg-board-wrap"><div class="mg-board" aria-label="Board, ${sideName(g.turn())} to move">${sqs.map((c, i) => {
    const cls = [c.dark ? 'd' : 'l', r.lastMove.includes(c.sq) ? 'last' : '', M.sel === c.sq ? 'sel' : '', dests.has(c.sq) ? 'dest' : ''].filter(Boolean).join(' ');
    const coordF = i >= 56 ? `<span class="mg-coord f">${c.sq[0]}</span>` : '';
    const coordR = i % 8 === 0 ? `<span class="mg-coord r">${c.sq[1]}</span>` : '';
    return `<button type="button" class="mg-sq ${cls}" data-sq="${c.sq}" aria-label="${c.sq}${c.p ? ` ${c.p[0] === 'w' ? 'white' : 'black'} ${{ K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }[c.p[1]]}` : ''}">${c.p ? `<img src="pieces/${c.p}.svg" alt="" draggable="false">` : ''}${dests.has(c.sq) ? '<i></i>' : ''}${coordF}${coordR}</button>`;
  }).join('')}</div><svg class="mg-arrows" viewBox="0 0 8 8" aria-hidden="true">${arrowSvg()}</svg></div>`;
}
function arrowSvg() {
  const a = M.run.arrow;
  if (!a) return '';
  const xy = (sq) => {
    let f = FILES.indexOf(sq[0]), r = 8 - Number(sq[1]);
    if (orient() === 'b') { f = 7 - f; r = 7 - r; }
    return [f + 0.5, r + 0.5];
  };
  const [x1, y1] = xy(a[0]), [x2, y2] = xy(a[1]);
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const ex = x2 - ux * 0.3, ey = y2 - uy * 0.3;
  return `<defs><marker id="mg-ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="var(--arrow-alt)"/></marker></defs>
    <line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="var(--arrow-alt)" stroke-width="0.17" stroke-linecap="round" marker-end="url(#mg-ah)"/>`;
}

function panelBody() {
  const x = M.ex, r = M.run;
  if (x.type === 'eval') {
    const btns = ['w', 'e', 'b'].map((k) => {
      const cls = r.answer ? (k === x.answer ? ' ok' : k === r.answer ? ' no' : '') : '';
      return `<button type="button" class="mg-choice${cls}" data-eval="${k}" ${r.answer ? 'disabled' : ''}>${{ w: 'White is better', e: 'Equal', b: 'Black is better' }[k]}</button>`;
    }).join('');
    const fb = r.answer ? `<div class="mg-fb ${r.answer === x.answer ? 'ok' : 'no'}"><b>${r.answer === x.answer ? 'Right.' : `Not quite: ${verdict(x.answer).toLowerCase()}.`}</b> Stockfish ${fmtCp(x.cp)}.</div>
      <div class="mg-why"><span class="mg-eyebrow">What stands out</span><ul>${x.reasons.map((t) => `<li>${e(t)}</li>`).join('')}</ul>
      <p class="small muted">${e(x.source || '')}. Equal means within ±0.35; better means 1.5 or more. Positions in between are left out.</p></div>` : '';
    return `<div class="mg-choices three">${btns}</div>${fb}`;
  }
  if (x.type === 'pick') {
    const opts = x.options.map((o, i) => {
      const cls = r.answer != null ? (o.right ? ' ok' : i === r.answer ? ' no' : '') : '';
      const after = r.answer != null ? `<span class="mg-opt-eval">${e(o.san)} ${fmtCp(o.cp)}</span><span class="mg-opt-why">${e(o.why)}</span>` : '';
      return `<button type="button" class="mg-choice opt${cls}" data-pick="${i}" ${r.answer != null ? 'disabled' : ''}><span class="mg-opt-text">${e(o.text)}</span>${after}</button>`;
    }).join('');
    const fb = r.answer != null ? `<div class="mg-fb ${x.options[r.answer].right ? 'ok' : 'no'}"><b>${x.options[r.answer].right ? 'Right, that is the plan.' : 'Not the plan.'}</b> The right move is on the board.</div>` : '';
    return `<div class="mg-choices">${opts}</div>${fb}`;
  }
  if (x.type === 'play') {
    const feed = r.feed.map((f) => `<li class="mg-step ${f.cls}"><span class="mg-mv">${e(f.label)}</span><span>${e(f.text)}</span></li>`).join('');
    const now = !r.done ? `<li class="mg-step now"><span class="mg-mv">${moveLabel(r.game, '?')}</span><span>${r.wrong ? `<b>${e(r.wrong)} is not the plan. Try again.</b>` : 'Your move.'}</span></li>` : '';
    const end = r.done ? `<div class="mg-fb ${r.missed || r.hinted ? 'no' : 'ok'}"><b>${r.missed || r.hinted ? 'Done, with help.' : 'Clean: the whole plan.'}</b> ${r.missed || r.hinted ? 'It comes back for review tomorrow.' : ''}</div>
      <div class="mg-why"><span class="mg-eyebrow">Stockfish accepts</span><ul>${x.steps.filter((s) => !s.reply).map((s) => {
        const also = Object.entries(s.accept).filter(([san]) => san !== s.san);
        return `<li><b class="mono">${e(s.san)}</b> ${fmtCp(s.cp)}${also.length ? `<span class="muted">; also fine: ${also.map(([san, cp]) => `${e(san)} ${fmtCp(cp)}`).join(', ')}</span>` : ''}</li>`;
      }).join('')}</ul></div>` : '';
    return `<ol class="mg-feed">${feed}${now}</ol>${end}`;
  }
  // explain
  const checked = r.answer != null;
  const list = checked ? `<ul class="mg-check">${x.checklist.map((c, i) => `<li class="${r.hits[i] ? 'ok' : 'no'}">${r.hits[i] ? '✓' : '✗'} ${e(c.text)}</li>`).join('')}</ul>
    <div class="mg-fb ${r.ok ? 'ok' : 'no'}"><b>${verdict(x.answer)}</b> (Stockfish ${fmtCp(x.cp)}). ${r.ok ? 'Good explanation.' : 'Compare with the checklist; it comes back tomorrow.'}</div>
    <p class="small muted">The checklist looks for the key words in what you wrote. Ask the coach below for a proper read of your answer.</p>` : '';
  return `<label class="mg-eyebrow" for="mg-answer">Your answer</label>
    <textarea id="mg-answer" rows="4" placeholder="Who is better, and why? A few sentences is enough." ${checked ? 'readonly' : ''}>${e(r.text || '')}</textarea>
    ${checked ? '' : '<button type="button" class="mg-btn primary" data-act="check">Check answer</button>'}${list}`;
}
function moveLabel(g, san) {
  const n = Number(g.fen().split(' ')[5]);
  return g.turn() === 'w' ? `${n}.${san}` : `${n}...${san}`;
}

function renderEx() {
  const x = M.ex, r = M.run, s = x.struct;
  const done = r.done;
  const mover = sideName(turnOf(x.fen));
  const pct = Math.round(((M.qi + (done ? 1 : 0)) / M.queue.length) * 100);
  M.host.innerHTML = `
    <div class="mg-crumbs"><button type="button" class="mg-link" data-act="list">Middlegames</button><span aria-hidden="true">›</span><span>${e(s.name)}</span><span aria-hidden="true">›</span><span class="mg-tag ${x.type}">${FMT[x.type].label}</span><span class="small muted">Exercise ${M.qi + 1} of ${M.queue.length}</span><span class="mg-bar"><i style="width:${pct}%"></i></span></div>
    <div class="mg-stage">
      <section class="mg-left">
        ${boardHtml()}
        <div class="mg-controls">
          <button type="button" class="mg-btn icon" data-act="flip" aria-label="Flip board" title="Flip board"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M7 4 3 8m4-4 4 4M17 20V4m0 16-4-4m4 4 4-4"/></svg></button>
          ${x.type === 'play' && !done ? '<button type="button" class="mg-btn" data-act="hint">Hint (arrow)</button>' : ''}
          <span class="small muted mg-sfnote">${done ? '' : 'Stockfish hidden until you answer'}</span>
        </div>
      </section>
      <section class="mg-panel">
        <div class="mg-prompt"><span class="mg-eyebrow light">${mover} to move</span><p>${e(x.prompt)}</p></div>
        ${panelBody()}
        <div class="mg-actions">
          ${done ? `<button type="button" class="mg-btn primary" data-act="next">${M.qi + 1 < M.queue.length ? 'Next exercise' : 'Finish'}</button>${H.playFrom ? '<button type="button" class="mg-btn" data-act="playout">Play it out vs the bot</button>' : ''}` : '<button type="button" class="mg-btn ghost" data-act="skip">Skip</button>'}
        </div>
        <details class="mg-plan-fold"><summary>The ${e(s.name)} plan</summary><p>${e(s.plan.plan)}</p><p class="small muted">Targets: ${s.plan.targets.map(e).join(' · ')}</p><p class="small muted">The mistake: ${e(s.plan.mistake)}</p></details>
        ${H.ask ? `<div class="mg-chat"><div class="mg-chat-log">${M.chat.map((m) => `<div class="mg-msg ${m.who === 'you' ? 'you' : ''}"><span class="mg-eyebrow">${e(m.who === 'you' ? 'You' : `Coach · ${m.who}`)}</span>${m.who === 'you' ? `<p>${e(m.text)}</p>` : m.html}</div>`).join('')}</div>
          <form class="mg-ask" data-form="ask"><label class="mg-sr" for="mg-q">Ask the coach</label><input id="mg-q" value="${e(M.askDraft)}" placeholder="${done ? 'Ask the coach about this position' : 'Ask for a hint (the coach won\'t give the answer)'}" autocomplete="off"><button type="submit" class="mg-btn">Ask</button></form></div>` : ''}
      </section>
    </div>`;
}

const FOCUS_KEYS = ['sq', 'fmt', 'status', 'struct', 'act', 'pick', 'eval', 'open', 'plan', 'start'];
function focusKey(el) {
  if (!el || !M.root.contains(el)) return null;
  if (el.id) return `#${el.id}`;
  const k = FOCUS_KEYS.find((x) => el.dataset[x] != null);
  return k ? `[data-${k}="${CSS.escape(el.dataset[k])}"]` : null;
}
function render() {
  if (!M.root) return;
  const key = focusKey(document.activeElement);
  draw();
  const el = key && M.host.querySelector(key);
  if (el) {
    el.focus({ preventScroll: true });
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') el.setSelectionRange?.(el.value.length, el.value.length);
  }
}
const say = (text) => { if (M.live) { M.live.textContent = ''; M.live.textContent = text; } };
function draw() {
  if (!M.data) { M.host.innerHTML = `<p class="muted">${M.err ? e(M.err) : 'Loading the exercises…'}</p>`; return; }
  if (M.view === 'ex' && M.ex) renderEx();
  else if (M.view === 'plan' && M.planOf) renderPlan(M.planOf);
  else { M.view = 'list'; renderList(); }
}

// ---- answering
function finish(ok) {
  M.run.done = true;
  record(M.ex.id, ok);
  sfx(ok ? 'good' : 'bad');
  say(ok ? 'Right.' : 'Not quite. The answer is shown; this exercise comes back tomorrow.');
}
function answerEval(k) {
  M.run.answer = k;
  finish(k === M.ex.answer);
  render();
}
function answerPick(i) {
  const x = M.ex, o = x.options[i];
  M.run.answer = i;
  const right = x.options.find((p) => p.right);
  const mv = M.run.game.move(right.san);
  if (mv) { M.run.lastMove = [mv.from, mv.to]; moveSound(mv, M.run.game.inCheck()); }
  finish(!!o.right);
  render();
}
function checkExplain() {
  const ta = M.root.querySelector('#mg-answer');
  const text = (ta?.value || '').trim();
  if (text.length < 8) { ta?.focus(); return; }
  const low = text.toLowerCase();
  const hits = M.ex.checklist.map((c) => c.keys.some((k) => mentions(low, k.toLowerCase())));
  M.run.text = text;
  M.run.hits = hits;
  M.run.answer = text;
  M.run.ok = hits[0] && hits.filter(Boolean).length >= 2;
  finish(M.run.ok);
  render();
}
// Whole words only ("even" is not in "seven"), and not right after a negation ("not equal").
function mentions(low, key) {
  const re = new RegExp(`(^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'g');
  let m;
  while ((m = re.exec(low))) {
    const before = low.slice(Math.max(0, m.index - 8), m.index + m[1].length);
    if (!/(\bnot|n't|\bno)\s*$/.test(before)) return true;
  }
  return false;
}
function expected() { return M.ex.steps[M.run.step]; }
function tryMove(from, to) {
  const r = M.run, step = expected();
  if (!step || step.reply || r.done) return;
  let mv;
  try { mv = r.game.move({ from, to, promotion: 'q' }); } catch { mv = null; }
  if (!mv) return;
  const accepted = Object.prototype.hasOwnProperty.call(step.accept, mv.san);
  if (!accepted) {
    r.game.undo();
    r.missed = true;
    r.wrong = mv.san;
    sfx('bad');
    say(`${mv.san} is not the plan. Try again.`);
    render();
    M.root.querySelector(`[data-sq="${to}"]`)?.classList.add('miss');
    return;
  }
  r.wrong = null;
  r.arrow = null;
  if (mv.san !== step.san) {
    // a Stockfish-close alternative: say so, then continue the lesson with the plan move
    r.game.undo();
    const plan = r.game.move(step.san);
    r.feed.push({ cls: 'ok', label: mv.san, text: `Also good (Stockfish ${fmtCp(step.accept[mv.san])}). The lesson goes on with the plan move ${step.san}. ${step.note}` });
    r.lastMove = [plan.from, plan.to];
    moveSound(plan, r.game.inCheck());
  } else {
    r.feed.push({ cls: 'ok', label: mv.san, text: step.note || 'Right.' });
    r.lastMove = [mv.from, mv.to];
    moveSound(mv, r.game.inCheck());
  }
  r.step++;
  afterStudentMove();
}
function afterStudentMove() {
  const r = M.run, x = M.ex;
  if (r.step >= x.steps.length) { finish(!r.missed && !r.hinted); render(); return; }
  render();
  const reply = x.steps[r.step];
  if (!reply.reply) return;
  const tok = M.tok;
  setTimeout(() => {
    if (M.tok !== tok || M.run !== r) return;   // left the exercise meanwhile
    const mv = r.game.move(reply.san);
    r.feed.push({ cls: 'reply', label: mv.san, text: reply.note || '' });
    say(`${sideName(turnOf(r.game.fen()) === 'w' ? 'b' : 'w')} plays ${mv.san}. ${reply.note || ''}`);
    r.lastMove = [mv.from, mv.to];
    moveSound(mv, r.game.inCheck());
    r.step++;
    if (r.step >= x.steps.length) finish(!r.missed && !r.hinted);
    render();
  }, 650);
}
function hint() {
  const step = expected();
  if (!step || step.reply) return;
  const g = new Chess(M.run.game.fen());
  const mv = g.move(step.san);
  M.run.arrow = [mv.from, mv.to];
  M.run.hinted = true;
  render();
}
function clickSquare(sq) {
  const r = M.run;
  if (M.ex.type !== 'play' || r.done) return;
  const step = expected();
  if (!step || step.reply) return;
  const p = r.game.get(sq);
  if (M.sel && M.sel !== sq) {
    const legal = r.game.moves({ square: M.sel, verbose: true }).some((m) => m.to === sq);
    if (legal) { const from = M.sel; M.sel = null; return tryMove(from, sq); }
  }
  M.sel = p && p.color === r.game.turn() && M.sel !== sq ? sq : null;
  render();
}

async function sendAsk(q) {
  const x = M.ex, r = M.run;
  const hide = !r.done;
  const s = x.struct;
  const context = `Middlegame exercise, ${s.name} structure (${s.from}). Format: ${FMT[x.type].label}. ${sideName(r.game.turn())} to move.
Position (FEN): ${r.game.fen()}
The structure: ${s.plan.structure}
The plan: ${s.plan.plan}
Exercise question: ${x.prompt}
` + (hide ? 'The student has NOT answered yet: give a hint about the plan or what to look at, but do not name the move, the plan option or who is better.\n'
    : x.type === 'eval' ? `Answer: ${verdict(x.answer)} (Stockfish ${fmtCp(x.cp)}). What stands out: ${x.reasons.join(' ')}\n`
      : x.type === 'pick' ? `Options: ${x.options.map((o) => `${o.text} (${o.san} ${fmtCp(o.cp)}${o.right ? ', the right one' : ''}): ${o.why}`).join(' | ')}\n`
        : x.type === 'play' ? `The plan moves: ${x.steps.map((st) => st.san).join(' ')}.\n`
          : `Answer: ${verdict(x.answer)} (Stockfish ${fmtCp(x.cp)}). Checklist: ${x.checklist.map((c) => c.text).join('; ')}. The student wrote: "${r.text || ''}". Mark the student's explanation against the checklist, kindly and briefly.\n`);
  const history = [];
  for (let i = 0; i + 1 < M.chat.length; i++) if (M.chat[i].who === 'you' && M.chat[i + 1].who !== 'you') history.push({ role: 'user', content: M.chat[i].text }, { role: 'assistant', content: M.chat[i + 1].answer || '' });
  M.chat.push({ who: 'you', text: q });
  M.askDraft = '';
  const tok = M.tok;
  render();
  try {
    const a = await H.ask({ question: q, context, fen: r.game.fen(), hide, history: history.slice(-8) });
    if (M.tok !== tok) return;
    M.chat.push({ who: a.who || 'coach', html: a.html, answer: a.answer });
    say('The coach answered.');
  } catch (err) {
    if (M.tok !== tok) return;
    M.chat.push({ who: 'coach', html: `<p>The coach is not available: ${e(err.message || err)}</p>` });
  }
  render();
}

// ---- events (one delegated listener)
function onClick(ev) {
  const t = ev.target.closest('button, [data-sq]');
  if (!t || !M.root.contains(t)) return;
  const d = t.dataset;
  if (d.sq) return clickSquare(d.sq);
  if (d.fmt) { M.fmt = d.fmt; save(); return render(); }
  if (d.status) { M.status = d.status; save(); return render(); }
  if (d.struct) { M.struct = d.struct; save(); return render(); }
  if (d.open) {
    const q = filtered();
    const due = q.filter((x) => statusOf(x.id) === 'due'), rest = q.filter((x) => statusOf(x.id) !== 'due');
    return openExercise(d.open, [...due, ...rest].map((x) => x.id));
  }
  if (d.plan) { M.planOf = structs().find((s) => s.id === d.plan); M.view = 'plan'; return render(); }
  if (d.start) {
    const s = structs().find((x) => x.id === d.start);
    const ids = [...s.exercises.filter((x) => statusOf(x.id) === 'due'), ...s.exercises.filter((x) => statusOf(x.id) === 'new'), ...s.exercises.filter((x) => statusOf(x.id) === 'done')].map((x) => x.id);
    return openExercise(ids[0], ids);
  }
  if (d.eval) return answerEval(d.eval);
  if (d.pick) return answerPick(Number(d.pick));
  switch (d.act) {
    case 'list': leave(); M.view = 'list'; return render();
    case 'flip': M.flip = !M.flip; return render();
    case 'hint': return hint();
    case 'check': return checkExplain();
    case 'skip': case 'next': return nextExercise();
    case 'playout': return H.playFrom(M.run.game.fen(), M.ex.orient);
    default:
  }
}
function onSubmit(ev) {
  if (ev.target.dataset.form !== 'ask') return;
  ev.preventDefault();
  const inp = ev.target.querySelector('input');
  const q = inp.value.trim();
  if (q) sendAsk(q);
}
function onInput(ev) {
  if (ev.target.id === 'mg-answer' && M.run) M.run.text = ev.target.value;
  if (ev.target.id === 'mg-q') M.askDraft = ev.target.value;
}

export async function openMg(root) {
  if (M.root !== root) {
    M.root = root;
    root.innerHTML = '<div class="mg-host"></div><div class="mg-sr" aria-live="polite" role="status"></div>';
    M.host = root.firstElementChild;
    M.live = root.lastElementChild;
    load();
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    root.addEventListener('input', onInput);
  }
  render();
  if (!M.data) { M.err = ''; render(); await loadData(); render(); }
}
