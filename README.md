# Yggdrasil Shogi

Yggdrasil Shogi is a desktop application for playing, learning, and studying Japanese chess. Play a local opponent, challenge a USI engine, watch two engines compete, or explore positions with candidate lines, variation trees, mate search, engine comparison, and game review.

See the [analysis and training usage guide](docs/user/ANALYSIS_WORKFLOW.md) for complete instructions, storage limits, and backup/recovery, and the [feature delivery roadmap](docs/analysis-panels-roadmap.md) for implemented and remaining features. The same workflows are documented in Home → Help and panel-specific instructions.

The application uses a React/TypeScript interface and a Tauri 2/Rust desktop backend. This repository contains the game interface and engine integration; the engine executables and their evaluation data are supplied separately. Some native configuration names and executable filenames still use the earlier **Shogi Vibe** name.

![Yggdrasil Night, one of the included wallpapers](output/imagegen/yggdrasil-night-natural.png)

## Start playing

1. Launch the desktop application. To run from source, follow [Development](#development).
2. For engine play, open **Engines** from Home, add a compatible USI engine executable, and wait for validation. Make sure any evaluation files required by that engine are installed according to its documentation.
3. Choose **Start New Game**. Set each side independently to **Human** or **AI**, choose an engine for each AI, and optionally adjust its options for this game.
4. Set the minutes per side and byoyomi allowance. Leave the initial position at **Standard**, choose a handicap preset, or enter a custom SFEN.
5. Start the game. Click a piece and then a highlighted destination, or drag a board piece to its destination. Select a captured piece from your hand to drop it onto a legal empty square.

Human versus human is local play on one computer. Human versus AI works from either side, and AI versus AI supports separate engine configurations, including two instances of the same executable. Only the side to move receives a playing search; optional hints use the human side's recommendation engine.

### Turns, promotion, and clocks

- In a standard game, **Sente / Black** moves first and **Gote / White** moves second. In the supplied handicap positions, White, the stronger side with pieces removed, moves first. Custom positions follow the turn encoded in their SFEN.
- Captured pieces become pieces in hand and may be dropped back onto the board, unpromoted, on a legal turn. Legal destinations are highlighted when you select a piece.
- The promotion zone is the farthest three ranks. Eligible moves into, within, or out of that zone offer promotion. Promotion is mandatory when a pawn, lance, or knight would otherwise have no future move. Rooks become dragons, bishops become horses, and pawns, lances, knights, and silvers gain gold-general movement.
- **Byoyomi** is a fresh per-move allowance after the main clock expires. The indicator beside a clock shows whose turn it is.
- The application checks legal moves and handles check, checkmate/no legal moves, timeout, repetition, and impasse outcomes. Engine-specific behavior and competition-specific rule variations should be checked before using it for formal adjudication.

### A short piece guide

Movement is relative to the direction a piece points; captured pieces change sides when dropped.

- **King:** one square in any direction.
- **Gold:** one square forward, diagonally forward, sideways, or directly backward.
- **Silver:** one square forward or diagonally in either direction.
- **Knight:** jumps two squares forward and one sideways; it can jump over pieces.
- **Lance:** slides any distance forward.
- **Pawn:** one square forward and captures the same way it moves.
- **Rook:** slides along ranks and files; promotion adds one-square diagonal moves.
- **Bishop:** slides diagonally; promotion adds one-square horizontal and vertical moves.

Sliding pieces cannot pass through occupied squares. The **Help** page includes piece diagrams, rules, Japanese notation explanations, and instructions for the application's tools.

## Play and learning aids

- **Hints:** toggle **Show Hints** for engine recommendations on a human turn. Arrows show moves, a highlighted hand piece and destination show drops, and a plus marks promotion. Hints do not play the move for you. Choose a recommendation engine and options in Settings.
- **Engine thinking:** optionally display the current candidate on the game board while an engine searches. Candidates may change before the engine selects its move.
- **Piece tooltips and attacked-piece indicators:** enable or disable these in Settings to suit your familiarity with the pieces.
- **Move history:** view played moves in English, KIF, USI, or CSA notation.
- **Practice:** Name Identification, Movement Pattern Recognition, and Promotion Matching provide randomized recognition exercises. **Mistake retries** reopens personal training positions saved from Game Review, with hidden solutions and feedback.

## Analysis and study workspace

Open tools through the game's **View** menu. Panels can be moved and resized; supported panels can be popped out into native windows and returned to the main workspace. The game workspace itself can be dragged by its headings and resized proportionally from its corners. Double-click a heading to reset position or a corner to reset size. Secondary-window transparency is adjustable in Settings, with a control to restore opaque windows.

Analysis previews use captured positions and leave the main game unchanged. Click a move in history, an evaluation point, a study node, or a continuation step to select a shared analysis position. Candidate Moves identifies that target; **Use live game position** returns analysis to the board on which play continues. Selection also follows across supported native windows. Starting a separate analysis, comparison, review, or mate search can deliberately run additional engine processes alongside a game.

### Candidate Moves

See the playing engines' reported continuations, or select a dedicated analysis engine, candidate count, and time/depth/node/continuous search limit to analyze the current position independently. Multiple candidates require the engine's **MultiPV** support. Up to five reported lines show scores, continuations, and available search statistics.

Select a candidate to pin its preview and analysis target while the engine's reports change. Dedicated analysis searches the selected preview position directly, including saved study positions, without replacing the game. Optional engine reuse keeps a matching analysis engine ready between searches; it can be closed explicitly and closes after two minutes idle. Earlier-position notices identify results that belong to a previous captured board.

Choose **Search limit → Time, Depth, Nodes, or Continuous**. Time uses 1–60 seconds, depth 1–100, and nodes 1–1,000,000,000. Depth/node runs have a 60-second safety limit with partial results retained on timeout. Continuous sends `go infinite` and ends on **Stop analysis**, an engine completion reply, or the selected 1/5/15/30-minute safety stop (default 5). A safety stop retains partial results and closes the dedicated process. Navigating keeps the current run on its captured root; hiding/popping out a view does not stop it, while leaving the game releases it.

**Restrict analysis to selected moves** offers legal root moves, including drops and promotion choices. Filter by USI or Japanese notation, choose one or more moves, then analyze. The candidate count is capped by engine support and the number of selected moves. Root selection resets when the target board changes. Only the first move is restricted; incompatible PV/bestmove replies are reported as errors. Captured limits and root restrictions persist with the game's analysis archive and JSON backup.

### Continuation Board and Variation Tree

Step through a preview with Start, Previous, Next, End, or the move list. Open the separate Continuation Board to enter legal variations directly on its board, including drops and promotions, or add branch moves using USI notation.

Save preview lines into a persistent local study, revisit branches, add comments, remove a subtree, and undo the latest tree edit. A study can contain multiple starting positions. Export the entire tree as **study JSON**, or prepare a **KIF** for one starting position with its branches and comments. Study JSON import validates the data before replacing the current study.

**Load selected branch as game…** lets you continue a study line on the main board. The replacement dialog offers a current-game backup. Replacement starts both sides as human, disables hints, and resets clocks to 30 minutes; the other study branches stay saved.

### Named studies and annotations

**Studies and chapters** in Continuation Board organizes independent named studies and chapters. Create or rename them, tag studies, filter by name/tag, and reorder chapters. The old single variation tree becomes **My study / Main chapter**. Saving a line or diagram adds it to the active chapter; switching chapters leaves the game unchanged and resets chapter undo.

Select a saved position to add a bookmark, tags, and a move glyph, jump through **Bookmarked positions**, or reorder sibling branches. Enable **Annotate saved position** to draw colored arrows/circles with board clicks or square selectors. Drawings belong to that saved node and appear only on its position; tree undo includes annotation changes. **Library backup and restore** transfers all studies, chapters, and annotations as validated JSON. Chapter study JSON transfers one chapter. KIF preserves branches/comments; extra annotations require JSON. The library supports 20 studies, 20 chapters each, 10000 positions, and 2 MB total. Damaged libraries are retained until an explicit valid library import repairs them; storage errors keep session data available for backup.

### Opening and position explorer

Expand **Opening and position explorer** in Continuation Board. It follows the shared analysis target or searches a pasted SFEN across all saved study chapters. Exact matches include board, turn, and hands but ignore move numbers, so transpositions are found. Search names, tags, comments, source labels, or USI moves; filter by study, repertoire chapters, or bookmarks. **Saved continuations** groups legal next moves and links their original study/chapter paths. Explore a move to advance the independent analysis target; the live game stays unchanged and no engine starts automatically.

Set **Chapter repertoire** to Sente, Gote, or both sides, save opening lines normally, then label selected moves Preferred or Alternative using **Save position annotations**. These are your authored choices, with named sources and no game-result statistics. Library JSON preserves chapter repertoire settings and move roles; chapter JSON preserves move roles. The explorer searches your local study library; external opening-book formats and game-database statistics are outside this delivery.

### Visual position editor

Choose **Edit position…** in Candidate Moves or Continuation Board to start a draft from the shared analysis target. Place pieces for either side, use promoted pieces, move or remove pieces, change their side, and edit both hands and the side to move. Standard, empty, and one-king tsume templates are available, along with undo and redo. Keyboard users can reach every square and control through its label. The draft stays fixed while live play and analysis selection change.

**Use position for analysis** selects the diagram for Candidate Moves, Mate Search, and Engine Comparison; choose a search in those tools when ready. **Save position to study** adds a persistent starting position to the Variation Tree. Both actions leave the running game unchanged. Setup checks cover physical piece counts, duplicate kings, doubled pawns, immobile unpromoted pieces, and an invalid turn. One-king tsume is supported. **SFEN import / export** transfers a draft; import changes only the editor, and export uses move number 1. Save a study to retain and annotate the diagram.

### Mate Search

Use an engine's dedicated mate-search support to search for a forced checking mate from the current position or a custom SFEN. Stop a search, preview a returned line, inspect the raw engine reply, and download the result and settings.

A reported principal line is checked for legal replay, attacking checks, and final checkmate. Alternative defenses still depend on the engine's solver. A normal engine mate score does not establish dedicated mate-solver support; unsupported, timed-out, failed, and no-mate outcomes are reported separately.

### Engine Comparison

Compare two distinct engine configurations on the same captured position with a requested **time**, **depth**, or **node** budget and a candidate count per engine. Inspect their preferred moves, normalized scores, and actual reported search statistics. Stop both searches while retaining partial results, preview continuations, or download the comparison and settings as JSON. The latest finished or stopped comparison can be restored locally without restarting engines.

Requested budgets do not guarantee equal work or strength. Depth/node searches have a safety time limit, and individual engines may support options differently.

### Game Review

Review the current game or a selected saved study branch. Review compares a best-move search with a restricted search of the played move and estimates the evaluation loss when comparable scores are available. Stop retains completed rows. Filter larger estimated losses and inspect the played or best continuation on the Continuation Board.

Review may use two searches per move. Engines must honor restricted-move searches; a failed restriction is reported rather than assigned a misleading estimate. Missing, bounded, and mate scores may have no numeric loss.

### Mistake retry exercises

Choose **Retry move N as exercise** in Game Review to hide the review table and solution. Answer on the board, including drops/promotions, or type a USI move and choose **Check my move**. The saved recommendation works offline. Other legal moves use an enabled engine for two equal-time best/attempted-move searches with frozen settings; estimated loss of 50 cp or less is accepted. Missing, bounded, mate, stopped, incompatible, and failed comparisons stay inconclusive. After grading, inspect **Engine response to your move**, or explicitly **Reveal solution**. Revealing before answering marks the attempt assisted. The game stays unchanged.

**Save training position** keeps its captured board, solution, review source, and progress. Reopen it here or under Home → Practice → **Mistake retries**. The separate library supports 100 exercises within 2 MB; **Download training backup** and validated import preserve solutions/progress across installations. Game JSON and study JSON do not include this library. Storage failures retain session data for download, and damaged saved data is kept until a valid import explicitly repairs it.

### Saved analysis

Expand **Saved analysis for this game** in Candidate Moves or Continuation Board, or choose **Game archive** in Engine Thinking. Finished and partial searches, candidate lines, completed review rows, and notes are stored under the game's identity. Dedicated analysis, review, comparison, and mate searches capture engine configuration, reported name/version, effective options, and requested limits when available. Reopen saved results and preview their captured positions even with no engines enabled; this does not start a search. Clearing session search history leaves the game archive intact.

The archive retains the latest 100 searches and 10 reviews within 2 MB. **Download analysis backup** exports the archive; import merges matching-game results while retaining newer entries. **Save Game → JSON** includes the game and archive together for transfer. Named local saves retain their archive association with any supported record format; exported KIF, CSA, and SFEN files carry only the record or position. Storage failures are displayed, and readable results remain downloadable. If saved data is damaged, a previous valid backup can be restored explicitly while retaining the damaged copy.

### Engine Thinking, Evaluation, and USI Monitor

- **Engine Thinking:** inspect live depth, selective depth, nodes, nodes/second, elapsed time, hash usage, and current move when reported. Revisit up to 100 finished, stopped, failed, or replaced searches from the current application session, and preview historical candidates. This session history resets on relaunch; the separate **Game archive** persists with its game.
- **Evaluation:** choose completed game-search scores or Game Review scores, including reviews of human games and saved branches. Click or keyboard-select a point to inspect its captured position. Forced review plots best-move scores before each move; missing scores stay unplotted. Earlier records and branches are labeled. Positive normalized scores favor Sente and negative scores favor Gote. The graph does not start an independent search; its tooltip retains the actual value even when the plotted range is capped.
- **USI Monitor:** inspect commands, responses, search reports, and engine errors, with engine/side labels. Advanced users can send commands to a selected live engine. Manual `stop`, `position`, `go`, or `quit` commands can interrupt play.

Scores are engine estimates, not win probabilities. The analysis tools normalize their labeled evaluations, while the USI Monitor's raw search table reflects engine-reported scores, generally from the side-to-move perspective.

### Game library and batch analysis

From Home choose **Game Library**. Import multiple UTF-8 KIF, CSA, JSON or SFEN record files (one record per file), paste a record, or copy existing named saves with **Import local saves**. Search by name, players, date, event, location or opening; combine result and batch-status filters. Select individual games or all filtered games across pages. Library entries are separate copies of local saves; exporting and removing entries never deletes the original save.

Choose **Review every played move** or **Mate search at starting position**, an installed engine and 1–60 seconds per search. **Queue selected games** captures the engine configuration and saved options. **Run / Resume queue** processes jobs serially, using the existing analysis engine’s temporary resource/book options. Matching requests already queued or finished are skipped. Reviews use two searches per move; **Pause queue** retains completed move pairs and resumes at the next unfinished move. Relaunch and backup restore never start engines automatically. Changed/missing engine configurations require queuing a new job. Saved option changes do not alter queued jobs.

Found/no-mate replies finish a mate job; timeout, unsupported and errors remain distinct and retryable. A mate job searches only the record’s initial position. Use SFEN records to queue independent tsume diagrams. **Open game** makes review rows and mate outcomes available through Game Review and Game archive. **Export game**, **Export job result**, and **Export library and queue** retain results and captured settings. **Retry job** enables another explicit run; remove a job to deliberately queue it again. Removing finished jobs retains results in the game archive.

The library supports 200 games, 1000 jobs, 4096 moves per game and 8 MB total. Storage failure stops processing and preserves session data for export; unreadable storage remains untouched until explicit replacement. Restore validates and replaces the entire library/queue, so export a backup first. Pause before leaving the library. Engine execution requires Tauri; browsing and backup work offline. See [the analysis workflow](docs/user/ANALYSIS_WORKFLOW.md) for details.

## Save, load, and share games

**Save Game** stores a named game locally. Its **Export/Copy** tab generates text for copying to another program. **Load Game** opens a local save or imports pasted text with format detection and a manual format override.

Supported formats serve different purposes:

- **JSON:** application game data, including imported game branches, comments, appearance, per-move clock snapshots, and the game's analysis archive when available.
- **KIF:** Japanese game records, including custom starting boards and hands, variations, comments, and move times to whole-second precision.
- **CSA:** a single game line with its starting position, hands, comments, and whole-second move times. Games with variations must use KIF or JSON; the save dialog explains this before exporting.
- **SFEN:** a single position, including side to move and pieces in hand; it does not preserve the played move history.
- **Study JSON:** the full saved Variation Tree, imported and exported within the study tools. This is separate from a game's JSON format.

Imports validate the complete record before replacing the current game. Playing engines are stopped, both players become human, and completed results stay completed. Known endings such as resignation, checkmate, timeout, and repetition use standard record notation. When only a result is known, optional Yggdrasil metadata preserves it without inventing an ending; other applications may ignore that metadata.

**Export GIF** creates an animated replay from the current game. Saved games also have a GIF action in Load Game. Choose whether to include move history and clocks; clocks require recorded timing snapshots. Replays use the saved board and piece appearance when available, or the current appearance for older saves.

Local games, studies, settings, engine configurations, and cached results are not a remote backup. Export games and studies you want to keep or share before clearing application data.

## Engines

Open **Engines** from Home to add and validate executable paths, inspect engine-provided options, set favorites, clone configurations, change display names, remove configurations, and run health checks. Persistent options belong to an engine configuration; New Game also supports temporary options per player.

Use an executable built for your operating system and CPU. Install its evaluation files and supporting data as required by that engine. Options such as Hash, Threads, MultiPV, restricted searches, and mate search depend on the engine; the UI cannot add unsupported engine capabilities.

The application has built-in-engine discovery for configured development/bundle locations, but this UI repository does not contain or build the separate playing-engine source. If that engine is unavailable, add your own USI executable through Engine Management. Do not rely on the legacy root `build.sh`, which refers to engine sources no longer present here.

### Engine matchup settings

Before a game with two AI players launches either engine, **Check engine matchup settings** compares thread/hash aliases, evaluation paths, pondering, books and supported timing options. Values identify advertised defaults, saved settings and per-game overrides. Per-game overrides are merged with saved options; the displayed submission is frozen for that start. Empty networks, missing files, resource differences and unavailable information are visible. File availability and submitted options do not prove successful loading or acceptance.

Review **Proposed resource adjustments**, choose **Match settings** to stage shared thread/hash values within both engines' limits and known machine resources, then **Play with matched settings**. **Undo resource adjustments** restores the original comparison. **Play as is** permits intentional asymmetry. Matching does not change global options or infer network compatibility; use New Game → Engine Options for network, book and timing edits. Searches alternate and this coordinator does not ponder. Physical-memory estimates are available on macOS/Linux; unavailable capacity is labeled unknown.

**Don't ask again for this pair** remembers the exact configuration/settings/clock/resource/file comparison; material changes show it again. Reset it under Settings → Engines → **Reset matchup reminders**. Startup failures and evaluation-loading diagnostics remain visible even for remembered comparisons. The backend waits for `readyok` separately from `usiok` and fails startup if option commands cannot be sent.

Open **Engine matchup settings** on the game page to inspect the original playing engines' identities, paths, settings, decision and bounded launch diagnostics. JSON games and game-library backups include this capture. Named local KIF/CSA/SFEN saves keep it in app metadata; exported KIF/CSA/SFEN text does not. Loading a game never runs captured paths or applies captured settings. These records remain separate from later review/analysis engine settings. The comparison improves transparency; it does not promise equal engine strength or statistical fairness.

### Paired engine matches

Open **Home → Paired Engine Matches**, choose engines A and B, and set shared clocks, **Pairs per starting position** and **Draw at ply limit**. Leave starting positions blank for standard shogi, or enter up to 20 valid two-king SFEN diagrams, one per line. Each pair plays the identical starting position twice: A as Sente/B as Gote, then B as Sente/A as Gote. Per-series engine options follow A/B through the swap. **Check settings and start series** uses the existing matchup comparison before launching either engine.

Games run sequentially with two fresh owned instances per game, alternating searches without pondering. **Pause matches** retains legal moves and remaining clocks and stops both processes. **Run / Resume captured series** skips finished games and restarts an interrupted game from its checkpoint using captured settings; engine hash/search memory is not retained. Reload/import never launches engines. Changed installed configurations, inspected executable stamps or evaluation-path availability require a new series; saved global option edits leave the frozen series unchanged.

Scores track each engine's wins/losses/draws and points (win 1, draw ½), plus completed-game and full-pair counts. Resignation, no legal moves, timeout, illegal moves, validated 27-point entering-king declarations, fourfold repetition and perpetual-check loss are adjudicated explicitly. The configured ply limit produces a labeled draw. Startup/transport failures, crashes, cancellation and storage errors remain unscored and can be retried deliberately. Clocks use backend timing when supplied, a monotonic fallback, the existing 1-second per-move clock grace, and a 15-second reply-delivery allowance for silent-engine detection.

Inspect the live/read-only board, hands, moves, saved clocks and per-game launch diagnostics. **Open match game** loads it for ordinary analysis; **Copy game to library** makes an independent copy. Individual JSON/KIF/CSA exports preserve supported records/results; JSON includes full matchup settings. **Export all series** or **Export selected series** backs up schedules, checkpoints, captures and outcomes; restore validates and replaces the complete match archive. Limits: 10 series, 200 retained games, 100 games per series, 1024 plies per game and 8 MB. Keep external backups. Storage failure stops processing while session data remains downloadable. Broader leagues and rating estimation remain future work.

### CSA network play

Open **Home → CSA Network Play** to connect an installed USI engine to a standard CSA server. Enter its host, port (normally 4081), username and password, then **Connect and log in**. Standard CSA sends credentials over unencrypted TCP. Passwords are cleared from the form on connection and never stored in game captures or protocol logs.

Review **Server game conditions**, including assigned color, starting position/history, clocks, rounding and declaration rules. Choose the local engine, saved/per-game options, a thinking cap (default 5 seconds per move) and delivery reserve. **Initialize engine and agree** prepares the engine before accepting; **Reject game offer** starts no engine. Searches use bounded `go movetime` without pondering. The opponent’s engine settings are unknown, so the two-local-engine matchup comparison does not apply.

The server confirms moves, charges time and decides results. Pending local moves appear on the board only after confirmation. Saved records include confirmed history, clock checkpoints, server conditions, local options and bounded engine diagnostics. **Disconnect** stops the owned engine and preserves an unscored partial record when no result arrived; the server may still impose a forfeit. Each later offer needs explicit agreement, and reload never reconnects.

Inspect saved games, export JSON/KIF/CSA, open a disconnected record for ordinary analysis, or copy completed games to Game Library. JSON and CSA archive backups preserve full network captures; external KIF/CSA text retains supported record data and results, without the full capture. Named local saves preserve captures in app metadata. **Export CSA game archive** and **Restore or replace CSA game archive** provide portable backup and explicit recovery. Limits: 50 games, 4096 moves per game, 8 MB. Storage failures stop play and retain the current record for export. See [the usage guide](docs/user/ANALYSIS_WORKFLOW.md#play-on-a-csa-server) for protocol scope and recovery.

### Shared coaching studies

Open **Home → Shared Coaching Studies**, or expand **Shared coaching study** under Studies and chapters in Continuation Board. **Enable coaching for this study** creates a sharing identity and original comparison snapshot. Select a saved position, enter a contributor name and coach/student/peer role, then **Post position discussion**. Replies, resolve/reopen controls and an open-discussion filter support asynchronous coaching. Names/roles are self-reported labels; this feature has no accounts, permissions or live synchronization.

**Download coaching study JSON** and send the file yourself. A recipient previews it and chooses **Add shared study**, keeping other studies. Returned files are reviewed in the matching active study. Independent chapter edits and replies combine; conflicting edits to one chapter require an explicit whole-chapter choice. **Apply reviewed coaching merge** checks that the study has not changed since preview. Cancel and invalid imports leave the library untouched. Removed positions retain their discussions and captured lines without retargeting them.

The same study library supports line/board entry, comments, repertoire labels and drawings. **Open selected branch for analysis** loads a human-player analysis copy without starting engines. Full library backups preserve coaching data; chapter JSON/KIF do not include discussions. Coaching packages include all current content and the original snapshot, including content removed later, so inspect them before sharing. Limits: 200 discussions per study, 50 messages per discussion, 4000 characters per message, within the existing 2 MB library limit. See [the coaching usage workflow](docs/user/ANALYSIS_WORKFLOW.md#share-coaching-studies) for exchange, conflicts and recovery.

## Appearance

Settings provides color palettes, a **Dynamic** palette derived from board/piece colors, searchable piece themes with promotion previews and attribution, board surfaces, wallpaper galleries, sound controls, and **Slim Shogi** or **Classic Shogi** layouts. Preferences are remembered locally.

Piece options include English labels, traditional kanji sets, international and animal designs, learning arrows, ivory/vermilion, indigo porcelain, modern monochrome, Midnight Lacquer, and natural/dark Mikurajima styles.

The coordinated **Yggdrasil** set uses carved-oak pieces with large ivory rune inlays, a pale **Frost Ash** board with botanical corner carvings, and a natural **Yggdrasil Night** world-tree landscape. Runes are modern mnemonic designs, not historical translations of the kanji. Tooltips remain optional; faces carry no English role labels. Relative piece dimensions follow traditional shogi proportions, and promoted pieces retain their original size. See [Norse theme assets and generation notes](docs/norse-themes.md).

During a game, **Pieces** and **Board** cycle through available appearances. Native image discovery also supports user-added board and wallpaper images. Piece-theme credits and licenses are shown in the picker; retain the relevant third-party attributions when redistributing artwork.

## Keyboard shortcuts

Use **Command** on macOS or **Ctrl** elsewhere as the modifier:

- New game: modifier + **N**.
- Save: modifier + **S**; load: modifier + **O**.
- Settings: modifier + **comma**.
- Toggle compact menu: modifier + **Shift + M**.
- Exit to Home: modifier + **Shift + H**.
- Export GIF: modifier + **Shift + E**.
- Toggle hints: modifier + **Shift + R**.
- Cycle pieces: modifier + **Shift + P**; cycle board: modifier + **Shift + B**.
- View panels: **Command + Option + 1–8** on macOS, **Ctrl + Alt + 1–8** elsewhere, in menu order: Candidate Moves, Continuation Board / Variation Tree, Mate Search, Engine Comparison, Engine Thinking, Game Review, USI Monitor, Evaluation.

Menus display the platform-specific shortcuts. Available actions depend on the active game and desktop engine capabilities.

## Development

### Prerequisites

- Node.js satisfying Vite 7's requirement: **20.19+ on Node 20, or 22.12+**.
- npm, or Yarn Classic for the tracked `yarn.lock`.
- A current stable Rust toolchain with Cargo, plus the native build tools and libraries required by Tauri 2 for your platform. On macOS, install Xcode Command Line Tools; Windows and Linux need their corresponding Tauri development prerequisites.
- A compatible USI engine and its data for AI and engine-analysis features.

### Run the desktop application

```sh
git clone https://github.com/fgantt/ysu.git
cd ysu
npm install
npm run tauri:dev
```

The repository tracks `yarn.lock`; `yarn install --frozen-lockfile` is an alternative dependency-install workflow. npm creates a local `package-lock.json`, which is currently ignored by Git.

`tauri:dev` starts Vite and the native application. The frontend uses **http://localhost:5173**, matching Tauri's configured development URL. Stop a previous development server with Ctrl-C before starting another. An occupied port is an error rather than silently falling back to 5174. Run commands from the checkout you intend to test, especially when using Git worktrees.

If the frontend from that same checkout is already intentionally running on port 5173, start only the native app:

```sh
npm run tauri -- dev --config '{"build":{"beforeDevCommand":""}}'
```

For browser-only frontend development:

```sh
npm run dev
```

The browser can exercise frontend UI and local features, but native engine processes, desktop file dialogs, and native pop-out windows require Tauri.

### macOS SDK compatibility

The npm Tauri wrapper checks the default SDK against the installed linker and selects a compatible installed SDK when necessary. This handles the `tapi error: malformed file` / `unknown architecture` failure caused by an SDK/linker mismatch. Selection is process-local and respects an explicit `SDKROOT`; it does not change global system configuration.

When invoking Cargo directly, the npm wrapper is not involved. If the same linker error occurs, set `SDKROOT` to a compatible SDK installed on your machine for that command.

Verify the wrapper with:

```sh
node --test scripts/verify-tauri-launch.mjs
```

### Build and verify

```sh
npm test -- --run
npm run type-check
npm run build
npm run lint
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

`npm run build` produces the frontend in `dist/`. To create native packages:

```sh
npm run tauri:build
```

Native artifacts are produced under `src-tauri/target/release/bundle/`. Packaging runs the frontend build first. Engine distribution and evaluation data must be arranged separately; a successful frontend build alone does not create a complete engine installation.

### Repository layout

- `src/components/`: game UI, settings, practice, analysis tools, and secondary windows.
- `src/context/` and `src/hooks/`: controller context, UI state, engine sessions, and window lifecycle.
- `src/usi/`: controller and USI search coordinators.
- `src/utils/`: notation, game formats, study trees, theme assets, and analysis helpers.
- `src/data/` and `src/help/`: artwork metadata and in-app feature guides.
- `src-tauri/`: desktop commands, engine processes, engine configuration storage, capabilities, and packaging.
- `public/`: piece themes, board images, wallpapers, and sounds.
- `scripts/`: theme generation, Tauri launch compatibility, and development utilities.
- `docs/`: design notes, artwork provenance, testing records, and operational documentation.

Tests are colocated with source as `*.test.ts` and `*.test.tsx` and use Vitest, jsdom, and Testing Library. Native-window and engine compatibility checks still benefit from exercising the desktop application with the intended engine and operating system. The in-app **Help → Analysis Tools** guides explain each panel in more detail.
