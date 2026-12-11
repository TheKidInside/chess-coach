// The Repertoire tab's map: each opening of the repertoire as a sub-tab, split by what Black plays.
// A section's `seeds` are move sequences from move 1 (SAN); everything in the section starts with one.
// `fam` is the Openings family whose lines, plan and Play practice belong to the section.
// tools/repertoire/build_repertoire.mjs reads this file and writes static/repertoire-data.json
// (how often each section comes up, and the punish list); rerun it after changing a seed.

export const REPERTOIRE = [
  {
    id: 'london', name: 'London System', moves: '1.d4 2.Bf4', play: 'london',
    sections: [
      { id: 'd5', label: '1...d5', note: 'main line', fam: 'london', seeds: ['d4 d5 Bf4'],
        title: 'London vs 1...d5', setup: 'your set-up: Bf4, e3, Nf3, c3, Bd3, Nbd2' },
      { id: 'kid', group: 'After 1...Nf6 2.Bf4', label: "King's Indian", note: '...g6', fam: 'london-nf6', seeds: ['d4 Nf6 Bf4 g6'],
        title: "London vs the King's Indian", setup: 'your set-up: e3, Nf3, Be2, h3; or the sharp 3.Nc3, e4, Qd2, O-O-O' },
      { id: 'nf6d5', group: 'After 1...Nf6 2.Bf4', label: '...d5', fam: 'london-nf6', seeds: ['d4 Nf6 Bf4 d5'],
        title: 'London vs 1...Nf6 and ...d5', setup: 'your set-up: e3, Nf3, c3, Bd3, Nbd2' },
      { id: 'e6', group: 'After 1...Nf6 2.Bf4', label: '...e6 and ...c5', fam: 'london-nf6', seeds: ['d4 Nf6 Bf4 e6', 'd4 Nf6 Bf4 c5'],
        title: 'London vs ...e6 and ...c5', setup: 'your set-up: e3, Nf3, c3; Nc3 when Black takes on d4' },
      { id: 'd6', group: 'After 1...Nf6 2.Bf4', label: '...d6 (Old Indian)', fam: 'london-nf6', seeds: ['d4 Nf6 Bf4 d6'],
        title: 'London vs the Old Indian', setup: 'your set-up: e3, Nf3, h3, Be2; meet ...e5 by taking or with c3' },
      { id: '1e6', group: 'Other first moves', label: '1...e6', fam: 'london-side', seeds: ['d4 e6 Bf4'],
        title: 'London vs 1...e6', setup: 'your set-up: Bf4, e3, Nf3; it usually turns into a ...d5 line' },
      { id: 'englund', group: 'Other first moves', label: '1...e5 Englund', fam: 'london-side', seeds: ['d4 e5'],
        title: 'London vs the Englund Gambit', setup: 'take the pawn with dxe5 and watch for the ...Qe7 and ...Qb4+ tricks' },
      { id: 'others', group: 'Other first moves', label: '1...c6, ...d6, ...g6, Dutch', fam: 'london-side', seeds: ['d4 c6 Bf4', 'd4 d6 Bf4', 'd4 g6', 'd4 f5 Bf4'],
        title: 'London vs other first moves', setup: 'your set-up: Bf4, e3, Nf3 against almost everything' },
    ],
  },
  {
    id: 'jobava', name: 'Jobava London', moves: '1.d4 2.Nc3 3.Bf4', play: 'jobava',
    sections: [
      { id: 'nc6', label: '3...Nc6', fam: 'jobava', seeds: ['d4 d5 Nc3 Nf6 Bf4 Nc6'],
        title: 'Jobava vs 3...Nc6', setup: 'your set-up: Nc3, Bf4, e3, Nb5 ideas' },
      { id: 'e6', label: '3...e6', fam: 'jobava', seeds: ['d4 d5 Nc3 Nf6 Bf4 e6'],
        title: 'Jobava vs 3...e6', setup: 'your set-up: Nb5, e3, Nf3; aim at c7' },
      { id: 'bf5', label: '3...Bf5', fam: 'jobava', seeds: ['d4 d5 Nc3 Nf6 Bf4 Bf5'],
        title: 'Jobava vs 3...Bf5', setup: 'your set-up: f3 and g4 to chase the bishop' },
      { id: 'a6', label: '3...a6', fam: 'jobava', seeds: ['d4 d5 Nc3 Nf6 Bf4 a6'],
        title: 'Jobava vs 3...a6', setup: 'Black stops Nb5: play e3, Nf3, Bd3 and castle' },
      { id: 'other', label: '3...c5, ...c6, ...g6', fam: 'jobava', seeds: ['d4 d5 Nc3 Nf6 Bf4 c5', 'd4 d5 Nc3 Nf6 Bf4 c6', 'd4 d5 Nc3 Nf6 Bf4 g6'],
        title: 'Jobava vs other third moves', setup: 'Nb5 against ...c5; h4-h5 against ...g6' },
    ],
  },
];
