# How Chess Coach Works

A walkthrough of the code, written so you can learn from it and change it.

## The big picture

Think of it as a chess club with four staff members:

| Role | Who | Where |
|---|---|---|
| The **referee**: knows the rules, keeps the scoresheet | chess.js | browser (`static/vendor/chess.js`) |
| The **grandmaster**: calculates, never explains | Stockfish 19 | `engine/` run by `server.py` |
| The **teacher**: explains in words | Claude or local Qwen | called by `server.py` |
| The **trainer**: keeps your logbook, decides what you review today | `profile.js` | browser, saved by `server.py` to `data/profile.json` |

The browser (`static/app.js`) is the club manager. It shows the board, asks the referee whether a move is legal, asks the grandmaster how good it was, and when you ask a question it hands the teacher the grandmaster's notes so the teacher does not have to guess. Everything you finish (a drilled line, a solved puzzle, a game) goes to the trainer, who pays you XP and schedules what comes back.

```
browser (app.js + chess.js + profile.js)
   │  POST /api/analyse  {fen}               → Stockfish (full strength) → top lines + evals
   │  POST /api/move     {fen, elo}          → Stockfish (Elo-limited)   → its move
   │  POST /api/ask      {question, context} → Claude or Qwen            → answer text
   │  GET  /api/puzzle   ?difficulty&angle   → lichess.org puzzle API    → one puzzle
   │  GET/POST /api/profile                  → data/profile.json         → your progress
   ▼
server.py  (Python standard library only; the anthropic SDK is optional)
```

## Files

| File | Job |
|---|---|
| `server.py` | HTTP server, Stockfish wrapper (`Engine`), AI bridge, profile storage, Lichess puzzle proxy, opens the app window. The page asks for about 30 module files at once, so `Server.request_queue_size` is 64: with Python's default of 5, Windows refuses some of them and the board never draws |
| `start-chess.cmd` | Starts the local Qwen server minimised if nothing listens on :8080, then `server.py` with no console; the server opens the app once it is ready |
| `static/index.html` | Layout: header (tabs, level/XP block, streak + goal chips, sound, theme), then `main.layout` with three columns: the openings library (`.lib-col`, Openings tab only), the board column, and the side column (feedback banner, tab panel, moves, coach). Phones also get a bottom tab bar (`.bottom-nav`) and its More sheet (`#more-sheet`) |
| `static/style.css` | Look. Colour tokens at the top ("slate": cool grey ground, white cards, one blue accent, amber for rewards and warnings, slate board); light/dark via `prefers-color-scheme` or the theme button (`data-theme`). Layout per tab and per width at the bottom. See "Look and layout" |
| `static/app.js` | All behaviour: board, the tabs, coach verdicts, puzzles, chat |
| `static/elo.js` | The Lessons tab: one opening taught at four levels (0, 850, 1,900, 2,350 Elo) as a student and coach talking over a board, with tap-the-square and play-the-move quizzes, a Watch replay of each line, and from-memory drills. Has its own board and state (the main layout is hidden on this tab) and earns no XP. Progress is in localStorage, not the profile |
| `static/walkthrough.js` | A Walkthrough, in the Lessons tab: one opening told start to finish like a narrated video, on one board, with chapters, title cards, thick red marks, a browser voice and a checklist that ticks itself from the board. `elo.js` hosts it and swaps it with the level view. Own state, no XP, progress in localStorage `chess-coach-walkthrough-v1`. The voice and the moves run together and the next beat waits for both. **Drill it** (a control button, and the first button on the last screen) turns any walkthrough into practice: `drillLines()` cuts it into lines (a chapter start or a `reset` to the next reset), your side's moves become questions on a clickable board and the other side's moves play themselves; after a right move the beat's `say` explains it. Wrong once: try again; wrong twice: the piece to move is ringed; Show me plays it. A line is clean when every move was found unaided; clean lines persist under `clean` in the same localStorage key, and the summary offers the missed and skipped lines again. Chapter buttons jump to that chapter's first line; Right arrow skips |
| `static/repertoire.js` + `repertoire-config.js` + `repertoire-data.json` | The Repertoire tab (see its section). Config = the map (openings, sections by Black's reply, seeds); data = built by `tools/repertoire/build_repertoire.mjs` |
| `static/attacks.js` | Attacking patterns (7, Stockfish-checked by `tools/attacks/verify_attacks.py`), shown in the Repertoire tab's Traps and Attack panes; those with `punish` also head the Punish list |
| `static/board-input.js` | Shared board input: `followDrag()` makes a piece follow the pointer so a move can be dragged as well as tapped on the Lessons and Walkthrough boards (the main board has its own drag in `app.js`), and `userArrows()` adds your own orange arrows to every board: right-drag between squares for an arrow, right-click one square for a ring, draw it again to remove it, a left click or a new position (`sync(fen)` from each board's draw) clears them. It listens in the capture phase so a right press never reaches the board's move handling |
| `static/walkthroughs/<id>.json` | One walkthrough (London, Scotch, Queen's Gambit, Najdorf, Dragon, Bishop's Opening, Scholar's Mate, Fried Liver): `setup` (the checklist), `setupTitle`, `end` (last-screen button labels: `drill` and `plan`, or `play` + `playFrom`, which starts a Play game against Stockfish from those moves for an opening with no family in Openings; only the keys present are shown), optional `side: "b"` (tell it from Black's side of the board) and `chapters` of `beats`; a chapter with `flip: true` (the other side refuting or countering the opening, like the Fried Liver's three refutations) turns the board round while you watch, and Drill it keeps your side at the bottom. Running order and look follow ChessPage1's London video; the scripts and example games are ours, and the games are made up, which the footer says. The Bishop's Opening and Scholar's Mate walkthroughs retell the lines of one video each (GM Igor Smirnov; Yellow Rook), so their `CATALOG` entries carry their own `credit` (the Fried Liver has one too: an original script with no made-up games), which replaces the group footer. Listed in `CATALOG` in `elo.js` with a `walk` field (`drill` names a four-level lesson to practise in; without one, the drill button opens the opening's Train pane in Drill mode). `WALKS` in `app.js` adds the button on the opening's About pane |
| `static/elo-lessons/<id>.json` | One lesson per opening or topic, plain data, listed in `CATALOG` at the top of `elo.js`. Our own writing, in the format of Team Liquid's "Magnus Teaches the London System (to every Elo)". The `danya-*` files sit behind the "Danya's lessons" switch: topics from Naroditsky's videos taught in the same four levels, with a `sources` list per level and scenes that can start from a `fen`. He did not teach them by level, and the coach never speaks as him. `structures.json` sits behind the "Pawn structures" switch: structures from chess websites, sources linked per level. Check any lesson with `py tools/lessons/verify_elo.py <id>` |
| `static/why.js` | Plain-language reasons why Stockfish's move works, built only from the board and the engine's lines (Play tab) |
| `static/review.js` | Game review, the engine side: reads PGN files, runs Stockfish over every position, labels each move, finds traps. No page code, so it also runs under Node |
| `static/review-words.js` | The coach's sentences for a reviewed move, and how they are spoken ("Bxf5" becomes "bishop takes f5") |
| `static/review-ui.js` | The Analyze tab's Game review panel: upload, progress, coach bubble, eval graph, voice, the memory list |
| `tools/review/test_review.mjs` | Tests the review core against real Stockfish, including the Chess.com calibration game |
| `static/judge.js` | Puzzles → **Who is better?**: a quiet position from a real Lichess game, three answer cards (White / Equal / Black), then the coach bubble lists what stands out. Rounds of 10, one pick per position, 5 XP for the first right pick of each position (repeats pay nothing), progress in localStorage `chess-coach-judge-v1` (not the profile) |
| `static/judge.json` | The positions for it, built by `tools/judge/build_judge.py` (see "Who is better?") |
| `static/placement.js` | The placement question ("Which sounds most like you?"), four tap cards that set `settings.startTier`, the level lessons you haven't opened yet start at |
| `static/diagnosis.js` | The game scan ("What's costing you points"): fetches games, runs the review core over them, ranks six skills and links each to a drill. See "Game scan" |
| `static/profile.js` | XP + levels, daily goal + streak, spaced repetition, puzzle rating, game log, saving |
| `static/progress.js` | The Progress tab: level card, stat tiles, activity heatmap, rating chart, games table |
| `static/sound.js` | Move/capture/check/reward sounds, synthesised with Web Audio (no audio files) |
| `static/openings.js` | The training repertoire: `FAMILIES` (33 main openings) and `OPENINGS` (606 lines, every opening at 7+ lines since Nov 2026: each opening's main line, variations, transpositions and trap lines), a short note for every move and a difficulty `level`. Generated, see "Changing things" |
| `static/middlegames.js` | What to do after the opening, per opening (`MIDDLEGAMES`, keyed by family id): the pawn structure, your plan, their plan, piece routes and pawn breaks, what to avoid, and one sentence per variation whose middlegame differs. Hand-written; checked by `tools/tree/validate_middlegames.mjs` |
| `static/study.js` | Study-mode commentary per line: `why` (the reasoning for every move), `gm` (master callouts on key moves), `show` (idea arrows). Generated with `openings.js` |
| `static/coaches.json` | The coach's base instructions and the coach styles (Standard, Danya's lessons); shared by `server.py` and `backend.js` |
| `static/lessons/<slug>.json` | A grandmaster's lesson library (paraphrased lessons by theme + advice per opening, with video links). Copied from `C:\Artificial\chess\<slug>\lessons.json` |
| `static/lessons/naroditsky-puzzles.json` | Danya's opening puzzles: positions from his opening notes, shown in Puzzles ("Danya's openings") and as questions inside opening drills. Generated by `tools/lessons/build_danya_puzzles.py`, which rejects any answer more than 0.40 pawns behind Stockfish's best. The questions are our wording, not his; the note shown afterwards is the paraphrase of his advice |
| `tools/tree/` | The opening-tree pipeline: `drafts/*.json` (the content), `build_tree.mjs`, `validate_study.mjs`, `check_engine.mjs` (Stockfish soundness check), `print_line.mjs`, `base_openings.js` (the original 28 lines the drafts build on) |
| `static/stats.json` | Real-game numbers: how every position in the opening tree scores, and how each opening's games end, by rating band (built by `tools/stats/build_stats.mjs` from the Lichess open database, CC0) |
| `static/eco.json` | Opening-name lookup: ~3,900 positions → ECO code + name (built by `tools/build_eco.mjs`, Lichess, CC0) |
| `static/studies.js` | The Lichess studies in the repertoire (`STUDIES`), downloaded live, cached in the browser and appended to the opening lists at start-up. See "Lichess studies" |
| `static/lichess.js` | Turns a Lichess study's PGN into families, lines and Study commentary |
| `static/fonts/` | Space Grotesk (headings, big numbers), Inter (text), JetBrains Mono (notation, numbers), from Fontsource. SIL OFL, self-hosted so it works offline. The older Bricolage Grotesque and IBM Plex files are no longer referenced |

## server.py

### Talking to Stockfish (UCI)

Stockfish is a command-line program that speaks UCI, a plain-text protocol. `Engine` keeps one process alive and writes commands to its stdin:

```
setoption name MultiPV value 3     # give me the 3 best moves
isready → readyok                  # wait until options are applied
position fen <fen>
go movetime 800                    # think for 0.8 s
info depth 18 multipv 1 score cp 27 pv e7e5 g1f3 ...
bestmove e7e5
```

`Engine.search()` reads lines until `bestmove`, keeps the deepest `info` line for each `multipv`, and skips `lowerbound`/`upperbound` lines (those are provisional). **Stockfish reports scores from the side-to-move's point of view**; the server flips them so every score the browser sees is from White's view (+ = White better). `cp` is centipawns (100 = one pawn); `mate` is moves to mate.

Two engines run side by side:
- `ANALYSER`: full strength, several threads. Judges moves and powers the Analyze tab.
- `OPPONENT`: one thread, `UCI_LimitStrength` + `UCI_Elo` (1320–3190). Your sparring partner. At the slider's maximum the limit is switched off.

Each engine has a lock, because the HTTP server is threaded and a UCI process can only think about one position at a time.

### The AI bridge

`build_messages()` cleans the chat history (alternating user/assistant, last 10 turns) and appends the new question with the POSITION CONTEXT block. The system prompt comes from `coach_system(style)`: the `base` text in `static/coaches.json` (Stockfish is the source of truth, explain plans in human terms, never suggest illegal moves) plus the chosen style's `prompt`. A style with `"lessons": "<slug>"` also appends that grandmaster's lessons from `static/lessons/<slug>.json` as plain text (titles and lessons, no links). The files are read on every question, so editing them needs no restart. The slug is checked against `^[a-z0-9-]+$` before it becomes a path.

- **Claude, through Claude Code** (the default when the `claude` command is installed and signed in, no API key): `ask_claude_cli()` runs one `claude -p` per question, like asking Claude Code in a terminal. The system prompt goes in a temp file (`--system-prompt-file`, since the Danya lessons are too long for a Windows command line), earlier turns are written into the prompt as STUDENT/COACH, and the call gets no tools (`--tools ""`), no MCP servers, no settings or CLAUDE.md (`--setting-sources ""`, run in an empty temp folder) and saves no session. `ANTHROPIC_API_KEY` is removed from its environment so it always uses the subscription login. Model alias `sonnet` (answers in about 4 s); set `CHESS_CLAUDE_CLI_MODEL=opus` for deeper answers. Laptop only: the hosted site still uses Qwen.
- **Claude, through the API**: only when the CLI is missing but `ANTHROPIC_API_KEY` (or `ANTHROPIC_AUTH_TOKEN`) is set and the `anthropic` package is installed. Model `claude-opus-5-5`, effort `low`, with server-side refusal fallback enabled.
- **Local Qwen**: llama.cpp's OpenAI-compatible endpoint at `127.0.0.1:8080/v1/chat/completions`. Free, private, weaker; the engine lines in the context are what keep it honest.

### Profile and puzzles

- `/api/profile`: GET returns `data/profile.json` (or `{}`); POST replaces it. Writes go to a `.tmp` file first and are swapped in with `os.replace`, so a crash mid-save can't corrupt it. Bodies over 2 MB are refused. Set `CHESS_DATA_DIR` to keep a separate profile (handy for testing).
- `/api/puzzle`: forwards to `https://lichess.org/api/puzzle/next` with a whitelisted `difficulty` and a theme (`angle`), and returns only what the app needs: id, rating, themes, solution (UCI moves), and the game PGN that leads to the puzzle.

### Startup

`main()` binds the port **first**, exclusively (`SO_EXCLUSIVEADDRUSE`; plain Windows sockets would let a second copy share the port). If the port is taken, Chess Coach is already running, so it just opens a window on it and exits. Otherwise it starts both engines and only then opens Edge (or Chrome) maximised with `--app=`, a standalone window with no tabs or address bar. `--no-browser` skips that.

`start-chess.cmd` first checks `netstat` for a listener on :8080 and, if there is none, starts `tools/llm/start-qwen.cmd` minimised so the coach AI is ready (Qwen unloads from the GPU after 20 s idle and keeps running after chess closes). It then runs the server with `pyw` (no console). Output goes to `server.log`, and a startup failure such as a missing Stockfish shows a message box. Each app window pings `/api/ping` every 30 s; when started with a window, the server shuts itself and both Stockfish processes down 10 minutes after the last ping (the slack covers Edge throttling timers in minimised windows). If Stockfish crashes mid-search, `Engine.search()` restarts it and the next request works.

## profile.js — the trainer

One object `P.data`, saved 400 ms after the last change (debounced) to the server, with a `localStorage` copy as a fallback. Each save stamps `savedAt`; on load the newer of the two copies wins, and a pending save is flushed with `keepalive` when the window closes, so closing right after a puzzle doesn't lose it.

- **XP and levels.** `addXp(amount, reason)` is the only way XP enters. Level *L* starts at `25·(L−1)·L` XP (0, 50, 150, 300, 500…), so each level takes a bit longer than the last.
- **Daily goal and streak.** XP is also logged per day (`days['2026-10-29']`). The first time today's XP is at or over the goal (`checkGoal()`, also run when you change the goal), the streak extends: +1 if the last goal day was yesterday, otherwise it restarts at 1. `streakNow()` shows 0 once a full day has been missed. Like a gym punch card: one stamp per day, and missing a day resets the card.
- **Spaced repetition (Leitner boxes).** Every opening line you have practised, and every mistake from your games, sits in a box 0–5. A clean drill moves it up one box; a miss drops it two. The box sets the next review date: `INTERVALS = [0, 1, 3, 7, 14, 30]` days. Box 4+ counts as mastered. Strong memories come back rarely, shaky ones come back tomorrow, so review time goes where you're weakest. Only a drill on a **due** line (or the very first clean drill after Learn) moves it up; drilling early is practice and can't fast-track a line to mastered. A slip always counts.
- **Puzzle rating.** Plain Elo against the puzzle's Lichess rating: `expected = 1 / (1 + 10^((puzzle − you)/400))`, change = `K · (result − expected)`, K = 40 for your first 30 puzzles, then 20. `puzzleDifficulty()` maps your rating to Lichess's `easiest … hardest` buckets so puzzles stay near your level.
- **Game accuracy.** Lichess's per-move curve, `103.17·e^(−0.04354·loss) − 3.17`, where `loss` is the winning-chances drop from `judge()`. The game score is the average over your moves.
- **Migration.** The first version kept `{id: {runs, clean}}` under `localStorage['chess-coach-progress']`; on first load those lines are converted into boxes and the old key is removed.

XP is paid for **finishing** things, and repeats pay less, so grinding one action is not worth it:

| Action | XP |
|---|---|
| Learn a new line (first time only) | 10 |
| First clean drill of a line | 20 |
| Clean drill of a **due** line | 35 |
| Clean drill of a line that isn't due (practice) | 5, once per line per day |
| Drill with slips | 0 |
| Puzzle solved first try | 12, +2 per puzzle in your current run (max +12) |
| Puzzle finished after a miss | 3 |
| Mistake fixed first try (no hint) | 15 |
| Game finished (10+ of your moves, not resigned) | 15 + 25 win / 10 draw + accuracy ÷ 10, halved if you used take-backs or Show Stockfish's move |

## app.js

### State

Everything lives in one object `S`: the current `game` (a chess.js instance), the tab, board orientation, the opening being trained, arrows, move tags (`?!`, `?`, `??`), the puzzle in progress (`S.pz`), plus these guards:

- `S.epoch`: a counter bumped on every reset (new game, tab switch, take back, new puzzle). Each async call remembers the epoch it started in and throws its result away if the epoch moved on. That stops a slow engine reply from landing on a board you already reset.
- `S.busy` / `S.paused`: lock the board while the engine or scripted opponent is moving, or while the coach waits for you to decide what to do about a mistake.
- `S.viewPly`: `null` means you see the live position. A number means you are looking back at an earlier move (arrow keys, the ⏮ ◀ ▶ ⏭ buttons, or clicking a move). `viewGame()` builds that position from a copy, so browsing never touches the real game, and the board is locked until you return to live.
- `S.saved`: when you leave Play or Puzzles, the game is parked there and the other tab gets a copy. Coming back resumes it. A puzzle step that was mid-flight (the opponent's reply, or taking back a wrong move) is recorded in `S.pz.pending` and finished by `settlePuzzle()` on return, so the board can't get stuck on the wrong side to move.
- Play verdicts are written to the game they were judged for (checked against that move's FEN), not "whatever is on the board now", so a tab switch or take-back can't drop or misplace a mistake.

### The board

`render()` rebuilds 64 `div.sq` elements from the displayed position, adds highlight classes (last move, selection, check, legal-move dots, hint pulse, green/red flash) and piece `<img>`s. Arrows are an SVG overlay with an 8×8 viewBox, so a square centre is just `(col + 0.5, row + 0.5)`.

Every move that isn't dragged by hand goes through `applyMove()`: it plays the move, sets `S.anim` so the next render slides the piece from its old square (Web Animations API, 190 ms), and plays the right sound (move, capture, check). Dragged moves skip the slide because your hand already moved the piece.

Input: `pointerdown` on one of your pieces selects it and starts a drag; dropping on a square (or clicking a second square) calls `tryMove()`, which asks chess.js for the legal moves and dispatches to the current tab's handler. Promotions auto-queen.

### Judging a move — `judge()`

1. Analyse the position **before** your move: the best you could have got.
2. Analyse the position **after** your move: what you actually have.
3. Convert both evaluations to **winning chances** with Lichess's formula `50 + 50·(2/(1+e^(−0.00368·cp)) − 1)` and take the drop from your side's view.
4. Drop ≥ 30 → blunder, ≥ 20 → mistake, ≥ 10 → inaccuracy; matching Stockfish's move → best.

Why win% instead of raw centipawns: losing 2 pawns when you are already 9 pawns up changes nothing; losing 2 pawns in an equal position is a disaster. Win% captures that, centipawns do not.

The "before" analysis is prefetched as soon as it becomes your turn, so verdicts usually appear instantly. Results are cached per FEN.

### Naming the opening you're in

Two different opening lists exist, on purpose:
- `openings.js`: the **lessons**, a few lines with notes, used for training.
- `eco.json`: the **dictionary**, thousands of named positions, used to put a name on whatever you actually played.

The dictionary is keyed by **position**, not move order (the first four FEN fields). That handles transpositions: 1.Nf3 d5 2.d4 Nf6 3.c4 e6 4.Nc3 is correctly named "Queen's Gambit Declined: Three Knights Variation" even though it didn't start with 1.d4. `gameOpening()` walks the history, keeps the last position found, and reports where you left theory. The name shows above the board, book moves are greyed in the move list, and the name goes to the coach AI.

### Openings tab

The tab has two places, picked by `setRepOpen()` (`body[data-rep]` drives the CSS), so nothing is one long scroll. **Choose an opening** is a full-page library with no board: filters on top, cards in a grid, groups that fold (`settings.repShut`; a search looks inside folded groups). Picking a card opens the **lesson**: the board beside one pane at a time, chosen by `setOTab()` (`body[data-otab]`):
- **Train**: the current line, Play/Answer, Study/Learn/Drill and the Study card, which is itself split into **Why this move** and **Options here** (`S.studyPane`). Back/Next stay pinned.
- **Lines**: the Main lines / Traps / Mistakes sections. A list over 12 folds by the first move after the opening's defining moves. Picking a line goes to Train.
- **Plan**: the middlegame (`renderMiddlegame()`, `S.section === MG.id`). In Study it shows where the line ends and returns you to your move when you leave (`S.planFrom`).
- **About**: the idea, most played lines, Danya's puzzles, masters, real-game results.
- **Coach**: the chat; `ask()` switches here so an answer is never out of sight.
On a desktop the pane scrolls inside its card; on a phone the page scrolls under the sticky board, with the tabs sticky below it in Study.

The library (`#repertoire`) lives in its own column, `.lib-col`, so where it shows depends only on CSS. While you choose, it is the whole page. While you study, it depends on the width: 1280 px and wider, it is a sidebar left of the board (filters, then the list; the review strip, coverage card and progress pills are hidden there), so switching openings is one click; 961 to 1279 px, it folds to one "All openings" row above the lesson, right of the board; on a phone, that row sits above the board.

The library is a picker over the main openings (`FAMILIES`), like a library catalogue with shelves you can re-sort:
- **My repertoire** vs **All openings** (`F.mine`, default `mine`): your repertoire is the family ids in `settings.myRep` (`myRep()`, seeded with the four London families on first use). The star button on an opening's header (`#mine-toggle`, `toggleMine()`) adds or removes it; in All openings a small star marks yours. In My repertoire, unless you are searching or it is empty, a **Coverage** card (`coverage()`, `renderCoverage()`) checks your lines against `explorer.json` in the chosen rating band, one move deep: your White first moves against every reply played in 3%+ of games (`COVER_MIN`), your Black answers to 1.e4 and 1.d4 against White's common second moves, and other White first moves. It goes by position, so a line that reaches the position by another move order covers it, but your first moves come from real lines only (a Catalan via 1.Nf3 transposition doesn't make 1.Nf3 yours). Each gap is a chip: if some library line starts with those moves, tapping it switches to All openings, sets the colour and searches the moves; if none does, the chip is dashed and says "not in the library". Review now (and the opening you land on at start-up) takes your repertoire's due lines first, then the rest; the due counts still cover every opening.
- **Build my repertoire** (`static/builder.js`, `#rep-build` above Coverage, My repertoire only; dialog `#builder-dlg`): from HighChess's video "I Only Play 3 Chess Openings" (youtu.be/dqgdQNJCVA4), in our words. Three slots (White, vs 1.e4, vs 1.d4); each slot's `OPTIONS` name an opening and the families it spans (London = the four London families incl. Jobava, Caro-Kann = its four). Picking a player type (`TYPES`: Attacker / Strategist / Survivor, saved in `settings.playerType`) fills the video's starting set; "Use their three" = London / Scandinavian / King's Indian; the coin picks each slot at random from the three sets. "Make this my repertoire" REPLACES `settings.myRep`; Undo lives in the dialog until it closes. The "Make it stick" tracker counts finished games (any `result` except `unfinished`, with a `color`) whose moves start with a slot family's `famPrefix()`, so a game where the opponent left the opening early doesn't count; target 30 games (`GAMES_TO_JUDGE`). app.js passes what the module needs via `initBuilder(ctx)` (no circular import). Notes + private transcript: `C:\Artificial\chess\highchess\`.
- **Filters** (`repFilter()`, remembered in `settings.repFilter`): your colour (Both / White / Black), the first move (Any / 1.e4 / 1.d4 / Other), and progress pills (All / Due / In progress / Not started / Mastered) whose counts follow the other filters. "Clear filters" resets them.
- **Search** (`searchMatch()`): a name or ECO code ("caro", "B12") matches the opening's lines by text; a query made only of moves ("e4 c6", "1.d4 Nf6 2.c4") must be the start of one of its lines, so you find openings by how they begin.
- **Group by** first move (As White · 1.e4 … As Black · against 1.d4), difficulty or progress (`GROUPS`).
- Each row shows the king of your colour, the name, the opening's **defining moves** (`famPrefix()`: the moves all its lines share), its line/trap/mistake counts and real-game score, the level, a **Due** flag and a bar for how well its lines are known. Picking one folds the card to a single "change opening" row (`setRepOpen()`, remembered in settings) so the lesson gets the room. Its strip is the hook: **"N lines due for review → Review now"** runs every due line in Drill mode back to back.

The **lesson** card shows the opening's idea, "From the masters" (historical notes, plus each grandmaster library's advice on this opening with video links), and **Branches**: every line in the family, labelled by the move where it leaves the main line (`divergence()`), or "Order" for a transposition. Each line keeps its own review box, so a family is like a book with chapters: you can know chapter one cold and still be due on chapter three.

The branches are split into three sections, picked with the **Lines / Traps / Mistakes** tabs (`TOPICS` in `app.js`, filtered by `topicOf()`): **Lines** are what you actually play (main line, variations, move orders), **Traps** are tactics that win on the spot (set them, or see them coming), **Mistakes** are common errors by either side and how to avoid or punish them. Each tab shows its count, a one-line description and, when it holds two or more lines, **Drill all N**, which queues every line of that section into Drill mode back to back (the same `reviewQueue` the Review now button uses). A fourth tab, **Middlegame** (`MG`, `renderMiddlegame()`), is not a list of lines: it shows what to do once the opening is over, from `middlegames.js`. Think of the opening lines as the directions to the stadium and this tab as the game plan once you're inside. It shows the structure, **Your plan / Their plan** (swapped when you face the opening, `planSides()`), piece routes and pawn breaks, and what to avoid. Under **Practise from your lines** every Lines-section line (not traps, mistakes or transpositions) gets its own one-sentence plan (`linePlan()`) and two buttons: **View** puts the line's final position on the board in Study, and **Play it out** starts a Play game from there against Stockfish as your side (`practiseMiddlegame()`). Opening the tab in Study jumps the board to where the current line ends. Lichess-study openings borrow the plan of their `topic` opening (e.g. the Caro-Kann), without the per-line sentences. Opening a line switches the tabs to one of its sections (a line can sit in two, e.g. the Karpov 5.Ng5 line is theory and a trap), and the opening list shows the split, e.g. "5 lines · 4 traps · 2 mistakes".

The current step is simply `game.history().length`, so there is no separate pointer to keep in sync. Three modes:
- **Study** (default): the board is read-only. Next (or →, Space, the board nav buttons, clicking a move, or on a phone tapping the board's right half) plays the next move of the line for either side; Back undoes. `studyGo()` animates a single step and replays from the start for jumps. `studyShow()` then renders the move, its short note, the `why` paragraph, a master callout if there is one, and the idea arrows (`show`, drawn blue). Two links are computed, never authored:
  - **Branches here** (`branchesAt(n)`): lines with the same first n moves and a different next move. Your own opening's branches first, then (from move 2 on) your other openings of the same colour, so the Ruy Lopez shows 3.Bc4 into your Italian.
  - **Transpositions** (`transpositionsHere()`): a position index over every line (`positionIndex()`, keyed like the ECO dictionary on the first four FEN fields) finds lines that reach the board position by a different move order. Clicking one switches line and keeps the position.
  - **Engine badge** (`engineBadge()`): Stockfish's verdict on the move just shown (best / good / ?! / ? / ??). If the line's move is a real mistake (a trap line), a red card says so: "the error to avoid" on your side, "their error: punish it" on theirs.
  - **What's played here** (`fillExplore()`): one list merging three sources for the position on the board: real-game moves from `explorer.json` (share of games, and the mover's score after it), your repertoire's branches (tagged "Your line"), and Stockfish's top five (`analyse(fen, 700, 5)`), so each move gets a verdict chip. A move outside the engine's top five shows "Check". Good engine moves nobody in the sample plays are added as "Engine pick". Tapping a row: the book move steps on, one of your lines opens at that move, anything else opens a what-if.
  - **What-if** (`enterWhatIf()` / `onStudyTry()` / `whatIfShow()`): drag any piece (the board accepts moves in Study for whoever is to move; tapping an empty square still steps), or tap a row. The card shows the line's move instead, Stockfish's verdict (`judge()`), a plain-words reason (`whatIfReason()`: a forced mate it allows, or the material it drops after the refutation is played out a few moves, or "no material, but clearly worse"), how to punish it when it's the opponent's move, how often real players choose it, a "practical trap" note when it is dubious yet scores 50%+ in real games, and a link if the position is in another of your lines. "Show the refutation" steps through Stockfish's best line on the board (→ does the same); Back / ← returns to the line.
  - **Most played in real games** (`popularLines()` on the opening card): from the opening's defining moves, the top 4 replies, each followed down its most played continuation, marked "Your line" (and for how many moves it is covered) or "Not in your repertoire". Tapping one opens your covering line at the point it leaves, then the rest as a what-if.
  Study pays no XP and doesn't touch the review schedule; the end card offers Learn it, Drill it, the next line of the same section (Next line / Next trap / Next mistake), or Play on.
  On a phone (960 px or narrower), once an opening is open the board sticks to the top of the screen at a smaller size, the Study card sits right under it, and Back/Next stay pinned to the bottom. `syncPage()` mirrors the tab, mode and repertoire state onto `<body data-…>` for the CSS, and `keepStudyInView()` scrolls the explanation back under the board after each step.

  **Phone shell** (960 px or narrower, `style.css`): the page itself never moves. `body` is `position: fixed` and a flex column, the header stays put, and only `.layout` (or `.el-view` in Lessons) scrolls, with `overscroll-behavior: none` and `touch-action: pan-y` so a sideways swipe can't drag the screen or trigger swipe-back; sideways strips (`.pills`, `.el-table`, `.wt-chapters`) opt back into `pan-x`. That is why `keepStudyInView()` scrolls `.layout`, not the window. Zoom is off too: the viewport meta, `touch-action: manipulation`, and `gesturestart`/two-finger `touchmove` guards in `index.html` for iOS, which ignores `user-scalable=no`.
- **Learn**: a green arrow shows your next book move; the opponent's book replies are played after a short pause; notes explain each move. Finishing a new line puts it in box 0, due tomorrow.
- **Drill**: no arrows. A wrong move is taken back, the book move is shown, and Stockfish says whether your move was actually bad or just a playable sideline. A clean run moves the line up a box.
- "Play on vs Stockfish" carries the position into the Play tab.
- **Play it / Face it** (`#side-seg`, `S.flip`, `mySide()`): the same line from the other side. Facing it, the computer plays the opening's own moves and you play the answers, in all three modes; Study's list is titled "How to answer". On a flipped trap or mistake line your side is the one that errs, so before each of your moves `openingStep()` checks the line's move with Stockfish; if it is a mistake or blunder you are asked for the engine's move instead (`S.expect`), and playing it ends the run: "Trap avoided". Facing an opening is practice: `finishFlipped()` never touches the review schedule (that tracks your own side) and pays 5 XP for a clean run once a day per line (`P.data.faced`). Review now always switches back to your side.

### Real games (win rates and endings)

The lessons say what *should* happen; `stats.json` says what *does* happen when people play it. Think of it as the opening's track record: the book tells you the recipe, the stats tell you how the dish usually turns out in ordinary kitchens.

- **Where the numbers come from.** `tools/stats/build_stats.mjs` reads a Lichess open-database PGN (rated games, bullet skipped because it is decided by the clock, not the opening; abandoned and unterminated games left out). It replays every game with chess.js, splits the file across worker threads, and for each game records which positions of the opening tree it passed through (keyed like `eco.json`, so transpositions count) and its result. Results are split into four rating bands by the players' average rating.
- **Win rate.** Stored per position as [White wins, draws, Black wins]. "You score" is wins plus half the draws, from your side of the opening (Black's for a Black opening). Anything under 30 games is hidden as noise.
- **How the games end.** For each opening, the games that reached its starting position (the moves all its lines share, or `ANCHOR_OVERRIDE` in the builder for the London and the Najdorf) are sorted two ways: *how* (checkmate, resignation, ran out of time, or the kind of draw, read from the final position and the PGN `Termination` header) and *where* (over by move 20, middlegame, or which endgame: Lichess's divider, 6 or fewer pieces besides kings and pawns, except that queens plus more than 2 other pieces still count as middlegame; then named by the pieces left: rook endgame, pawn endgame…). Each row shows its share of games and your score in them, so "Rook endgame 9% · you score 46%" says how often you will end up there and how it tends to go.
- **On screen.** The opening list shows each opening's score; the opening card's **In real games** panel has the result bar, the ending tables and a rating-band switch (remembered in settings); in Study, every position shows its result bar and each "other move" chip shows how often it is played and how you score after it.

### Lichess studies

A Lichess study is someone else's course: chapters of moves with comments, variations and arrows. `studies.js` brings studies into the repertoire as ordinary openings, so Study, Learn, Drill, the review schedule and the explore list all work on them without special cases. Think of it as a guest lecturer: the course stays theirs and is read out live, but it's taught in this classroom with this classroom's homework.

- **Live, not copied.** The commentary belongs to the study's author, and this repo is public. So the browser downloads the study from `lichess.org/api/study/<id>.pgn` (Lichess allows this from any site). It converts the study and keeps the result in the browser's Cache API (`lichess-studies`). Later starts read the cache instantly and download again in the background after `REFRESH_DAYS` (3). Nothing from the study is ever committed. Each opening card links back to the study, and each line links to its chapter.
- **Start-up.** `app.js` imports `studies.js` before it reads the opening lists. The module's top-level `await` holds the app until the studies are in. From the cache this is instant. On a first download it takes about 8 s for the Caro-Kann study (1.1 MB).
  - A study that isn't ready within 15 s is skipped. If the last try failed within the hour, the wait is only 3 s, so offline starts stay quick. The download keeps running and is used from the next start.
  - A failed or empty download is never cached.
  - Lichess rate-limits the export (HTTP 429), which is one more reason to keep the cache.
- **Conversion** (`lichess.js`, pure functions, importable from Node for tests):
  - `parseStudyPgn()` turns the export into one move tree per chapter, with comments and `%cal` arrows.
  - `studyToRepertoire()` groups the chapters into openings (`chapterGroup()`). "Chapter #4: Panov-Botvinnik Attack, Fianchetto Defence" files under "Panov-Botvinnik Attack". Numbered non-chapter sections ("Instructive Game #3 …") file under their own name, and unnumbered ones go under "Guides".
  - Every chapter's main line is a line. A variation that branches off the main line and runs at least `MIN_OWN` (8) plies becomes its own line.
  - Shorter or nested variations are told in words ("Instead of 7.Nfg5: 7.Nfg5 Nxe4 8.Qxe4 … author's comment") in the `why` of the move before.
  - Each comment's first sentence becomes the move's short note, and the rest becomes its `why`. Arrows that just repeat the move played are dropped.
- **Ids.** Line ids are `ls-<study>-<chapter>` for a chapter's main line. A variation's id adds a hash of the moves up to the point where it branches. Review progress survives the author extending a line, but not the author moving where it branches.
- **Adding a study**: add `{ id, side, label, topic, level }` to `STUDIES` in `studies.js`. `topic` names the existing opening whose grandmaster advice it shares (e.g. `carokann`). Bump `VERSION` whenever `lichess.js` changes its output, so cached conversions are rebuilt.

### Games tab

`games.js`. Every game from the Play tab is kept, with no cap. `logLiveGame()` saves it from your first move and after each move, as `result: 'unfinished'` under `S.gameId`; `finishGame()` updates the same record (`recordGame()` inserts or updates by id) with the result and accuracy. So a game you abandon, or a window you close mid-game, is still there, marked Unfinished (no accuracy, and no XP). A game where you never moved is not saved.

**Pasted games.** Paste or upload a game in Analyze (Game review or the Load box) and the app asks "Save this game to your history?" (`askSave()`, `offerSave()` and `renderAsk()` in `review-ui.js`). Save adds it here with `imported: true` (no XP, no Continue) and its review feeds the coach's memory. Don't save still reviews it, but nothing is remembered. A game already in Games is not asked about again, an archive is asked about once, and a question left unanswered (another tab, Restart) saves nothing.

Picking a row shows the game on the main board (`showSavedGame()`), and the arrow keys step through it. Continue carries on an unfinished game under the same record (earlier moves keep no accuracy score), Analyze opens it in the Analyze tab, Review runs the coach review, Copy PGN and Download all export it. Games borrows the main board: `S.beforeGames` puts back what was there when you leave, so Analyze work survives. Filters and search last for the visit; rows are grouped by day and shown 60 at a time.

Storage is the same profile as everything else: `data/profile.json` on the laptop, this browser's localStorage online, so the two do not share games. A game is under 1 KB. `server.py` accepts a profile up to 50 MB (`PROFILE_MAX`) and localStorage holds about 5 MB, so several thousand games online; `storageFailed()` warns in the tab if the browser stops saving. A second app window picks up the other window's saves through the `storage` event, so it can't overwrite a game with its older copy.

### Puzzles tab

`loadPuzzle()` fetches a Lichess puzzle (the next one is prefetched while you solve, so "Next" is instant), replays the game PGN, and rewinds one move so the opponent's last move can be animated in. The solution is a list of UCI moves: yours, theirs, yours… `onPuzzleMove()` accepts the expected move, or any move that gives checkmate. The **first** miss, hint or "Show solution" is what counts against your rating (`puzzleFailed()` runs once per puzzle); you can still finish it.

The board's head becomes a prompt card on this tab: a swatch for the side to move, "White to move", the rating (or "Your mistake from …"), and under it `#pz-status`, the line `pzStatus()` writes ("Find the best move. Theme: Forks", "Not it. Try again…"). The card turns green or red with the status (`:has(.pz-status.ok)`). Hint, Show solution and Next sit under the board in `.pz-actions`, which takes over the board toolbar on this tab. The themes are chips (`#pz-chips`) built from the options of the hidden `#pz-theme` select, which stays the value the code reads; `syncThemeChips()` keeps them in step when code sets the select.

**My mistakes** is the same board fed from your own games: every mistake or blunder in Play is saved with the position and Stockfish's best move. To fix it you play the best move, or any move Stockfish rates within 8% winning chances of it. Skip rotates to the next due mistake. Under-promotions in puzzle answers are played with the right piece (`promotionFor()`); everywhere else promotions auto-queen.

**Who is better?** (`data-psrc="judge"`) takes the same board but no moves: `loadJudge()` sets up the position, `#pz-judge` (top of the side panel, `judge.js`) holds a segmented round bar, the three answer cards and the coach bubble, and `body[data-psrc="judge"]` hides the rating tiles and the Hint / Solution buttons (Next becomes Skip). The board stays locked because neither `z.p` nor `z.mistake` is set. *Play it out* starts a Play game from the position (`startPlayFromFen()`), the better side to you, or the side to move when it is level. It is practice: `fromPosition()` spots a game that did not start from the opening position, and `finishGame()` then pays no XP, saves it with `fromFen: true` and no opening, and the repertoire tracker and the game scan skip it.

**How the positions are made.** `tools/judge/build_judge.py` walks the 3 GB Lichess sample (`tools/stats/data/sample.pgn`), takes one position per game between plies 24 and 56 from rated 1500-2300 games of 5+ minutes, and keeps it only if it is quiet: no check, the last move not a capture, nothing hanging, Stockfish's best move not a capture, the best and second-best moves within 0.8, and the depth-8 and depth-16 evals within 0.8 (so it is not a hidden tactic). Then it must be clear at depth 20: level is within ±0.45, better is 1.3 or more, mates and evals over 4.5 are dropped. The notes are board features, not Stockfish's reasoning: material, bishop pair, passed pawns, weak pawns, king shelter with a queen still on, mobility, knight outposts, bishops hemmed in by their own pawns, rooks on open files. A "better" position whose features don't add up to a visible edge is dropped instead of being given a vague reason; "tricky" ones (the better side is two or more pawns down in material) say so first. Rebuild: `.venvs/common/Scripts/python.exe tools/judge/build_judge.py --per-class 40` (about an hour); `--reexplain` rewrites the notes of the existing file without the engine. XP is paid only the first time you see a position.

### Play tab

**The coach bubble** (`#play-say`, first under the board, `.say` with the knight avatar) holds the coach's note and, above it, where you are in your repertoire: `repLinesNow()` finds the lines of your repertoire families (your colour, `settings.myRep`) whose moves match the game so far, and `syncBook()` (run at the top of `render()`) writes "Your repertoire starts here" (or the opening's name when only one fits), "Still in your …" (the family most matching lines belong to), "Out of your … lines after move N" or "Not in your repertoire from move 1". The bubble names the next book move ("Next: d4."), and **Book move** draws it as a green arrow (only on the live position, not while stepping back through the moves). It is your own preparation, so unlike Show Stockfish's move it costs no XP; the arrow clears on the next move. Games started from a position (Who is better?) have no book.

**Pick an opening** (`#play-opening` in the Next game card, saved as `settings.playOpening`): Free play, your repertoire, then all White and Black openings (Lichess-study families are left out). Picking one switches your colour to the opening's side and starts a new game; pick the other colour afterwards to face it. New game copies it into `S.pick` (cleared by Play it out / Play on from a line, which have their own start). While the game still matches one of that family's lines, `engineReply()` asks `pickBookReply()` instead of Stockfish: a weighted random book move (main line 3, other lines 2, traps 1, so you sometimes get to punish a trap; pure `mistake` lines and transpositions are never chosen), so every game is a different branch of the same opening. `repLinesNow()` returns the picked family's lines instead of your repertoire, so the bubble's "Next:" and Book move work for either colour, and `syncBook()` adds the line's `notes` for the last two moves (yours and the reply). When someone leaves the book it says what the book had ("You played 2. h4; the book has 2. Bf4"), Stockfish plays normally from there, and `pickPlan()` sets `S.mg` to the main line (or the longest line that still matched) so the Middlegame plan card appears. `S.pick` and `S.book` are parked and restored with the game; `buildContext()` tells the coach which opening is being learned and lists its book lines.


Choose White, Black or Random and the opponent strength (remembered between sessions, like the coach switch) (named tiers: Casual, Club, Strong club, Expert, Master, full strength). Every one of your moves is judged, even with the coach off, so the game gets an accuracy score. With the coach **on**, a mistake or blunder pauses the game with Take back / Show better move / Ask the coach why / Play on: `stopCard()` builds the card (an amber head naming the move, then what it costs from `verdictCost()`), shown as the banner with kind `bad stop`, which is a card at the top of the side column on a desktop and a bottom sheet over the board on a phone. The opponent's tag sits above the board and yours ("You · White", `#you-tag`) under it; the side column runs Moves, Show Stockfish's move (a checkbox row: the button keeps `aria-pressed`), the coach's note, the plan, then the Next game card (colour, strength, coach switch, Resign / New game). A game started from an opening (Play it out, or "Play on vs Stockfish") goes through `startPlayFrom()`, which records `S.mg` (the line and your colour). `renderPlayPlan()` then shows a **Middlegame plan** card under the Play controls: the line's own plan first, with the opening's general plan folded underneath, or the general plan when the line has none. `S.mg` is parked and restored with the game, cleared by New game, and `buildContext()` hands the plan to the coach so "Am I following the plan?" has something to check against. **Show Stockfish's move** (your turn only) draws the full-strength engine's move as a green arrow, whatever Elo you are playing against, and lists why it works. `togglePeek()` gathers the facts and `explainMove()` in `static/why.js` turns them into sentences: forced mates, what the line wins (it plays the line out and counts material), forks, recaptures, plus two "null move" searches via `passFen()`, the same position with the other side to move, which reveal what they were threatening and what your move now threatens. If none of that applies it says the move wins nothing by force instead of inventing a reason, and it compares against the next-best move. No LLM writes these sentences; "Ask the coach to explain more" passes them to the coach as context. The move comes from the same multipv 1 search as `judge()`, so playing it is marked as the top choice. Each use is noted in `S.peeks`: that move leaves the accuracy score and the game's XP is halved, like take-backs. When the game ends (or you resign), `finishGame()` snapshots the game, waits for the last verdict, logs it (even if you've already moved on), pays XP and shows the summary: accuracy, inaccuracies, mistakes, XP, plus a button to fix those mistakes in the Puzzles tab. Restart and New game ask before abandoning a game in progress.

### Repertoire tab

Your openings organised by what Black plays, built for one job first: **punish the common non-theory moves**. A full view with its own mini board, like Lessons (`body[data-tab="rep"] .layout` is hidden); `createRepertoire()` in `static/repertoire.js`, wired from app.js (`Rep`, hooks `onStudy` -> Openings `selectLine`, `onPlay` -> Play with `settings.playOpening` set, `onAdd`).

- **Map**: `static/repertoire-config.js`. Sub-tabs = `REPERTOIRE` (London, Jobava); each section has `seeds` (SAN from move 1), the Openings family `fam` it draws lines and the plan from, a title and a set-up line. London: 1...d5; after 1...Nf6 2.Bf4 the King's Indian (...g6), ...d5, ...e6/...c5, ...d6; then 1...e6, the Englund and the rest. Jobava: by Black's third move.
- **Data**: `node tools/repertoire/build_repertoire.mjs` (about 4 minutes) writes `static/repertoire-data.json`: each section's share of games (Lichess under 1800: explorer bands 0-1, so the left list's percentages are what a club player meets) and its punish list. It walks `explorer.json` from the seeds, following your book moves plus White's two most played, and keeps every Black move with 8+ games and 3%+ of the position that loses 100+ cp against Stockfish (150 ms), most played first, up to 8. Each kept move then gets a deeper look (`--deep`, 1200 ms): `refute` = Stockfish's punishment and continuation (10 plies), `notes` = one sentence set per ply (your moves: `explainMove()` from `static/why.js` with the engine line, plus what you threaten next via `passFen`/`threatIn`; Black's replies: a plain "Black takes the knight on e5"), `why` = the note on the punishing move, `best`/`bestEval` = what Black should have played. `tidy()` rewrites why.js's "takes the queen" to "after the trades" when Black took a queen back in the same stretch. Every word comes from the board and the engine, never from an LLM. `eval` is White's view after the mistake. Rerun after changing a seed or the explorer (now about 5 minutes).
- **Punish off-book**: video patterns with a `punish` field in `attacks.js` (`at` = Black's mistake, `upto` = end of your punishment, `eval` checked by verify_attacks) come first, then the real-game list; a real-game entry with the same moves only lends its frequency to the pattern. Item shape in repertoire.js: `punish` = the whole continuation, `core` = how many of its plies are the punishment proper (green on the card; the rest is shown muted as "how it continues"), `note(i)` = the note for ply i of the full line, `mistake` / `why` = the two "Why" paragraphs on the card. The Drill all and Play buttons sit at the TOP of the pane (Kevin, 11 Dec 2026: no scrolling to reach them). Cards: Show (board after the mistake, green arrow, coach bubble with why it's a mistake + why the punishment works, then › steps through the continuation with a note per move, labelled "The punishment" / "How it continues"), Drill (your move on the board; a wrong move is named and the arrow shown; the right one ticks the card: `P.data.rep.cleared[id]`), Drill all (a queue, "1 of N"), Play this opening vs Stockfish.
- **Ask the coach** (under the board card): quick chips that change with the situation (drill: hint; punish item: why a mistake, why the punishment works, other defences; line: why this move, plan, Black's options) and a free text box. `askContext()` sends the opening, section, Black's move, both Why texts, the continuation with its notes, and the FEN; the app.js hook `ask` adds Stockfish's top 3 lines and posts to `/api/ask` with the provider picked in the coach panel (Auto = Claude via Claude Code on the laptop, Qwen on the hosted site). During an unfinished drill the engine lines are left out and the prompt says not to name the move. The chat (`R.chat`) is per board view: Show, Drill or a new line clears it.
- **Replies** = the family's `line` lines that start with a seed; **Traps** = attack patterns placed in the section (`sections` in attacks.js) + the family's trap lines; **Attack plan** = `planOf(fam)` (structure, your plan, watch for, avoid) + `THEMES[opening]` + sources. Show on a line or pattern steps through it with its notes (`notes` by ply, or attacks.js `notes` by label).
- **Layout**: desktop = list | board card | content (mockup https://claude.ai/artifact/6RJodio9LxRvEKhuyev39X); phones = sub-tabs, a select for Black's move, short pane names, cards with Show/Drill, and the board card only after Show or Drill. Header: with eight tabs the brand word hides at 961-1400px so Progress stays visible; on phones Repertoire took Analyse's place in the bottom bar and Analyse moved to More.

### Analyze tab

Keeps whatever position you were in and lets you move both sides. Shows Stockfish's top 3 lines in SAN (`pvToSan`) with arrows for the top two; clicking a line plays its first move. `fillLines()` gives each line a symbol (`lineQuality()`, the same table Game review uses, measured against the first line) and a pill such as "White mates in 3"; a mating line is printed through to the mate. A legend under the board names the arrow colours for the current mode, and its Symbols list explains every badge (`legendHtml()`). The move that led to the position gets its symbol too, on the board and in the move list: `labelPlayed()` runs `labelMove()` once Stockfish has seen the positions before and after it. Only moves you actually visit are judged, and only with the move before them in view, so a label can occasionally differ from Game review, which sees the whole game. Game review adds the same line rows for the position on the board (`topLines()`), as a display only. Paste a FEN or PGN to load a game; copy the current FEN or the PGN. Clicking a row in Progress → Recent games opens that game here.

### Game scan and placement

**Game scan** (`diagnosis.js`, `#diag-dlg`; from Analyse → Scan my games, the Progress card, or the placement dialog) is four steps with a stepper: Games, Overview, Skills, Plan. Games come from your saved finished games, or the last rated games of a Lichess username (`/api/games/user`, blitz/rapid/classical) or a Chess.com username (the public monthly archives, newest first, up to 6 months). Only public games, no password; the username goes to that site and nowhere else. Each game (its first 100 plies) runs through `analyseGame()` at the `scan` speed (150 ms a position) and `classifyGame()`; your mistakes, misses and blunders are grouped by their review theme into **Loose pieces** (hung material, allowed forks, ignored threats, allowed mates), **Spotting tactics** (missed forks, pins, material, mates), and quiet slips by phase (**The opening**, **Middlegame plans**, **Endgames**), plus **Winning won games** (your winning chances reached 85% and the game was not won). Skills are ranked by winning chances lost per game, and labelled High / Medium / Low against the worst one, or Strength when there was no slip. The Plan step offers the drills for the top three (`PLAN`), which `go()` in `app.js` opens: a Puzzles theme, Who is better?, a lesson, or Openings. Per-game results are cached in localStorage `chess-coach-diag-v1` (150 games), so a rescan only analyses new games; `last` feeds the Progress card. Starting a scan stops one already running, and closing the dialog stops it too, so Stockfish is free for the rest of the app. Games played from a set-up position (`fromFen`) are left out.

**Placement** (`placement.js`, `#place-dlg`) opens once for a brand-new profile (no `startTier`, no XP, no games) and from the Progress card any time. The answer is `settings.startTier` (0-3); `setStartTier()` in `elo.js` makes a lesson you have never opened start at that level, and lessons you have opened keep their place.

**Shared pieces** (end of `style.css`): `.coach-av` + `.say` (the coach bubble, `.ok` / `.bad` tones), `.tapcard` (full-width radio cards), `.choice3` (three big answer cards with a ✓ / ✕ badge), `.segbar` (a round of questions), `.stepper` (numbered steps, the current one named). Design reference: the Design canvas "Chess Coach × ChessMind blend" (Dec 2026), which borrowed these patterns from chessmind.ai and kept this app's colours and fonts.

### Ask the coach

`buildContext()` assembles: FEN, side to move, the mode (and the line being taught, its branch, the other branches of the opening, and in Study the commentary on the last move), the moves so far, the last coach verdict (flagged if you took it back), and fresh Stockfish top-3 lines. During an unsolved puzzle it leaves the engine lines out and tells the model not to reveal the answer. The suggestion chips change with the tab and situation. `mdToHtml()` escapes the answer before adding bold/bullets, so model output can't inject HTML.

**Coach styles.** The buttons above the chat are built from `coaches.json`, so adding a style is a data change. The style goes with each question (`style` in the `/api/ask` body). A grandmaster style (Danya's lessons) gets that GM's lesson library in its system prompt, adds the GM's advice on the current opening to the context, and shows a **Lessons** button that opens the library with links to the video moments. The style prompt says the coach teaches the GM's lessons and credits them, and never speaks as the GM or invents quotes.

### Look and layout

Built from a Design canvas (Nov 2026, "Chess Coach redesign"). The rules that hold it together:
- **Tokens first.** Every colour is a variable at the top of `style.css`, so the dark theme is the same rules with different values. `--seg-on` is the selected button in a segmented control, `--last-light` / `--last-dark` the last-move squares. The coach card is dark in the light theme by re-pointing the tokens on `.card.coach` (`--coach-*`), so everything inside it follows without rules of its own.
- **One layout per width.** 1280 px and wider: three columns on Openings. 961 to 1279: board plus one side column. 960 and narrower (phones, small tablets): one column, with the page itself fixed and only `.layout` scrolling, so swipes can't drag the screen. The header keeps only the logo and a level chip; the tabs move to the bottom bar (Openings, Puzzles, Play, Analyse, More). More (`setMore()`) holds Lessons, Games and Progress, and `placeHud()` moves the streak, goal, sound and theme (`#hud-extra`) into it whenever the phone width applies, and back when it doesn't. Switching tabs on a phone scrolls back to the top. The bottom bar's buttons are `.tab` buttons too, so `switchTab()` and its click handler serve both bars.
- **Later rules win ties.** Several tab-specific rules come after general ones on purpose; when a phone rule must beat a general rule further down, it is prefixed with `body` or an id (see the phone `.otabs` pills and `#panel-games .gm-filters`). Never style a bare `[data-…]` attribute that `syncPage()` also puts on `<body>`.
- **Lessons tab sizing.** `.el-view` is one screen tall. `--el-board` is the height left after the group switch, picker, levels, controls and credit (`100vh - header - 290px`, capped at 540 px), so a 1366x800 laptop fits the whole lesson. `.el-stage` is `flex: 1 0 auto`: it takes spare height but never shrinks below the board and its buttons, so on a shorter screen the view scrolls rather than letting the credit footer slide over Next (it used to, and took its clicks). `.el-talk` has `contain: size`, so a long conversation scrolls inside its own box instead of stretching the row. Add a row above the stage and you need to raise the 290.

### Keyboard

← → step through moves, Home/End jump to the start/live position, F flips the board, Esc clears a selection, Enter loads the next puzzle once one is done. In Study the same keys (and Space) step through the line itself, and End jumps to the end of the line (`navTo()` decides).

## The hosted version (GitHub Pages)

Live at https://thekidinside.github.io/chess-coach/ — repo `TheKidInside/chess-coach`. Every push to `main` runs `.github/workflows/pages.yml`, which publishes the `static/` folder as-is. There is no Python there, so the club loses its back office and the browser does the work itself.

The switch is one file, `static/backend.js`. Everything in `app.js` calls `api('/api/...')`; `backend.js` decides who answers:

| Request | Laptop (`server.py` on 127.0.0.1) | Hosted (GitHub Pages) |
|---|---|---|
| `/api/analyse`, `/api/move` | native Stockfish 19 | `engine.js`: Stockfish 19 **lite** as a WASM web worker |
| `/api/puzzle` | server proxies Lichess | browser calls `lichess.org/api/puzzle/next` directly (Lichess allows it) |
| `/api/ask` | Claude or local Qwen | local Qwen at `127.0.0.1:8080`, straight from the browser; `coachSystem()` builds the same prompt from `coaches.json` + `lessons/<slug>.json` |
| `/api/profile` | `data/profile.json` | skipped — the localStorage copy is the only copy |
| `/api/status`, `/api/ping` | server | answered in the browser / no-op |

It only probes for `server.py` when the page itself is on `127.0.0.1`/`localhost`, so the live site never makes a pointless request.

**engine.js** wraps the worker in the same UCI conversation `server.py` has with the native binary (`uci` → `setoption` → `isready` → `position` → `go movetime` → `bestmove`) and parses the output into the identical `{bestmove, lines}` shape, scores flipped to White's view. Two workers, each started on first use: a full-strength analyser and an Elo-limited opponent. Searches are queued one at a time per worker; a crash or a search that never answers (movetime + 8 s) terminates the worker and starts a fresh one — the browser twin of the server restarting a dead process.

Why the *lite, single-threaded* build: the full engine is ~94 MB (slow to load, especially on a phone), and the multi-threaded builds need two security headers (COOP/COEP) that GitHub Pages can't send. Lite is ~1.8 MB and still far stronger than any human.

**Coach chat online** works only on a computer running `start-qwen.cmd`. Chrome treats a public site calling `127.0.0.1` as "local network access" and asks permission once — choose Allow. On a phone there is no Qwen, so the chat explains that instead.

## Changing things

- **Add an opening or a branch**: don't edit `openings.js` / `study.js` by hand; they are generated. Add or edit a draft in `tools/tree/drafts/` (shape documented at the top of `validate_study.mjs`: families, then per line `branch`, `kind`, `moves`, `notes`, `why`, optional `gm`, `show`, `joins` for a transposition). Then, from the project folder:
  1. `node tools/tree/print_line.mjs --file tools/tree/drafts/<file>.json <id>` to see the board after every move while writing.
  2. `node tools/tree/validate_study.mjs tools/tree/drafts/*.json` until "all good" (legal moves, matching lengths, arrows start on a piece, transpositions really join).
  3. `node tools/tree/check_engine.mjs tools/tree/drafts/<file>.json` (Stockfish flags any move that throws away 1+ pawn; a real gambit goes in `gambitPlies`).
  4. `node tools/tree/build_tree.mjs --write tools/tree/drafts/*.json`.
  Keep existing line ids: review progress is stored by id.
  Shortcut for new branches: `node tools/tree/add_lines.mjs <new-lines.json> --write` puts lines into the draft that owns their family. Its `prefix: { from, plies }` copies the notes and reasoning for the shared opening moves from an existing line, so you only write the moves where the new line leaves the tree. Then run steps 2-4.
- **Fill an opening from real games**: `node tools/tree/coverage.mjs <family,family> [--share 0.03] [--games 80] [--side w] [--lines <file>] [--study <pgn>]` walks the families' positions through `explorer.json` and lists each opponent reply that the lines don't answer, so "exhaustive" is a number you can rerun rather than a feeling. The London, Jobava and Caro-Kann trees were built this way. Moves go in `tools/tree/drafts-src/moves.json` (their family via `families.json`), words in `drafts-src/*.txt` (`@id | level | branch | idea`, then `SAN: note || why` only for moves worth explaining) and `glossary-<group>.gloss` (default words per colour and move). Each (position, move) is explained once, so transpositions reuse their notes. `write_lines.mjs --todo` lists moves still without words, `--write` makes `lines.gen.json` for `add_lines.mjs`, then run steps 2-4. A family split off from a bigger one carries `topic` (it borrows that opening's middlegame plan and Danya notes) and `after` (its place in the list).
- **Fill a thin opening in bulk**: `node tools/tree/gen_lines.mjs <family> --n 8 --share 0.03 --games 40 --out tools/tree/drafts-src-thin/moves.json` takes the opening's biggest coverage gaps (only past the moves all its lines share) and extends each into a line: the opponent plays the most popular real-game move within 80 cp of Stockfish's best, you play the most popular move within 35 cp, Stockfish plays both sides for up to 6 plies once the explorer runs out, and the line ends on your move. Read every line before writing words for it: the generator picks sound moves, not always the instructive ones. Then write the words in `drafts-src-thin/*.txt` and run `node tools/tree/write_lines.mjs --src drafts-src-thin --todo` until nothing is missing (a move that some existing line already explains takes those words; a line borrows words from a line of its own colour first). `--write`, then `node tools/tree/drafts-src-thin/apply_overrides.mjs` (re-words moves that only a line of the other colour explained, listed in `overrides.json`), then `add_lines.mjs`, `validate_study.mjs`, `check_engine.mjs` and `build_tree.mjs --write tools/tree/drafts/*.json`. The Nov 2026 batch added 169 lines to 23 openings this way.
- **Middlegame plans**: edit `static/middlegames.js` (plain data, `you` = the opening's own side), then `node tools/tree/validate_middlegames.mjs`: every opening needs a plan with all five parts, and every `lines` key must be a Lines-section line of that opening. It also lists variations that have no sentence yet.
- **Add a walkthrough**: write `static/walkthroughs/<id>.json`. A chapter that shows the other side refuting or countering the opening gets `"flip": true`. A beat has `say`, and optionally `play`, `reset` (start again from these moves), `drill: false` (your side plays a mistake on purpose: Drill it stops the line before it, and a later `reset` to the same position carries the line on), `card`, `circle`, `shade`, `cross`, `arrows` and `word`. Add a `walk` entry to `CATALOG` in `elo.js`, then `py tools/lessons/verify_walkthrough.py <id>` (needs python-chess), which replays every line, caps each beat at 220 characters so voices don't cut off, and fails on a claim in `checks` more than 0.45 off Stockfish, or on a move Drill it would ask for that loses 1.5+ and leaves you worse than -1.5 (mark that beat `drill: false`). It can't check the explanations, so read them against the board.
- **Add an every-Elo lesson**: write `static/elo-lessons/<id>.json` (four `tiers`, each with `scenes` of `steps` and `drills`; a step has `say`, optional `who`, `play`, `arrows`, `marks`, `table` and `quiz`; quiz `kind` is `move`, `square` or `choice`; copy an existing file), add it to `CATALOG` in `elo.js`, and list every number the prose claims under `checks`. Then `py tools/lessons/verify_elo.py <id>` (needs python-chess) replays every line and fails on an illegal move, a quiz on the wrong turn, or a claim more than 0.45 off Stockfish. It can't check the explanations, so read them against the board.
- **Traps and mistakes**: give the line `"topic": "trap"` or `"topic": "mistake"` in its draft (no topic = Lines). A main-theory line that also carries a trap takes a list, `["line", "trap"]`, and is listed in both sections. Name the branch after the key moves, e.g. `Karpov 5.Qe2: 5...Ngf6?? 6.Nd6#`. Either the student plays the correct move and the notes warn about the natural blunder (for example 5...Ndf6 instead of 5...Ngf6?? 6.Nd6 mate), or the opponent errs and the line shows how to punish it. Check every claimed trap with Stockfish before writing it up. To find them from real games, `node tools/tree/find_traps.mjs "e4 e5 Nf3 Nc6 d4"` walks `explorer.json` from those moves and lists every move people really play that loses 150+ centipawns, with the refutation. It's a candidate list, and it only sees trap moves common enough to be in the explorer (Scotch's 42 lines were built from it plus published traps).
- **Add a grandmaster coach**: build their library in `C:\Artificial\chess\<slug>\` (see that folder's README), run `node ../tools/render_lessons.mjs --app` there to copy it to `static/lessons/<slug>.json`, then add a style to `coaches.json` with `"lessons": "<slug>"`.
- **Rewards**: the XP numbers live at the call sites of `addXp()` in `app.js`; the level curve is `levelStart()` and the review spacing is `INTERVALS` in `profile.js`. The default daily goal is set in `fresh()` and can be changed from the Progress tab.
- **Mistake thresholds**: the `30 / 20 / 10` numbers in `judge()`.
- **Opening explorer** (`static/explorer.json`, what is played in each position): `node --max-old-space-size=12288 tools/stats/build_explorer.mjs tools/stats/data/sample.pgn --plies 18 --min 80 --label "Lichess open database, <month>"` (same PGN as below; about 2.5 minutes on 10 workers). It counts the next move and result for every position in each game's first 18 plies, per rating band, keeps positions seen in 80+ games and moves played in 1%+ of them (top 8). Raise `--min` to shrink the file (currently about 2.6 MB, 0.6 MB gzipped as GitHub Pages serves it). The live Lichess explorer needs a token, which is why this is offline.
- **Real-game stats**: download part of a month from https://database.lichess.org (e.g. `curl -r 0-419430399 <url> -o tools/stats/data/sample.pgn.zst`, about 1.3M games), unpack it (`zstd -dc sample.pgn.zst > sample.pgn`; a cut-off file is fine, the last partial game is dropped), then `node tools/stats/build_stats.mjs tools/stats/data/sample.pgn --label "Lichess open database, <month>"`. Re-run after adding lines so new positions get numbers. `tools/stats/data/` is git-ignored (several GB).
- **Engine thinking time**: `analyse(fen, movetime, multipv)` calls in `app.js`; opponent time in `engineReply()`.
- **Coach personality**: `base` and the style prompts in `static/coaches.json`.
- **Colours**: the tokens at the top of `style.css` (light block, then the dark block twice: once for "system dark", once for the dark theme button; keep the two dark blocks identical).

## Game review (Analyze tab)

Modelled on Chess.com's Game Review. Think of a sports match review: Stockfish is the video analyst who grades every play, the rules below turn grades into labels, and the coach bubble is the commentator reading the sheet aloud.

**Flow.** You upload a PGN (one game or a whole archive) or press "Review this game" after a Play game. `analyseGame()` asks Stockfish about each position, about 60 seconds for an 87-ply game on Standard. `classifyGame()` labels the moves. `findTraps()` checks the opening library. `saveReview()` remembers the result. Commentary is rebuilt from the stored numbers each time a review opens, so reopening is instant and improved wording applies to old games.

**Show best line** (`toggleBest()`, `lineTo()`, `extendLine()` in `review-ui.js`): when Stockfish preferred another move, this walks its line on a copy of the board, so the game itself is untouched. It's a side road: Back to the game returns you to the junction. Next in line, the arrow keys, the board's nav buttons (`navTo()` hands over to `lineNav()`) and clicking a move all step through it, and a green arrow shows the next move. The review stores only 8 plies per position, so as you near the end Stockfish continues from the last position for 1 s at a time, up to 16 plies. The panel names what the whole line wins, measured with `pvGain()`, and compares its eval with the game move. The eval bar holds the line's value throughout, because only the position before the move has a stored eval.

**Labels.** The percentages come from Chess.com's published table of expected points lost against the best move:

| Label | Loss |
|---|---|
| Best | Stockfish's top move |
| Excellent | up to 2% |
| Good | up to 5% |
| Inaccuracy | up to 10% |
| Mistake | up to 20% |
| Blunder | over 20%, or any inaccuracy or mistake that loses a piece or allows mate from a position that wasn't already lost |

Chess.com doesn't publish the rest, so these are our own rules built from its descriptions:

- **Miss**: lost over 5% after the opponent's mistake, or when mate or 2+ points of material were there, without the move itself giving anything back. Missing a mate in 3 or less is a miss too. A move that allows mate is never a miss.
- **Brilliant**: best or nearly best, leaves a piece capturable at a profit, and the position stays fine.
- **Great**: the next best move is 15%+ worse, and it isn't a recapture or the punishment of a blunder.
- Only the first move of a combination gets Brilliant or Great; the next three moves stay plain Best.

**The curve is an estimate.** Chess.com's winning-chances curve depends on the players' ratings and is private. `CURVE` in `review.js` was set by comparing one Chess.com review (`tools/review/test_review.mjs`). It matches every flagged move in that game, and still adds a few inaccuracies Chess.com left unflagged. Accuracy is Lichess's per-move formula, not Chess.com's private CAPS score, so the numbers won't match.

**Traps.** `trapIndex()` maps every position in the library's trap lines. The lines don't say which move is the error, so the engine decides: a move on the line by the victim's side that costs 5%+ is the bait being taken. Results: fell in, sprang it, missed the punishment, sidestepped it, could have set it. Only traps in the app's library are found.

**Commentary.** Sentences come from the board and engine lines, never the LLM, the same rule as `why.js`. They are written from the mover's side as "you", then `swapSides()` flips them when the opponent moved. `why.js` reasons were written for the engine's top move, so `reasons()` filters them: a claimed win needs the eval to agree.

**Voice.** The browser's own `speechSynthesis`: free, works offline with installed voices, and needs no server. Edge's "Natural" voices are preferred. A timer stops a voice that never reports its end from stalling Play.

**Memory.** `P.data.reviews` holds up to 200 games; the newest 30 keep engine numbers, older ones must be re-analysed to reopen. The same game uploaded twice replaces its entry. Mistakes, blunders and misses go to the mistake deck in Puzzles. Inaccuracies are listed as misplays but stay out of the deck and the theme counts. Only games you played are remembered: in an archive, games you aren't in are marked "not your game". `reviewPatterns()` adds up recurring themes and phase accuracy for the "What I remember" list, the coach's spoken reminders and the chat context.

**Testing.** `CHESS_PORT=8766 CHESS_DATA_DIR=<scratch> py server.py --no-browser`, then `node tools/review/test_review.mjs` (add `--words` to read every comment).
