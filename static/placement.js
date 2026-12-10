// Placement: one question, "Which sounds most like you?", answered with a tap card. The answer sets
// where lessons you haven't opened yet start (the four levels 0 / 850 / 1,900 / 2,350 in elo.js).
// Shown once to a new profile, and from Progress any time. No account: it is one setting.
export const LEVEL_NAMES = ['0', '850', '1,900', '2,350'];   // the four lesson levels in elo.js
export const PLACES = [
  { piece: 'wP', label: "I'm still learning how the pieces move", tag: 'Lessons start at level 0' },
  { piece: 'wN', label: 'I know the rules, but I often lose pieces without noticing', tag: 'Lessons start at level 850' },
  { piece: 'wB', label: 'I play with a plan and know the ideas of my openings', tag: 'Lessons start at level 1,900' },
  { piece: 'wR', label: "I'm a strong club player, 2000 and up", tag: 'Lessons start at level 2,350' },
];

export function createPlacement({ dlg, get, set, onScan }) {
  let pick = null;
  const body = dlg.querySelector('[data-place-body]');

  function paint() {
    body.innerHTML = `
      <div class="say"><span class="coach-av" aria-hidden="true"></span><div class="say-b"><h2 class="say-t" id="place-title">Which sounds most like you?</h2>It picks where your lessons start. Change it any time from Progress.</div></div>
      <div class="tapcards" role="radiogroup" aria-labelledby="place-title">
        ${PLACES.map((p, i) => `<button type="button" class="tapcard" role="radio" aria-checked="${pick === i}" data-place="${i}"><span class="tc-ico"><img src="pieces/${p.piece}.svg" alt=""></span><span><b>${p.label}</b><small>${p.tag}</small></span></button>`).join('')}
      </div>
      <div class="place-foot">
        <button type="button" data-place-scan>Use my Lichess or Chess.com games instead</button>
        <button type="button" class="primary big-cta" data-place-ok ${pick === null ? 'disabled' : ''}>Continue</button>
        <p class="muted small">No account needed. This stays on this device.</p>
      </div>`;
  }

  dlg.addEventListener('click', (e) => {
    const c = e.target.closest('[data-place]');
    if (c) { pick = +c.dataset.place; paint(); dlg.querySelector(`[data-place="${pick}"]`).focus(); return; }
    if (e.target.closest('[data-place-ok]') && pick !== null) { set(pick); dlg.close(); return; }
    if (e.target.closest('[data-place-scan]')) { dlg.close(); onScan(); return; }
    if (e.target.closest('[data-place-close]')) dlg.close();
  });
  dlg.addEventListener('keydown', (e) => {   // a radio group: arrows move the choice
    e.stopPropagation();   // arrows and f must not move the board behind
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step || !e.target.closest('[data-place]')) return;
    e.preventDefault();
    e.stopPropagation();
    pick = ((pick ?? -1) + step + PLACES.length) % PLACES.length;
    paint();
    dlg.querySelector(`[data-place="${pick}"]`).focus();
  });

  return {
    open() { pick = get(); paint(); dlg.showModal(); },
  };
}
