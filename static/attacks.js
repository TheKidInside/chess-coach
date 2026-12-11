// Attacking patterns for the Middlegame pane (Openings > Middlegame), keyed to opening families.
// Each pattern is a whole game from move 1 so it can be stepped through on a mini board.
// `fams` lists the family ids (or a family's `topic`) it belongs to. `from` is the move the board
// opens on (a label like "5.h4" or "5...O-O"); `notes` explain moves by label; `play` is where
// "Play it out" hands the position to Play (default: the end). `eval` is Stockfish's verdict at the
// end, from tools/attacks/verify_attacks.py, which also checks every move and label.
// `sections` place it in the Repertoire tab (repertoire-config.js ids). `punish` also lists it under
// Punish off-book: Black's mistake `at`, your punishment up to `upto`, Stockfish `eval` after `upto`.
// Ideas inspired by Chesscoach Manu's "7 more London System traps" (youtu.be/MRU1seLMhnc) and the
// sources named per pattern. The words are ours; every line is Stockfish-checked.

const MANU = { name: 'Chesscoach Manu: 7 more London System traps', url: 'https://www.youtube.com/watch?v=MRU1seLMhnc' };

export const ATTACKS = [
  {
    id: 'h-pawn-fianchetto', fams: ['london-nf6', 'jobava'], sections: ['london/kid'],
    punish: { at: '6...Nxh5', freq: 'Video: most common reply', upto: '8.Qxh5', eval: '+1.8', why: 'Taking with the knight keeps the pawns, but the exchange sac rips the king open. ...h5 earlier was the way to stop the pawn.' }, theme: 'Pawn storm',
    title: 'h4-h5 against the fianchetto, then Rxh5',
    when: 'Black plays ...g6 and ...Bg7 and castles short, and you have Nc3 instead of c3.',
    idea: 'March the h-pawn to h5 to trade it for g6 and open the h-file in front of the king. If Black takes on h5 with the knight, give the rook for it: the queen lands on h5 with the h-file open and Black\'s king has no cover.',
    moves: 'd4 Nf6 Bf4 g6 Nc3 d5 e3 Bg7 h4 O-O h5 Nxh5 Rxh5 gxh5 Qxh5',
    from: '4...Bg7',
    notes: {
      '3.Nc3': 'Nc3, not c3: if Black stays passive you play e4 and take the whole centre.',
      '5.h4': 'The signal. The plan is h5, trade on g6 and open the h-file.',
      '5...O-O': 'Castling into it. ...h5 was the way to stop the pawn.',
      '6.h5': 'Keep pushing. h5xg6 next will rip the king open.',
      '6...Nxh5': 'Natural, keeping the pawns in front of the king intact. It is the mistake.',
      '7.Rxh5': 'The exchange sacrifice: rook for knight, to open the king.',
      '8.Qxh5': 'Queen in front of the king, h-file open, and Nf3, O-O-O and Rh1 all still to come. Stockfish already calls it close to winning.',
    },
    eval: '+1.8', source: MANU,
  },
  {
    id: 'queen-trap-na4', fams: ['london-nf6', 'jobava'], sections: ['london/kid'],
    punish: { at: '9...Qxc5', freq: 'Video: about 80% of players', upto: '11.Nxg6', eval: '+3.0', why: 'The queen has no safe square: d6 and c7 sit on your f4 bishop\'s diagonal, so Nxg6 hits queen and rook at once.' }, theme: 'Queen trap',
    title: 'Qd2, then Na4 traps the queen',
    when: 'Black meets h4 with ...h5, you plant Ne5, Black hits back with ...c5 and you take on c5.',
    idea: 'After dxc5 Qa5, the quiet Qd2 sets the trap: if the queen takes on c5, Na4 attacks it and every square it can reach is on your f4 bishop\'s diagonal. Nxg6 then uncovers the bishop on the queen and attacks the rook.',
    moves: 'd4 Nf6 Bf4 g6 Nc3 d5 e3 Bg7 h4 h5 Nf3 O-O Ne5 c5 dxc5 Qa5 Qd2 Qxc5 Na4 Qd6 Nxg6',
    from: '6...O-O',
    notes: {
      '7.Ne5': 'Jump in before ...Bg4 can pin the knight.',
      '8.dxc5': 'Take the pawn: Black spends time winning it back, and you use the time.',
      '9.Qd2': 'Looks like a modest developing move. It is the trap.',
      '9...Qxc5': 'The natural recapture, and most players make it. Now the queen has no squares.',
      '10.Na4': 'Hit the queen. d6 and c7 are both on the f4 bishop\'s diagonal.',
      '11.Nxg6': 'Discovered attack: the bishop now hits the queen, and the knight hits the rook on f8. Black loses material.',
    },
    eval: '+3.0', source: MANU,
  },
  {
    id: 'kid-e5-bh6', fams: ['london-nf6'], sections: ['london/kid'],
    punish: { at: '8...e6', freq: 'Video: most played', upto: '10.Qxh6', eval: '+6', why: 'The h5 knight is trapped. It must go to g7, then Ne4-g5 threatens mate on h7 with no defence.' }, theme: 'Mating attack',
    title: 'e5 kick, Bh6 swap, g4 and Ng5',
    when: 'Black sets up a King\'s Indian (...g6, ...Bg7, ...d6, ...O-O) and puts a knight on d7.',
    idea: 'With e4, Qd2 and O-O-O you aim at the king. When the knight on d7 blocks the queens, e5 kicks the f6 knight to h5, and Bh6 swaps off the bishop that defends the dark squares. If Black plays ...e6, g4 traps the knight, and Ne4-g5 threatens mate on h7.',
    moves: 'd4 Nf6 Bf4 g6 Nc3 Bg7 e4 d6 Qd2 O-O O-O-O Nbd7 e5 Nh5 Bh6 e6 g4 Bxh6 Qxh6 Ng7 Ne4 Qe7 Ng5',
    from: '6...Nbd7',
    notes: {
      '7.e5': 'Now, while the d7 knight blocks the d-file: Black cannot answer with a queen trade.',
      '8.Bh6': 'Offer the swap of the fianchetto bishop. The knight on h5 is stuck.',
      '8...e6': 'Natural but losing: the knight has no way back.',
      '9.g4': 'The knight on h5 is trapped, so Black has to trade bishops and put it on g7.',
      '11.Ne4': 'Heading for g5 and mate on h7. There is no good defence.',
      '12.Ng5': 'Mate on h7 is coming. Black can only give up the queen.',
    },
    eval: '+9', source: MANU,
  },
  {
    id: 'kid-rook-trap', fams: ['london-nf6'], sections: ['london/kid'], theme: 'Pawn grab',
    title: 'f3 against ...Nc6, and the ...Nf2 trick',
    when: 'Same King\'s Indian set-up, but Black develops the knight to c6, so the queens CAN be traded on d8.',
    idea: 'Do not push e5 here (it trades queens on Black\'s terms). Play f3: solid centre, and g4-h4-h5 next. If Black goes ...e5 anyway, trade everything on d8 and win the e5 pawn. When Black tries ...Nxe4 and ...Nf2 to trap your rook, take the g7 bishop first, then Bf6 and g4: the knight that takes on h1 never gets out.',
    moves: 'd4 Nf6 Bf4 g6 Nc3 Bg7 e4 d6 Qd2 O-O O-O-O Nc6 f3 e5 dxe5 dxe5 Qxd8 Rxd8 Rxd8+ Nxd8 Bxe5 Nxe4 Bxg7 Nf2 Bf6 Nc6 g4 Nxh1 Bh4',
    from: '6...Nc6',
    play: '15.Bh4',
    notes: {
      '7.f3': 'Holds e4 and prepares g4 and h4. With the queen and bishop battery you attack first.',
      '9.Qxd8': 'Trade twice on d8: the knight has to recapture and stops guarding e5.',
      '11.Bxe5': 'A clean pawn up.',
      '11...Nxe4': 'Black\'s trick: grab back the pawn and open the g7 bishop.',
      '12.Bxg7': 'Take the bishop first. Nxe4 would let Black take your e5 bishop.',
      '12...Nf2': 'Forks the rook on h1. You cannot save it, but you can trap the knight.',
      '13.Bf6': 'The bishop swings back with tempo on the d8 knight.',
      '14.g4': 'Takes h3 and g3 away from the knight before it eats the rook.',
      '15.Bh4': 'The knight on h1 is trapped: Bh4 covers g3 and f2, and Bg2 or Be2 will collect it. Two pieces for a rook. (The video plays Nh3; Stockfish prefers Bh4.)',
    },
    eval: '+2.5', source: MANU,
  },
  {
    id: 'nb5-c7', fams: ['london-nf6', 'london'], sections: ['london/e6'],
    punish: { at: '6...Nc6', freq: 'Video: most played', upto: '7.Nb5', eval: '+2.0', why: 'Nb5 threatens Nc7+, forking king and rook, and the f4 bishop already eyes c7. If 7...e5, take it: 8...Ne4 runs into 9.Qxd5!' }, theme: 'Knight fork',
    title: 'Nc3 and Nb5: the c7 fork',
    when: 'Black plays ...e6, ...c5 and ...d5 with ...cxd4 exd4, and puts a knight on c6. The same jump works by several move orders.',
    idea: 'Your f4 bishop already eyes c7. Nc3 (instead of c3) and Nb5 makes Nc7+ a fork of king and rook. If Black blocks with ...e5, take it: the knight is hit, the queen sees d5, and Qxd5 with Nc7+ is a trick to keep in mind.',
    moves: 'd4 Nf6 Bf4 e6 e3 c5 Nf3 cxd4 exd4 d5 Nc3 Nc6 Nb5 e5 dxe5 Nh5 Bg5 f6 exf6 gxf6 Be3',
    from: '5...d5',
    notes: {
      '6.Nc3': 'Here Nc3 is the sharp choice: it heads for b5.',
      '6...Nc6': 'The most played move and a big mistake.',
      '7.Nb5': 'Threatens Nc7+, forking king and rook.',
      '7...e5': 'Black blocks the f4 bishop for a moment.',
      '8.dxe5': 'Take: it hits the knight and opens your queen to d5. (If 8...Ne4, 9.Qxd5! Qxd5 10.Nc7+ wins back the queen.)',
      '9.Bg5': 'Hits the queen. If 9...Be7, Nd6+ uses the pin.',
      '11.Be3': 'A pawn up, Black\'s pawns are wrecked and the king has nowhere safe to go. (Bh4, which looks natural, lets Black back in.)',
    },
    eval: '+5', source: MANU,
  },
  {
    id: 'greek-gift-h-file', fams: ['london'], sections: ['london/d5'],
    punish: { at: '9...b6', freq: 'Engine-checked pattern', upto: '10.Ne5', eval: '+6', why: 'With the rook on h1 behind the open h-file, Bxh7+ and Qh5 are coming. ...h6 or ...g6 was needed first.' }, theme: 'Greek gift',
    title: 'The open h-file and Bxh7+',
    when: 'Black swaps ...Bd6xg3, you recapture hxg3 toward the centre, and Black castles short without ...h6.',
    idea: 'After hxg3 your rook on h1 already stares at h7, and the Bd3 is aimed there too. With Ne5 in, Bxh7+ and Qh5 come with mate threats down the h-file. Keep the rook on h1 (do not castle short) while this is on.',
    moves: 'd4 d5 Bf4 Nf6 e3 e6 Nd2 c5 c3 Nc6 Ngf3 Bd6 Bg3 O-O Bd3 Bxg3 hxg3 b6 Ne5 Bb7 Bxh7+ Nxh7 Qh5 Nf6 Qh8#',
    from: '8...Bxg3',
    play: '10...Bb7',
    notes: {
      '9.hxg3': 'Toward the centre and onto the h-file: the rook on h1 is now part of the attack.',
      '9...b6': 'Black ignores h7. ...h6 or ...g6 was needed.',
      '10.Ne5': 'Knight in, queen free to go to h5.',
      '11.Bxh7+': 'The Greek gift. Rook behind the h-pawn makes it work.',
      '12.Qh5': 'Queen and rook on the h-file, and h7 cannot be held. (11...Kh8 instead loses more slowly.)',
      '13.Qh8#': 'Mate. The rook on h1 supports the queen.',
    },
    eval: 'mate', source: { name: 'House of Staunton: Crush Black with the London System', url: 'https://www.houseofstaunton.com/blogs/chess-openings/the-london-system' },
  },
  {
    id: 'jobava-nb5', fams: ['jobava'], sections: ['jobava/other'],
    punish: { at: '4...Nc6', freq: 'Engine-checked pattern', upto: '5.Nb5', eval: '+1.8', why: 'The knight hits c7 with the f4 bishop behind it. Black has to give ground, and ...e5 dxe5 leaves Black a pawn down.' }, theme: 'Knight raid',
    title: 'Jobava: Nb5 when ...c5 leaves c7',
    when: 'In the Jobava (Nc3 + Bf4) Black plays an early ...c5 and develops ...Nc6.',
    idea: 'The knight on c3 jumps to b5 and, with the f4 bishop, hits c7. Black has to give ground (...e5 or ...Qa5+), and you win time to attack. Once the h-pawn attack runs out of steam, the Nb5 and Ne5 jumps are always there.',
    moves: 'd4 d5 Nc3 Nf6 Bf4 c5 e3 Nc6 Nb5 e5 dxe5',
    from: '3...c5',
    notes: {
      '4.e3': 'Hold d4 and keep the Nc3-b5 jump ready.',
      '4...Nc6': 'Natural, and already a mistake: c7 is weak.',
      '5.Nb5': 'Threatens Nc7+. Stockfish rates it close to +2.',
      '6.dxe5': 'Take the pawn that tried to block the bishop. Black is a pawn down and behind.',
    },
    eval: '+1.9', source: { name: 'Chess.com: Playing against the Jobava Hyper Attack', url: 'https://www.chess.com/blog/MatBobula/playing-against-the-jobava-hyper-attack' },
  },
];

// Plans that need no board: the shape of the attack and when it fails.
export const THEMES = {
  london: [
    { t: 'Ne5, then f4 and the queen to f3 or h5', d: 'Ne5 is the London\'s outpost. f4 supports it and the queen swings over. Push f4 only when Black can\'t simply trade on e5 or break with ...f6: done too early, the attack fizzles.' },
    { t: 'h4 as a lever', d: 'Against ...h6 or ...g6, h4-h5 opens a file or prepares g4-g5. Keep the king in the centre or castle long when you go for it.' },
    { t: 'hxg3 gives you the h-file', d: 'When Black swaps ...Bxg3, recapture toward the centre: the rook on h1 joins the attack without moving.' },
  ],
  jobava: [
    { t: 'O-O-O, Bh6 and Bxg7', d: 'Against a fianchetto, castle long, trade the g7 bishop with Qd2 and Bh6, then storm with h4-h5 and g4.' },
    { t: 'f3, g4, h4', d: 'Against ...Bf5 the pawns chase the bishop and gain space on the kingside.' },
  ],
};
export const THEME_SOURCES = [
  { name: 'House of Staunton: the London System', url: 'https://www.houseofstaunton.com/blogs/chess-openings/the-london-system' },
  { name: 'Chess.com: Typical ideas in the Jobava London', url: 'https://www.chess.com/blog/xirinac/typical-ideas-in-the-jobava-london-part-1' },
  { name: 'ChessBase: The Jobava London, theory marches on', url: 'https://en.chessbase.com/post/jobava-london-john-watson-review' },
];
