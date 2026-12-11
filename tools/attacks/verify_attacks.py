"""Check static/attacks.js: every move legal, every label (from / play / notes) names a real move,
and each pattern's `eval` (and `punish.eval` after `punish.upto`) is honest (within 0.6 of Stockfish at depth 18, or a real mate).

Usage (project root, python-chess importable, node on PATH):
    py tools/attacks/verify_attacks.py
"""
import json, subprocess, sys
from pathlib import Path
import chess, chess.engine

ROOT = Path(__file__).resolve().parents[2]
ENG = ROOT / 'engine' / 'stockfish' / 'stockfish-windows-x86-64-universal.exe'
TOL = 0.6
src = (ROOT / 'static' / 'attacks.js').as_uri()
data = json.loads(subprocess.run(['node', '--input-type=module', '-e',
    f"import('{src}').then(m => console.log(JSON.stringify(m.ATTACKS)))"], capture_output=True, text=True, check=True).stdout)
errors = 0
def err(m):
    global errors; errors += 1; print('  ERROR', m)

def label(ply, san):
    n = ply // 2 + 1
    return f'{n}.{san}' if ply % 2 == 0 else f'{n}...{san}'

eng = chess.engine.SimpleEngine.popen_uci(str(ENG))
eng.configure({'Threads': 4, 'Hash': 256})
for p in data:
    print(p['id'])
    b, labels = chess.Board(), []
    for i, s in enumerate(p['moves'].split()):
        try: b.push_san(s)
        except ValueError as e: err(f'{s}: {e}'); break
        labels.append(label(i, s))
    for key in [p.get('from'), p.get('play'), *p.get('notes', {}).keys()]:
        if key and key not in labels: err(f'label {key} is not a move of the line')
    pu = p.get('punish')
    if pu:
        for k in ('at', 'upto'):
            if pu[k] not in labels: err(f'punish.{k} {pu[k]} is not a move of the line')
        if pu['upto'] in labels:
            pb = chess.Board()
            for mv in p['moves'].split()[:labels.index(pu['upto']) + 1]: pb.push_san(mv)
            ps = eng.analyse(pb, chess.engine.Limit(depth=18))['score'].white()
            pg = 'mate' if ps.is_mate() else ps.score() / 100
            if pg == 'mate' or abs(float(pu['eval']) - pg) > TOL and not (float(pu['eval']) >= 5 and pg >= 5):
                err(f"punish eval {pu['eval']} but Stockfish {pg}")
            else: print(f'  punish ok, Stockfish {pg}')
    if b.is_checkmate():
        if p['eval'] != 'mate': err('line ends in mate but eval says ' + p['eval'])
        continue
    sc = eng.analyse(b, chess.engine.Limit(depth=18))['score'].white()
    if sc.is_mate(): got = 'mate'
    else: got = sc.score() / 100
    claim = p['eval']
    if claim == 'mate' or got == 'mate':
        if claim != got: err(f'eval {claim} but Stockfish {got}')
    elif abs(float(claim) - got) > TOL and not (float(claim) >= 5 and got >= 5):
        err(f'eval {claim} but Stockfish {got:+.2f}')
    print(f'  ok, Stockfish {got}')
eng.quit()
print(f'{errors} error(s)')
sys.exit(1 if errors else 0)
