# Chess Coach, Handoff

Updated 2026-12-12. Full walkthrough: `docs/HOW_IT_WORKS.md`. Direction and review: `C:/Artificial/plans/chess-coach-review-2026-12-11.md`.

## What it is

A chess trainer: Stockfish 19 play and analysis, opening lines with spaced-repetition review, a Repertoire tab (who you'll meet, off-book punishments), Lessons (four-level lessons, walkthroughs incl. London and King's Indian, Middlegames exercises), Lichess puzzles, game review, and a coach chat.
Laptop app = `server.py` on port 8765; the coach is Claude through Claude Code (`claude -p`, subscription login, no API key). Local Qwen only when picked in the coach panel and started by hand. Hosted on GitHub Pages (https://thekidinside.github.io/chess-coach/), where Stockfish runs in the browser and the coach is local Qwen only.

## How to run it

Start menu > Chess Coach (desktop app, `app/chess_app.py`, see HOW_IT_WORKS "The desktop app"). Older way: double-click `start-chess.cmd` (starts `server.py` without a console, opens an Edge app window). Manual: `py server.py`, then http://127.0.0.1:8765.

## How to verify it works

- Use a separate port and profile: `CHESS_PORT=8766 CHESS_DATA_DIR=<scratch> py server.py --no-browser`.
- `node tools/review/test_review.mjs`; `py tools/lessons/verify_elo.py <id>`; `py tools/lessons/verify_walkthrough.py <id>` (python-chess, in `.venvs/common`); `node tools/tree/validate_study.mjs tools/tree/drafts/*.json`; `node tools/tree/validate_middlegames.mjs`.
- Browser tests: Playwright from `.venvs/notebooklm-py`, `channel='msedge'`. Wait for `#board .sq`, close the placement dialog first.

## Deploy status

Every push to `main` runs `.github/workflows/pages.yml`, which publishes `static/`. Check `git log origin/main -1` for the live commit.

## Where we left off

- Review quick wins shipped 12 Dec (Progress by repertoire opening, land on My repertoire, wide-screen opening page, phone layout, Lessons controls). Spec: `C:/Artificial/plans/chess-coach-quick-wins.md`.
- Next: the per-opening course restructure. Mockup awaiting Kevin's approval: https://claude.ai/artifact/QdfuETUgmx9XWH8HtGKSzX. Phase 1 = one progress model (shared data contract: review every phase).
- Open: numbered Plan arrows (deferred to the middlegame stage), Games tab phone board still 42svh, `settings.repOpen` still saved, KID/Dragon not in the Repertoire tab (White only), judge() thresholds 30/20/10.

## Gotchas

- The Stockfish binary is gitignored. A fresh clone needs it in `engine/stockfish/` or `STOCKFISH_PATH` set.
- `openings.js` and `study.js` are generated. Edit `tools/tree/drafts/`, then `build_tree.mjs --write`. Keep line ids stable: review progress is stored by id.
- Lichess studies and Danya's commentary load live. Never commit author commentary or transcripts (public repo).
- Test on a spare port with a scratch `CHESS_DATA_DIR` so the real `data/profile.json` is untouched.
- Several sessions work on this repo: check for peers' uncommitted work before pushing.
