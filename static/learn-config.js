// Learn tab: hand-set reply maps. A course not listed here gets its map built from explorer.json
// and its own lines (learn.js autoMap). Each node's `seeds` are move sequences from move 1 (SAN);
// a line belongs to the node when it starts with one of them. Shares come live from explorer.json.
// `house` is the position the map's root board shows (your set-up); `name` labels the box,
// `title` heads its panel, `blurb` says what the opponent wants.

export const LEARN_MAPS = {
  london: {
    house: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3',
    houseText: 'd4 Bf4 e3 Nf3 c3 Nbd2 Bd3 O-O',
    groups: [
      { move: '1…d5', seeds: ['d4 d5'], nodes: [
        { id: 'normal', name: 'Normal guy', moves: '…Nf6 / …e6', seeds: ['d4 d5 Bf4 Nf6', 'd4 d5 Bf4 e6'], marks: 'f6,e6',
          title: 'The Normal guy', blurb: 'Black’s most common setup: …d5, …Nf6, …e6 and often …c5. Your house was built for exactly this.' },
        { id: 'nc6', name: 'Early knight', moves: '2…Nc6', seeds: ['d4 d5 Bf4 Nc6'], marks: 'c6,b8',
          title: 'The Early knight', blurb: 'The knight comes out before …Nf6. It adds pressure on d4 and can jump to b4 to hit c2.' },
        { id: 'bf5', name: 'Copycat', moves: '2…Bf5', seeds: ['d4 d5 Bf4 Bf5'], marks: 'f5,c8',
          title: 'The Copycat', blurb: 'Black mirrors your bishop. Same house, but b7 and c2 become targets for both sides.' },
        { id: 'c5', name: 'Early c5', moves: '2…c5', seeds: ['d4 d5 Bf4 c5'], marks: 'c5,c7',
          title: 'The Early c5', blurb: 'Black hits d4 straight away. Keep the house and know when to trade on c5.' },
        { id: 'c6', name: '…c6', moves: '2…c6', seeds: ['d4 d5 Bf4 c6'], marks: 'c6,c7',
          title: '…c6', blurb: 'A Slav setup. Watch for an early …Qb6 at b2.' },
      ] },
      { move: '1…Nf6', seeds: ['d4 Nf6'], nodes: [
        { id: 'kid', name: 'King’s Indian', moves: '2…g6', seeds: ['d4 Nf6 Bf4 g6'], marks: 'g6,g7',
          title: 'The King’s Indian', blurb: 'Fianchetto: …g6, …Bg7, …d6. A different fight from the …d5 lines.' },
        { id: 'nf6e6', name: '…e6', moves: '2…e6', seeds: ['d4 Nf6 Bf4 e6'], marks: 'e6,e7',
          title: '…e6', blurb: 'Flexible. Can turn into a Queen’s Indian shape with …b6.' },
        { id: 'nf6d5', name: '…d5', moves: '2…d5', seeds: ['d4 Nf6 Bf4 d5'], marks: 'd5,d7',
          title: '…d5', blurb: 'Back to the main line by another order. What you know from the Normal guy carries over.' },
        { id: 'nf6d6', name: '…d6', moves: '2…d6', seeds: ['d4 Nf6 Bf4 d6'], marks: 'd6,d7',
          title: '…d6', blurb: 'The King’s Indian order, aiming for an …e5 break.' },
      ] },
      { move: 'Other', seeds: [], nodes: [
        { id: 'e6', name: '1…e6', moves: '1…e6', seeds: ['d4 e6'], marks: 'e6,e7',
          title: '1…e6', blurb: 'Usually becomes the main line. One line has a b2 trap to know.' },
        { id: 'englund', name: 'Englund', moves: '1…e5', seeds: ['d4 e5'], marks: 'e5,e7',
          title: 'The Englund', blurb: 'A gambit. Take the pawn, then know the traps Black is hoping for.' },
        { id: 'g6', name: '1…g6', moves: '1…g6', seeds: ['d4 g6'], marks: 'g6,g7',
          title: '1…g6', blurb: 'The Modern. Often with …d6 or a fast …c5 and …Qb6.' },
        { id: 'c6b', name: '1…c6', moves: '1…c6', seeds: ['d4 c6'], marks: 'c6,c7',
          title: '1…c6', blurb: 'Slav shape, often with an early …Qb6.' },
      ] },
    ],
  },
};

// Lessons outside one opening (A1 "Beyond the opening"): ids are Lessons-tab catalog ids; mg = Middlegames.
export const TOPICS = [
  { tag: 'Ps', title: 'Pawn structures', body: 'Open vs closed centres, chains, passed pawns.', at: { id: 'structures' } },
  { tag: '20', title: 'The 20 structures', body: 'One card per structure you’ll meet.', at: { id: 'structures20' } },
  { tag: 'Mg', title: 'Middlegame plans', body: 'Who’s better, pick the plan, play it.', at: { mg: true } },
  { tag: 'Kg', title: 'The king in endgames', body: 'King first, then opposition, then triangulation.', at: { id: 'danya-king' } },
  { tag: 'Lp', title: 'Loose pieces', body: 'Spot the undefended piece first.', at: { id: 'danya-loose' } },
];

// Opening lessons in the Lessons tab, by course id: the four-level lesson and the walkthrough.
export const DEEPER = {
  london: { lesson: 'london', walk: 'walk-london' }, italian: { lesson: 'italian' }, carokann: { lesson: 'carokann' }, slav: { lesson: 'slav' },
  scotch: { walk: 'walk-scotch' }, qgd: { walk: 'walk-qgd' }, najdorf: { walk: 'walk-najdorf' }, dragon: { walk: 'walk-dragon' },
  kid: { walk: 'walk-kid' }, friedliver: { walk: 'walk-friedliver' },
};
