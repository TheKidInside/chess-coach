"""Writes static/elo-lessons/structures20.json: "The 20 structures you'll meet", one scene per structure.
Source list: the 14 Dec 2026 research (Flores Rios, Chess Structures; Soltis, Pawn Structure Chess; Kmoch, Pawn Power).
Edit here, run it, then: py tools/lessons/verify_elo.py structures20
"""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'static' / 'elo-lessons' / 'structures20.json'


def C(say, **k):
    return {'who': 'coach', 'say': say, **k}


def S(say, **k):
    return {'who': 'student', 'say': say, **k}


def choice(prompt, right, rwhy, *wrong):
    opts = [{'t': right, 'ok': True, 'why': rwhy}] + [{'t': t, 'ok': False, 'why': w} for t, w in wrong]
    return {'kind': 'choice', 'prompt': prompt, 'options': opts}


def move(answer, hint, hit):
    return {'kind': 'move', 'answer': answer, 'hint': hint, 'hit': hit}


def square(answer, hint, hit):
    return {'kind': 'square', 'answer': answer, 'hint': hint, 'hit': hit}


def scene(n, name, line, marks, look, plan, arrows, quiz, after=None, ask=None):
    steps = [C(look, play=line, marks=marks),
             C(plan, arrows=arrows)]
    if ask:
        steps.append(S(ask))
    steps.append(C(quiz.pop('say'), quiz=dict(quiz)))
    if after:
        steps.append(C(after))
    return {'title': name, 'steps': steps, '_line': line, '_plan': plan, '_quiz': quiz}


def Q(say, q):
    q['say'] = say
    return q


T0 = [
    scene(1, 'The open centre', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O',
          ['d4', 'd5'], 'French Exchange: the pawns mirror each other and the e-file is open for both.',
          'With nothing to attack in the pawns, the pieces decide. Rooks go to the open e-file, knights to e5 and e4.',
          [['f1', 'e1', 'good'], ['f3', 'e5', 'good']],
          Q('So what wins these positions?', choice('When the pawns are level, the game is decided by...',
            'The more active pieces', 'Right. No pawn weakness to aim at, so the side whose pieces are better placed sets the agenda.',
            ('A pawn break', 'There is no break: both centres are locked onto the same files.'),
            ('Castling first', 'Both sides castle easily here. Castling is the start, not the plan.'))),
          after='Rule: in a symmetrical centre, take the open file first.'),
    scene(2, 'The London triangle', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3',
          ['c3', 'd4', 'e3'], 'Your London: c3, d4 and e3 against ...d5 and ...e6. The bishop on g3 got out before the wall went up.',
          'Two plans from the same house: break with e4 when Black is loose, or put a knight on e5 and turn to the kingside.',
          [['e3', 'e4', 'good'], ['f3', 'e5', 'good']],
          Q('Black plays ...Bd6 to trade your dark bishop. Why do you keep it with Bg3?', choice('The g3 bishop matters because...',
            'It is your good bishop: the one outside the pawn chain', 'Right. Your pawns sit on dark squares, so the light-squared bishop is the one stuck behind them. Keep the free one.',
            ('It defends the king', 'Not mainly. It matters because it is your active piece.'),
            ('It attacks h7', 'That is the d3 bishop\'s job.'))),
          after='The Slav and the Colle use the same triangle, so this plan carries over.'),
    scene(3, 'The Carlsbad', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3 Be7 Bd3 Nbd7 Qc2 O-O Nf3 Re8 O-O Nf8',
          ['d4', 'e3', 'c6', 'd5'], 'Queen\'s Gambit Exchange: your c-file is half open, Black\'s e-file is half open.',
          'White\'s famous plan is the minority attack: two queenside pawns (a and b) charge three, to leave Black a weak c-pawn.',
          [['b2', 'b4', 'good'], ['b4', 'b5', 'good']],
          Q('Start the minority attack the right way.', move('Rab1', 'Put a rook behind the pawn that will charge.',
            'Right. The rook supports b4 and b5, and when the b-file opens it is already there.')),
          after='Black\'s answer is on the other wing: knights to g6 and e4 and play on the kingside.'),
    scene(4, 'The isolani', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7 cxd5 Nxd5 Bd3 Nc6 O-O O-O',
          ['d4'], 'Caro-Kann Panov: White\'s d4 pawn has no pawn on the c- or e-file beside it.',
          'With the isolani: attack. Knight to e5, bishop on the b1-h7 diagonal, and the d4-d5 break. Against it: blockade the square in front (d5) and trade pieces.',
          [['f3', 'e5', 'good'], ['d4', 'd5', 'good']],
          Q('Which square is the key for the side playing against the isolani?', square('d5',
            'The square right in front of the pawn.', 'd5. A piece there blocks the pawn and no pawn can ever chase it away.')),
          after='Middlegame: the isolani is a strength. Endgame: it is a weakness. So the defender wants trades.'),
    scene(5, 'The advance chain', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6',
          ['e5', 'd4', 'e6', 'd5'], 'French Advance: two pawn chains locked into each other.',
          'A chain is attacked at its base. Black hits d4 with ...c5, ...Nc6 and ...Qb6, and later e5 with ...f6. White uses the kingside space the chain gives.',
          [['c5', 'd4', 'bad'], ['b6', 'd4', 'bad']],
          Q('Which white pawn is the base of the chain?', square('d4',
            'The back pawn: the one that holds up the other.', 'd4. Knock it out and e5 is left hanging. That is why Black piles up on it.')),
          after='The Caro-Kann Advance has the same chain, so the same idea works there.'),
]

T1 = [
    scene(6, 'The King\'s Indian, locked', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7',
          ['d5', 'e4', 'd6', 'e5'], 'Your King\'s Indian as Black: White closes the centre with d5.',
          'A locked centre makes a race on the wings. Each side attacks where its chain points: White on the queenside with c5, Black on the kingside with ...f5, ...f4, ...g5 and ...g4.',
          [['c4', 'c5', 'good'], ['f7', 'f5', 'alt']],
          Q('Where does White attack?', choice('White\'s chain d5-e4 points to...',
            'The queenside: b4, c5 and c6', 'Right. Pawn chains point to where you attack. White breaks with c5; Black storms the other wing.',
            ('The kingside: g4 and h4', 'That wing is Black\'s. White\'s pawns would only weaken White\'s own king.'),
            ('The centre: exd5', 'The centre is locked. Nothing there can open.'))),
          after='As Black: knight to e7 and g6, ...f5, then ...f4 and the pawn storm. Never trade off your e5 pawn.'),
    scene(7, 'The Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 O-O-O d5',
          ['d6', 'g6', 'e4'], 'Your Dragon against the Yugoslav: kings on opposite wings, the c-file half open for Black.',
          'It is a race. White storms with g4, h4 and h5. Black uses the c-file, the g7 bishop and pawns on the queenside. Against 9.O-O-O, ...d5! opens the centre first.',
          [['g7', 'b2', 'good'], ['h2', 'h4', 'bad']],
          Q('Why play ...d5 right after White castles long?', choice('9...d5 works because...',
            'It opens the centre before White\'s attack is ready', 'Right. White\'s king sits on c1 and the g7 bishop wakes up. Stockfish rates it about equal; slower moves like ...a6 let g4 come first.',
            ('It wins a pawn', 'Not by force: White can take on d5 and the pieces come off evenly.'),
            ('It stops White castling', 'White has already castled.'))),
          after='The rule of every opposite-castling race: every tempo counts.'),
    scene(8, 'The Stonewall', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 d5 O-O Bd6 c4 c6',
          ['c6', 'd5', 'e6', 'f5'], 'Dutch Stonewall: Black\'s pawns on c6, d5, e6 and f5. The London with f4 is the same wall from White\'s side.',
          'The wall gives one great square (e4 for Black, e5 for White) and one big hole on the other colour. The bad bishop is the one inside the wall.',
          [['f6', 'e4', 'good'], ['f3', 'e5', 'alt']],
          Q('Which square can no Black pawn ever guard now?', square('e5',
            'Look in front of the wall, on a dark square.', 'e5. A white knight there can never be chased by a pawn. That is the Stonewall\'s price.')),
          after='White\'s plan against it: trade the dark-squared bishops, then plant a knight on e5.'),
    scene(9, 'The small centre', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bd2 Ngf6 O-O-O',
          ['d4', 'c6', 'e6'], 'Caro-Kann Classical: White keeps a d4 pawn, Black has c6 and e6 behind it.',
          'White has space and uses the h-pawn to cramp Black\'s kingside. Black is solid and frees the position with one break.',
          [['c6', 'c5', 'good'], ['h4', 'h5', 'alt']],
          Q('What is Black\'s freeing break?', choice('Black frees the position with...',
            '...c5, hitting d4', 'Right. ...c5 challenges White\'s only centre pawn and opens lines for Black\'s pieces.',
            ('...e5', 'Possible later, but d4 guards e5 and it usually costs a pawn.'),
            ('...g5', 'That loosens Black\'s own kingside.'))),
          after='The French Rubinstein has the same small centre.'),
    scene(10, 'Hanging pawns', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6 Qa4 c5 Qa3 Rc8 Bb5 a6 dxc5 bxc5 O-O Ra7 Be2 Nd7',
          ['c5', 'd5'], 'Queen\'s Gambit Tartakower: Black\'s c5 and d5 stand side by side, with no pawn on the b- or e-file next to them.',
          'Strong while they can move, weak once they are stopped. Against them: blockade, trade their defenders, then break with e4 or b4.',
          [['f3', 'd4', 'good'], ['e3', 'e4', 'alt']],
          Q('Play against the hanging pawns.', move('Nd4', 'The blockade square, which also hits a defender.',
            'Right. The knight blocks d4 and hits e6. Nxe6 then e4 is the plan, and Stockfish rates it about equal.')),
          after='With the hanging pawns: push one only when it wins something or opens lines.'),
]

T2 = [
    scene(11, 'The Maroczy Bind', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 d6 O-O Bd7',
          ['c4', 'e4', 'd6'], 'Accelerated Dragon: White\'s c4 and e4 squeeze d5.',
          'White keeps the bind and does not let Black break out. Black trades pieces to get room and waits for ...b5 or ...d5.',
          [['c4', 'd5', 'good'], ['e4', 'd5', 'good']],
          Q('Which break does White most want to stop?', choice('White\'s bind is built to stop...',
            '...d5', 'Right. c4 and e4 both hit d5. If Black gets ...d5 in safely, the bind is gone.',
            ('...e5', 'Black can play ...e5, but it leaves a hole on d5 for White.'),
            ('...g5', 'That does nothing about the bind.'))),
          after='The cramped side wants trades; the side with space wants to keep pieces on.'),
    scene(12, 'The Hedgehog', 'c4 c5 Nf3 Nf6 Nc3 e6 g3 b6 Bg2 Bb7 O-O Be7 d4 cxd4 Qxd4 d6 Rd1 a6 b3 Nbd7 e4 Qc7',
          ['a6', 'b6', 'd6', 'e6'], 'English: Black\'s pawns on a6, b6, d6 and e6, curled up behind them.',
          'Black waits, then uncurls with ...b5 or ...d5 when White overreaches. White takes space but must not overextend.',
          [['b6', 'b5', 'good'], ['d6', 'd5', 'good']],
          Q('How does the hedgehog strike?', choice('Black\'s counterattack comes with...',
            '...b5 or ...d5 at the right moment', 'Right. Until then Black\'s pieces sit on the second and third ranks, ready.',
            ('...f5', 'That loosens e6 and the king.'),
            ('Moving the king to the queenside', 'The king stays home. The spines are the pawns.'))),
          after='Patience is the plan. The break needs the pieces ready behind it.'),
    scene(13, 'The Scheveningen', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e6 O-O Be7 f4 O-O Be3 Nc6 Kh1 Qc7',
          ['d6', 'e6', 'e4'], 'Open Sicilian: Black\'s small centre, d6 and e6, against White\'s e4.',
          'White attacks on the kingside with g4-g5 or f5. Black hits back on the c-file and in the centre with ...d5 or ...e5.',
          [['g2', 'g4', 'good'], ['d6', 'd5', 'alt']],
          Q('What is Black\'s central break?', choice('Black frees the position with...',
            '...d5', 'Right. It opens the centre against White\'s kingside storm.',
            ('...f5', 'It loosens Black\'s own king.'),
            ('...h6', 'That gives White\'s g-pawn a target.'))),
          after='Same pawns in the Najdorf with ...e6 and the Taimanov.'),
    scene(14, 'The Modern Benoni', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7 Be2 O-O O-O Re8 Nd2',
          ['d5', 'e4', 'c5', 'd6'], 'Benoni: White has a central majority, Black has a queenside one.',
          'White pushes e5 to break through the middle. Black pushes ...b5 on the queenside and uses the g7 bishop.',
          [['e4', 'e5', 'good'], ['b7', 'b5', 'alt']],
          Q('What is White\'s main break?', choice('White breaks with...',
            'e5', 'Right. The central majority is White\'s trump; e4-e5 opens it.',
            ('b4', 'It hits c5 but the queenside is Black\'s side.'),
            ('h4', 'Not the structure\'s point.'))),
          after='Your King\'s Indian can turn into this structure after ...c5 and d5.'),
    scene(15, 'The d5 hole', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O Be3 Be6',
          ['d6', 'e5'], 'Najdorf with ...e5: Black gave up d5 for space and activity.',
          'The whole game turns on one square. White wants a piece on d5; Black wants to cover it or break with ...d5.',
          [['c3', 'd5', 'good'], ['d6', 'd5', 'alt']],
          Q('Which square decides this structure?', square('d5',
            'No black pawn can ever guard it.', 'd5. White plants a knight there; Black fights for it with ...Be6 and ...Nbd7-f6.')),
          after='The same hole appears in the Sveshnikov and the Boleslavsky.'),
]

T3 = [
    scene(16, 'The big centre', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5 Be3 Qa5 Qd2 O-O Rc1',
          ['c3', 'd4', 'e4'], 'Grünfeld Exchange: White has the big centre, Black attacks it from a distance.',
          'White wants d5 and a kingside attack. Black hits d4 with ...c5, the g7 bishop and ...Nc6, and aims at the queenside majority for the endgame.',
          [['g7', 'd4', 'bad'], ['d4', 'd5', 'good']],
          Q('What is White\'s dream push?', choice('White wants to play...',
            'd5', 'Right. A passed d-pawn that cuts Black\'s position in two.',
            ('c4', 'The c-pawn guards d4. It stays.'),
            ('a4', 'Not the point of the structure.'))),
          after='If the centre holds, White wins. If it cracks, Black\'s queenside majority wins.'),
    scene(17, 'The Spanish centre', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7 Nbd2',
          ['e4', 'd4', 'e5', 'd6'], 'Closed Ruy Lopez: tension in the centre, nobody wants to release it first.',
          'White brings the knight round, d2-f1-g3, and later chooses between d5 (closing) and dxe5 (opening). Black plays on the queenside.',
          [['d2', 'f1', 'good'], ['f1', 'g3', 'good']],
          Q('Where does the d2 knight go?', choice('White\'s knight tour is...',
            'd2, f1, g3', 'Right. From g3 it eyes f5 and h5, the kingside. The rook on e1 still guards e4.',
            ('d2, b3', 'Usually it lands offside there.'),
            ('d2, c4', 'b5 guards c4.'))),
          after='Rule: keep the tension until a release helps you.'),
    scene(18, 'The Closed Sicilian', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 f4 e6 Nf3 Nge7 O-O O-O',
          ['e4', 'd3', 'c5', 'd6'], 'White keeps the centre closed and plays on the kingside.',
          'White pushes f5 and goes for the king. Black expands on the queenside with ...Rb8, ...b5 and ...b4.',
          [['f4', 'f5', 'good'], ['b7', 'b5', 'alt']],
          Q('Which wing is White\'s?', choice('White plays on...',
            'The kingside: f5, then Qe1-h4', 'Right. Black\'s king lives there, and the f-pawn leads.',
            ('The queenside', 'That is Black\'s side here.'),
            ('Neither: White waits', 'Waiting lets ...b5-b4 arrive.'))),
          after='The Botvinnik English (c4, d3, e4) has the same plans, mirrored.'),
    scene(19, 'The QGA structure', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6',
          ['d4', 'e6', 'c5'], 'Queen\'s Gambit Accepted: White\'s d4 against Black\'s e6. The c-pawns are about to go.',
          'White uses the central pawn: e4 and d5, or an isolani after dxc5. Black has a queenside majority for the long run.',
          [['e3', 'e4', 'good'], ['d4', 'd5', 'good']],
          Q('What is Black\'s long-term trump?', choice('Black\'s trump is...',
            'The queenside majority', 'Right. In an endgame those queenside pawns make a passed pawn.',
            ('The centre', 'White has the central pawn, not Black.'),
            ('The kingside attack', 'Not in this structure.'))),
          after='The Catalan reaches the same pawns with a g2 bishop.'),
    scene(20, 'Majority against majority', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4 c5 Nb3 Qxd1 Rxd1',
          ['e4', 'f2', 'g2', 'h2', 'c6', 'c5'], 'Exchange Ruy Lopez: White has four healthy kingside pawns against three. Black\'s queenside extra pawn is doubled.',
          'White heads for the endgame and makes a passed pawn on the kingside. Black has the two bishops and must use them before the endgame.',
          [['e4', 'e5', 'good'], ['f2', 'f4', 'good']],
          Q('Why can\'t Black make a passed pawn on the queenside?', choice('Black\'s queenside majority...',
            'Is doubled, so it cannot create a passed pawn', 'Right. Four against three on the kingside makes a passer; doubled pawns on the queenside do not. Stockfish still calls it level, thanks to Black\'s bishops.',
            ('Is blocked by White\'s king', 'The kings are still far away.'),
            ('Is too far advanced', 'It is not the distance, it is the doubling.'))),
          after='Count majorities before you trade queens.'),
]

SRC = [{'title': 'Wikipedia: Pawn structure', 'url': 'https://en.wikipedia.org/wiki/Pawn_structure', 'label': 'read'}]

# Arranged by structure (Kevin, 14 Dec 2026), in the order of the research list, grouped by family.
ALL = {sc['title']: sc for sc in T0 + T1 + T2 + T3}
FAMILIES = [
    ("Queen's Gambit family (d4 against d5)", ['The Carlsbad', 'The isolani', 'Hanging pawns', 'The London triangle', 'The Stonewall', 'The QGA structure']),
    ('French and Caro-Kann', ['The advance chain', 'The small centre']),
    ("King's Indian and Benoni", ["The King's Indian, locked", 'The Modern Benoni', 'The Maroczy Bind', 'The Hedgehog']),
    ('Sicilian', ['The Scheveningen', 'The Dragon', 'The d5 hole', 'The Closed Sicilian']),
    ('Open games and majorities', ['The Spanish centre', 'The open centre', 'The big centre', 'Majority against majority']),
]
tiers = []
for fam, names in FAMILIES:
    for name in names:
        sc = ALL.pop(name)
        line, plan, quiz = sc.pop('_line'), sc.pop('_plan'), sc.pop('_quiz')
        drill = line + (' ' + quiz['answer'] if quiz['kind'] == 'move' else '')
        tiers.append({'num': len(tiers) + 1, 'name': name[4:] if name.startswith('The ') else name, 'family': fam,
                      'hook': fam, 'takeaway': plan, 'sources': SRC, 'scenes': [sc],
                      'drills': [{'name': 'Reach the structure', 'moves': drill}]})
assert not ALL, ALL
CARD = {'Hanging pawns': 'Learn hanging pawns', "King's Indian, locked": "Learn the locked King's Indian",
        'Majority against majority': 'Learn majority against majority', 'd5 hole': 'Learn the d5 hole'}
for t in tiers:
    t['card'] = CARD.get(t['name'], 'Learn the ' + t['name'])
    t['name'] = 'The d5 hole' if t['name'] == 'd5 hole' else t['name'][0].upper() + t['name'][1:]

L = {
    'id': 'structures20', 'name': "The 20 structures you'll meet", 'side': 'w', 'byStructure': True,
    'tiers': tiers,
    'checks': [
        {'name': 'Dragon 9...d5 about equal', 'moves': 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 O-O-O d5', 'eval': 0.5},
        {'name': 'Hanging pawns Nd4 about equal', 'moves': 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6 Qa4 c5 Qa3 Rc8 Bb5 a6 dxc5 bxc5 O-O Ra7 Be2 Nd7 Nd4', 'eval': 0.1},
        {'name': 'Exchange Ruy endgame level', 'moves': 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4 c5 Nb3 Qxd1 Rxd1', 'eval': 0.0},
    ],
}
OUT.write_text(json.dumps(L, ensure_ascii=False, indent=1), encoding='utf-8')
print('wrote', OUT, sum(len(t['scenes']) for t in L['tiers']), 'scenes')
