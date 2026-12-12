"""Authoring helper for mg_src.json: print Stockfish's top moves along a line, or score given moves.

  probe.py "<SAN line>" <from_ply> <to_ply>            top 4 at each ply in the range
  probe.py "<SAN line>" <ply> --try Nf3 e4 ...          score these moves at one ply
Evals are from White's view, in pawns. Needs python-chess (.venvs/common).
"""
import os, sys
import chess, chess.engine

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENGINE = os.environ.get('STOCKFISH_PATH') or os.path.join(ROOT, 'engine', 'stockfish', 'stockfish-windows-x86-64-universal.exe')
DEPTH = int(os.environ.get('PROBE_DEPTH', '20'))


def at(line, ply):
    b = chess.Board()
    for san in line.split()[:ply]:
        b.push_san(san)
    return b


def cp(s):
    s = s.white()
    return f'#{s.mate()}' if s.is_mate() else f'{s.score() / 100:+.2f}'


def main():
    line, a = sys.argv[1], int(sys.argv[2])
    eng = chess.engine.SimpleEngine.popen_uci(ENGINE)
    eng.configure({'Threads': max(1, (os.cpu_count() or 4) - 2), 'Hash': 256})
    try:
        if '--try' in sys.argv:
            b = at(line, a)
            for san in sys.argv[sys.argv.index('--try') + 1:]:
                m = b.parse_san(san)
                i = eng.analyse(b, chess.engine.Limit(depth=DEPTH), root_moves=[m])
                print(f'{san:7} {cp(i["score"]):>7}  {b.variation_san(i["pv"][:8])}')
            return
        z = int(sys.argv[3])
        for p in range(a, z + 1):
            b = at(line, p)
            info = eng.analyse(b, chess.engine.Limit(depth=DEPTH), multipv=4)
            nxt = line.split()[p] if p < len(line.split()) else '-'
            tops = '  '.join(f'{b.san(x["pv"][0])} {cp(x["score"])}' for x in info)
            print(f'ply {p:2} {"W" if b.turn else "B"} played {nxt:6} | {tops}')
    finally:
        eng.quit()


if __name__ == '__main__':
    main()
