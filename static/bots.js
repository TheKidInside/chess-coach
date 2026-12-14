// Play Bots: named opponents by strength. Each is Stockfish at its Elo (UCI_Elo) that opens with
// its own favourite book lines (families from openings.js, by the colour the bot has), then plays
// for real once you leave them. No chat: bots don't comment. Portraits are in static/bots/.
// elo null = full strength (the slider's maximum).
export const BOTS = [
  { id: 'rosie', name: 'Rosie', elo: 1350, style: 'Attacks early and loves a gambit',
    plays: 'Italian, Scandinavian', book: { w: ['italian', 'friedliver', 'kingsgambit'], b: ['scandi', 'twoknights'] } },
  { id: 'marco', name: 'Marco', elo: 1500, style: 'Solid and patient; waits for you to overreach',
    plays: 'London, Caro-Kann', book: { w: ['london', 'london-nf6', 'london-side'], b: ['carokann', 'caro-advance', 'caro-exchange', 'caro-side'] } },
  { id: 'ingrid', name: 'Ingrid', elo: 1700, style: 'Trades into endgames and squeezes',
    plays: "Queen's Gambit, Slav", book: { w: ['qgd'], b: ['slav'] } },
  { id: 'tariq', name: 'Tariq', elo: 1900, style: 'Sharp tactician; sacrifices for the initiative',
    plays: "Vienna, Sicilian, King's Indian", book: { w: ['vienna', 'scotch'], b: ['najdorf', 'dragon', 'kid'] } },
  { id: 'elena', name: 'Elena', elo: 2200, style: 'Positional; punishes loose pawns',
    plays: 'Catalan, Ruy Lopez, Nimzo-Indian', book: { w: ['catalan', 'ruy'], b: ['nimzo', 'berlin'] } },
  { id: 'machine', name: 'The Machine', elo: null, style: 'Stockfish uncut. No mercy',
    plays: 'Anything', book: { w: [], b: [] } },
];
export const botById = (id) => BOTS.find((b) => b.id === id) || null;
