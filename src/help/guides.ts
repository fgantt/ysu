export const analysisGuides = {
  coaching: {
    title: 'Sharing coaching studies',
    steps: [
      'Open Home → Shared Coaching Studies or Studies and chapters in Continuation Board. Enable coaching for this study creates a stable sharing identity and original comparison snapshot. Existing studies, chapters, branches and annotations remain editable. No account, server or real-time sync is used.',
      'Enter Your contributor name and coaching role, select a saved position in Variation Tree, and Post position discussion. Names and coach/student/peer roles are self-reported labels, not authentication or permissions. Post replies, resolve or reopen discussions, and filter open discussions. Open discussion position navigates the study preview only. Deleted or changed positions keep their captured SFEN and move path without being attached to another node.',
      'Download coaching study JSON and send it yourself. The recipient previews the package and chooses Add shared study. Returned edits are previewed in the matching study. Separate chapters and independent replies can combine; conflicting edits to one chapter require choosing the entire local or incoming chapter. Every conflict needs an explicit choice. Cancel leaves the library untouched, and a changed study invalidates the preview.',
      'The original comparison snapshot stays fixed. Older returned packages can therefore require conflict review; imports never decide that a newer timestamp wins. Unrelated sharing identities or starting snapshots cannot merge. Keep the full study library backup so the same original snapshot is available on both installations.',
      'Coaching JSON contains all chapters, annotations and discussions, plus the original starting snapshot, including content removed later. Inspect it before sharing. Full library backups retain coaching data; chapter study JSON and KIF do not carry discussions. Loading/importing never starts an engine or changes the live game.',
      'Limits: 200 discussions per study, 50 messages per discussion and 4000 characters per message. Original snapshots count toward the existing 2 MB study-library limit; other study/chapter/node limits still apply. On storage failure the library remains in the session and can be downloaded. Damaged storage requires the existing explicit full-library recovery workflow.',
    ],
  },
  csa: {
    title: 'Playing through a CSA server',
    steps: [
      'From Home choose CSA Network Play. Enter a server host, port (normally 4081), username and password, then Connect and log in. Standard CSA is plain TCP, without built-in encryption. Passwords are used only for the current login and are omitted from saved records and diagnostics; the form clears the password on connection.',
      'Review the server’s game conditions, assigned color, initial position/history, clocks and declaration rules. Choose an installed local engine, optional local overrides, a per-move thinking cap and delivery reserve. Initialize engine and agree starts the local engine before sending AGREE; Reject game offer declines it. Unknown/unsupported summaries are rejected explicitly. No game is accepted automatically.',
      'Only the assigned side is searched, without pondering. Legal USI moves, resignations and permitted win declarations are sent in CSA notation. Our moves are committed only after the server echoes them. The server’s consumed times, increments, delays, rounding and results are authoritative. Opponent options are unknown; this is not a two-engine resource matching check.',
      'Thinking uses a bounded movetime no larger than your cap or the server allowance after reserve/rounding. Resign on my turn is available only on the local side’s turn, before a pending confirmation. Disconnect closes the socket and retires the owned engine; disconnecting mid-game may forfeit on the server. A broken connection preserves a partial record without inventing an outcome.',
      'Saved CSA games retain confirmed moves/clocks, server conditions, local options, bounded engine diagnostics and raw server result markers. Export current record as JSON/KIF/CSA, copy completed games to Game Library, or disconnect and open a record for ordinary analysis. JSON retains the full network capture; external KIF/CSA retain supported records/results. Loading files never reconnects or launches captured paths.',
      'Export CSA game archive backs up at most 50 games, 4096 moves each, within 8 MB. Restore replaces the archive after validation; running captures become disconnected records. Damaged data stays untouched until explicit replacement; export stored bytes first. Storage failure disconnects to avoid unsaved play, while session data remains downloadable. No automatic reconnect/rematch, TLS, direct peer protocol or server-specific lobby extensions are included.',
    ],
  },
  paired: {
    title: 'Running paired engine matches',
    steps: [
      'From Home choose Paired Engine Matches. Select engines A and B, optionally set per-series Engine A/B options, and choose shared clocks, pairs per starting position and a ply-limit draw policy. Leave Starting positions blank for standard shogi, or enter one valid two-king SFEN per line.',
      'Check settings and start series opens the existing engine matchup comparison. Match settings stages reviewed per-series resource adjustments; Play as is keeps intentional differences. Each opening is played twice per pair, A as Sente then A as Gote. Engine settings stay with A/B when colors swap. Completed games are skipped on resume.',
      'Games run sequentially with two fresh owned processes per game, alternating normal searches and no pondering. Pause matches retains moves and clock checkpoints, charges elapsed thinking time, and retires both processes. Run / Resume captured series restarts from that position with captured options and remaining clocks; search/hash memory is not retained. Reload and backup restore never start engines.',
      'Scoring supports resignation, no legal moves, timeouts, illegal moves, validated 27-point entering-king declarations, fourfold repetition and perpetual-check loss. The selected ply limit produces a labeled draw. Crashes, startup/transport errors, cancellation and storage errors are unscored; retry errors explicitly. Both completed games and complete-pair counts are shown, including any incomplete pair in game totals.',
      'Inspect game shows the board, hands, moves and saved clocks. Open match game loads it for normal analysis without launching captured paths. Export individual JSON/KIF/CSA games, copy them to Game Library, or export all series and restore a validated backup. JSON and series backups preserve settings/diagnostics; external KIF/CSA do not carry the full capture.',
      'Frozen engine configuration changes or inspected executable/evaluation-path changes require a new series. Saved global option edits do not alter existing series. Limits: 10 series, 200 retained games, 100 games per series, 20 SFEN roots, 1024 plies per game, 8 MB. Pause before leaving; storage failures halt the series with downloadable session data. Leagues and statistical strength estimates remain future work. CSA network play has its own Home workspace.',
    ],
  },
  matchup: {
    title: 'Checking engine matchup settings',
    steps: [
      'Starting a game with two AI players opens a side-by-side comparison before either playing engine launches. Known equivalent thread/hash option names line up; original option names, advertised defaults, saved values and per-game overrides remain visible. Saved values are merged with per-game overrides before launch.',
      'Warnings identify empty or missing evaluation paths, at least 2× resource differences, book/ponder differences, unknown metadata/options and large allocations. A configured file is not proof of loading. Empty network settings may use embedded weights or a fallback. Ponder options are shown, but this coordinator alternates searches and does not send go ponder.',
      'Review Proposed resource adjustments, then Match settings to stage common thread/hash values within both advertised ranges and known machine limits. Review the updated comparison and choose Play with matched settings. Undo returns to the original values. Global engine options are unchanged. Network/book/timing differences require deliberate per-engine edits through New Game → Engine Options.',
      'Play as is starts with the displayed settings. Don’t ask again for this pair starts and remembers this exact configuration/options/time/resource/file-state comparison. Material changes show the check again; unavailable settings or inspection cannot be dismissed. Settings → Engines → Reset matchup reminders clears remembered choices. Startup failures and evaluation diagnostics remain visible even for dismissed comparisons.',
      'Engine matchup settings on the game page shows captured original playing-engine settings and launch diagnostics. Save Game → JSON preserves them; named KIF/CSA/SFEN saves retain them as app-local replay metadata. External KIF/CSA/SFEN text does not carry this app-specific information. Loading a saved record never launches its captured engine paths or reapplies its settings.',
    ],
  },
  library: {
    title: 'Using the game library and batch queue',
    steps: [
      'From Home choose Game Library. Import multiple UTF-8 KIF, CSA, JSON or SFEN files, paste one record, or import existing local saves. Search names, players, dates, events, locations and openings; filter by result or batch status. Local saves remain separate copies.',
      'Select individual games or Select filtered games. Choose Review every played move or Mate search at starting position, an enabled installed engine, and 1–60 seconds per search. Queue selected games captures the current engine options. A review uses two equal-budget searches per move; a mate job searches the record’s initial position, not every move.',
      'Choose Run / Resume queue explicitly. Jobs run serially. Matching games, engine configurations, options, job types and budgets already in the queue are skipped, including completed jobs. Pause queue stops the current search and retains finished review moves; an unfinished pair is repeated on resume. Reloading or restoring never starts engines.',
      'Changed or missing engine configurations require a new job. Saved option changes do not alter queued work. Retry job makes errors eligible for another explicit run. Found and no-mate replies finish mate jobs; timeout, unsupported and failure remain distinct and can be retried. A timeout is not proof that there is no mate.',
      'Open game to inspect results through Game Review and Game archive. Export game includes its captured analysis; Export job result includes the checkpoint and captured job settings. Export library and queue backs up everything. Restoring replaces the library and queue after validation. Export before replacing or removing entries. Removing finished jobs allows those requests to be queued again.',
      'Limits are 200 games, 1000 jobs, 4096 moves per game and 8 MB. Storage failures pause processing and retain downloadable session data. Unreadable saved data stays untouched until explicitly replaced; Export stored data preserves it for recovery. Pause before leaving the page. Engine execution requires the desktop app; library browsing and exports work offline.',
    ],
  },
  explorer: {
    title: 'Using Opening and Position Explorer',
    steps: [
      'Open Continuation Board / Variation Tree and expand Opening and position explorer. The source is your local study library. By default it follows the shared analysis target and finds exact matching boards, side to move, and hands across every study and chapter. Move numbers are ignored, so transpositions and independent roots can match. Turn off Follow analysis target to paste an SFEN; uncheck Match an exact position for text-only browsing.',
      'Search saved position text matches study/chapter names, study or node tags, comments, source labels, and USI moves. Search study narrows results to a study; Repertoire chapters only and Bookmarked positions only further filter them. Results show their original study, chapter, and ply. Up to 100 matches, 50 distinct continuation moves, and 50 sources per move are displayed at once; narrow the filters for additional results.',
      'In Studies and chapters, set Chapter repertoire to Sente, Gote, or both sides, then save legal preview lines or add branches normally. Select a saved move and set Repertoire move role to Preferred or Alternative using Save position annotations. Saved continuations groups next moves from matching positions, with preferred choices first and every source available. These are your authored choices, not engine evaluations or population win-rate statistics.',
      'Explore a move advances the independent preview along its original saved path. Open a matching position or a specific source to select that chapter/node for analysis; the running game and playing engines stay unchanged. Following the analysis target lets you continue exploring move by move. Use live game position returns analysis to play. Deleted or changed source paths are rejected; search again if a result becomes stale.',
      'Repertoire flags and move roles persist in study library JSON; chapter study JSON preserves move roles but not the enclosing chapter’s repertoire setting. KIF retains moves and comments; JSON is required for repertoire metadata. The existing library limits, backup/recovery, and storage-error handling apply. This explorer covers saved study positions; external opening-book formats and game-database statistics are not provided.',
    ],
  },
  studies: {
    title: 'Using Studies and Chapters',
    steps: [
      'Open Continuation Board / Variation Tree. Studies and chapters selects a named study and its chapter; Manage studies and chapters creates, renames, tags, or removes them. Find study by name or tag narrows the study selector. Chapters can use identical starting positions independently. Opening a chapter selects its saved preview without changing the running game; chapter changes reset the tree-edit undo history.',
      'Save preview line and board-entered branches go into the active chapter. Use Move chapter earlier/later to order chapters. In Variation Tree, select a saved position, save its bookmark, comma-separated tags, and move glyph, then use Bookmarked positions to jump back to it. Move branch earlier/later orders siblings or starting positions. Undo tree edit reverses recent chapter edits, including annotations and branch order.',
      'To draw, select a saved position in Continuation Board and enable Annotate saved position. Choose Arrow or Circle and a color. Click one square for a circle or two for an arrow; keyboard users can choose From/To squares and Toggle drawing. Repeating the same drawing removes it; Clear drawings removes all drawings at that position. These actions do not play moves. Drawings are attached to that saved node and shown only on its board.',
      'Library backup and restore exports all studies, chapters, ordering, comments, bookmarks, tags, glyphs, arrows, and circles. Import replaces the whole library only after validation. Existing single-tree saves are migrated into My study / Main chapter on the first deliberate save. Chapter study JSON exports/imports only the active chapter; KIF retains branches and comments, while the extra annotation fields require JSON. Game and training backups do not include the study library.',
      'The library allows 20 studies, 20 chapters per study, 10000 positions, and 2 MB total. Each chapter keeps the 2000-position and 256-move branch limits. Names allow 120 characters; tags allow 10 values of 40 characters; each position allows 32 drawings. Download a backup before removing a chapter/study or importing. Keep at least one study and one chapter per study. Storage errors leave session data downloadable; a damaged library is retained until a valid library import explicitly repairs it.',
    ],
  },
  mistakes: {
    title: 'Using Mistake Retry Exercises',
    steps: [
      'In Game Review, choose Retry move as exercise for a row with a saved best line. The review table is replaced with the exercise and the solution is hidden. Select a piece and destination, choose a piece in hand for a drop, or type a legal USI move. Promotion choices are offered when needed. Check my move submits your answer without changing the game.',
      'The first move of the saved recommendation is accepted offline. Other legal moves require an enabled Alternative-check engine. Two independent searches compare the best move and your restricted move with frozen options and equal time; estimated loss of 50 cp or less is accepted. This is an engine estimate. Missing, bounded, mate, interrupted, unsupported, or failed comparisons are inconclusive rather than wrong answers. Stop checking cancels the current check.',
      'After checking, expand Engine response to your move for a continuation illustrating a defense or reply. Reveal solution shows the saved recommendation or the checking engine’s best continuation. Revealing before an answer marks it assisted. Try again with solution hidden resets the exercise; Back to review restores the review table.',
      'Save training position keeps the captured position, solution, source, and attempt counts locally. Open Saved training positions here or Home → Practice → Mistake retries to practice later. Download training backup exports this separate library, including solutions; import validates and merges newer entries. Up to 100 exercises within 2 MB are supported. Game JSON and study JSON do not include training exercises. If saving fails, download a backup; damaged saved data is retained until an explicit valid import repairs it.',
    ],
  },
  "candidates": {
  "title": "Using Candidate Moves",
  "steps": [
    "Choose View → Candidate Moves. Select an Analysis engine, Candidates, and Search limit (Time, Depth, Nodes, or Continuous), then Analyze position. Time accepts the listed 1–60 second choices; depth accepts 1–100; nodes accepts 1–1,000,000,000. The Analysis target identifies the live game or selected preview position. History clicks, graph points, saved study nodes, and continuation steps select that target without changing play. Use live game position returns analysis to the live board. Stop analysis cancels the search; Show game searches returns to playing-engine results.",
    "Candidate count depends on the engine’s advertised MultiPV support. Up to five reported lines are shown with rank, score, continuation, and available search metrics. Positive normalized scores favor Sente, negative favor Gote; mate and bounded scores have separate labels. An earlier-position notice means the line belongs to a previous captured board.",
    "Select a candidate to pin its preview and analysis target while search reports change. Use Pin continuation to capture a passive preview; unpin or choose Use live game position to follow the live game again. Separate Continuation Board opens the shared preview and Variation Tree; Reattach Continuation Board returns the preview to Candidate Moves.",
    "Continuous uses an unlimited engine search command with a selectable 1, 5, 15, or 30 minute safety stop (default 5). Stop analysis, an engine completion reply, or that safety stop ends the run. Safety stopping keeps partial results and closes the engine. Depth/node searches retain a 60-second safety limit; an engine that does not finish reports an error and keeps partial results. Navigating does not retarget a running search; start another search for the new position. Hiding or popping out a panel does not stop it; leaving the game releases the dedicated engine.",
    "Restrict analysis to selected moves lists legal first moves at the target, including drops and promotion variants. Use Find legal root move to filter USI or Japanese notation (for example 7g7f, P*5e, or +). Choose at least one and at most 256 moves; the candidate count is limited by both engine support and selected-move count. Only the first move is restricted. Selection clears when the target board changes. Engines reporting an outside-root continuation or best move are marked incompatible for that request.",
    "Keep analysis engine ready between searches is optional. Matching engine settings reuse the process; changing engine/options/candidate count starts a fresh process. Budgets and legal root restrictions can change between compatible runs. Close analysis engine releases it, and idle engines close after two minutes. Stop analysis, safety stops, errors, and Show game searches release it. Captured request shows the limits and restrictions actually sent; those settings stay with saved analysis.",
    "Expand Saved analysis for this game for captured lines, engine settings, reviews, and notes. Saved results remain accessible without an enabled engine and reopening them does not start a search. Save Game → JSON transfers the game and archive together. Download analysis backup exports the archive alone; import accepts only the matching game and merges newer results. Storage errors and previous-backup recovery appear here.",
    "Edit position… opens a visual draft of the analysis target. Choose a piece side, promotion, and piece, then click a square; editing tools move, erase, turn, or promote existing pieces. Set both hands and Side to move. Use position for analysis selects the draft without starting an engine; Save position to study adds a saved starting position. Fix any setup issues before using the diagram."
  ]
},
  "continuation": {
  "title": "Using Continuation Board",
  "steps": [
    "Open View → Continuation Board / Variation Tree, or preview a candidate, reviewed move, comparison candidate, mate line, or saved search. Each preview starts at its own captured position and does not navigate or play moves on the main board.",
    "Use Start, Previous, Next, and End, or click a move in the continuation list. These controls also select the position used by dedicated analysis. Move 0 is the captured starting position. Navigation stops before an illegal move if the line cannot be fully replayed.",
    "In the separate Continuation Board, enable Enter variation on board to explore your own line. Select a piece or a piece in hand, then a highlighted destination; choose promotion when asked. Each legal move saves a study branch at the current preview step. The embedded Candidate Moves preview is for playback.",
    "Use Studies and chapters and the Variation Tree below the board to save and revisit lines, add comments, or transfer the study. Select a saved position and enable Annotate saved position to draw arrows/circles without playing moves. Reattach to Candidate Moves returns the preview to that panel.",
    "Edit position… composes diagrams and tsume from the shared analysis target without changing the game. Standard position, Empty board and hands, Tsume template, Undo edit, and Redo edit manage the draft. SFEN import / export transfers it; imported data changes only the editor. Save position to study keeps a new starting position in the Variation Tree. A draft keeps its original game association; close and reopen it after switching games."
  ]
},
  "variation": {
  "title": "Using Variation Tree",
  "steps": [
    "Choose Save preview line to retain the continuation in the active study chapter, then select a starting position or move in Saved variations to revisit it. Studies and chapters supports named studies, independent chapters, study tags, and chapter ordering; the existing single tree becomes My study / Main chapter.",
    "Enter a legal Branch move (USI), such as 7g7f or P*5e, and choose Add from preview position, or enable board entry in Continuation Board. Save comment before selecting another position. Remove selected branch deletes that subtree; Undo tree edit reverses the latest tree change.",
    "Save position annotations adds bookmarks, tags, move glyphs, and Preferred/Alternative repertoire move roles to the selected saved node. Bookmarked positions jumps to these nodes; Move branch earlier/later orders siblings or roots. Set Chapter repertoire in Studies and chapters to organize opening lines; Opening and position explorer finds matching saved boards and next moves. Saved arrows/circles are edited on Continuation Board. Undo tree edit includes node changes within the active chapter.",
    "Import / export study offers Download study JSON for the active chapter, including annotations. Prepare KIF for starting position exports that root, branches, and comments as UTF-8; bookmarks, tags, glyphs, and drawings require JSON. Import study replaces only the active chapter after validation. Library backup and restore transfers all studies and chapters. Download a backup before importing.",
    "Load selected branch as game… prepares the path from its study root to the selected node. The confirmation offers Download current game backup. Replace game with this branch starts both players as human, disables hints, and restarts clocks at 30 minutes. Other study branches remain saved."
  ]
},
  "mate": {
  "title": "Using Mate Search",
  "steps": [
    "Choose View → Mate Search. Select a Mate engine and Mate search time, then Search for mate. This searches for a forced checking mate for the side to move at the shared analysis target, using a separate engine.",
    "For a puzzle, expand Search a custom SFEN, paste the position, and choose Search custom position. This position is used only for the search. Stop mate search cancels it; startup time is additional to the requested search time.",
    "Read the status: a reported mate has a principal line checked for legal replay, attacking checks, and final checkmate; alternative defenses rely on the engine’s search. No checking mate, timed out, unsupported, and failed are different outcomes. A normal mate score does not establish dedicated solver support.",
    "Choose Preview mate line when available to play it back on Continuation Board. Expand Engine mate reply for the raw response, or Download mate result and settings after the search. A different-position notice means the result uses a custom or earlier captured position."
  ]
},
  "comparison": {
  "title": "Using Engine Comparison",
  "steps": [
    "Choose View → Engine Comparison and select two different engine configurations. Choose Search budget (Time, Depth, or Nodes), its value, and Candidates per engine, then Compare position. Both independent engines receive the shared analysis target and the same requested budget.",
    "Time choices are 1–60 seconds; depth accepts 1–100 plies and nodes accepts 1–1,000,000,000. Depth/node searches have a 60-second safety limit. Engine support varies and equal budgets do not imply equal strength. Inspect reported depth, nodes, time, and effective settings rather than assuming identical work.",
    "Stop both engines retains partial results. Compare preferred first moves and normalized scores: positive favors Sente. A numeric difference is unavailable for missing, mate, or bounded scores. Select a result line to preview it on Continuation Board without playing it in the game.",
    "Download comparison results and settings preserves the run as JSON. The latest finished or stopped comparison is restored locally when available without starting a new search. Earlier captured position means the result belongs to another board; choose Compare position to run again on the current board."
  ]
},
  "review": {
  "title": "Using Game Review",
  "steps": [
    "Choose View → Game Review. Select Current game or Selected saved branch as Review scope, choose a Review engine and Time per search, then Review game or Review selected branch. A branch becomes available after selecting a saved Variation Tree path with moves.",
    "Review captures the record and compares best-move and restricted played-move searches. It can take two searches per reviewed move. Stop review retains completed rows. Estimated loss is an engine estimate; missing, bounded, or mate scores may have no numeric loss. Show moves with estimated loss of 150 cp or more filters the list and navigation.",
    "Select a Reviewed move or use First, Previous, Next, and Last reviewed move. Choose Show played continuation or Show best continuation, then step through it in Continuation Board. With a navigation button focused, Left/Right and Home/End navigate. Previews begin before the selected move and leave the main game unchanged.",
    "Expand Captured starting position to inspect the SFEN. An earlier-snapshot notice means the game or selected branch changed since the review; run the review again to include the new record. New results do not automatically replace your preview.",
    "Completed rows and captured settings are saved with this game, including partial reviews. In Candidate Moves or Continuation Board, expand Saved analysis for this game and choose Open saved review to inspect an earlier run without starting an engine. Save the game as JSON to include its analysis in a portable backup.",
    "Choose Retry move as exercise for a row with a saved best line. This hides the review table and solution while you answer on the board or with USI notation. The saved move works offline; alternatives can be checked with an engine. Save training position keeps it for Home → Practice → Mistake retries. Use Back to review to return to the review table."
  ]
},
  "evaluation": {
  "title": "Using Evaluation",
  "steps": [
    "Choose View → Evaluation and select Game searches or Game Review. Review points also work in human games and use the captured review record. Forced review plots the best-move search before each move; the restricted played-move score is not treated as an after-move position score. The graph does not start a search.",
    "The horizontal axis is the number of moves played at a position; 0 is the starting position. The vertical axis shows score in thousands of centipawns. Positive values favor Sente, negative favor Gote, and zero is even. Hover over a point for its exact score, or click it (Enter/Space when focused) to select that captured position in Continuation Board, history, review, and dedicated analysis. Unscored positions have no invented value. Earlier game and branch graphs are labeled.",
    "The plotted line is capped visually at ±2,000 cp; the point tooltip and current score retain the actual evaluation. Scores are engine estimates, not win probabilities or guaranteed outcomes. Resize the panel to give the graph more room."
  ]
},
  "thinking": {
  "title": "Using Engine Thinking",
  "steps": [
    "Choose View → Engine Thinking. Live searches shows game, dedicated analysis, review, and comparison engine searches. Start a search in the relevant panel or wait for an AI turn to see metrics.",
    "Depth and Selective depth describe explored plies; Nodes counts positions; Nodes / second is search speed; Search time is engine-reported time; Hash used is reported table occupancy; Current move is the move under examination. Unavailable means the engine did not report the field.",
    "Choose Search history and select a Saved search to revisit the latest 100 finished, stopped, failed, or replaced searches in this app session. Entries show source, engine, outcome, depth, timestamps, and captured position. History is recorded even while the panel is hidden; it resets on relaunch. Dedicated mate searches are separate.",
    "Choose Preview candidate for a historical line to open Continuation Board at its original position. Clear finished history removes finished entries while active searches continue. A selected search stays selected until you choose another, clear it, or it falls out of the history limit.",
    "Choose Game archive for results saved with this game, including dedicated mate outcomes and captured engine settings when available. This archive survives relaunch and is separate from session history. Candidate Moves and Continuation Board provide archive notes, saved reviews, backup download/import, and recovery. Each game retains up to 100 searches and 10 reviews within 2 MB."
  ]
},

  engine: {
    title: 'Using Engine Monitor',
    steps: [
      'Choose View → USI Monitor in a game. Playing engines are labeled Sente (Black) or Gote (White); dedicated searches may also appear with their analysis role. Start a search to see engine communication.',
      'Engine Monitor shows the most recent command sent to each engine and its latest response, with timestamps. Look for bestmove after a search or ERROR messages when troubleshooting.',
      'To send a manual command, enter it in the input for the intended engine and press Enter or SEND. This controls the live engine: commands such as stop, position, go, or quit can interrupt the game.',
    ],
  },
  search: {
    title: 'Using Search',
    steps: [
      'Choose Search in USI Monitor while an AI is thinking or Show Hints is enabled for a human turn. Results appear only when the engine reports depth, a centipawn score, and nodes.',
      'Rows are newest first and retain earlier search reports. They are engine reports, not a move-by-move evaluation of the game. Use Candidate Moves or Engine Thinking for continuations tied to a captured starting position.',
      'Elapsed is search time in seconds; Rank is the MultiPV candidate number (1 is the top line); Depth is the search depth, optionally followed by selective depth. Nodes counts searched positions and NPS means nodes per second.',
      'Score is the raw engine centipawn evaluation, generally from the side-to-move perspective, not a fixed Black advantage or a win percentage. Mate scores are not displayed in this table. PV is the predicted continuation in USI notation, not moves already played.',
      'Read 7g7f as a move from 7g to 7f, P*5e as a pawn drop on 5e, and a trailing + as promotion. Multiple ranks require an engine that supports MultiPV and an appropriate value in Engine Options.',
    ],
  },
  history: {
    title: 'Using Communication History',
    steps: [
      'Choose View → USI Monitor to inspect commands and responses in the browser communication monitor. Last Sent and Last Received summarize the latest communication.',
      'Select a Session to filter the history to one engine session, or choose all sessions. Enable Show Debug to include DEBUG messages.',
      'In the history, > marks a sent command and < marks a received response. Timestamps and session IDs help identify which engine produced a message. The history scrolls to new messages automatically.',
    ],
  },
};

export const featureGuides = [
  { id: 'playing', label: 'Playing', title: 'Start and play a game', articles: [
    { title: 'Players and starting position', text: 'From Home, choose Start New Game. Set each player to Human or AI for local two-player play, play against an engine, or watch two engines. Black (Sente) moves first in the standard position; White is Gote. For each AI, select an installed engine and optionally adjust Engine Options for this game. Expand Initial Position to choose a preset or Custom SFEN; leave the standard SFEN field empty for a normal game.' },
    { title: 'Arrange the workspace', text: 'Drag the game workspace by its headings to reposition the board, hands, clocks, history, and controls together. Drag a corner to resize it proportionally. Double-click a heading to reset position; double-click a corner or press Home with that corner focused to reset size. Corner arrow keys adjust size. Click an exposed part of the game or an analysis panel to bring it forward.' },
    { title: 'Clocks', text: 'Set Minutes per side and Byoyomi in seconds before starting. After the main time runs out, byoyomi provides a fresh allowance for each move. The arrow beside a clock identifies the side to move. Watch the clock while choosing a move.' },
    { title: 'Move, capture, drop, and promote', text: 'Click your piece, then a highlighted legal destination, or drag a board piece to its destination. To drop a captured piece, select it from your hand and click a legal empty square. When the promotion choice appears, choose whether to promote. Promotion is mandatory when an unpromoted pawn, lance, or knight would otherwise have no future move.' },
    { title: 'Hints and engine thinking', text: 'Choose Show Hints during a game with a human player to request an engine recommendation; Hide Hints turns it off. An arrow indicates a suggested move, a highlighted hand piece and destination indicate a drop, and + indicates promotion. You still make the move yourself. Choose the Recommendation Engine and its options in Settings. Show Engine Thinking in Display settings shows the engine’s current candidate, which can change during search.' },
    { title: 'Move history and game controls', text: 'Move History lists the played moves in Black and White columns. Click a move to select its after-position for analysis while the main board stays live. History, graph, review, saved nodes, and continuation steps share that analysis selection. Change notation in Settings. New Game opens setup; Exit returns home after confirmation. Save before replacing or leaving. Completed results remain completed after save/load.' },
  ] },
  { id: 'files', label: 'Save & Load', title: 'Save, export, load, and import', articles: [
    { title: 'Save locally or copy text', text: 'Choose Save Game, enter a Game Name, select a format, and save to the app’s local storage. In the Export tab, select a format and use Copy to Clipboard to transfer the text elsewhere. Local saves belong to this app installation; keep an exported copy for sharing or backup.' },
    { title: 'Choose a format', text: 'SFEN stores one position, turn, and hands. KIF preserves supported moves, custom roots/hands, branches, comments, whole-second move times, and endings. CSA is single-line; choose KIF or JSON for branches. JSON also preserves appearance, clock snapshots, and the per-game analysis archive. Named local saves retain analysis association with any record format; exported KIF/CSA/SFEN do not embed analysis. Study JSON preserves the separate Variation Tree. Training JSON preserves the separate mistake-exercise library.' },
    { title: 'Analysis backups and recovery', text: 'Saved analysis for this game stores up to 100 searches and 10 reviews within 2 MB, with captured lines, settings, and notes. Download analysis backup exports the archive; import merges matching-game results and keeps newer data. Save Game → JSON includes game and archive together. Damaged saved data is retained, with explicit previous-backup recovery when available. Storage errors leave valid session data available to download. Reopening saved analysis never starts an engine.' },
    { title: 'Animated GIF replays', text: 'Choose Export GIF from the game menu for an animated replay, or use GIF beside a saved game in Load Game. When the export dialog appears, choose whether to include Move history and Clocks, then Download GIF. Clocks require per-move timing snapshots. Saved appearance is used when present; older saves use the current board and pieces. Wait for rendering to complete before closing.' },
    { title: 'Load or import', text: 'Choose Load Game and load a named local save from the storage tab. The app detects the stored format. Delete removes that saved entry. To import, paste game data in the Import tab. Use automatic format detection, or turn it off and select SFEN, CSA, KIF, or JSON yourself. If parsing fails, correct the text or format and try again. Loading replaces the current game, so save it first if needed.' },
  ] },
  { id: 'engines', label: 'Engines', title: 'Install and configure engines', articles: [
    { title: 'Add a USI engine', text: 'Engine features require the native desktop application. From Home, open Engines. Enter an Engine Name and use Browse to select an engine executable for your operating system, or enter its path. Wait for validation, then choose Add Engine. Supply any evaluation data or other files required by that engine according to its own instructions.' },
    { title: 'Manage configurations', text: 'Mark an engine with the star to make it a favorite for selection. Open its options to change the display name and engine-provided settings, then Save Options. Reset to Default Values restores the values in the form; save to apply them. Clone creates another configuration of the engine for different settings. Remove deletes its configuration. Use the health check to check configured engines.' },
    { title: 'Game options and troubleshooting', text: 'Engine Options in New Game applies temporary settings to that player for the new game. Available options depend on the engine: use its documentation for settings such as Hash, Threads, and MultiPV. If an engine cannot start, check the executable path, platform compatibility, and required data files, then inspect USI Monitor for responses and errors.' },
  ] },
  { id: 'settings', label: 'Settings & Practice', title: 'Customize and practice', articles: [
    { title: 'Appearance and display', text: 'Open Settings from Home or the game. In Appearance, select a color palette preview or Dynamic. Search and filter the piece-theme gallery, then select a card; the full preview shows promotion pairs and attribution. In Backgrounds, browse or search board surfaces and wallpaper scenes. Choose Slim Shogi or Classic Shogi in Display. Enable Show Attacked Pieces, Show Piece Tooltips, or Show Engine Thinking as learning aids. The Pieces and Board buttons during a game cycle their available appearances.' },
    { title: 'Notation and sounds', text: 'In Notation, choose English, KIF, USI, or CSA for the move log. In Display, enable Piece Movement Sounds and adjust Volume. Settings are remembered locally for later sessions. Display also provides Secondary window transparency (0–60%) and Restore opaque windows; the setting applies to analysis panels and native secondary windows.' },
    { title: 'Practice exercises', text: 'From Home, open Practice for Name Identification, Movement Pattern Recognition, Promotion Matching, or Mistake retries. Recognition exercises include randomized questions and promoted pieces, feedback, and scores. For personal training, use Retry move as exercise in Game Review, then Save training position. Mistake retries reopens these positions with hidden solutions. The saved move works offline; other moves need an engine comparison. Training backup JSON preserves the separate library and progress.' },
    { title: 'Game keyboard shortcuts', text: 'On macOS use Command; elsewhere use Ctrl. New Game: modifier+N; Save Game: modifier+S; Load Game: modifier+O; Settings: modifier+comma. Add Shift for M (toggle compact menu), H (Exit), E (Export GIF), R (Hints), P (Pieces), or B (Board). View windows use modifier+Alt/Option+1–8 in menu order. Menu buttons display the shortcuts.' },
    { title: 'About', text: 'Open About from Home for application information. Use the Rules, Piece Movements, and Kifu Notation sections of this help guide when learning the game.' },
  ] },
];

export const secondaryWindowInstructions = [
  'Open panels from the game’s View menu. Use Command+Option+1–8 on macOS or Ctrl+Alt+1–8 elsewhere, in View-menu order. Disabled entries require the desktop engine features or an available engine-backed game.',
  'Drag a panel heading to float it within the app, resize from its corner, and click an exposed panel to bring it forward. Dock in original location restores its place. Pop out window opens a separate native window; Return to main window docks it again.',
  'Hide panel or Close window dismisses the view; reopen it through View. Hiding or closing a view does not stop main-owned analysis sessions. Use the tool’s Stop control to cancel a running search. Settings → Display controls secondary-window transparency.',
];
export const panelGuideByTitle = {
  'Engine Thinking': 'thinking',
  'Continuation Board': 'continuation',
  'Game Review': 'review',
  'Engine Comparison': 'comparison',
  'Mate Search': 'mate',
} as const satisfies Record<string, keyof typeof analysisGuides>;
