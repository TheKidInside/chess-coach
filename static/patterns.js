// My mistake patterns (Analyze tab). Every bad move from your reviewed games is put in a group by
// what went wrong, and each group gets a likely reason and a fix. Nothing here asks an AI: the
// groups come from review.js's themes (Stockfish + the board), and the reason is picked from
// what the moves have in common (came right after a capture, while winning, a pawn in front of
// the king, a fast move on the clock...). It is a guess from the evidence and says so.
import { Chess } from './vendor/chess.js';

// What went wrong. Order = tie-break order on screen.
export const GROUPS = {
  hung: { name: 'Leaving pieces hanging', what: 'A piece or pawn was left where it could simply be taken.' },
  fork: { name: 'Walking into forks', what: 'One enemy move hit two of your pieces at once.' },
  threat: { name: "Missing their threat", what: 'Their last move threatened something and your move did not deal with it.' },
  king: { name: 'King safety', what: 'Your move let their pieces through to your king.' },
  mate: { name: 'Missing checkmates', what: 'You had a forced mate and played something else.' },
  tactic: { name: 'Missing tactics', what: 'You had a fork, a pin or a free piece and played something else.' },
  punish: { name: "Not punishing their slips", what: 'They made a mistake and your move let them off.' },
  opening: { name: 'Opening slips', what: 'Quiet slips in the first moves: no tactic, just a worse position.' },
  plan: { name: 'Middlegame drift', what: 'No tactic involved: the move made your position worse bit by bit.' },
  endgame: { name: 'Endgame technique', what: 'Slips once most pieces were off the board.' },
};

const GROUP_OF = {
  'hung-material': 'hung', 'allowed-fork': 'fork', 'ignored-threat': 'threat', 'allowed-mate': 'king',
  'missed-mate': 'mate', 'missed-fork': 'tactic', 'missed-pin': 'tactic', 'missed-material': 'tactic',
  'missed-chance': 'punish', 'endgame-technique': 'endgame',
};
export const groupOf = (theme, phase) => GROUP_OF[theme] || (phase === 'endgame' ? 'endgame' : phase === 'opening' ? 'opening' : 'plan');

// What a set of moves can have in common. `ev` is the evidence sentence: "{n} of {N} ..."
const SIGNALS = {
  fast: 'were played in under 5 seconds',
  lowClock: 'came with under a minute on your clock',
  react: 'came right after they captured or gave check',
  ahead: 'came while you were winning',
  behind: 'came while you were already losing',
  greedy: 'were captures that cost more than they took',
  moved: 'lost the piece you had just moved',
  leftBehind: 'lost a different piece from the one you moved',
  gift: 'came right after their own mistake',
  checkBest: 'had a check as the winning move',
  captureBest: 'had a capture as the winning move',
  pawnShield: 'pushed a pawn in front of your castled king',
  uncastled: 'had your king still in the centre',
  queenEarly: 'were early queen moves',
  samePiece: 'moved the same piece twice in a row',
  kingStill: 'left your king on the back rank in the endgame',
};

// The likely reasons for each group, most specific first. The first one the evidence supports wins;
// `null` is the fallback when nothing stands out.
const CAUSES = {
  hung: [
    ['fast', 'You let go of the piece before checking it was safe: these were quick moves.', 'Sit on your hands for one breath on every move: "What can take this?" before you click.'],
    ['greedy', 'You take material before checking what it costs: their reply wins more back.', 'Before any capture, play their best answer in your head: their checks, their captures, their threats.'],
    ['react', 'They captured or checked, and you answered the obvious move fast.', 'When they capture, list every recapture and every check first, then choose. The obvious recapture is not always forced.'],
    ['moved', 'You check where a piece is going, not whether it is safe there.', 'Before you put a piece on a square, count who attacks it and who defends it.'],
    ['leftBehind', 'The piece you moved was guarding something. You saw what the move does and missed what it stops doing.', 'Before every move ask: what was this piece protecting?'],
    ['ahead', 'Most came while you were winning: the safety check stops once the game feels won.', 'When ahead, trade pieces and blunder-check every move. Won is when it is over.'],
    [null, 'You move without a last safety check.', 'Blunder check before every move: checks, captures, threats, for them as well as for you.'],
  ],
  fork: [
    ['fast', 'Quick moves: you did not look at their knight jumps and pawn pushes.', 'Before moving the king, queen or a rook, look for a knight or pawn move that hits two of your pieces.'],
    ['react', 'They captured or checked, and the quick answer walked into the fork.', 'After a capture or check, look at their next move too: which pieces of yours are unprotected?'],
    [null, 'Unprotected pieces and pieces a knight-jump apart are easy targets: you do not see the double attack coming.', 'Keep pieces protected, and keep king and queen off squares a knight can hit together.'],
  ],
  threat: [
    ['fast', 'Quick moves: you played your own idea without reading their last move.', 'Every time they move, ask first: what does that move want? Then make yours.'],
    ['ahead', 'You were winning and stopped reading their moves.', 'When ahead, their threats matter more, not less: one look at their move before every reply.'],
    [null, 'You play your own plan and skip their last move.', 'Every time they move, ask first: what does that move want? Then make yours.'],
  ],
  king: [
    ['pawnShield', 'You push the pawns in front of your castled king, and that opens lines to it.', 'Leave the pawns in front of your king alone unless you have counted the attack. Bring a defender instead.'],
    ['uncastled', 'Your king stays in the centre too long.', 'Castle early (by move 10 in most openings) and keep the centre closed until you have.'],
    [null, 'You miss attackers gathering near your king.', 'Each move, count their attackers against your defenders around your king. If they have more, defend first.'],
  ],
  mate: [
    ['checkBest', 'The mate started with a check you did not look at. With their king open, you looked for safe moves instead of forcing ones.', 'Checks first, every move, and most of all when their king is exposed. Mate puzzles daily.'],
    ['gift', 'The mate came right after their mistake: you were not expecting the gift.', 'After every one of their moves ask: what did that leave open? Look for checks before your plan.'],
    [null, 'Forcing moves are not your first look.', 'Checks, captures, threats, in that order, before any quiet move.'],
  ],
  tactic: [
    ['gift', 'The chance came right after their slip. You were still playing your plan.', 'After every one of their moves ask: what did that leave loose?'],
    ['captureBest', 'The win started with a capture you did not consider, often one that looks like a bad trade.', 'Look at every capture, even ones that seem to lose material, and see what comes after.'],
    ['checkBest', 'The win started with a check you did not consider.', 'Look at every check first, even the ones that look silly.'],
    [null, 'You look at your own plan more than at their loose pieces.', 'Spot what is unprotected on their side every move. Fork and pin puzzles daily.'],
  ],
  punish: [
    ['gift', 'They gave you something and you treated it as a good move.', 'Treat each of their moves as a possible mistake: what changed, what is loose now?'],
    [null, 'You keep to your plan when the position has changed.', 'After each of their moves, ask what it changed before you go on with your plan.'],
  ],
  opening: [
    ['queenEarly', 'Your queen comes out early, gets chased and you lose time.', 'Knights and bishops first, castle, then the queen.'],
    ['samePiece', 'You move the same piece twice while others are still at home.', 'One move per piece in the opening until everything is out, unless you win something.'],
    ['fast', 'Quick moves once you are out of your lines: autopilot.', 'When the opponent leaves your book, slow down: that is where the game starts.'],
    [null, 'You lose the thread once you leave the lines you know.', 'Drill your repertoire, and out of book follow develop, castle, connect the rooks.'],
  ],
  plan: [
    ['fast', 'Quick moves with no plan behind them.', 'Before a quiet move, name your worst piece and improve it.'],
    ['ahead', 'You were winning and drifted: moves that keep busy instead of moves that finish.', 'When ahead, simplify: trade pieces, keep your pawns, make the extra material count.'],
    ['behind', 'You were already worse and the moves got loose.', 'When worse, keep pieces on, make it complicated, and defend your weak points first.'],
    [null, 'You pick moves that look active, not moves that improve your position.', 'Find your worst piece and improve it. Ask what the pawn structure wants.'],
  ],
  endgame: [
    ['kingStill', 'Your king stays on the back rank in the endgame.', 'In the endgame the king is a fighting piece: walk it to the centre early.'],
    ['ahead', 'Winning endgames slip: you know you are better but not how to finish.', 'Trade pieces, not pawns. Push the passed pawn with the king behind it.'],
    ['fast', 'Quick endgame moves: counting was skipped.', 'Endgames are counting: count pawn races and king steps before you move.'],
    [null, 'Endgame technique: king activity and pawn races.', 'Learn the king in endgames and rook endgames, then practise pawn races.'],
  ],
};

// Training per group. Actions are run by app.js (same shape as diagnosis.js's PLAN).
export const DRILLS = {
  hung: [['Hanging-piece puzzles', { puzzles: 'hangingPiece' }], ["Danya's lesson: Loose pieces", { lesson: 'danya-loose' }]],
  fork: [['Fork puzzles', { puzzles: 'fork' }], ["Danya's lesson: Loose pieces", { lesson: 'danya-loose' }]],
  threat: [['Defensive-move puzzles', { puzzles: 'defensiveMove' }]],
  king: [['Exposed-king puzzles', { puzzles: 'exposedKing' }], ['Kingside-attack puzzles', { puzzles: 'kingsideAttack' }]],
  mate: [['Mate in 2', { puzzles: 'mateIn2' }], ['Mate in 3', { puzzles: 'mateIn3' }]],
  tactic: [['Fork puzzles', { puzzles: 'fork' }], ['Pin puzzles', { puzzles: 'pin' }]],
  punish: [['Mixed tactics', { puzzles: 'mix' }], ['Finish a won position', { puzzles: 'crushing' }]],
  opening: [['Review your repertoire lines', { openings: true }], ['Opening tactics', { puzzles: 'opening' }]],
  plan: [['"Who is better?" positions', { judge: true }], ['Pawn structures lesson', { lesson: 'structures' }]],
  endgame: [['Endgame puzzles', { puzzles: 'endgame' }], ["Danya's lesson: The king in endgames", { lesson: 'danya-king' }]],
};

/** Seconds left after each ply, or null when the PGN has no clock for every move. */
export function clocksOf(pgn, plies) {
  const out = [...String(pgn || '').matchAll(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  return out.length === plies ? out : null;
}

const kingOf = (fen, color) => {
  const g = new Chess(fen);
  for (const row of g.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return null;
};

/** What this bad move has in common with others: a set of SIGNALS keys. */
export function signalsOf({ game, plies, evals, clocks }, i) {
  const p = plies[i], mv = game.moves[i], me = mv.color, s = new Set();
  const last = game.moves[i - 1], prev = plies[i - 1];
  const winBest = (p.win ?? 50) + (p.loss ?? 0);
  if (clocks && i >= 2) {
    const spent = clocks[i - 2] - clocks[i];
    if (p.phase !== 'opening' && spent >= 0 && spent < 5) s.add('fast');
    if (clocks[i - 2] < 60) s.add('lowClock');
  }
  if (last && (last.captured || /[+#]/.test(last.san))) s.add('react');
  if (winBest >= 75) s.add('ahead');
  if (winBest <= 25) s.add('behind');
  if (prev && prev.loss >= 10) s.add('gift');
  if (p.bestSan && /[+#]/.test(p.bestSan)) s.add('checkBest');
  if (p.bestSan && p.bestSan.includes('x')) s.add('captureBest');
  if (['hung', 'fork', 'threat'].includes(groupOf(p.theme, p.phase))) {
    if (mv.captured) s.add('greedy');
    const reply = evals?.[i + 1]?.pv?.[0];
    if (reply) s.add(reply.slice(2, 4) === mv.to ? 'moved' : 'leftBehind');
  }
  const king = kingOf(mv.before, me), home = me === 'w' ? '1' : '8';
  if (mv.piece === 'p' && king && king[1] === home) {
    const kf = 'abcdefgh'.indexOf(king[0]), pf = 'abcdefgh'.indexOf(mv.from[0]);
    if ((kf >= 5 || kf <= 2) && Math.abs(kf - pf) <= 1) s.add('pawnShield');
  }
  if (i >= 16 && p.phase !== 'endgame' && king === (me === 'w' ? 'e1' : 'e8')) s.add('uncastled');
  if (p.phase === 'opening' && mv.piece === 'q' && i < 16) s.add('queenEarly');
  if (p.phase === 'opening' && game.moves[i - 2]?.to === mv.from) s.add('samePiece');
  if (p.phase === 'endgame' && king && king[1] === home) s.add('kingStill');
  return s;
}

function pickCause(k, items) {
  const n = items.length;
  for (const [sig, why, fix] of CAUSES[k]) {
    if (!sig) return { why, fix, sig: null, hits: 0 };
    const hits = items.filter((x) => x.signals.has(sig)).length;
    if (n === 1 ? hits === 1 : hits >= 2 && hits / n >= 0.4) return { why, fix, sig, hits };
  }
  return null;
}

/**
 * records: [{ id, date, game, you, plies, evals? }] with plies from classifyGame (or moments for old reviews,
 * which then carry no signals). Returns { games, moves, groups } with groups ranked by winning chances lost.
 */
export function findPatterns(records) {
  const byGroup = {};
  let moves = 0;
  for (const r of records) {
    const clocks = r.game ? clocksOf(r.game.pgn, r.game.moves.length) : null;
    r.plies.forEach((p, i) => {
      if (p.color !== r.you || !['inaccuracy', 'mistake', 'miss', 'blunder'].includes(p.cls)) return;
      moves++;
      const k = groupOf(p.theme, p.phase);
      const signals = r.evals && r.game ? signalsOf({ game: r.game, plies: r.plies, evals: r.evals, clocks }, i) : new Set();
      const mv = r.game?.moves[i];
      const label = mv ? `${Math.floor(i / 2) + 1}${mv.color === 'w' ? '.' : '...'} ${mv.san}` : p.label;
      (byGroup[k] ||= []).push({ id: r.id, date: r.date, ply: p.ply ?? i, label, cls: p.cls, loss: Math.round(p.loss || 0), bestSan: p.bestSan || null, phase: p.phase, signals });
    });
  }
  const order = Object.keys(GROUPS);
  const groups = Object.entries(byGroup).map(([k, items]) => {
    const loss = items.reduce((a, x) => a + x.loss, 0);
    const sev = { blunder: 0, mistake: 0, miss: 0, inaccuracy: 0 };
    for (const x of items) sev[x.cls]++;
    const cause = pickCause(k, items);
    const evidence = cause?.sig ? `${cause.hits} of ${items.length} ${SIGNALS[cause.sig]}` : null;
    return {
      k, ...GROUPS[k], count: items.length, games: new Set(items.map((x) => x.id)).size, loss, sev,
      why: cause.why, fix: cause.fix, evidence, sure: items.length >= 3 && !!cause.sig,
      drills: DRILLS[k], examples: items.sort((a, b) => b.loss - a.loss),
    };
  }).sort((a, b) => b.loss - a.loss || order.indexOf(a.k) - order.indexOf(b.k));
  const top = Math.max(1, ...groups.map((g) => g.loss));
  for (const g of groups) g.impact = g.loss >= top * 0.6 ? 'high' : g.loss >= top * 0.3 ? 'medium' : 'low';
  return { games: records.length, moves, groups };
}

/** For the coach: the groups as plain lines, so it can talk about the pattern rather than one move. */
export function patternsContext(res) {
  if (!res?.groups.length) return [];
  return [
    `Mode: the student is looking at their mistake patterns across ${res.games} reviewed games (${res.moves} bad moves, grouped by Stockfish + board analysis, not by an AI).`,
    ...res.groups.slice(0, 6).map((g, i) => `${i + 1}. ${g.name}: ${g.count} move${g.count === 1 ? '' : 's'} in ${g.games} game${g.games === 1 ? '' : 's'} (${g.sev.blunder} blunders, ${g.sev.mistake} mistakes, ${g.sev.miss} misses, ${g.sev.inaccuracy} inaccuracies). Likely reason (a guess from the moves): ${g.why}${g.evidence ? ` Evidence: ${g.evidence}.` : ''} Suggested fix: ${g.fix} Examples: ${g.examples.slice(0, 3).map((x) => `${x.label}${x.bestSan ? ` (better ${x.bestSan})` : ''}`).join(', ')}.`),
    'When asked why the student makes a mistake, reason from this evidence, say it is a likely reason not a certainty, and give one concrete habit to practise. Do not invent moves that are not listed.',
  ];
}
