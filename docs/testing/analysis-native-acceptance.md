# Analysis native acceptance — October 7, 2026

Tested the current debug app bundle from the codex/ui-codex-1 worktree using a fresh human-versus-human game. The user's existing development process was left running. Temporary study edits were undone afterward.

## Verified

- Candidate Moves pop-out, Return, Close without a launcher button, and shortcut reopening.
- Evaluation pop-out and Return with the graph retained.
- USI Monitor pop-out, Close without a launcher, and shortcut reopening.
- Continuation Board pop-out, saved-node selection and Return.
- Engine Thinking, Mate Search and Engine Comparison pop-out and Return.
- Game Review pop-out, navigation into Continuation Board and Return.
- Menu shortcut and View flyout containing eight window actions, icons and platform shortcuts.
- Dedicated Apery analysis completed with three candidates and captured thinking history.
- Selected a saved node in popped-out Continuation Board, opened the replacement dialog in the main window, and replaced the fresh test game with its one-move ancestry. Main history and board showed 7g7f, Gote to move, human players and fresh clocks.
- Reviewed the imported move with YaneuraOu; best-line preview opened the correct captured position in popped-out Continuation Board.
- Reviewed a six-move saved branch and navigated completed review moves and played/best lines in both main and popped-out views without changing the main game.

## Observed engine limitation

YaneuraOu NNUE V9.00Git 64APPLEM1 TOURNAMENT did not honor a restricted played-move search on the six-move branch. Review stopped at search 11 of 12 with “The engine did not honor the restricted move search.” Five completed review rows remained available. This is a compatibility failure handled by the existing validation; the interrupted review must not be treated as complete or assigned an invented loss estimate.

## Remaining manual coverage

OS-level Evaluation resize, USI Return, prolonged engine reuse, full mate-search execution and full equal-budget comparison were not exercised in this native pass. Automated tests cover those coordinators and shared window lifecycle behavior; this pass does not establish Windows/Linux behavior.

### Per-game archive follow-up — November 28, 2026

Automated tests cover per-game isolation, captured options and engine metadata, partial reviews and mate outcomes, JSON portability, local KIF save associations, recovery, storage failures, and archive access without enabled engines. Native manual coverage remains pending for archive notes and candidate previews in popped-out windows, reopening after a full application restart, and backup recovery with the desktop storage backend.

### Position editor follow-up — November 28, 2026

Automated tests cover composition tools, promotion, both hands, turn selection, setup validation, SFEN transfer, undo/redo, stable drafts, selection for analysis, study persistence, and rejection of stale native actions. They also verify that the running game stays unchanged and selecting a position does not start an engine. Manual coverage remains pending for theme rendering and keyboard use in native Candidate Moves and Continuation Board windows, and engine execution from a composed tsume.

### Mistake retry follow-up — November 28, 2026

Automated tests cover hidden solutions, legal board/USI input, drops/promotions, offline saved recommendations, equal-budget alternative grading, frozen settings, response playback, assisted attempts, saved progress, validated training backups, quota/corruption handling, and engine cleanup. Game-page and native-action tests verify isolation from live play and stale-request rejection; Practice tests cover offline reopening. Manual desktop coverage remains pending for a real compatible engine's alternative checks, a restricted-search-incompatible engine, and popped-out review training/restart behavior. See the [usage guide](../user/ANALYSIS_WORKFLOW.md) for all delivered features.

### Study organization follow-up — November 28, 2026

Automated tests cover legacy-tree migration, independent chapters with identical roots, naming/tags, chapter and branch ordering, bookmarks/glyphs/drawings, JSON validation, storage corruption/quota handling, chapter-scoped undo, stale native actions, and persistence after reopening. Drawing tests cover board coordinates, click/keyboard-square entry, and isolation from move entry. Manual desktop coverage remains pending for native study switching, drawing alignment under all themes/scales, and full library transfer between installations. KIF carries branches/comments; full library and extra annotation metadata require JSON.

### Opening and position exploration follow-up — November 29, 2026

Automated tests cover repertoire metadata and JSON compatibility, transpositions and independent roots, exact board/turn/hand matching, ignored move counters, text/repertoire/bookmark/study filters, preferred continuations with source paths, invalid SFEN, original-path navigation, and stale native references. Game-page coverage confirms that exploring a move leaves the live board and playing engines unchanged. Manual desktop coverage remains pending for native explorer navigation and large-library responsiveness. The source is the local study library; external book formats and population game statistics are not included.

### Richer search controls follow-up — November 29, 2026

Automated tests cover depth/node command routing, continuous safety stops and late replies, process reuse/retirement, root-move legality (drops/promotions), candidate caps, invalid/stale requests, restriction incompatibility, control state, captured settings and archive round trips. Manual desktop coverage remains pending for real engines' depth/node/infinite/searchmoves behavior and pop-out controls over a long run. Continuous analysis has a mandatory selectable safety stop; finite Engine Comparison and paired Game Review behavior remain unchanged.

## Local build note

The installed macOS 27 SDK produced a linker error. The current debug app built successfully using the installed 14.4 SDK for that command only:

```sh
SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX14.4.sdk npm run tauri -- build --debug --bundles app
```

No global SDK or system configuration was changed.

### Game library and batch queue follow-up — November 30, 2026

Automated coverage verifies file/text and local-save import, metadata/result/work filters, 200-game capacity, pagination and selection across pages, queue deduplication, captured options, serial execution, completed-job skipping, review resume after reload without repeating finished move pairs, changed-engine rejection, distinct mate outcomes, process/listener cleanup, corrupt/invalid backup retention, storage failure halt, result archives and portable round trips. Game-page integration verifies opening a library record through the real controller with human players and no engine spawn. These checks do not establish real-engine or native UI behavior.

Manual desktop acceptance remains pending: import a mixed UTF-8 KIF/CSA/JSON/SFEN collection; inspect Japanese metadata and branches; run reviews and mate jobs with compatible installed engines; pause during startup and either half of a review pair; relaunch and explicitly resume; inspect saved review/mate results after Open game; compare submitted/effective options in provenance; change or remove an engine configuration; verify timeout/unsupported handling and process cleanup; restore a portable backup on another installation; exercise native panels after loading; measure interaction and backup responsiveness near the 200-game/8-MB limits. Also check a constrained-storage failure and recovery/export path. Batch mate searches target starting positions only.

### Engine matchup check follow-up — December 1, 2026

Automated checks cover default/saved/per-game precedence, alias alignment, distinct file/directory and unknown evaluation states, ≥2× resource thresholds, alternating-search ponder semantics, book/time differences, common resource proposals and infeasible ranges, unchanged global options, same-configuration independent instances, exact-comparison preference invalidation/reset, known-option fallback after lookup failure, data-only JSON capture, saved-game inspection without launches, actual Home/New Game launch gating, cancellation preserving an existing record, and startup failure visibility/cleanup after a remembered comparison. Native unit tests cover working-directory path resolution, file/directory/missing distinctions, executable stamps, bounded diagnostics and distinct `usiok`/`readyok` handling. Native library tests pass using the compatible installed macOS 14.4 SDK; the default SDK remains incompatible with the current linker.

Manual desktop coverage remains pending: compare real engines with standard and USI-prefixed resource options, inspect an empty Fairy-Stockfish EvalFile and known valid/missing networks, review per-game-only matching and undo, inspect actual submitted/loaded settings and raw diagnostics, test same-engine separate configurations, reset remembered comparisons, change executable/options/clocks to invalidate reminders, observe failures before/after readiness, transfer captured game/library JSON to another installation, and exercise the comparison under all scales/themes. Confirm resource reporting on macOS/Linux and unknown physical memory on other platforms. This delivery does not auto-discover compatible weight files, run pondering, or implement paired tournaments.

### Paired engine matches follow-up — December 1, 2026

Automated tests cover two-leg schedules across roots/repetitions, fixed A/B attribution and option transfer across swaps, same-configuration independent instances, common clocks and backend timing, partial byoyomi pause/resume, complete-game skipping, legal replay/export round trips, mate, validated/invalid entering-king declarations, repetition rooted at the starting diagram, perpetual-check loss, explicit move-limit draws, illegal replies, wrong-side/duplicate messages, silent/late timeouts, startup failure, crash, pending startup cancellation, process/listener cleanup and failed-cleanup retry, quota halts/recovery, invalid/tampered backups, interrupted restoration without launch, UI matchup gating/cancellation, saved-game opening and Game Library copy. These tests use deterministic transports rather than live engines.

Manual desktop acceptance remains pending: create a short standard-position pair with two compatible USI engines; inspect settings before launch and swapped per-game submissions; run identical configurations with different per-series overrides; verify clocks and byoyomi against raw engine timing; pause mid-search/startup, relaunch and resume with full history; compare results and incomplete-pair labels; inspect custom/handicap roots; exercise resignation, mate, declarations, repetitions and explicit move limits; test missing/crashing/hung engines and cleanup failures; export KIF/CSA/JSON games, restore series backups and copy final records into Game Library for analysis; check board/hand layout across themes/scales and measure responsiveness near 200 games/8 MB. Hash/search/random state is not restorable; interrupted games may differ from uninterrupted games. No live-engine or native rendering result is claimed by the automated suite.

### CSA network play follow-up — December 1, 2026

Automated coverage includes strict supported-offer parsing, complete/custom positions and history, asymmetric clocks/units, before-turn increments, bounded search budgets, initialization before agreement, server rejection during startup, assigned-color searches, pending-move confirmation, server-authoritative results and illegal echoes, disconnect/timeout/engine/storage failures, credential omission, record/backup round-trips, corruption/quota recovery, read-only saved-record opening and Game Library integration. Native tests use a local TCP listener for login, fragmented framing, command exchange and socket cleanup; cancellation-safe framing and input/command bounds are tested separately. These tests do not establish live-server compatibility or native visual quality.

Manual acceptance remains pending: use a compatible CSA server/account and a real installed USI engine; inspect login success/failure without passwords in logs/storage; review standard, handicap/history and per-side-clock offers; reject an offer without launching a process; accept and verify the engine is ready before START; compare server move echoes and charges against displayed checkpoints, including increments, delay/rounding and byoyomi; verify Gote starts only after the opponent; exercise resignation, repetition, illegal move, time loss, declaration, censored and interruption outcomes where the server permits them. Check network loss during connect/start/search/pending move, unexpected server messages, engine crash/hang and cleanup failure, storage/quota recovery and partial record export. Confirm reconnect/next-game acceptance is always explicit and reload does not resume a socket. Export/restore a network archive on another installation, inspect JSON/KIF/CSA records and named saves, open an offline record for analysis and copy a complete game to Game Library. Check board/hands and controls across themes/scales and responsiveness near 50 games/8 MB. Plain TCP credentials are inherent to standard CSA; TLS, direct mode, extended lobbies/challenges and automatic rematches are not delivered.

### Shared coaching studies follow-up — December 1, 2026

Automated coverage exercises single-study add without replacing unrelated work, full library/package round-trips, original snapshot/identity checks, legal position validation, independent chapter/reply merging, idempotent reimport, explicit same-chapter conflict choices, stale preview/position/status/chapter guards, orphaned discussion retention, persistence after reload, quota and cross-window storage conflict retention, and native actions routed through the main owner without starting engines or changing play. UI checks cover discussion/reply attribution, resolution/reopening/filtering, file preview/cancellation and conflict selection. These tests do not establish native rendering, cross-installation interaction or full-capacity performance.

Manual acceptance remains pending: exchange a coaching package between two current desktop installations; add it alongside unrelated studies, edit different chapters and replies, review conflicting same-chapter/annotation edits, return older packages, cancel and re-preview stale edits, inspect deleted/orphaned positions and retained snapshots, export KIF/chapter JSON versus full library/coaching JSON, and restore a full library backup. Exercise docked/floating/native Continuation controls and the Home coaching workspace across themes/scales; verify board entry, drops, promotions and drawings; confirm native stale actions do not affect another chapter or the live game; test quota failure and two-window valid-storage conflicts with downloadable session work; measure response near 200 discussions, 50 messages per discussion and the combined 2 MB limit. Names/roles are self-reported; there is no hosted sync or access control. No manual result is claimed by the automated suite.
