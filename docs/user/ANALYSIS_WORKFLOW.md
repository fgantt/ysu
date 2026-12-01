# Game records, analysis, and personal training

This guide describes the delivered desktop workflow: play or import a game → inspect a reviewed position → explore a line or compose a diagram → save analysis → retry the position later. Open the game's **View** menu for Candidate Moves, Continuation Board / Variation Tree, Game Review, Evaluation, Mate Search, Engine Comparison, Engine Thinking, and USI Monitor. Each tool also has expandable in-app instructions; Home → Help → Analysis Tools collects them.

## Save results and exchange game records

**Save Game** keeps a named local record. **Export/Copy** generates text for sharing; **Load Game** opens a local record or imports pasted text. Imports validate the entire record before replacement, stop playing engines, and leave both sides human. Save the current game before replacing it.

- JSON carries game data, supported branches and comments, result metadata, appearance, clock snapshots, and the per-game analysis archive when available. Use it for an application backup or transfer between installations.
- KIF carries custom boards and hands, moves, branches, comments, move times rounded to whole seconds, and standard endings. It is the branch-aware interchange format.
- CSA carries a single game line, custom board and hands, comments, whole-second times, and endings. Choose KIF or JSON if the record has branches; CSA export explains the limitation.
- SFEN carries one position, side to move, and hands. It does not carry game history or the analysis archive.
- Study JSON is exported from Variation Tree. It carries that study's roots, branches, and comments, separately from a game's JSON.

Completed results remain completed after save/load. Known endings such as resignation, timeout, mate, and repetition use standard notation. When only a result is known, optional application metadata retains it without inventing an ending; other clients may ignore that metadata. Named local saves retain analysis identity with any supported record format, but exported KIF/CSA/SFEN do not embed analysis. A full portable record with analysis requires JSON.

## Select one position across the analysis workspace

Click a move in history, an Evaluation point, a saved study node, or a Continuation Board step. The shared selection determines the **Analysis target** in Candidate Moves. It can follow an earlier move or an independent study branch while the main board continues live play. Selecting a position does not send a move to the game or start a new engine search.

Choose an enabled analysis engine, supported candidate count, and search time, then **Analyze position**. **Use live game position** explicitly returns analysis to the running board. Incoming search reports cannot overwrite a selected, pinned preview. The same selection is used by Mate Search and Engine Comparison, and is shared with supported native windows.

Evaluation can use playing-engine searches or Game Review. Forced review points show the best-move score before each move; restricted played-move scores are not presented as after-position evaluations. Positive normalized scores favor Sente. Missing scores remain unplotted. Click a point or press Enter/Space on it; graph selection leaves the main game unchanged.

## Control a dedicated search

In Candidate Moves, choose **Search limit** before **Analyze position**:

- **Time:** the listed 1, 5, 10, 30, or 60 second budgets. An extra five-second completion allowance detects unresponsive engines.
- **Depth:** 1–100 plies. The request uses `go depth`; a 60-second watchdog stops a stalled/unsupported run as an error while retaining its partial reports.
- **Nodes:** 1–1,000,000,000 nodes. The request uses `go nodes`, with the same 60-second watchdog. Requested depth/node limits depend on engine support and do not guarantee equal strength or work across engines.
- **Continuous:** sends `go infinite`, with a **Continuous safety stop** of 1, 5, 15, or 30 minutes (default 5). The run ends on Stop analysis, an engine completion reply, or the selected safety stop. Automatic stopping is labeled as a safety stop, preserves partial results, and retires the owned process. There is no automatic restart.

Continuous and bounded runs search the captured Analysis target. Clicking a different history/graph/study position does not send it to an already-running engine. Stop and start another request to analyze the new target. Hiding, floating, or popping out a panel leaves the main-owned run active. Leaving the game disposes the dedicated session. Keep analysis engine ready can reuse compatible completed runs; Stop, safety stops, errors, and page exit close the process. Changing budget or root restrictions can reuse a ready engine when its actual options remain compatible.

Enable **Restrict analysis to selected moves** to choose legal first moves at that target. **Find legal root move** filters both Japanese notation and USI (`7g7f`, `P*5e`, promotion `+`). The list includes legal drops, optional promotion variants, and required promotion. At least one selected move is required; up to 256 are accepted. The list shows the first 80 filtered moves at a time, so narrow the filter to find others. Clear selected moves empties the selection. A target-board change clears it automatically, preventing an old position's selection from being sent to a new root.

The candidate count is limited by the engine's advertised MultiPV support and the number of selected root moves. Only the first move is restricted; later moves in the continuation remain normal searches. An outside-root PV or bestmove is reported as failure to honor the restriction, and invalid reports are not substituted for a valid selected-move result. Engine support varies; stop and choose another configuration if necessary. These controls affect dedicated analysis, independently of playing engines and saved global options.

**Captured request** shows the budget, candidate count, and root restrictions used by the run, even if form settings change afterward. Completed, stopped, safety-stopped, and failed runs retain their available reports with the game archive, including continuous limits and selected moves. Restoring a result remains data-only. Game JSON and archive JSON preserve this metadata; older bounded-search backups remain supported. Engine Comparison still offers finite equal-budget searches, and Game Review retains its paired time-based method.

## Review and explore games or branches

In **Game Review**, choose Current game or Selected saved branch, an engine, and time per search. Review compares best-move and restricted played-move searches from the same root using equal time and frozen settings. It may use two searches per move. Stop preserves completed rows; restricted-search incompatibility is reported. Missing, bounded, and mate scores do not receive invented numeric losses.

Choose a reviewed move, use First/Previous/Next/Last, or select a row's played/best continuation. With a navigation button focused, arrow keys and Home/End navigate the reviewed moves. An earlier-snapshot notice means the record changed after capture. Previewing an older review remains safe and does not replace the game.

In Continuation Board, use Start/Previous/Next/End or click a move. Enable **Enter variation on board** to play legal branch moves, drops, and promotions. **Save preview line** retains a candidate as study branches; shared prefixes are reused. Add comments, select sibling branches, remove a subtree, or undo up to 20 tree edits. Each study can contain multiple starting positions. Study JSON exports the whole tree; KIF exports one root with its branches and comments. **Load selected branch as game…** deliberately replaces the game after offering a backup; it resets players to human and clocks to 30 minutes.

## Organize studies, chapters, and position annotations

In Continuation Board, **Studies and chapters** selects a named study and one of its chapters. **Manage studies and chapters** creates or renames them and sets study tags. Use **Find study by name or tag** to narrow the study selector, and Move chapter earlier/later to order chapters. Chapters are independent, even if they start from the same SFEN. Existing single-tree data is loaded into **My study / Main chapter** without overwriting it on startup; the first deliberate edit persists the new library. Save preview line, board-entered branches, and position-editor saves go into the active chapter.

Select a saved node in Variation Tree. **Save position annotations** retains its bookmark, up to ten comma-separated tags, and a move glyph (!, ?, !!, ??, !?, ?!). Use **Bookmarked positions** to jump to a saved node. Move branch earlier/later reorders siblings, including starting-position roots. Tree undo includes comments, annotations, and branch ordering within the current chapter; switching chapters clears that undo history. Opening a chapter selects its saved preview while the live game remains unchanged.

To draw on a saved position, enable **Annotate saved position** on Continuation Board. Choose Arrow/Circle and green/red/blue/yellow. Click one square for a circle, or the start and end of an arrow. Keyboard users can select From/To squares and **Toggle drawing**. Repeating an identical drawing removes it; **Clear drawings** clears the selected node. Annotation mode and move-entry mode are separate, so drawing does not play or save a move. Drawings reappear when that exact saved node is selected, including native Continuation windows. Up to 32 drawings are allowed per node.

**Library backup and restore → Download study library JSON** preserves all study/chapter names, tags, order, selected chapter, trees, comments, bookmarks, glyphs, and drawings. **Replace library from JSON** validates the complete library before replacing it; download a backup first. **Import / export study** in Variation Tree transfers only the active chapter as study JSON. KIF exports one root with its branches and comments, but does not carry the extra library/annotation fields; use JSON for those. Game JSON and training backups do not include this independent library.

Limits are 20 studies, 20 chapters per study, 10000 total positions and 2 MB for the library; each chapter retains its 2000-position and 256-move branch limits. Names allow 120 characters, and tags allow 10 unique values of 40 characters each. Removing a chapter deletes its tree; removing a study deletes all its chapters. At least one study and one chapter per study must remain. These removals are not tree undo operations, so back up first. Storage failures retain the valid in-memory library for export. A damaged library is preserved and automatic replacement is blocked until a deliberate valid library import repairs it; the damaged copy is retained separately.

## Build a repertoire and explore saved positions

In Studies and chapters, set **Chapter repertoire** to Sente, Gote, or both sides. This label organizes your authored opening lines, including replies by the other side; it does not change a playing engine’s opening book. Save a legal candidate line, enter branches, or save a composed starting position as usual. On a selected saved move, choose **Repertoire move role → Preferred / Alternative** and **Save position annotations**. Multiple chapters can document different plans at the same position; the explorer retains their separate sources and preferences.

Expand **Opening and position explorer** in Continuation Board. By default, **Match an exact position** and **Follow analysis target** search the currently selected analysis board, or the live game when no separate target is selected. Board layout, promotion, side to move, and pieces in hand must agree. SFEN move numbers are ignored. The same position reached through a different move order or a custom study root is included, with each original path preserved.

Turn off **Follow analysis target** to paste an **Explorer SFEN**. Invalid SFEN shows an error with no results or navigation. Uncheck **Match an exact position** for text-only browsing. **Search saved position text** matches all typed words across study/chapter names, study/node tags, node comments, source labels, and the node’s USI move. **Search study**, **Repertoire chapters only**, and **Bookmarked positions only** narrow the result set. Search covers the study library; searching a game database is a later feature.

With an exact position, **Saved continuations** groups all next moves recorded at matching nodes. Preferred moves are listed first. Expand a move’s sources to see the study, chapter, repertoire side, ply, path, and any move role/comment. These are saved references, not population game frequencies or win rates. No external dataset is bundled or queried. To prevent very large lists, the UI shows the first 100 matching positions, 50 distinct continuation moves, and 50 sources per move; narrow the filters to find other entries.

**Explore [move]** selects the preferred source for that move when available, otherwise the first source, and advances the independent analysis target to that child. Open a specific source or matching position to select its original chapter and complete ancestry. This leaves the main board, playing engines, and game record unchanged and does not start an engine. With Follow analysis target enabled, you can explore the next saved move at the new position. **Use live game position** returns analysis to play. A deleted or structurally changed source is rejected rather than being interpreted as another line; repeat the search when necessary. Native Continuation windows send navigation requests to the main owner, which resolves them against current library data.

Full **study library JSON** preserves chapter repertoire settings and move roles alongside all existing metadata. Active-chapter **study JSON** preserves move roles, but its enclosing chapter name/repertoire setting belongs to library JSON. KIF retains its supported moves/comments, not the added repertoire metadata. Old JSON without repertoire fields remains valid. The existing library size limits, storage-failure feedback, corruption retention, and explicit restore rules still apply. This feature does not import engine-specific opening-book formats or feed book choices automatically into an engine.

## Keep analysis with a game

Expand **Saved analysis for this game** in Candidate Moves or Continuation Board, or choose **Game archive** in Engine Thinking. Archives contain finished and partial searches, legal candidate lines, saved reviews, game notes, and per-search notes. Dedicated analysis, review, comparison, and mate runs capture engine configuration, executable path, reported engine name/version and author, effective options, requested limits, and restrictions when available. Missing settings are labeled unavailable; this is configuration evidence, not a binary fingerprint.

Game identity isolates different games even when their moves match. An in-flight dedicated search keeps its original owner if another game is loaded. Open archived candidates or a saved review without starting an engine, including when no engines are enabled. The separate session search history resets on relaunch; clearing it does not clear the game archive.

Limits are 100 searches, 10 reviews, and 2 MB per archive. **Download analysis backup** exports just that archive; import accepts the matching game/root and merges results, retaining newer entries and notes. Save Game → JSON includes both record and archive. Corrupt saved data is retained and automatic overwriting is blocked. When available, **Restore previous analysis backup** explicitly recovers a previous valid copy and retains the damaged original. Storage failures are displayed, and valid in-memory data stays downloadable. Keep backups outside the app to survive cleared application storage.

## Compose a position visually

Choose **Edit position…** in Candidate Moves or Continuation Board. The draft starts at the shared analysis target and stays fixed if live play or selection advances. Choose a piece side, optionally enable promoted pieces, select a palette piece, and click a square. Tools move, remove, change ownership, or promote/unpromote existing pieces. Placement/movement replaces a destination piece; adjust hands separately. Set both hands and Side to move.

Use Standard position, Empty board and hands, or Tsume template, then Undo edit/Redo edit as needed. Setup checks identify excess stock across board and hands, duplicate kings, doubled pawns, immobile unpromoted pieces, a missing defending king, and the nonmoving side being in check. One-king tsume is supported. These checks do not prove that a position has a forced mate.

**Use position for analysis** selects the diagram without starting an engine. Start a search in Candidate Moves, Mate Search, or Engine Comparison when ready. **Save position to study** creates/selects a persistent Variation Tree root, with study comments and exports available. Neither action changes the live game. A draft keeps its captured game association; close and reopen it after switching games.

**SFEN import / export** imports into the draft only and offers a downloadable position. Malformed SFEN leaves the draft unchanged. Export normalizes move number to 1. Save a study to keep the diagram; closing the editor discards its unsaved draft.

## Retry reviewed mistakes as exercises

In Game Review, choose **Retry move N as exercise** for a row with a saved legal best line. Any such reviewed move can be retried; the estimated-loss filter helps find larger mistakes. The review table is replaced with an exercise so its continuations stay hidden. Select a piece and legal destination, select a hand piece for a drop, or type a USI move such as `7g7f`, `2b3c+`, or `P*5e`. Choose promotion when offered, then **Check my move**. The running game is unchanged.

The first move of the saved engine recommendation is accepted offline, with its source labeled. To check another legal move, choose an enabled **Alternative-check engine** and **Time per checking search**. The app runs best-move and restricted attempted-move searches with the same root, engine, frozen settings, and time. An estimated loss of at most 50 cp is accepted as a good alternative. This check can take two searches plus startup time and may differ from the original review. Captured checking-engine settings are available with feedback.

Scores are engine estimates, not proof. Missing, bounded, mate, interrupted, incompatible, or failed comparisons remain **Inconclusive** rather than being marked wrong. **Stop checking** cancels the owned engine; exiting the page disposes it. Live search PVs stay hidden while checking.

After grading, **Engine response to your move** replays a continuation illustrating a reply or refutation when the engine supplied one. It is not an exhaustive proof against all defenses. **Reveal solution** shows the saved recommendation or the checking engine's best continuation. Revealing before answering marks the attempt assisted and prevents it counting as an unassisted success. **Try again with solution hidden** resets the exercise; **Back to review** restores the review table.

Choose **Save training position** to keep the position, solution, review source, and progress. Reopen it under **Saved training positions**, or Home → Practice → **Mistake retries**. Opening or importing an exercise never starts an engine. Saved recommendations remain usable offline; alternatives need desktop engine access. Attempts and unassisted successes persist for saved exercises; inconclusive checks count as attempts, not successes.

The training library is separate from game and study files: **Download training backup** includes its solutions and progress. Import validates every position and legal solution, merges IDs, and keeps newer entries. It supports 100 exercises within 2 MB. Remove entries explicitly to make room. Storage errors retain session data for download; unreadable data is preserved until a deliberate valid import repairs it. Game JSON, analysis backups, and study JSON do not include this library.

## Game library and batch jobs

Open **Home → Game Library**. Import multiple UTF-8 record files, one KIF/CSA/JSON/SFEN record per file, or paste a single record. **Import local saves** copies existing named saves with their game identity, replay settings and analysis. Existing copies are skipped. Original local saves remain independent. JSON preserves the richest record and analysis data; KIF retains supported branches, comments and endings. SFEN records are useful for independent tsume diagrams.

Search combines words across the displayed name, players, date, event, location and opening. **Result** and **Batch work** filters combine with text search; **No completed review** finds games with no finished review job retained in this queue. Games are paginated 20 at a time. **Select filtered games** selects the entire matching collection across pages; **Clear selection** resets it. Filters do not change an existing selection.

Choose the job type, an enabled installed engine and **Seconds per search** (1–60). **Review every played move** performs best-move and restricted played-move searches at each move’s original root. Each move costs two searches plus engine startup. Records without moves are skipped for reviews. **Mate search at starting position** uses dedicated `go mate` at the record’s initial position, rather than scanning its played moves. Choose **Queue selected games**, then explicitly choose **Run / Resume queue**.

Jobs run one at a time. Queueing captures engine configuration metadata and saved options; normal analysis temporary resource/book options still apply and effective options appear in archived provenance. Later saved-option edits do not change queued work. Matching game/type/engine/configuration/options/budget requests already in the queue are skipped, including completed jobs. **Pause queue** stops the owned search. Reviews retain completed move pairs; an incomplete pair is repeated on resume. Reloading or restoring makes interrupted jobs paused and never launches engines. Run / Resume considers queued and paused jobs; use **Retry job** to make an error eligible. Missing, disabled or changed engine configurations fail before launch: remove that job and queue a new one with a current engine. Imported engine paths are descriptive data; execution resolves an installed engine configuration.

Found and no-mate replies finish mate jobs. Timeout is inconclusive, unsupported is a capability outcome, and failure is distinct; these remain visible and retryable. Reported mate principal lines receive the same legal/checking/final-mate validation as the Mate Search panel. Alternative defenses still depend on the solver. Errors in one job do not discard results from other jobs.

**Open game** loads the record with human players, without starting playing engines. Inspect saved review rows in Game Review and mate outcomes in Game archive. **Export game** includes the record’s captured analysis; **Export job result** includes that job’s checkpoint and captured queue settings. **Export library and queue** backs up every entry and job. Results are also copied into each game’s durable analysis archive. **Remove finished jobs** removes skip markers and checkpoints, while archived game results remain; those requests can then be queued anew. **Remove game** removes its library copy and its queue jobs, leaving original named saves and separate archives intact.

Under **Restore or replace library**, selecting a backup validates and replaces the entire collection and queue. Export first. Restore never starts engines, including when a backup contains running jobs. Damaged stored data is blocked from automatic overwriting: **Export stored data** preserves the original bytes before explicit replacement. A quota/write failure pauses processing and keeps session data available through **Export library and queue**; free space and choose **Retry saving** before resuming. A failed oversized mutation leaves the previous snapshot intact.

Limits: 200 games, 1000 jobs, 4096 moves per game, 8 MB combined. Each game’s archive retains its existing 100-search/10-review/2-MB limits; queue checkpoints are retained until explicitly removed. Back up outside app storage. Pause before leaving this page; page cleanup also stops the owned job. Engine execution requires the desktop app and compatible engines; import, search and export remain usable without engine access. Native engine behavior and full-size library responsiveness still require manual desktop acceptance checks.

## Related tools and limits

Mate Search uses dedicated `go mate` support. No-mate, timeout, unsupported, failure, and a reported mate are distinct outcomes. Returned principal lines are checked for legal replay, attacking checks, and final checkmate; alternative defenses rely on the engine's solver.

Engine Comparison accepts equal time/depth/node budgets for two configurations. Equal budgets do not imply equal strength or equal work. Requested limits and reported metrics are retained with the results. USI Monitor shows raw protocol traffic; manual stop/position/go/quit commands can interrupt a live engine.

Recognition practice (Name Identification, Movement Pattern Recognition, Promotion Matching) remains available alongside personal mistake retries. Specialist networking/collaboration and the engine matchup settings check remain planned features. See [the delivery roadmap](../analysis-panels-roadmap.md).
