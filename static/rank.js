// Who you'll meet: every opponent setup against one repertoire opening, ranked by its share of ALL
// your games with that opening, at the rating band the explorer is set to.
// Walks the opponent tree from move 1: White always plays the repertoire's move (from the section
// seeds); at Black's turns it takes every reply played in at least `min` of games and multiplies
// the shares down the path. A Black turn is split further while seeds go deeper, or while the
// branch is still big (`split`), so 1...d5 2.Bf4 is broken into 2...Nf6, 2...Nc6, 2...Bf5 and so on.
// Pure: `repliesAt(moves)` -> [{ san, share }] is the only input from the explorer.

const isPrefix = (a, b) => a.length <= b.length && a.every((x, i) => b[i] === x);

export function rankReplies(op, repliesAt, { min = 0.03, split = 0.15, maxPly = 8 } = {}) {
  const seeds = op.sections.flatMap((sec) => sec.seeds.map((x) => ({ sec, m: x.split(' ') })));
  const longer = (moves) => seeds.filter((s) => s.m.length > moves.length && isPrefix(moves, s.m));
  const leaves = [];
  let rare = 0;

  const leaf = (moves, share) => {
    const hit = seeds.find((s) => isPrefix(s.m, moves) || isPrefix(moves, s.m));
    leaves.push({ moves, share, sec: hit ? hit.sec : null });
  };
  const walk = (moves, share) => {
    if (moves.length % 2 === 0) {   // White to move: the repertoire's move, if a seed names one
      const next = [...new Set(longer(moves).map((s) => s.m[moves.length]))];
      if (!next.length || moves.length >= maxPly) return leaf(moves, share);
      return walk([...moves, next[0]], share);
    }
    if (moves.length > 1 && !longer(moves).length && share < split) return leaf(moves, share);
    if (moves.length >= maxPly) return leaf(moves, share);
    const rs = repliesAt(moves);
    if (!rs.length) return leaf(moves, share);
    let kept = 0;
    for (const r of rs) {
      if (r.share < min) continue;
      kept += r.share;
      walk([...moves, r.san], share * r.share);
    }
    rare += share * Math.max(0, 1 - kept);
  };

  walk([], 1);
  leaves.sort((a, b) => b.share - a.share);
  return { leaves, rare };
}

// "1 in 9 games" from a share; at least 1 in 1.
export const oneIn = (share) => (share > 0 ? Math.max(1, Math.round(1 / share)) : null);
