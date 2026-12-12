"""Build static/mg-training.json, the Lessons tab's Middlegames exercises.

Reads mg_src.json (hand-written plans and exercises) and eval_pool.json (real-game "Who's better"
positions from scan_games.py). Every claim is checked with Stockfish 19 and the build fails
when one does not hold:
  pick     the right option is within 30 cp of Stockfish's best; every wrong one is 60+ cp worse
  play     each student move is within 30 cp of best; other moves that close are accepted too
  explain  the stated answer matches the eval (|eval| <= 50 = equal)
Evals are stored from White's view in centipawns.

  .venvs/common/Scripts/python.exe tools/middlegames/build_mg.py [--depth 20] [--per 12] [--check]
"""
import argparse, json, os, sys
import chess, chess.engine

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ENGINE = os.environ.get('STOCKFISH_PATH') or os.path.join(ROOT, 'engine', 'stockfish', 'stockfish-windows-x86-64-universal.exe')
SRC = os.path.join(HERE, 'mg_src.json')
POOL = os.path.join(HERE, 'eval_pool.json')
OUT = os.path.join(ROOT, 'static', 'mg-training.json')
NEAR, WRONG, EQUAL, MAX_EVAL = 30, 60, 50, 450


def white_cp(score):
    s = score.white()
    return (10000 if s.mate() > 0 else -10000) if s.is_mate() else s.score()


class Checker:
    def __init__(self, depth):
        self.eng = chess.engine.SimpleEngine.popen_uci(ENGINE)
        self.eng.configure({'Threads': max(1, (os.cpu_count() or 4) - 2), 'Hash': 256})
        self.depth = depth

    def top(self, b, n=5):
        info = self.eng.analyse(b, chess.engine.Limit(depth=self.depth), multipv=n)
        return [(x['pv'][0], white_cp(x['score'])) for x in info]

    def move(self, b, m):
        return white_cp(self.eng.analyse(b, chess.engine.Limit(depth=self.depth), root_moves=[m])['score'])

    def close(self):
        self.eng.quit()


def board_at(line, ply):
    b = chess.Board()
    sans = line.split()
    if ply > len(sans):
        raise ValueError(f'ply {ply} is past the end of the line ({len(sans)} moves)')
    for s in sans[:ply]:
        b.push_san(s)
    return b


def last_squares(b):
    if not b.move_stack:
        return []
    m = b.peek()
    return [chess.square_name(m.from_square), chess.square_name(m.to_square)]


def band(cp):
    return 'e' if abs(cp) <= EQUAL else ('w' if cp > 0 else 'b')


def build_exercise(ck, st, ex, errs):
    b = board_at(st['lines'][ex['line']], ex['ply'])
    sign = 1 if b.turn == chess.WHITE else -1   # mover's view = sign * white_cp
    out = {'id': ex['id'], 'type': ex['type'], 'fen': b.fen(), 'last': last_squares(b),
           'orient': ex.get('orient', st['orient']), 'prompt': ex['prompt']}
    tag = f'{ex["id"]} (ply {ex["ply"]}, {"White" if sign > 0 else "Black"} to move)'
    if ex['type'] == 'pick':
        best = ck.top(b, 1)[0][1] * sign
        opts = []
        right = None
        for o in ex['options']:
            try:
                m = b.parse_san(o['move'])
            except ValueError:
                errs.append(f'{tag}: option move {o["move"]} is illegal')
                continue
            cp = ck.move(b, m)
            opts.append({'text': o['text'], 'san': b.san(m), 'cp': cp, 'right': bool(o.get('right')), 'why': o['why']})
            if o.get('right'):
                right = cp * sign
                if best - right > NEAR:
                    errs.append(f'{tag}: right option {o["move"]} is {best - right} cp below best')
        if right is None:
            errs.append(f'{tag}: no right option')
        for o in opts:
            if not o['right'] and right is not None and right - o['cp'] * sign < WRONG:
                errs.append(f'{tag}: wrong option {o["san"]} is only {right - o["cp"] * sign} cp worse than the right one')
        out['options'] = opts
        out['best'] = best * sign
    elif ex['type'] == 'play':
        steps, bb = [], b.copy()
        for i, san in enumerate(ex['moves']):
            try:
                m = bb.parse_san(san)
            except ValueError:
                errs.append(f'{tag}: move {i} {san} is illegal')
                break
            note = ex.get('notes', {}).get(str(i), '')
            if i % 2 == 0:
                sg = 1 if bb.turn == chess.WHITE else -1
                tops = ck.top(bb, 5)
                best = tops[0][1] * sg
                cp = ck.move(bb, m)
                if best - cp * sg > NEAR:
                    errs.append(f'{tag}: student move {san} is {best - cp * sg} cp below best ({bb.san(tops[0][0])})')
                accept = {bb.san(mv): c for mv, c in tops if best - c * sg <= NEAR}
                accept[bb.san(m)] = cp
                steps.append({'san': bb.san(m), 'cp': cp, 'accept': accept, 'note': note})
            else:
                steps.append({'san': bb.san(m), 'reply': True, 'note': note})
            bb.push(m)
        out['steps'] = steps
    elif ex['type'] == 'explain':
        cp = ck.top(b, 1)[0][1]
        if band(cp) != ex['answer']:
            errs.append(f'{tag}: answer {ex["answer"]} but Stockfish says {cp:+} ({band(cp)})')
        out.update({'answer': ex['answer'], 'cp': cp, 'checklist': ex['checklist']})
    else:
        errs.append(f'{tag}: unknown type {ex["type"]}')
    return out


def pool_exercises(st, pool, n):
    """Real-game "Who's better" positions, alternating classes so the answers vary."""
    classes = {k: [x for x in v if abs(x['cp']) <= MAX_EVAL] for k, v in pool.get(st['id'], {}).items()}
    order, out = ['e', 'w', 'b'], []
    while len(out) < n and any(classes.get(k) for k in order):
        for k in order:
            if classes.get(k) and len(out) < n:
                x = classes[k].pop(0)
                b = chess.Board(x['fen'])
                out.append({'id': f'{st["id"]}-g{len(out) + 1}', 'type': 'eval', 'fen': x['fen'], 'last': [],
                            'orient': st['orient'] if st['side'] != 'both' else ('w' if b.turn else 'b'),
                            'prompt': 'Who is better?', 'answer': x['answer'], 'cp': x['cp'], 'reasons': x['reasons'],
                            'source': f'A Lichess game, players about {x["elo"] // 100 * 100}'})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--depth', type=int, default=20)
    ap.add_argument('--per', type=int, default=12, help='exercises per structure (real-game evals fill the rest)')
    ap.add_argument('--check', action='store_true', help='verify only, do not write')
    a = ap.parse_args()
    src = json.load(open(SRC, encoding='utf-8'))
    pool = json.load(open(POOL, encoding='utf-8')) if os.path.exists(POOL) else {}
    ck = Checker(a.depth)
    errs, out = [], []
    try:
        for st in src['structures']:
            exs = []
            for ex in st['exercises']:
                try:
                    exs.append(build_exercise(ck, st, ex, errs))
                except ValueError as e:
                    errs.append(f'{ex["id"]}: {e}')
            evals = pool_exercises(st, pool, max(0, a.per - len(exs)))
            if len(exs) + len(evals) < a.per:
                print(f'note: {st["id"]} has {len(exs) + len(evals)} exercises, fewer than {a.per}')
            # interleave so a structure doesn't open with five of one kind
            mixed, ev = [], list(evals)
            for x in exs:
                mixed.append(x)
                if ev:
                    mixed.append(ev.pop(0))
            mixed += ev
            out.append({k: st[k] for k in ('id', 'name', 'side', 'orient', 'from', 'plan')} | {'exercises': mixed})
            print(f'{st["id"]:9} {len(mixed)} exercises ({len(exs)} written, {len(evals)} from games)')
    finally:
        ck.close()
    for t in ('eval', 'explain', 'pick', 'play'):
        if not any(x['type'] == t for st in out for x in st['exercises']):
            errs.append(f'no {t} exercises at all (for eval: run scan_games.py first)')
    if errs:
        print('\nFAILED:')
        for e in errs:
            print(' -', e)
        sys.exit(1)
    if a.check:
        print('all checks passed (not written)')
        return
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump({'v': 1, 'depth': a.depth, 'structures': out}, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', OUT)


if __name__ == '__main__':
    main()
