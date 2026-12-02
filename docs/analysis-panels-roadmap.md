# Analysis and learning feature delivery

Updated December 1, 2026. This is the current delivery status for the feature comparison plan; [the usage guide](user/ANALYSIS_WORKFLOW.md) describes user workflows, limits, backups, and engine compatibility. [README](../README.md) is the entry point. In-app Help → Analysis Tools and each panel's expandable instructions describe the same features.

Earlier implementation notes are retained in the [delivery history](archive/ANALYSIS_PANELS_DELIVERY_HISTORY.md). Statements there describe their original delivery dates; this page and the usage guide describe current behavior.

## Delivered in priority order

1. **Reliable game records.** KIF/CSA use library-backed serialization and parsing, validating complete legal records. Custom roots and hands, supported comments/times/results, KIF branches, and application metadata round-trip. CSA remains single-line; JSON carries full app data. Result persistence preserves completed games without inventing an ending when only the outcome is known.
2. **Connected position navigation and analysis.** History, Evaluation, review, study nodes, and continuation playback select a shared analysis target independent of the live game. Dedicated analysis can search study/custom positions. Pinned selections survive new reports and native-window navigation. Forced-review graphs use pre-move best-search scores, with missing data left absent.
3. **Per-game analysis archives.** Finished/partial searches, legal lines, review checkpoints, notes, engine settings and reported metadata persist under a game identity. Archived data can be opened without launching engines. JSON game transfer, archive-only backup/merge, explicit previous-version recovery, corruption retention, and quota feedback are implemented. Limits: 100 searches, 10 reviews, 2 MB per game.
4. **Visual position editor.** Candidate Moves and Continuation Board provide palette placement, promotion, movement/removal/ownership tools, hands, turn selection, templates, undo/redo, and SFEN transfer. Validated diagrams go directly to analysis or a saved study root. One-king tsume is supported. The live game stays unchanged.
5. **Mistake retry exercises.** Reviewed moves with legal best lines become hidden-solution exercises, with board/USI answers, drops and promotions. Saved first moves work offline; alternatives use fresh equal-budget best/restricted comparisons with frozen settings and a 50 cp acceptance tolerance. Inconclusive checks are not wrong answers. Engine response playback, explicit solution reveal, assisted-attempt handling, saved personal exercises/progress, and training JSON backup/import are delivered. Practice exposes the library independently of a game. Limits: 100 exercises, 2 MB.

6. **Study organization and annotations.** Independent named studies and chapters, study tags/name filtering, chapter and sibling order, per-position bookmarks/tags/glyphs and saved colored arrows/circles are delivered. Legacy single-tree data migrates into a default chapter. Library JSON transfers all chapters and annotations; chapter JSON and per-root KIF remain supported. Main-owned native actions reject earlier chapter contexts. Limits: 20 studies, 20 chapters each, 10000 positions, 2 MB total.

7. **Opening and position exploration.** Study chapters can be repertoires for Sente, Gote, or both sides, with preferred/alternative move roles. The local explorer indexes saved positions across studies/chapters, matching board, turn and hands while ignoring move counters. It supports transpositions, pasted SFEN, metadata text/study/repertoire/bookmark filters, grouped saved continuations with source paths, and original-path selection for independent analysis. Metadata is retained in JSON; there is no external opening database, win-rate dataset, or engine book-format import.

8. **Richer search controls.** Dedicated Candidate Moves analysis now exposes time/depth/node budgets, controlled continuous (`go infinite`) runs, and selected legal root moves (including drops/promotions). Continuous runs use Stop or a 1–30 minute safety stop; depth/node runs retain their 60-second watchdog. Root restrictions cap MultiPV and incompatible replies fail explicitly. Native actions retain target guards; archived request settings preserve budgets and restrictions. Stop, safety, failure, and unmount retire owned engines even when reuse is enabled.

9. **Library and batch jobs.** Home → Game Library imports record files, pasted records and existing named local saves. Metadata/result/job-status filters and paginated selection support local collections. A persistent serial queue captures each engine configuration, saved options and budget, skips matching requests, and explicitly starts/resumes reviews or starting-position mate searches. Review checkpoints retain finished move pairs; interrupted pairs restart. Missing/changed engine configurations fail before launch; imported executable paths are never launched directly. Mate timeout/unsupported/failure remain inconclusive. Results are attached to game archives and portable game/library JSON. Reload/restore never starts engines. Limits: 200 games, 1000 jobs, 4096 moves per game, 8 MB.

10. **Specialist expansion — paired engine matches.** Home → Paired Engine Matches creates two-engine series with repeated SFEN roots, adjacent color-swapped legs, frozen A/B settings, existing matchup checks, serial execution, saved moves/clocks/outcomes, explicit pause/resume and completed-game skipping. Results count wins/losses/draws and points by engine identity, plus complete-pair counts. Rules include legal moves/mate, resignation, timeout, invalid moves, validated 27-point declarations, repetition/perpetual-check loss and explicit ply-limit draws. Infrastructure errors remain unscored. JSON series backup/restore, game JSON/KIF/CSA exports, read-only inspection, normal analysis opening and Game Library copy are delivered. Limits: 10 series, 200 retained games, 100 per series, 20 roots, 1024 plies, 8 MB. Broader leagues remain a separate future direction.

11. **Engine matchup settings check.** Two-AI starts compare captured effective settings before launch, offer reviewed per-game resource matching or intentional asymmetry, remember exact comparisons with reset/invalidation, and persist original settings plus startup diagnostics with games. This groundwork precedes broader specialist paired matches/leagues; see delivered behavior below.

12. **CSA network play.** Home → CSA Network Play connects one local USI engine to a standard CSA TCP server with explicit login, game-condition review, engine initialization before agreement, server-confirmed moves and authoritative clocks/results. Captures retain conditions, options, confirmed history, clocks and bounded diagnostics without credentials. Disconnect/failure preserves unscored partial records; reload/restore never reconnects or launches captured paths. Read-only inspection, analysis opening, completed-game library copy, JSON/KIF/CSA exports and validated archive backup/recovery are delivered. Limits: 50 games, 4096 moves per game, 8 MB. Search uses bounded per-move time without pondering. Direct/lobby/TLS extensions, compact positions and automatic rematch/reconnect remain outside this delivery. See the [CSA usage workflow](user/ANALYSIS_WORKFLOW.md#play-on-a-csa-server).

13. **Shared coaching studies.** Home → Shared Coaching Studies and in-game/native Studies and chapters support portable, attributed position discussions, independent replies, resolve/reopen status and preserved orphaned positions. A stable sharing identity and fixed original snapshot enable validated one-study add/merge, incoming-change previews, explicit conflict choices, stale-preview/context guards, duplicate detection and preservation of unrelated studies. Independent chapter edits/replies combine; same-chapter conflicts choose an entire chapter. Full library backups include coaching; chapter JSON/KIF do not. No engine or live game changes occur on import/navigation. Limits: 200 discussions per study, 50 messages each, 4000 characters per message, within the existing 2 MB library budget including original snapshots. Labels are self-reported; file exchange is manual, without accounts, ACLs, hosting or real-time synchronization. See [the coaching workflow](user/ANALYSIS_WORKFLOW.md#share-coaching-studies).

## Existing tools retained and connected

- Candidate Moves: up to five advertised MultiPV lines, score bounds/mate labels, captured roots, pinned previews, optional reusable engine process, conservative temporary options, and explicit release/idle cleanup.
- Continuation Board and Variation Tree: legal replay, board-based branch entry, drops/promotions, comments, sibling navigation, subtree removal, 20-edit undo, multi-root local study, validated study JSON, per-root branch-aware KIF, deliberate branch-as-game replacement with backup.
- Game Review: current game or selected study branch, same-root best-versus-restricted searches, frozen options, partial retention, loss filter, clickable and keyboard navigation.
- Mate Search: dedicated protocol, distinct outcomes, principal-line validation, custom target, exports, captured results.
- Engine Comparison: time/depth/node budgets, separate configurations, normalized score comparison, metrics/settings exports and latest-result restore.
- Engine Thinking: live telemetry, session search history, separate durable game archive. Clearing session history leaves archives intact.
- Evaluation and USI Monitor: shared-position selection and source labels, missing-score gaps, raw protocol diagnostics.
- Docked, floating, and native panel lifecycle, opacity preferences, menu shortcuts, Japanese/USI move labels, GIF replays, and beginner recognition practice.

## Remaining directions and acceptance

- Broader league/tournament schedules and standings beyond two-engine paired series.
- Hosted real-time coaching collaboration, accounts, permissions and live synchronization beyond portable file exchange.
- Native UI, real-engine, cross-platform and full-capacity library/series manual acceptance. Automated checks do not establish these observations.

## Engine matchup settings check — delivered behavior

The independently scoped matchup check was delivered before broader paired matches/leagues. Both AI players trigger the comparison before either playing engine launches, for Home starts and New Game. It shows original option names, sources and effective advertised-default/saved/per-game values. Full saved-plus-per-game maps are frozen and submitted explicitly; per-game overrides no longer discard unrelated saved settings. The backend's existing runtime-ID fallback remains intact.

Known thread/hash aliases align. Evaluation file/directory options, pondering, opening book and supported delay/overhead fields remain distinct. Empty network settings are uncertain rather than proof of missing evaluation; the backend checks explicitly configured paths relative to the engine's working directory without executing or downloading weights. File availability does not establish loading. Missing metadata/options or inspection are visible.

Warnings cover at least 2× thread/hash differences, missing/wrong-type evaluation paths, book/ponder/time differences, invalid bounds and no explicit options. Individual threads are compared with process-available logical CPUs. The coordinator does not send `go ponder` or `ponderhit`, so alternating thread allocations are not added as concurrent use. Combined hashes above 25% of physical memory are flagged; physical memory is not free memory and excludes engine/evaluation overhead. Physical-memory reporting is available on macOS/Linux; other platforms display unknown.

**Match settings** first presents and then stages common thread/hash values within both advertised integer ranges and known machine limits, using the lower current value when feasible. Both the original and adjusted comparison are reviewable before Play. It changes per-game submissions only. Network/book/timing edits use New Game → Engine Options. No compatible network is inferred from filenames or transferred between engines, and automatic compatible-weight discovery is not delivered.

**Play as is** records the deliberate choice. **Don't ask again for this pair** remembers the complete configuration/options/clocks/capacity/file-state comparison, including executable timestamps, with up to 20 remembered comparisons. Material changes invalidate it. Unknown option retrieval or failed inspection cannot be dismissed. Settings → Engines → Reset matchup reminders clears it. Submitted options are not proof of acceptance; startup must receive a distinct `readyok`, option transport failures abort startup, and bounded startup identity/diagnostic reports are retained and shown even for remembered comparisons.

**Engine matchup settings** on the game page exposes the original playing-engine capture and launch reports, separate from later analysis provenance. Game JSON and library backups preserve it; named KIF/CSA/SFEN saves preserve it only in local app metadata. External text formats do not carry this app-specific capture. Loading never reapplies these options or executes captured paths.

## Implementation and verification references

- Record interchange: `src/utils/gameFormats.ts` and `recordKif` game data.
- Shared selection: `src/utils/analysisWorkspace.ts`, `GamePage`, and `CandidateMovesHost`.
- Persistence: `analysisArchive.ts`, `analysisProvenance.ts`, `reviewPersistence.ts`, game save/load integration.
- Composition: `PositionEditor`, `positionEditor.ts`, and main-owned native actions.
- Training: `mistakeTraining.ts` utilities/store and USI coordinator, `useMistakeTraining`, `MistakePractice`, Game Review/native actions, and Practice route.
- Shared coaching: `coachingStudies.ts`, `studyContent.ts`, `CoachingStudies`, `CoachingStudiesPage`, and main-owned study actions.
- CSA networking: `csa_network.rs`, `csaProtocol.ts`, `csaSession.ts`, `csaGames.ts`, `csaNetworkRecord.ts`, and `CsaNetworkPage`.
- Paired series: `pairedMatches.ts`, `pairedMatchRunner.ts`, `pairedTransport.ts`, and `PairedMatchesPage`.
- Matchups: `engineMatchup.ts`, `matchupService.ts`, `EngineMatchupCheck`, `useMatchupCheck`, GamePage starts/persistence, and Rust inspection/handshake diagnostics.
- Game library/batch: `gameLibrary.ts`, `libraryBatch.ts`, `GameLibraryPage`, and checkpoint support in `gameReview.ts`.
- Exploration: `positionExplorer.ts`, `PositionExplorer`, study repertoire metadata, and main-owned source resolution.
- In-app documentation: `src/help/guides.ts`; external usage: `docs/user/ANALYSIS_WORKFLOW.md`.

Automated regression tests cover record round trips, independent selection, storage identity/corruption/quota handling, editor behavior, training grading/lifecycle, and native action validation. Run `npm test -- --run`, `npm run type-check`, and `npm run build`. Engine-backed execution requires Tauri and compatible installed engines. Manual platform coverage and observed engine restrictions are recorded in [native acceptance notes](testing/analysis-native-acceptance.md); automated tests do not establish native window rendering or Windows/Linux behavior.
