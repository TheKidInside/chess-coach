"""Build static/judge.json: "Who is better?" positions for the Puzzles tab.

Picks one quiet middlegame position per game from the 3 GB Lichess sample, asks Stockfish who is
better, keeps clear cases only (|eval| <= 0.35 = level, >= 1.5 = better side, mate scores dropped),
re-checks each kept one deeper, and writes plain-language features that favour each side.
The features are what stands out on the board, not Stockfish's reasoning, so the UI says
"What stands out", never "why".

Run from the repo root (needs python-chess, in .venvs/common):
  .venvs/common/Scripts/python.exe tools/judge/build_judge.py [--per-class 60]
"""
import argparse, json, os, random, sys
import chess, chess.engine, chess.pgn

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAMPLE = os.path.join(ROOT, 'tools', 'stats', 'data', 'sample.pgn')
ENGINE = os.environ.get('STOCKFISH_PATH') or os.path.join(ROOT, 'engine', 'stockfish', 'stockfish-windows-x86-64-universal.exe')
OUT = os.path.join(ROOT, 'static', 'judge.json')
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
NAME = {chess.WHITE: 'White', chess.BLACK: 'Black'}
PNAME = {chess.KNIGHT: 'knight', chess.BISHOP: 'bishop', chess.ROOK: 'rook', chess.QUEEN: 'queen'}


def material(b, c):
    return sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == c)


def counts(b, c):
    return {t: len(b.pieces(t, c)) for t in VAL}


def rel_rank(sq, c):
    r = chess.square_rank(sq)
    return r + 1 if c == chess.WHITE else 8 - r


def passed(b, c):
    out = []
    for sq in b.pieces(chess.PAWN, c):
        f, r = chess.square_file(sq), chess.square_rank(sq)
        ahead = range(r + 1, 8) if c == chess.WHITE else range(r - 1, -1, -1)
        blocked = any(
            b.piece_at(chess.square(ff, rr)) == chess.Piece(chess.PAWN, not c)
            for ff in (f - 1, f, f + 1) if 0 <= ff < 8 for rr in ahead)
        if not blocked:
            out.append(sq)
    return out


def isolated_doubled(b, c):
    files = [chess.square_file(s) for s in b.pieces(chess.PAWN, c)]
    iso = sum(1 for f in files if (f - 1 not in files) and (f + 1 not in files))
    dbl = sum(files.count(f) - 1 for f in set(files))
    return iso, dbl


def shelter(b, c):
    """Own pawns on the king's file and the two beside it, one or two squares in front."""
    k = b.king(c)
    if k is None:
        return 3, 0
    kf, kr = chess.square_file(k), chess.square_rank(k)
    step = 1 if c == chess.WHITE else -1
    shield, open_files = 0, 0
    for f in (kf - 1, kf, kf + 1):
        if not 0 <= f < 8:
            continue
        if any(b.piece_at(chess.square(f, kr + step * d)) == chess.Piece(chess.PAWN, c)
               for d in (1, 2) if 0 <= kr + step * d < 8):
            shield += 1
        if not any(chess.square_file(s) == f for s in b.pieces(chess.PAWN, c)):
            open_files += 1
    return shield, open_files


def mobility(b, c):
    t = b.copy(stack=False)
    t.turn = c
    t.ep_square = None
    return sum(1 for m in t.pseudo_legal_moves if t.piece_type_at(m.from_square) != chess.PAWN)


def bad_bishops(b, c):
    out = []
    for sq in b.pieces(chess.BISHOP, c):
        colour = (chess.square_file(sq) + chess.square_rank(sq)) % 2
        same = [p for p in b.pieces(chess.PAWN, c) if (chess.square_file(p) + chess.square_rank(p)) % 2 == colour]
        if len(same) >= 4:
            out.append(sq)
    return out


def outposts(b, c):
    out = []
    for sq in b.pieces(chess.KNIGHT, c):
        rr = rel_rank(sq, c)
        if not 4 <= rr <= 6:
            continue
        if not any(b.piece_at(a) == chess.Piece(chess.PAWN, c) for a in b.attackers(c, sq)):
            continue
        f, r = chess.square_file(sq), chess.square_rank(sq)
        ahead = range(r + 1, 8) if c == chess.WHITE else range(r - 1, -1, -1)
        if any(b.piece_at(chess.square(ff, x)) == chess.Piece(chess.PAWN, not c) for ff in (f - 1, f + 1) if 0 <= ff < 8 for x in ahead):
            continue
        out.append(sq)
    return out


def open_file_rooks(b, c):
    return [s for s in b.pieces(chess.ROOK, c)
            if not any(chess.square_file(p) == chess.square_file(s) for p in b.pieces(chess.PAWN, chess.WHITE) | b.pieces(chess.PAWN, chess.BLACK))]


def features(b):
    """List of (side, weight, text): things on the board that favour `side`."""
    out = []
    for c in (chess.WHITE, chess.BLACK):
        o = not c
        n = NAME[c]
        mine, theirs = counts(b, c), counts(b, o)
        diff = material(b, c) - material(b, o)
        if diff > 0:
            if mine[chess.ROOK] > theirs[chess.ROOK] and theirs[chess.KNIGHT] + theirs[chess.BISHOP] > mine[chess.KNIGHT] + mine[chess.BISHOP] and diff <= 3:
                out.append((c, 3 + diff, f'{n} is the exchange up (a rook for a minor piece).'))
            else:
                out.append((c, 3 + 2 * diff, f'{n} is ahead in material (about {diff} pawn{"s" if diff > 1 else ""}).'))
        if mine[chess.BISHOP] >= 2 and theirs[chess.BISHOP] < 2:
            out.append((c, 1.5, f'{n} has the bishop pair.'))
        ps = passed(b, c)
        if ps:
            best = max(ps, key=lambda s: rel_rank(s, c))
            rr = rel_rank(best, c)
            if rr >= 5 or len(ps) >= 2:
                txt = f'{n} has a passed pawn on {chess.square_name(best)}' + (' that is close to promoting.' if rr >= 6 else '.')
                if len(ps) >= 2:
                    txt = f'{n} has {len(ps)} passed pawns, the furthest on {chess.square_name(best)}.'
                out.append((c, 1.5 + (rr - 4) * 0.8 + 0.5 * (len(ps) - 1), txt))
        iso, dbl = isolated_doubled(b, c)
        iso_o, dbl_o = isolated_doubled(b, o)
        if iso_o + dbl_o >= iso + dbl + 2:
            out.append((c, 1.0 + 0.3 * (iso_o + dbl_o - iso - dbl), f'{NAME[o]} has the weaker pawns ({iso_o} isolated, {dbl_o} doubled).'))
        sh, of = shelter(b, o)
        sh_m, _ = shelter(b, c)
        if b.pieces(chess.QUEEN, c) and sh <= 1 and sh_m >= 2:
            out.append((c, 2.0 + 0.4 * of, f"{NAME[o]}'s king has few pawns in front of it, and {n} still has a queen to attack with."))
        mob, mob_o = mobility(b, c), mobility(b, o)
        if mob >= mob_o + 10 and mob >= 1.4 * max(mob_o, 1):
            out.append((c, 1.2, f"{n}'s pieces have far more squares ({mob} moves to {mob_o})."))
        for sq in outposts(b, c):
            out.append((c, 1.3, f"{n}'s knight on {chess.square_name(sq)} sits on an outpost: a pawn guards it and no enemy pawn can chase it."))
        for sq in bad_bishops(b, o):
            out.append((c, 0.9, f"{NAME[o]}'s bishop on {chess.square_name(sq)} is hemmed in by its own pawns on the same colour."))
        ofr = open_file_rooks(b, c)
        if ofr and not open_file_rooks(b, o):
            out.append((c, 0.8, f'{n} has a rook on the open {chess.FILE_NAMES[chess.square_file(ofr[0])]}-file.'))
    return out


def explain(b, answer):
    f = features(b)
    w = sorted([x for x in f if x[0] == chess.WHITE], key=lambda x: -x[1])
    k = sorted([x for x in f if x[0] == chess.BLACK], key=lambda x: -x[1])
    mat = material(b, chess.WHITE) - material(b, chess.BLACK)
    if answer == 'e':
        if not w and not k:
            return ['Material is level and neither side has a clear plus on the board.'], False
        lines = []
        if w:
            lines.append(w[0][2])
        if k:
            lines.append(k[0][2])
        lines.append('Each side has something, and it evens out.' if w and k else 'That alone is not enough for a real edge.')
        return lines, abs(mat) >= 2
    good, bad = (w, k) if answer == 'w' else (k, w)
    side, other = (NAME[chess.WHITE], NAME[chess.BLACK]) if answer == 'w' else (NAME[chess.BLACK], NAME[chess.WHITE])
    lines = [x[2] for x in good[:3]]
    tricky = (mat <= -2) if answer == 'w' else (mat >= 2)   # a real material deficit, not one pawn
    if tricky:
        lines.insert(0, f'{other} has more material, but that is not the whole story.')
    elif bad:
        lines.append(f'{other} has something too. {bad[0][2]}')
    if sum(x[1] for x in good[:3]) < 2.2:
        return None, tricky   # nothing on the board explains the edge: skip it
    return lines, tricky


def score(engine, b, depth):
    info = engine.analyse(b, chess.engine.Limit(depth=depth))
    s = info['score'].white()
    if s.is_mate():
        return None, info
    return s.score(), info


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--per-class', type=int, default=60)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--reexplain', action='store_true', help='rewrite the notes of the existing judge.json, no engine')
    a = ap.parse_args()
    if a.reexplain:
        data = json.load(open(OUT, encoding='utf-8'))
        keep = []
        for x in data:
            reasons, tricky = explain(chess.Board(x['fen']), x['answer'])
            if reasons is None:
                continue
            x['reasons'], x['tricky'] = reasons, tricky
            x.pop('year', None)
            keep.append(x)
        with open(OUT, 'w', encoding='utf-8') as f:
            json.dump(keep, f, ensure_ascii=False, separators=(',', ':'))
        print('rewrote', len(keep), 'of', len(data), 'tricky', sum(x['tricky'] for x in keep))
        return
    random.seed(a.seed)
    eng = chess.engine.SimpleEngine.popen_uci(ENGINE)
    eng.configure({'Threads': max(1, (os.cpu_count() or 4) - 2), 'Hash': 128})
    keep = {'w': [], 'e': [], 'b': []}
    seen = 0
    with open(SAMPLE, encoding='utf-8', errors='replace') as fh:
        while min(len(v) for v in keep.values()) < a.per_class:
            g = chess.pgn.read_game(fh)
            if g is None:
                break
            h = g.headers
            try:
                we, be = int(h.get('WhiteElo', 0)), int(h.get('BlackElo', 0))
            except ValueError:
                continue
            tc = h.get('TimeControl', '-')
            if not (1500 <= we <= 2300 and 1500 <= be <= 2300) or tc == '-' or int(tc.split('+')[0]) < 300:
                continue
            moves = list(g.mainline_moves())
            if len(moves) < 50:
                continue
            seen += 1
            if seen % 3:   # spread over the file
                continue
            ply = random.randint(24, min(56, len(moves) - 6))
            b = g.board()
            for m in moves[:ply]:
                b.push(m)
            last = moves[ply - 1]
            pre = b.copy()
            pre.pop()
            if b.is_check() or pre.is_capture(last) or len(b.piece_map()) < 12:
                continue
            if any(b.is_capture(m) and VAL[b.piece_type_at(m.to_square) or chess.PAWN] >= 3 for m in b.legal_moves if b.piece_at(m.to_square)
                   and b.piece_at(m.to_square).color != b.turn and not b.attackers(not b.turn, m.to_square)):
                continue   # something hangs: a tactic, not a judgement
            quick, _ = score(eng, b, 8)
            if quick is None:
                continue
            multi = eng.analyse(b, chess.engine.Limit(depth=16), multipv=2)
            s1 = multi[0]['score'].white()
            if s1.is_mate() or len(multi) < 2 or multi[1]['score'].white().is_mate():
                continue
            cp = s1.score()
            best = multi[0].get('pv', [None])[0]
            gap = abs(cp - multi[1]['score'].white().score())
            if (best is not None and b.is_capture(best)) or gap > 80 or abs(cp - quick) > 80:
                continue   # not quiet: one only-move, or the eval swings with depth (a tactic)
            cls = 'e' if abs(cp) <= 35 else ('w' if cp >= 150 else 'b' if cp <= -150 else None)
            if cls is None or len(keep[cls]) >= a.per_class or abs(cp) > 450:
                continue
            cp2, _ = score(eng, b, 20)
            cls2 = None if cp2 is None else 'e' if abs(cp2) <= 45 else ('w' if cp2 >= 130 else 'b' if cp2 <= -130 else None)
            if cls2 != cls:
                continue
            reasons, tricky = explain(b, cls)
            if reasons is None:
                continue
            keep[cls].append({'id': f'j{len(keep["w"]) + len(keep["e"]) + len(keep["b"]) + 1}', 'fen': b.fen(), 'answer': cls,
                              'cp': cp2, 'reasons': reasons, 'tricky': tricky,
                              'elo': round((we + be) / 2)})
            print(f'{cls} {cp2:+5d} {"T" if tricky else " "} {sum(len(v) for v in keep.values())}', flush=True)
    eng.quit()
    out = [x for v in keep.values() for x in v]
    random.shuffle(out)
    for i, x in enumerate(out):
        x['id'] = f'j{i + 1:03d}'
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', OUT, len(out), {k: len(v) for k, v in keep.items()}, 'tricky', sum(x['tricky'] for x in out))


if __name__ == '__main__':
    main()
