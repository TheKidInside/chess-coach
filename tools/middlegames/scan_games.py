"""Find real "Who's better" positions for each middlegame structure in the Lichess sample.

Reads tools/stats/data/sample.pgn. Games are pre-picked by their Opening header (fast), then the
first quiet middlegame position (plies 16-50) whose pawns match the structure is scored by
Stockfish. Kept only when the answer is clear: |eval| <= 0.35 = equal, >= 1.5 = that side is better
(same rule as judge.json). "What stands out" reasons come from tools/judge/build_judge.py.
Writes tools/middlegames/eval_pool.json, which build_mg.py reads.

  .venvs/common/Scripts/python.exe tools/middlegames/scan_games.py [--per-class 3] [--max-games 400000]
"""
import argparse, json, os, sys, time
import chess, chess.engine, chess.pgn

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'judge'))
from build_judge import explain, VAL, ENGINE, SAMPLE  # noqa: E402

OUT = os.path.join(HERE, 'eval_pool.json')
EQUAL, CLEAR, MAX_EVAL = 35, 150, 450   # bigger edges are usually a blunder, not a judgement


def has(b, c, names):
    return all((p := b.piece_at(chess.parse_square(n))) and p.piece_type == chess.PAWN and p.color == c for n in names)


def file_pawns(b, c, f):
    return [s for s in b.pieces(chess.PAWN, c) if chess.square_file(s) == f]


C, D, E = 2, 3, 4   # c, d, e files


def structure(b):
    W, B = chess.WHITE, chess.BLACK
    wc, wd, we = file_pawns(b, W, C), file_pawns(b, W, D), file_pawns(b, W, E)
    bc, bd, be = file_pawns(b, B, C), file_pawns(b, B, D), file_pawns(b, B, E)
    if has(b, W, ['d4']) and has(b, B, ['d5']):
        if not wc and has(b, W, ['e3']) and not be and has(b, B, ['c6']):
            return 'carlsbad'
        if not bc and has(b, B, ['e6']) and not we and has(b, W, ['c3']):
            return 'carlsbad'
        if has(b, W, ['c3', 'e3']) and has(b, B, ['e6']):
            return 'london'
    if has(b, W, ['d4']) and not wc and not we and not bd and has(b, B, ['e6']):
        return 'isolani'
    if has(b, B, ['d5']) and not bc and not be and not wd and has(b, W, ['e3']):
        return 'isolani'
    if has(b, B, ['c6', 'e6']) and not bd and has(b, W, ['d4']):
        if not we and wc:
            return 'caro'
        if has(b, W, ['e4']) and not wc:
            return 'slav'
    wb, bb_, bg = file_pawns(b, W, 1), file_pawns(b, B, 1), file_pawns(b, B, 6)
    if has(b, W, ['d5', 'e4']) and has(b, B, ['d6', 'e5']) and bg:
        return 'kid'
    if has(b, B, ['d6', 'g6']) and not bc and has(b, W, ['e4']) and not wd and wc:
        return 'dragon'
    if has(b, B, ['c5', 'd5']) and not bb_ and not be and not wc and not wd:
        return 'hanging'
    if has(b, W, ['c4', 'd4']) and not wb and not we and not bc and not bd:
        return 'hanging'
    return None


HINT = ("King's Indian", 'Dragon', "Queen's Indian", 'Nimzo', 'London System', 'Exchange', 'Caro-Kann', 'Slav', 'Tarrasch', 'Panov', "Queen's Gambit", 'Colle', 'Semi-Slav')


def quiet(b, last_was_capture):
    if b.is_check() or last_was_capture or len(b.piece_map()) < 20:
        return False
    if len(b.pieces(chess.QUEEN, chess.WHITE)) != 1 or len(b.pieces(chess.QUEEN, chess.BLACK)) != 1:
        return False
    for m in b.legal_moves:   # something hangs: a tactic, not a judgement
        t = b.piece_at(m.to_square)
        if t and t.color != b.turn and VAL[t.piece_type] >= 3 and not b.attackers(not b.turn, m.to_square):
            return False
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--per-class', type=int, default=3)
    ap.add_argument('--max-games', type=int, default=600000)
    ap.add_argument('--max-minutes', type=float, default=60, help='stop after this long; what was found is kept')
    ap.add_argument('--only', default='', help='comma list of structures to scan; the others keep what eval_pool.json has')
    a = ap.parse_args()
    t0 = time.time()
    names = a.only.split(',') if a.only else ['london', 'carlsbad', 'caro', 'slav', 'isolani', 'kid', 'dragon', 'hanging']
    old = json.load(open(OUT, encoding='utf-8')) if a.only and os.path.exists(OUT) else {}
    keep = {s: {'w': [], 'e': [], 'b': []} for s in names}
    full = lambda s: all(len(v) >= a.per_class for v in keep[s].values())
    eng = chess.engine.SimpleEngine.popen_uci(ENGINE)
    eng.configure({'Threads': max(1, (os.cpu_count() or 4) - 2), 'Hash': 128})
    seen = scored = 0
    with open(SAMPLE, encoding='utf-8', errors='replace') as fh:
        while seen < a.max_games and not all(full(s) for s in names) and time.time() - t0 < a.max_minutes * 60:
            off = fh.tell()
            h = chess.pgn.read_headers(fh)
            if h is None:
                break
            seen += 1
            if not any(k in h.get('Opening', '') for k in HINT):
                continue
            try:
                we, be = int(h.get('WhiteElo', 0)), int(h.get('BlackElo', 0))
                tc = int(h.get('TimeControl', '0+0').split('+')[0])
            except ValueError:
                continue
            if not (1500 <= we <= 2400 and 1500 <= be <= 2400) or tc < 300:
                continue
            fh.seek(off)
            g = chess.pgn.read_game(fh)
            moves = list(g.mainline_moves())
            if len(moves) < 40:
                continue
            b = g.board()
            for i, m in enumerate(moves[:50]):
                cap = b.is_capture(m)
                b.push(m)
                if i + 1 < 16:
                    continue
                s = structure(b)
                if not s or s not in keep or full(s) or not quiet(b, cap):
                    continue
                info = eng.analyse(b, chess.engine.Limit(depth=14))
                sc = info['score'].white()
                if sc.is_mate():
                    break
                cp = sc.score()
                if EQUAL < abs(cp) < CLEAR or abs(cp) > MAX_EVAL + 100:
                    break
                deep = eng.analyse(b, chess.engine.Limit(depth=20))['score'].white()
                if deep.is_mate():
                    break
                cp = deep.score()
                ans = None if abs(cp) > MAX_EVAL else 'e' if abs(cp) <= EQUAL else 'w' if cp >= CLEAR else 'b' if cp <= -CLEAR else None
                if not ans or len(keep[s][ans]) >= a.per_class:
                    break
                reasons, tricky = explain(b, ans)
                if reasons is None:
                    break
                scored += 1
                keep[s][ans].append({'fen': b.fen(), 'cp': cp, 'answer': ans, 'reasons': reasons, 'tricky': tricky,
                                     'opening': h.get('Opening', ''), 'elo': (we + be) // 2,
                                     'site': h.get('Site', '')})
                print(f'{seen:7} {s:9} {ans} {cp:+5} {h.get("Opening", "")}', flush=True)
                json.dump(old | keep, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)   # saved as it goes
                break
    eng.quit()
    json.dump(old | keep, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('games read', seen, 'kept', scored, {s: {k: len(v) for k, v in keep[s].items()} for s in names})


if __name__ == '__main__':
    main()
