// Build your repertoire: one opening as White, one against 1.e4, one against 1.d4.
// From HighChess's video "I Only Play 3 Chess Openings and Here's Why You Should Too"
// (youtu.be/dqgdQNJCVA4), in our own words: pick a player type, take its starting set (or
// mix), make it your repertoire, then track the video's five steps against your real games.
// Notes and the transcript are kept outside this repo.
// app.js hands in what it owns through initBuilder(ctx), so there is no circular import.

const VIDEO = 'https://www.youtube.com/watch?v=dqgdQNJCVA4';
const GAMES_TO_JUDGE = 30;

// A slot option is one opening as you'd name it; some span several families in the library.
const OPTIONS = {
  w: [
    ['london', 'London System', ['london', 'london-nf6', 'london-side', 'jobava']],
    ['italian', 'Italian Game', ['italian']],
    ['qgd', "Queen's Gambit", ['qgd']],
    ['ruy', 'Ruy Lopez', ['ruy']],
    ['scotch', 'Scotch Game', ['scotch']],
    ['vienna', 'Vienna Game', ['vienna']],
    ['kingsgambit', "King's Gambit", ['kingsgambit']],
    ['catalan', 'Catalan', ['catalan']],
    ['english', 'English Opening', ['english']],
  ],
  e4: [
    ['scandi', 'Scandinavian', ['scandi']],
    ['najdorf', 'Sicilian (Najdorf)', ['najdorf']],
    ['dragon', 'Sicilian (Dragon)', ['dragon']],
    ['french', 'French', ['french']],
    ['carokann', 'Caro-Kann', ['carokann', 'caro-advance', 'caro-exchange', 'caro-side']],
    ['pirc', 'Pirc', ['pirc']],
    ['petrov', 'Petrov', ['petrov']],
  ],
  d4: [
    ['kid', "King's Indian", ['kid']],
    ['nimzo', 'Nimzo-Indian', ['nimzo']],
    ['slav', 'Slav', ['slav']],
    ['grunfeld', 'Grünfeld', ['grunfeld']],
    ['dutch', 'Dutch', ['dutch']],
    ['benoni', 'Modern Benoni', ['benoni']],
  ],
};
const SLOTS = [['w', 'As White'], ['e4', 'Against 1.e4'], ['d4', 'Against 1.d4']];

// The video's three types, described in our words, with its "starting points" table.
const TYPES = [
  { id: 'attacker', name: 'Attacker', set: { w: 'italian', e4: 'najdorf', d4: 'kid' },
    text: 'You see the enemy king and want to go after it. Your games get wild and you sacrifice happily.' },
  { id: 'strategist', name: 'Strategist', set: { w: 'qgd', e4: 'french', d4: 'nimzo' },
    text: 'You get your pieces working together first, then hunt for a weakness, or make one.' },
  { id: 'survivor', name: 'Survivor', set: { w: 'london', e4: 'carokann', d4: 'slav' },
    text: 'You improve slowly: healthy pawns, pieces on good squares. Not flashy, but you almost never lose in 15 moves.' },
];
const OWN = { w: 'london', e4: 'scandi', d4: 'kid' };   // the presenter's own three

let C;            // context from app.js
let pick = {};    // the slots chosen in the dialog, { w, e4, d4 } option ids
let undo = null;  // the repertoire before "Make this my repertoire"

const opt = (slot, id) => OPTIONS[slot].find((o) => o[0] === id);
const famIds = (slot, id) => (opt(slot, id)?.[2] || []).filter((f) => C.FAMILY.has(f));
const slotOf = (f) => f.side === 'w' ? 'w' : ({ e4: 'e4', d4: 'd4' })[C.mainOf(f).moves[0]] || null;
const optionOf = (slot, fid) => OPTIONS[slot].find((o) => o[2].includes(fid))?.[0] || fid;
const clean = (m) => m.replace(/[+#!?]+$/, '');

function gameMoves(pgn) {   // SAN moves of a stored game, enough to match an opening prefix
  return (pgn || '').replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map(clean);
}

// Your current repertoire split into the three slots, with the games that reached each one.
function slotStats() {
  const mine = C.myRep().map((id) => C.FAMILY.get(id)).filter(Boolean);
  const games = C.P.data.games.filter((g) => g.color && g.result && g.result !== 'unfinished' && !g.fromFen && !/\[FEN /.test(g.pgn || ''));
  const parsed = games.map((g) => ({ g, moves: gameMoves(g.pgn) }));
  return SLOTS.map(([slot, label]) => {
    const fams = mine.filter((f) => slotOf(f) === slot);
    const side = slot === 'w' ? 'w' : 'b';
    const prefixes = fams.map((f) => C.famPrefix(f).map(clean));
    const hit = parsed.filter(({ g, moves }) => g.color === side && prefixes.some((p) => p.every((m, i) => moves[i] === m))).map((x) => x.g);
    const names = [...new Set(fams.map((f) => optionOf(slot, f.id)))].map((id) => opt(slot, id)?.[1] || C.FAMILY.get(id)?.name || id);
    return { slot, label, fams, names, games: hit.length,
      wins: hit.filter((g) => g.result === 'win').length, losses: hit.filter((g) => g.result === 'loss').length };
  });
}

function currentPick() {   // start the pickers from what you already play
  const p = {};
  for (const [slot] of SLOTS) {
    const f = C.myRep().map((id) => C.FAMILY.get(id)).find((x) => x && slotOf(x) === slot);
    p[slot] = f ? optionOf(slot, f.id) : '';
  }
  return p;
}

function render() {
  const { esc } = C;
  const type = C.P.data.settings.playerType || '';
  const stats = slotStats();
  const chosen = SLOTS.map(([s]) => pick[s]).filter(Boolean);
  for (const [s] of SLOTS) if (pick[s] && !famIds(s, pick[s]).length) pick[s] = '';   // an option the library doesn't have yet
  const newIds = SLOTS.flatMap(([s]) => (pick[s] ? famIds(s, pick[s]) : []));
  const same = newIds.length === C.myRep().length && newIds.every((id) => C.myRep().includes(id));

  const typeCards = TYPES.map((t) => `<button class="bt-type${t.id === type ? ' on' : ''}" data-type="${t.id}" aria-pressed="${t.id === type}">` +
    `<b>${t.name}</b><span>${esc(t.text)}</span>` +
    `<span class="bt-set muted small">${SLOTS.map(([s]) => esc(opt(s, t.set[s])[1])).join(' · ')}</span></button>`).join('');

  const slotRows = SLOTS.map(([slot, label]) => `<label class="bt-slot"><span>${label}</span><select data-slot="${slot}">` +
    `<option value="">Nothing yet</option>` +
    OPTIONS[slot].filter((o) => famIds(slot, o[0]).length).map((o) => `<option value="${o[0]}"${pick[slot] === o[0] ? ' selected' : ''}>${esc(o[1])}</option>`).join('') +
    '</select></label>').join('');

  const tracker = stats.map((s) => {
    const pct = Math.min(100, (s.games / GAMES_TO_JUDGE) * 100);
    const many = s.names.length > 1;
    return `<div class="bt-track">` +
      `<div class="bt-track-head"><span class="bt-track-label">${s.label}</span><b>${s.names.length ? esc(s.names.join(' + ')) : '<span class="muted">nothing yet</span>'}</b>` +
      (s.fams.length ? `<button class="linkish" data-train="${s.fams[0].id}">Train</button>` : '') + '</div>' +
      (s.fams.length ? `<div class="bt-bar" title="${s.games} of ${GAMES_TO_JUDGE} games"><i style="width:${pct}%"></i></div>` +
        `<div class="muted small">${s.games} of ${GAMES_TO_JUDGE} games reached it` +
        (s.games ? ` · ${s.wins} won, ${s.losses} lost` : '') +
        (s.games >= GAMES_TO_JUDGE ? ' · enough to judge it' : '') +
        (many ? ` · ${s.names.length} openings in this slot; the video says pick one` : '') + '</div>' : '') +
      '</div>';
  }).join('');

  $b().innerHTML = `
    <p class="muted small">From HighChess's video <a href="${VIDEO}" target="_blank" rel="noopener">I Only Play 3 Chess Openings and Here's Why You Should Too</a>, in our words.</p>
    <section>
      <h3>Why only three</h3>
      <p>One opening as White, one against 1.e4, one against 1.d4 covers nearly every game. Playing the same positions again and again teaches you their plans, so your thinking goes into <i>why</i> a move is right instead of <i>what</i> to play. The presenter's own three are the London, the Scandinavian and the King's Indian: one setup against almost anything as White, an answer to 1.e4 that sidesteps most preparation, and pawn structures against 1.d4 that keep coming back.</p>
      <button class="bt-own" data-own>Use their three</button>
    </section>
    <section>
      <h3>Which player are you?</h3>
      <p class="muted small">Think of your last 10 games. Most people are a mix, but one usually wins. Picking a type fills in its starting set below.</p>
      <div class="bt-types">${typeCards}</div>
    </section>
    <section>
      <h3>Your three</h3>
      <p class="muted small">Starting points, not rules: mix freely (a strategist who likes to attack might play the Queen's Gambit and the King's Indian).</p>
      <div class="bt-slots">${slotRows}</div>
      <div class="btnrow bt-apply">
        <button class="primary" data-apply${!newIds.length || same ? ' disabled' : ''}>${same && chosen.length ? 'This is your repertoire' : 'Make this my repertoire'}</button>
        <button data-coin title="Pick at random from the three starting sets">Can't decide? Flip a coin</button>
        ${undo ? '<button class="linkish" data-undo>Undo</button>' : ''}
      </div>
      ${chosen.length && !same ? `<p class="muted small">Replaces your ${C.myRep().length} starred opening${C.myRep().length === 1 ? '' : 's'}. Undo is right here.</p>` : ''}
    </section>
    <section>
      <h3>Make it stick</h3>
      <ol class="bt-steps">
        <li><b>One opening per slot.</b> Can't choose? Flip a coin: any sound opening beats switching between five.</li>
        <li><b>Learn the setup and the ideas, not 20 moves.</b> Where your pieces go and why; the first 6 to 8 moves are enough to start. Train opens the opening's drills.</li>
        <li><b>Play at least ${GAMES_TO_JUDGE} games before judging it.</b> Fewer than that and you're judging luck. Your games in Play count below.</li>
        <li><b>Review your losses at moves 10 to 12.</b> If you keep landing in trouble at the same spot, study that spot. The explorer in Study shows what people play there. <button class="linkish" data-games>Open your games</button></li>
        <li><b>Add a second option slowly,</b> only when one line keeps beating you.</li>
      </ol>
      <div class="bt-tracker">${tracker}</div>
      <p class="bt-dont"><b>Don't</b> swap your whole repertoire after two losses. That isn't a bad repertoire; that's chess.</p>
    </section>`;
}

const $b = () => document.getElementById('builder-body');

function apply(ids, msg) {
  undo = [...C.myRep()];
  C.P.data.settings.myRep = ids;
  C.save();
  C.fillOpeningList();
  C.toast(`<b>${msg}</b>${ids.length} opening${ids.length === 1 ? '' : 's'} starred`);
  render();
}

function onClick(e) {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.type) {
    C.P.data.settings.playerType = t.dataset.type;
    C.save();
    pick = { ...TYPES.find((x) => x.id === t.dataset.type).set };
  } else if ('own' in t.dataset) {
    pick = { ...OWN };
  } else if ('coin' in t.dataset) {
    pick = Object.fromEntries(SLOTS.map(([s]) => [s, TYPES[Math.floor(Math.random() * TYPES.length)].set[s]]));
  } else if ('apply' in t.dataset) {
    if (!SLOTS.some(([s]) => pick[s] && famIds(s, pick[s]).length)) return;
    return apply(SLOTS.flatMap(([s]) => (pick[s] ? famIds(s, pick[s]) : [])), 'Your repertoire is set');
  } else if ('undo' in t.dataset) {
    const back = undo;
    apply(back, 'Back to your old repertoire');
    undo = null;
    pick = currentPick();
  } else if (t.dataset.train) {
    close();
    C.selectFamily(C.FAMILY.get(t.dataset.train));
    return;
  } else if ('games' in t.dataset) {
    close();
    C.switchTab('games');
    return;
  } else return;
  render();
}

function close() { document.getElementById('builder-dlg').close(); }

export function openBuilder() {
  pick = currentPick();
  undo = null;
  render();
  document.getElementById('builder-dlg').showModal();
}

export function initBuilder(ctx) {
  C = ctx;
  const dlg = document.getElementById('builder-dlg');
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); else onClick(e); });
  dlg.addEventListener('keydown', (e) => e.stopPropagation());   // arrows and f must not move the board behind
  dlg.addEventListener('change', (e) => {
    const s = e.target.closest('select[data-slot]');
    if (!s) return;
    pick[s.dataset.slot] = s.value;
    render();
  });
  document.getElementById('builder-close').addEventListener('click', close);
  document.getElementById('rep-build').addEventListener('click', openBuilder);
}

export const _test = { OPTIONS, TYPES, OWN, gameMoves };
