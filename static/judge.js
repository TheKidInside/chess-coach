// Puzzles > "Who is better?": look at a quiet position from a real game and say who stands better
// (White, level, Black). Positions and their notes come from tools/judge/build_judge.py: Stockfish
// picks the answer, and the notes list what stands out on the board for each side. Rounds of 10,
// one pick per position, 5 XP for a right first pick. Progress in localStorage, not the profile.
const KEY = 'chess-coach-judge-v1';
const ROUND = 10;
const ANS = { w: 'White is better', e: "It's level", b: 'Black is better' };

export function createJudge({ esc, addXp, onPlay, onAnswer }) {
  let list = null, loading = null;
  let store = read();
  let round = [];          // 'ok' | 'bad' per answered position this round
  let item = null, pick = null, last = null;

  function read() {
    try { return { done: {}, ...(JSON.parse(localStorage.getItem(KEY) || '{}') || {}) }; } catch { return { done: {} }; }
  }
  function write() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} }

  async function positions() {
    if (list) return list;
    loading ||= fetch('judge.json').then((r) => { if (!r.ok) throw new Error(`judge.json ${r.status}`); return r.json(); })
      .catch((e) => { loading = null; throw e; });   // a failed fetch can be retried with Next
    list = await loading;
    return list;
  }

  // Unseen first, then ones you got wrong, then anything but the last one
  async function next() {
    const all = await positions();
    if (round.length >= ROUND) round = [];
    const fresh = all.filter((p) => !(p.id in store.done));
    const missed = all.filter((p) => store.done[p.id] === 0);
    const pool = (fresh.length ? fresh : missed.length ? missed : all).filter((p) => p.id !== last);
    item = pool[Math.floor(Math.random() * pool.length)] || all[0];
    last = item.id;
    pick = null;
    return item;
  }

  function answer(choice) {
    if (!item || pick) return;
    pick = choice;
    const ok = choice === item.answer;
    const first = !(item.id in store.done);
    round.push(ok ? 'ok' : 'bad');
    store.done[item.id] = ok ? 1 : 0;   // right now = your latest answer; the score counts these
    write();
    if (ok && first) addXp(5, 'Judged a position');   // first sight only: repeats pay nothing
    onAnswer?.();
  }

  const evalText = (cp) => `${cp > 0 ? '+' : cp < 0 ? '−' : ''}${(Math.abs(cp) / 100).toFixed(1)}`;

  function html() {
    if (!item) return '';
    const turn = item.fen.split(' ')[1] === 'w' ? 'White' : 'Black';
    const segs = Array.from({ length: ROUND }, (_, i) => `<span class="${round[i] || (i === round.length && !pick ? 'now' : '')}"></span>`).join('');
    const choices = [['w', 'White', 'is better', ['wK']], ['e', 'Equal', 'level position', ['wK', 'bK']], ['b', 'Black', 'is better', ['bK']]].map(([id, label, sub, kings]) => {
      const cls = !pick ? '' : id === item.answer ? 'right' : id === pick ? 'wrong' : '';
      const mark = cls === 'right' ? '<span class="mark" aria-hidden="true">✓</span>' : cls === 'wrong' ? '<span class="mark" aria-hidden="true">✕</span>' : '';
      return `<button type="button" data-judge="${id}" class="${cls}" ${pick ? 'disabled' : ''} aria-pressed="${pick === id}">${mark}<span class="kings">${kings.map((k) => `<img src="pieces/${k}.svg" alt="">`).join('')}</span><b>${label}</b><small>${sub}</small></button>`;
    }).join('');
    let say, after = '';
    if (!pick) {
      say = `<div class="say"><span class="coach-av" aria-hidden="true"></span><div class="say-b"><b class="say-t">Who is better?</b>${turn} to move. Count the material, then look past it: pawns, kings, the pieces' squares.</div></div>`;
    } else {
      const ok = pick === item.answer;
      const title = ok ? `Right. ${ANS[item.answer]}` : `Not quite. ${ANS[item.answer]}`;
      const roundDone = round.length >= ROUND ? `<p class="small"><b>Round done: ${round.filter((r) => r === 'ok').length} of ${ROUND}.</b> Next starts a new round.</p>` : '';
      say = `<div class="say ${ok ? 'ok' : 'bad'}" aria-live="polite"><span class="coach-av" aria-hidden="true"></span><div class="say-b"><b class="say-t">${esc(title)}</b>
        <span class="small muted">What stands out:</span><ul>${item.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${roundDone}</div></div>`;
      after = `<div class="judge-tags"><span class="tag eng">Stockfish ${evalText(item.cp)}</span>${item.tricky ? '<span class="tag">Material misleads here</span>' : ''}<span class="tag muted">Lichess game, players about ${esc(item.elo)}</span></div>
        <div class="judge-btns"><button type="button" class="primary big-cta" data-judge-next>Next position</button><button type="button" data-judge-play>Play it out</button></div>`;
    }
    const vals = Object.values(store.done), right = vals.filter((v) => v === 1).length;
    const stat = vals.length ? `<span class="muted small">${right} of ${vals.length} right so far</span>` : '';
    return `<div class="segbar"><div class="segs" aria-label="This round: ${round.length} of ${ROUND} answered">${segs}</div><span class="n">${Math.min(round.length + (pick ? 0 : 1), ROUND)} / ${ROUND}</span></div>
      <div class="judge-head"><h2 class="h-display">Who is better?</h2>${stat}</div>
      ${say}
      <div class="choice3" role="group" aria-label="Your answer">${choices}</div>
      ${after}`;
  }

  // the better side plays it out; a level position is played from the side to move
  function playSide() {
    return item.answer === 'e' ? item.fen.split(' ')[1] : item.answer;
  }

  function bind(box, onNext) {
    box.onclick = (e) => {
      const c = e.target.closest('[data-judge]');
      if (c && !c.disabled) { answer(c.dataset.judge); box.innerHTML = html(); box.querySelector('[data-judge-next]')?.focus(); return; }
      if (e.target.closest('[data-judge-next]')) return onNext();
      if (e.target.closest('[data-judge-play]')) return onPlay(item.fen, playSide());
    };
  }

  return { next, html, bind, current: () => item };
}
