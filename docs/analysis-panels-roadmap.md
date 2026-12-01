# Analysis and learning feature delivery

Updated November 29, 2026. This is the current delivery status for the feature comparison plan; [the usage guide](user/ANALYSIS_WORKFLOW.md) describes user workflows, limits, backups, and engine compatibility. [README](../README.md) is the entry point. In-app Help → Analysis Tools and each panel's expandable instructions describe the same features.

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

## Existing tools retained and connected

- Candidate Moves: up to five advertised MultiPV lines, score bounds/mate labels, captured roots, pinned previews, optional reusable engine process, conservative temporary options, and explicit release/idle cleanup.
- Continuation Board and Variation Tree: legal replay, board-based branch entry, drops/promotions, comments, sibling navigation, subtree removal, 20-edit undo, multi-root local study, validated study JSON, per-root branch-aware KIF, deliberate branch-as-game replacement with backup.
- Game Review: current game or selected study branch, same-root best-versus-restricted searches, frozen options, partial retention, loss filter, clickable and keyboard navigation.
- Mate Search: dedicated protocol, distinct outcomes, principal-line validation, custom target, exports, captured results.
- Engine Comparison: time/depth/node budgets, separate configurations, normalized score comparison, metrics/settings exports and latest-result restore.
- Engine Thinking: live telemetry, session search history, separate durable game archive. Clearing session history leaves archives intact.
- Evaluation and USI Monitor: shared-position selection and source labels, missing-score gaps, raw protocol diagnostics.
- Docked, floating, and native panel lifecycle, opacity preferences, menu shortcuts, Japanese/USI move labels, GIF replays, and beginner recognition practice.

## Remaining priorities



10. **Specialist expansion:** choose according to audience—shared coaching studies, paired matches/leagues, or CSA networking. Record-format support does not imply CSA networking.
11. **Engine matchup settings check:** before an engine-vs-engine game, compare effective settings, highlight resource/evaluation/book mismatches, offer deliberate adjustments or play-as-is, and retain both engines' settings with the game. Treat this as groundwork for trustworthy paired matches and leagues; it can be delivered independently of that larger feature. See the proposed scope below.

## Planned: engine matchup settings check

Requested November 29, 2026 after a reported engine-project matchup used very different thread/hash settings and an unset evaluation-file option without making those differences visible in the GUI. This feature is planned, not implemented. Matching configuration improves transparency and comparability; it does not guarantee equal engine strength or a statistically fair contest.

### Pre-game comparison

- Run when both players are AI, before starting either playing engine. Compare the effective combination of advertised defaults, saved configuration, and per-game overrides. Distinguish explicit values, defaults, unsupported settings, and unknown/unavailable values; an empty override object is not proof that an engine has no effective options.
- Show a side-by-side settings comparison, preserving each engine's original option names. Normalize known equivalents such as `Threads`/`USI_Threads` and `Hash`/`USI_Hash`; use explicit engine-aware mappings for evaluation files, pondering, books, `MoveOverhead`, and `NetworkDelay` rather than treating similarly named options as universally interchangeable.
- Include evaluation/network configuration and evidence of loading when available, thread count, hash size, pondering, opening-book behavior, clock/time controls, and overhead/delay settings. Highlight differences and explain their likely consequence without labeling the stronger engine or declaring the match fair.

### Warnings and uncertainty

- Flag an empty or missing evaluation-file setting when the engine is known to require an external network, an explicitly configured file that cannot be found, or a reported load failure. Empty paths alone do not establish that evaluation is missing: an engine may have embedded/default weights or use another evaluation method. Distinguish configured file, file availability, confirmed load, and unknown status.
- Warn about substantially different thread/hash allocations, mismatched book or pondering policies, and options that could not be loaded or applied. Define and test the resource-difference thresholds during implementation; show the underlying values regardless.
- If pondering is actually supported/enabled, warn when concurrent search allocations exceed the machine's reported CPU capacity. Show the capacity source and uncertainty; equal thread counts in alternating searches do not necessarily imply CPU contention. Account for memory feasibility as well as each engine's advertised bounds.
- Flag a launch path that would send no explicit options and explain which defaults would remain in effect. Treat failure to retrieve settings separately from an intentional choice to use defaults.

### User choices

- **Match settings:** first show the proposed per-game changes. Choose shared thread/hash values within both engines' supported ranges and available resources, retaining engine-specific option names. If there is no compatible common value, explain that instead of silently clamping to different values. Make book/ponder policy and time-related differences reviewable. Keep saved global configurations unchanged unless the user separately chooses to save them.
- For a known compatible evaluation file, offer the detected file with its engine association and a chance to change it. Do not guess network compatibility from a filename, copy one engine's network to another, or silently download weights. Unresolved evaluation warnings remain visible after resource matching.
- **Play as is:** retain the chosen settings and allow intentional asymmetric experiments.
- **Don't ask again for this pair:** remember the choice for the two engine configurations and the settings/capabilities being compared. Make it reversible in settings and invalidate it when material engine/version/options changes alter the matchup. A dismissed comparison must not suppress engine-start or evaluation-load failures.

### Game provenance and acceptance

- Save both playing engines' reported identity/version, relevant paths, advertised defaults, effective options submitted at launch, per-game overrides, time controls, pre-game warnings, and the user's decision with the game. Record any available application/load diagnostics separately; submitted settings are not proof that the engine accepted them or loaded a network.
- Make the captured settings inspectable from a saved game and include them in portable game JSON. Keep original matchup settings distinct from engines/settings used for later game review; applying captured settings to a new run must be an explicit action.
- Test alias mapping, override precedence, missing metadata/options, embedded/default evaluation, missing/incompatible networks, option bounds, same-engine/different-configuration pairs, pondering contention, preference invalidation, play-as-is, unchanged global settings, and settings persistence/export. Verify the real start-game path as well as any future league/batch entry point.
- Existing integration points: `StartGameModal.tsx` already selects both engines and holds temporary per-player options; `GamePage.tsx` launches playing engines with those options; `src-tauri/src/engine_validator.rs` reads advertised option metadata. Audit actual option resolution and launch behavior before implementing the comparison, including the reported no-options case.

## Implementation and verification references

- Record interchange: `src/utils/gameFormats.ts` and `recordKif` game data.
- Shared selection: `src/utils/analysisWorkspace.ts`, `GamePage`, and `CandidateMovesHost`.
- Persistence: `analysisArchive.ts`, `analysisProvenance.ts`, `reviewPersistence.ts`, game save/load integration.
- Composition: `PositionEditor`, `positionEditor.ts`, and main-owned native actions.
- Training: `mistakeTraining.ts` utilities/store and USI coordinator, `useMistakeTraining`, `MistakePractice`, Game Review/native actions, and Practice route.
- Game library/batch: `gameLibrary.ts`, `libraryBatch.ts`, `GameLibraryPage`, and checkpoint support in `gameReview.ts`.
- Exploration: `positionExplorer.ts`, `PositionExplorer`, study repertoire metadata, and main-owned source resolution.
- In-app documentation: `src/help/guides.ts`; external usage: `docs/user/ANALYSIS_WORKFLOW.md`.

Automated regression tests cover record round trips, independent selection, storage identity/corruption/quota handling, editor behavior, training grading/lifecycle, and native action validation. Run `npm test -- --run`, `npm run type-check`, and `npm run build`. Engine-backed execution requires Tauri and compatible installed engines. Manual platform coverage and observed engine restrictions are recorded in [native acceptance notes](testing/analysis-native-acceptance.md); automated tests do not establish native window rendering or Windows/Linux behavior.
