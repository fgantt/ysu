# Analysis and learning feature delivery

Updated November 28, 2026. This is the current delivery status for the feature comparison plan; [the usage guide](user/ANALYSIS_WORKFLOW.md) describes user workflows, limits, backups, and engine compatibility. [README](../README.md) is the entry point. In-app Help → Analysis Tools and each panel's expandable instructions describe the same features.

Earlier implementation notes are retained in the [delivery history](archive/ANALYSIS_PANELS_DELIVERY_HISTORY.md). Statements there describe their original delivery dates; this page and the usage guide describe current behavior.

## Delivered in priority order

1. **Reliable game records.** KIF/CSA use library-backed serialization and parsing, validating complete legal records. Custom roots and hands, supported comments/times/results, KIF branches, and application metadata round-trip. CSA remains single-line; JSON carries full app data. Result persistence preserves completed games without inventing an ending when only the outcome is known.
2. **Connected position navigation and analysis.** History, Evaluation, review, study nodes, and continuation playback select a shared analysis target independent of the live game. Dedicated analysis can search study/custom positions. Pinned selections survive new reports and native-window navigation. Forced-review graphs use pre-move best-search scores, with missing data left absent.
3. **Per-game analysis archives.** Finished/partial searches, legal lines, review checkpoints, notes, engine settings and reported metadata persist under a game identity. Archived data can be opened without launching engines. JSON game transfer, archive-only backup/merge, explicit previous-version recovery, corruption retention, and quota feedback are implemented. Limits: 100 searches, 10 reviews, 2 MB per game.
4. **Visual position editor.** Candidate Moves and Continuation Board provide palette placement, promotion, movement/removal/ownership tools, hands, turn selection, templates, undo/redo, and SFEN transfer. Validated diagrams go directly to analysis or a saved study root. One-king tsume is supported. The live game stays unchanged.
5. **Mistake retry exercises.** Reviewed moves with legal best lines become hidden-solution exercises, with board/USI answers, drops and promotions. Saved first moves work offline; alternatives use fresh equal-budget best/restricted comparisons with frozen settings and a 50 cp acceptance tolerance. Inconclusive checks are not wrong answers. Engine response playback, explicit solution reveal, assisted-attempt handling, saved personal exercises/progress, and training JSON backup/import are delivered. Practice exposes the library independently of a game. Limits: 100 exercises, 2 MB.

6. **Study organization and annotations.** Independent named studies and chapters, study tags/name filtering, chapter and sibling order, per-position bookmarks/tags/glyphs and saved colored arrows/circles are delivered. Legacy single-tree data migrates into a default chapter. Library JSON transfers all chapters and annotations; chapter JSON and per-root KIF remain supported. Main-owned native actions reject earlier chapter contexts. Limits: 20 studies, 20 chapters each, 10000 positions, 2 MB total.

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


7. **Opening and position exploration:** local repertoires and position search; move statistics require a real identified dataset.
8. **Richer search controls:** expose existing depth/node infrastructure more broadly; controlled unlimited and selected-move analysis.
9. **Library and batch jobs:** search/filter imported games, queue reviews and tsume, skip finished work and resume interrupted jobs.
10. **Specialist expansion:** choose according to audience—shared coaching studies, paired matches/leagues, or CSA networking. Record-format support does not imply CSA networking.

## Implementation and verification references

- Record interchange: `src/utils/gameFormats.ts` and `recordKif` game data.
- Shared selection: `src/utils/analysisWorkspace.ts`, `GamePage`, and `CandidateMovesHost`.
- Persistence: `analysisArchive.ts`, `analysisProvenance.ts`, `reviewPersistence.ts`, game save/load integration.
- Composition: `PositionEditor`, `positionEditor.ts`, and main-owned native actions.
- Training: `mistakeTraining.ts` utilities/store and USI coordinator, `useMistakeTraining`, `MistakePractice`, Game Review/native actions, and Practice route.
- In-app documentation: `src/help/guides.ts`; external usage: `docs/user/ANALYSIS_WORKFLOW.md`.

Automated regression tests cover record round trips, independent selection, storage identity/corruption/quota handling, editor behavior, training grading/lifecycle, and native action validation. Run `npm test -- --run`, `npm run type-check`, and `npm run build`. Engine-backed execution requires Tauri and compatible installed engines. Manual platform coverage and observed engine restrictions are recorded in [native acceptance notes](testing/analysis-native-acceptance.md); automated tests do not establish native window rendering or Windows/Linux behavior.
