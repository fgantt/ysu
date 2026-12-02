import { useAnalysisArchive } from '../hooks/useAnalysisArchive';
import { analysisArchiveStore } from '../utils/analysisArchive';
import type { ArchiveOwner } from '../utils/analysisProvenance';
import { AnalysisArchivePanel, type ArchiveAction } from './AnalysisArchive';
import { recordSelection } from '../utils/analysisWorkspace';
import { PositionEditorLauncher } from './PositionEditor';
import { validatedEditorSfen, type PositionEditorAction } from '../utils/positionEditor';
import { useMistakeTraining } from '../hooks/useMistakeTraining';
import { createTrainingExercise } from '../utils/mistakeTraining';
import type { TrainingAction } from '../usi/mistakeTraining';
import { useStudyLibrary } from '../hooks/useStudyLibrary';
import { activeChapter, editStudyLibrary, replaceChapterTree, studyWorkspaceKey, type StudyLibraryAction } from '../utils/studyLibrary';
import { StudyManager } from './StudyManager';
import { PositionExplorer } from './PositionExplorer';
import { resolveExplorerReference, type ExplorerAction } from '../utils/positionExplorer';
import { analysisTarget, selectedRecordPly, selectedVariationId, selectionSfen } from '../utils/analysisWorkspace';
import { useThinkingHistory } from '../hooks/useThinkingHistory';
import { thinkingHistoryStore, type ThinkingAction } from '../utils/thinkingHistory';
import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { annotateVariation, commentVariation, parseVariationStudy, removeVariation, reorderVariation, saveVariation, variationPath, type VariationStudy } from '../utils/variationTree';
import { studyGameBranch, type StudyGameBranch } from '../utils/studyGame';
import { VariationTree, type VariationAction } from './VariationTree';
import { useAnalysisSession } from '../hooks/useAnalysisSession';
import { useMateSearch } from '../hooks/useMateSearch';
import { MateSearch } from './MateSearch';
import { useEngineComparison } from '../hooks/useEngineComparison';
import { EngineComparison } from './EngineComparison';
import type { ComparisonAction } from '../usi/engineComparison';
import { useGameReview } from '../hooks/useGameReview';
import { maxCandidates, type AnalysisAction } from '../usi/analysisSession';
import { reviewPositions, reviewSnapshotKey, type ReviewRecord, type ReviewRow, type ReviewState } from '../usi/gameReview';
import type { EngineConfig } from '../types/engine';
import { SECONDARY_VIEW_OPEN_EVENT, toggleSecondaryView, secondaryViews, useSecondaryViewShortcuts, type SecondaryView } from './SecondaryViewMenu';
import { CandidateMoves, type CandidatePayload } from './CandidateMoves';
import { ContinuationBoard, continuationKey, normalizeContinuation, type ContinuationState } from './ContinuationBoard';
import { AnalysisPanelHost, AUXILIARY_ACTION_EVENT, CONTINUATION_CONFIG, THINKING_CONFIG, REVIEW_CONFIG, COMPARISON_CONFIG, MATE_CONFIG, type AuxiliaryAction } from './AnalysisPanel';
import { EngineThinking } from './EngineThinking';
import { GameReview } from './GameReview';
import { focusSecondaryPanel, SecondaryPanelFrame } from './SecondaryPanelFrame';
import { useSecondaryWindowHost, type SecondaryWindowConfig } from '../hooks/useSecondaryWindow';

export const CANDIDATE_WINDOW_CONFIG: SecondaryWindowConfig = {
  label: 'candidate-monitor', panelId: 'candidates', route: '/monitor/candidates', queryKey: 'analysis',
  updateEvent: 'candidate-monitor:analysis', closeEvent: 'candidate-monitor:closed',
  boundsKey: 'shogi-candidate-window-bounds', title: 'Candidate Moves', errorNoun: 'candidate moves',
  defaultWidth: 760, defaultHeight: 760, minWidth: 420, minHeight: 300,
};
export const ANALYSIS_ACTION_EVENT = 'candidate-monitor:action';
interface Props { archiveOwner?: ArchiveOwner; selection?: ContinuationState | null; onSelectionChange?: (value: ContinuationState | null) => void; onReviewChange?: (value: ReviewState) => void; onLoadStudyGame?: (branch: StudyGameBranch) => void; onOpenUsi?: () => void; onOpenEvaluation?: () => void; record: ReviewRecord; engines: EngineConfig[]; payload: CandidatePayload; isVisible: boolean; onToggle: () => void; onDismiss: () => void }
export function CandidateMovesHost({ payload, engines, record, isVisible, onToggle, onDismiss, onOpenUsi, onOpenEvaluation, onLoadStudyGame, selection: sharedSelection, onSelectionChange, onReviewChange, archiveOwner }: Props) {
  const thinkingHistory = useThinkingHistory();
  const archiveSnapshot = useAnalysisArchive(archiveOwner);
  const [archiveError, setArchiveError] = useState('');
  const { state, onAction } = useAnalysisSession(engines, archiveOwner);
  const review = useGameReview(record, engines, archiveOwner);
  const training = useMistakeTraining(engines);
  useEffect(() => { onReviewChange?.(review.state); }, [review.state, onReviewChange]);
  const [localSelection, setLocalSelection] = useState<ContinuationState | null>(null);
  const selection = onSelectionChange ? sharedSelection ?? null : localSelection;
  const target = analysisTarget(selection, payload.currentSfen);
  const [targetError, setTargetError] = useState('');
  const lastHostSelection = useRef<ContinuationState | null>(null);
  const selectPosition = useCallback((value: ContinuationState | null) => {
    lastHostSelection.current = value;
    setTargetError('');
    if (onSelectionChange) onSelectionChange(value); else setLocalSelection(value);
  }, [onSelectionChange]);
  const mate = useMateSearch(engines, target.sfen, archiveOwner);
  const [mateVisible, setMateVisible] = useState(false);
  const dismissMate = useCallback(() => setMateVisible(false), []);
  const comparison = useEngineComparison(engines, target.sfen, archiveOwner);
  const [comparisonVisible, setComparisonVisible] = useState(false);
  const dismissComparison = useCallback(() => setComparisonVisible(false), []);
  const [continuation, setContinuation] = useState<ContinuationState | null>(null);
  const workspace = useStudyLibrary();
  const variationStudy = activeChapter(workspace.library).tree;
  const workspaceKey = studyWorkspaceKey(workspace.library);
  const setVariationStudy = (tree: VariationStudy) => workspace.commit(replaceChapterTree(workspace.library, tree));
  const [variationError, setVariationError] = useState('');
  const [explorerError, setExplorerError] = useState('');
  const [variationHistory, setVariationHistory] = useState<VariationStudy[]>([]);
  const [detached, setDetached] = useState(false);
  const [thinkingVisible, setThinkingVisible] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(false);
  useEffect(() => {
    if (selection === lastHostSelection.current) return;
    setContinuation(selection);
    if (selection) setDetached(true);
  }, [selection]);
  const updateContinuation = useCallback((value: ContinuationState, select = true) => {
    if (!select && selection) return;
    const normalized = normalizeContinuation(value);
    if (!selectionSfen(normalized)) { setTargetError('The selected position cannot be replayed.'); return; }
    if (!normalized.context) {
      try {
        const positions = reviewPositions(record);
        const rootPly = positions.indexOf(normalized.rootSfen);
        if (rootPly >= 0 && positions.lastIndexOf(normalized.rootSfen) === rootPly) {
          normalized.context = { record: { initialSfen: record.initialSfen, moves: [...record.moves] }, rootPly };
        } else if (selection && selectionSfen(selection) === normalized.rootSfen) {
          const context = selection.context;
          const contextRecord = context ? context.record : { initialSfen: selection.rootSfen, moves: [] };
          const moves = [...contextRecord.moves.slice(0, context?.rootPly ?? 0), ...selection.moves.slice(0, selection.step)];
          normalized.context = { record: { initialSfen: contextRecord.initialSfen, moves }, rootPly: moves.length };
        }
      } catch { /* Arbitrary captured positions still support independent analysis. */ }
    }
    if (select) normalized.pinned = true;
    setContinuation(normalized);
    if (select) selectPosition(normalized);
  }, [record, selection, selectPosition]);
  const followLive = useCallback(() => { selectPosition(null); setContinuation(null); }, [selectPosition]);
  const detach = useCallback(() => { setContinuation(value => value ? { ...value, pinned: true } : value); setDetached(true); }, []);
  const dismissContinuation = useCallback(() => setDetached(false), []);
  const dismissReview = useCallback(() => setReviewVisible(false), []);
  const dismissThinking = useCallback(() => setThinkingVisible(false), []);
  const embed = useCallback(() => {
    setDetached(false);
    void WebviewWindow.getByLabel(CONTINUATION_CONFIG.label).then(win => win?.close()).catch(console.error);
  }, []);
  const displayedStudy = selection ? { ...variationStudy, selectedId: selectedVariationId(variationStudy, selection) } : variationStudy;
  const selectedPath = displayedStudy.selectedId ? variationPath(displayedStudy, displayedStudy.selectedId) : null;
  const selectedNode = selectedPath?.at(-1);
  const annotationTarget = selectedNode && continuation && selectedNode.sfen === selectionSfen(continuation) ? { id: selectedNode.id, sfen: selectedNode.sfen, marks: selectedNode.marks ?? [] } : undefined;
  const reviewPly = review.state.record ? selectedRecordPly(selection, review.state.record) : undefined;
  const reviewSelection = selection ? { ply: reviewPly === undefined ? null : reviewPly + 1,
    best: selection.reviewSelection?.snapshot === reviewSnapshotKey(review.state) && selection.reviewSelection.best } : undefined;
  const branchRecord = selectedPath ? { initialSfen: selectedPath[0].sfen, moves: selectedPath.slice(1).map(node => node.move!) } : undefined;
  const startReview = (engineId: string, seconds: number, scope?: 'game' | 'branch') => {
    if (scope === 'branch' && !branchRecord?.moves.length) return;
    review.start(engineId, seconds, scope === 'branch' ? branchRecord : record);
  };
  const analysisPayload: CandidatePayload = {
    explorerError,
    annotationTarget,
    training: { state: training.state, library: training.library, error: training.error, engines, pieceThemeType: payload.pieceThemeType, boardBackground: payload.boardBackground },
    ...payload, studyLibrary: workspace.library, studyWorkspaceKey: workspaceKey, analysisArchive: archiveSnapshot, archiveError, analysisTarget: target, targetError, reviewSelection, canLoadStudyGame: Boolean(onLoadStudyGame), analysis: state, mate: { state: mate.state, capabilities: mate.capabilities, engines: engines.filter(engine => engine.enabled).map(engine => ({ id: engine.id, name: engine.display_name || engine.name })) }, comparison: { state: comparison.state, engines: engines.filter(engine => engine.enabled).map(engine => ({ id: engine.id, name: engine.display_name || engine.name, maxCandidates: maxCandidates(engine) })) }, variationStudy: displayedStudy, variationError: variationError || workspace.error, variationCanUndo: variationHistory.length > 0,
    review: { state: review.state, record, branch: branchRecord, engines: engines.map(({ id, name, display_name, enabled, is_favorite }) => ({ id, name, display_name, enabled, is_favorite })) }, continuation, continuationDetached: detached,
    searches: state.search ? [state.search] : payload.searches,
    engineNames: { ...payload.engineNames, ...(state.search ? { [state.search.engineId]: state.engineName ?? 'Analysis engine' } : {}) },
    analysisEngines: engines.filter(engine => engine.enabled).map(engine => ({ id: engine.id, name: engine.display_name || engine.name, maxCandidates: maxCandidates(engine) })),
  };
  const extraSearches = [review.state.search, ...comparison.state.sides.map(side => side.search)].filter((search): search is NonNullable<typeof search> => Boolean(search));
  const thinkingPayload = {
    ...analysisPayload, thinkingHistory, searches: [...payload.searches, ...(state.search ? [state.search] : []), ...extraSearches], engineNames: {
      ...analysisPayload.engineNames,
      ...(review.state.search ? { [review.state.search.engineId]: review.state.engineName ?? 'Review engine' } : {}),
      ...Object.fromEntries(comparison.state.sides.flatMap((side, index) => side.search ? [[side.search.engineId, comparison.state.engines?.[index].name ?? 'Comparison engine']] : [])),
    },
  };
  const thinkingAction = (action: ThinkingAction) => {
    if (action.type === 'thinking-clear') thinkingHistoryStore.clearFinished();
    else {
      const entry = thinkingHistoryStore.getSnapshot().find(item => item.id === action.id);
      const line = entry?.search.lines.find(item => item.rank === action.rank);
      if (entry && line) {
        updateContinuation({ rootSfen: entry.search.rootSfen, moves: [...line.moves], step: 0, pinned: true, source: `${entry.engineName} · Search history candidate ${line.rank}` });
        setDetached(true);
      }
    }
  };
  const previewReview = useCallback((row: ReviewRow, best: boolean) => {
    updateContinuation({ context: review.state.record ? { record: review.state.record, rootPly: row.ply - 1 } : undefined, reviewSelection: { snapshot: reviewSnapshotKey(review.state), ply: row.ply, best }, rootSfen: row.rootSfen, moves: best ? [...row.bestLine] : row.playedLine?.length ? [...row.playedLine] : [row.move], step: 0, pinned: true, source: `Review move ${row.ply} · ${best ? 'Engine line' : 'Played move'}` });
    setDetached(true);
  }, [updateContinuation, review.state]);
  const retryReview = (row: ReviewRow) => {
    try { training.open(createTrainingExercise(review.state, row, archiveOwner?.gameId)); setTargetError(''); }
    catch (error) { setTargetError(error instanceof Error ? error.message : 'This move cannot be retried.'); }
  };
  const variationAction = (action: VariationAction) => {
    try {
      if (action.workspaceKey !== undefined && action.workspaceKey !== workspaceKey) throw new Error('The active study or chapter changed. Reopen its controls before editing.');
      if (action.type === 'variation-load-game') {
        if (!onLoadStudyGame) throw new Error('Study game loading is unavailable.');
        const branch = studyGameBranch(displayedStudy, action.id);
        if (displayedStudy.selectedId !== action.id || branch.key !== action.key) throw new Error('The selected branch changed. Select it again before loading.');
        onLoadStudyGame(branch);
        setVariationError('');
        return;
      }
      let next = displayedStudy;
      if (action.type === 'variation-undo') { next = variationHistory.at(-1) ?? next; setVariationHistory(values => values.slice(0, -1)); }
      else if (action.type === 'variation-save' && continuation) next = saveVariation(next, continuation.rootSfen, continuation.moves, continuation.source);
      else if (action.type === 'variation-add' && continuation) next = saveVariation(next, continuation.rootSfen, [...continuation.moves.slice(0, continuation.step), action.move], 'Manual branch');
      else if (action.type === 'variation-board-add') {
        if (!continuation || continuation.rootSfen !== action.rootSfen || JSON.stringify(continuation.moves.slice(0, continuation.step)) !== JSON.stringify(action.prefix)) throw new Error('The preview changed. Select your move again.');
        next = saveVariation(next, action.rootSfen, [...action.prefix, action.move], 'Board branch');
      }
      else if (action.type === 'variation-comment') next = commentVariation(next, action.id, action.comment);
      else if (action.type === 'variation-annotate') {
        const node = variationPath(next, action.id)?.at(-1);
        if (next.selectedId !== action.id || !node || node.sfen !== action.sfen) throw new Error('The selected saved position changed. Select it again before annotating.');
        next = annotateVariation(next, action.id, action.annotations);
      }
      else if (action.type === 'variation-reorder') next = reorderVariation(next, action.id, action.offset);
      else if (action.type === 'variation-remove') next = removeVariation(next, action.id);
      else if (action.type === 'variation-import') next = parseVariationStudy(action.text);
      else if (action.type === 'variation-select' && variationPath(next, action.id)) next = { ...next, selectedId: action.id };
      setVariationStudy(next);
      const path = next.selectedId ? variationPath(next, next.selectedId) : null;
      if (path) updateContinuation({ rootSfen: path[0].sfen, moves: path.slice(1).map(node => node.move!), step: path.length - 1, pinned: true, source: path.at(-1)?.source ?? 'Saved variation' });
      if (next !== variationStudy && action.type !== 'variation-select' && action.type !== 'variation-undo') setVariationHistory(values => [...values.slice(-19), variationStudy]);
      setVariationError('');
    } catch (error) { setVariationError(error instanceof Error ? error.message : 'Could not update the study.'); }
  };
  const libraryAction = (action: StudyLibraryAction) => {
    try {
      const next = editStudyLibrary(workspace.library, action);
      workspace.commit(next, action.type === 'study-library-import');
      if (studyWorkspaceKey(next) !== workspaceKey || action.type === 'study-library-import' || action.type === 'study-coaching-open' || action.type === 'study-coaching-import') {
        setVariationHistory([]);
        const tree = activeChapter(next).tree;
        const path = tree.selectedId ? variationPath(tree, tree.selectedId) : null;
        if (path) updateContinuation({ rootSfen: path[0].sfen, moves: path.slice(1).map(node => node.move!), step: path.length - 1, pinned: true, source: 'Saved chapter' });
        else followLive();
      }
      setVariationError('');
    } catch (error) { setVariationError(error instanceof Error ? error.message : 'Could not update the study library.'); }
  };
  const explorerAction = (action: ExplorerAction) => {
    try {
      const resolved = resolveExplorerReference(workspace.library, action.reference);
      workspace.commit(resolved.library);
      if (studyWorkspaceKey(resolved.library) !== workspaceKey) setVariationHistory([]);
      updateContinuation({ rootSfen: resolved.rootSfen, moves: resolved.moves, step: resolved.moves.length, pinned: true, source: resolved.source });
      setDetached(true); setExplorerError(''); setVariationError('');
    } catch (cause) { setExplorerError(cause instanceof Error ? cause.message : 'This saved position could not be opened.'); }
  };
  const archiveAction = (action: ArchiveAction) => {
    try {
      if (!archiveOwner || action.gameId !== archiveOwner.gameId) throw new Error('This archive belongs to an earlier game. Reopen its saved record first.');
      const archive = analysisArchiveStore.getSnapshot(archiveOwner).archive;
      if (action.type === 'archive-notes') analysisArchiveStore.editNotes(archiveOwner, action.notes, action.expected);
      else if (action.type === 'archive-search-note') analysisArchiveStore.editNotes(archiveOwner, action.notes, action.expected, action.id);
      else if (action.type === 'archive-remove') analysisArchiveStore.remove(archiveOwner, action.id, action.kind);
      else if (action.type === 'archive-import') analysisArchiveStore.importArchive(archiveOwner, action.text);
      else if (action.type === 'archive-recover') analysisArchiveStore.recover(archiveOwner);
      else if (action.type === 'archive-preview') {
        const entry = archive.searches.find(value => value.id === action.id);
        const line = entry?.search.lines.find(value => value.rank === action.rank);
        if (!entry || !line) throw new Error('This archived result is no longer available.');
        updateContinuation({ rootSfen: entry.search.rootSfen, moves: [...line.moves], step: 0, pinned: true, source: `${entry.engineName} · Archived candidate ${line.rank}` });
        setDetached(true);
      } else if (action.type === 'archive-review') {
        const entry = archive.reviews.find(value => value.id === action.id);
        if (!entry?.state.record || !review.restoreSaved(entry.state)) throw new Error('Stop the current review before opening another saved result.');
        updateContinuation(recordSelection(entry.state.record, 0, 'Saved review'));
        setReviewVisible(true); setDetached(true);
      }
      setArchiveError('');
    } catch (error) { setArchiveError(error instanceof Error ? error.message : 'Could not update saved analysis.'); }
  };
  const positionAction = (action: PositionEditorAction) => {
    try {
      if (action.gameId !== archiveOwner?.gameId) throw new Error('This editor draft belongs to an earlier game. Reopen the editor for this game.');
      if (!['analysis', 'study'].includes(action.destination)) throw new Error('Choose analysis or study for the edited position.');
      const sfen = validatedEditorSfen(action.sfen);
      if (action.destination === 'study') {
        if (action.workspaceKey !== undefined && action.workspaceKey !== workspaceKey) throw new Error('The active study or chapter changed. Reopen the editor before saving this diagram.');
        const next = saveVariation(variationStudy, sfen, [], 'Position editor');
        setVariationHistory(values => [...values.slice(-19), variationStudy]);
        setVariationStudy(next); setVariationError('');
      }
      updateContinuation({ rootSfen: sfen, moves: [], step: 0, pinned: true, source: 'Position editor' });
      setDetached(true); setTargetError('');
    } catch (error) { setTargetError(error instanceof Error ? error.message : 'Could not use the edited position.'); }
  };
  const analysisHandler = useRef<(action: AnalysisAction) => void>(() => {});
  analysisHandler.current = action => {
    if (action.type === 'start' && (!target.sfen || action.rootSfen !== target.sfen || (action.targetKey !== undefined && action.targetKey !== target.key))) {
      setTargetError('The selected analysis position changed. Start the search again.'); return;
    }
    setTargetError('');
    onAction(action);
  };
  const handleAnalysisAction = useCallback((action: AnalysisAction) => analysisHandler.current(action), []);
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<AnalysisAction>(ANALYSIS_ACTION_EVENT, event => analysisHandler.current(event.payload)).then(fn => { if (disposed) fn(); else unlisten = fn; }).catch(console.error);
    return () => { disposed = true; unlisten?.(); };
  }, []);
  const auxiliaryHandler = useRef<(action: AuxiliaryAction) => void>(() => {});
  auxiliaryHandler.current = action => {
    if (action.type === 'training-create') {
      const row = review.state.rows.find(item => item.ply === action.ply);
      if (row && row.rootSfen === action.rootSfen && action.snapshot === reviewSnapshotKey(review.state) && action.gameId === archiveOwner?.gameId && !['running', 'stopping'].includes(review.state.status)) retryReview(row);
    }
    else if (action.type.startsWith('training-')) training.onAction(action as TrainingAction);
    else if (action.type === 'explorer-open') explorerAction(action);
    else if (action.type.startsWith('study-') || action.type.startsWith('chapter-')) libraryAction(action as StudyLibraryAction);
    else if (action.type === 'position-editor-use') positionAction(action);
    else if (action.type.startsWith('archive-')) archiveAction(action as ArchiveAction);
    else if (action.type === 'thinking-clear' || action.type === 'thinking-preview') thinkingAction(action);
    else if (action.type === 'mate-start' || action.type === 'mate-stop') mate.onAction(action);
    else if (action.type === 'comparison-start' || action.type === 'comparison-stop') comparison.onAction(action as ComparisonAction);
    else if (action.type.startsWith('variation-')) variationAction(action as VariationAction);
    else if (action.type === 'continuation-step' && continuation && (!action.key || action.key === continuationKey(continuation))) updateContinuation({ ...continuation, step: action.step });
    else if (action.type === 'follow-live') followLive();
    else if (action.type === 'continuation-embed') embed();
    else if (action.type === 'continuation-detach') detach();
    else if (action.type === 'continuation-change' && (action.expectedKey === undefined || action.expectedKey === (continuation ? continuationKey(continuation) : null))) updateContinuation(action.value, action.select !== false);
    else if (action.type === 'review-start') startReview(action.engineId, action.seconds, action.scope);
    else if (action.type === 'review-stop') review.stop();
    else if (action.type === 'review-preview') {
      const row = review.state.rows.find(value => value.ply === action.ply);
      if (row && row.rootSfen === action.rootSfen && action.snapshot === reviewSnapshotKey(review.state) && (!action.best || row.bestLine.length > 0)) previewReview(row, action.best);
    }
  };
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<AuxiliaryAction>(AUXILIARY_ACTION_EVENT, event => auxiliaryHandler.current(event.payload)).then(fn => { if (disposed) fn(); else unlisten = fn; }).catch(console.error);
    return () => { disposed = true; unlisten?.(); };
  }, []);

  const { poppedOut, error, popOut } = useSecondaryWindowHost(CANDIDATE_WINDOW_CONFIG, analysisPayload, onDismiss, () => { if (!isVisible) onToggle(); }, { visible: isVisible, onShow: onToggle });
  const openView = (view: SecondaryView) => {
    const focusWindow = (label: string) => void WebviewWindow.getByLabel(label).then(async win => { if (win) { await win.show(); await win.setFocus(); } }).catch(console.error);
    if (view === 'usi') { focusSecondaryPanel('usi-monitor'); onOpenUsi?.(); focusWindow('usi-monitor'); return; }
    if (view === 'evaluation') { focusSecondaryPanel('evaluation'); onOpenEvaluation?.(); focusWindow('evaluation-monitor'); return; }
    if (view === 'candidates') { focusSecondaryPanel('candidates'); if (poppedOut) void popOut(); else if (!isVisible) onToggle(); return; }
    if (view === 'continuation') detach();
    else if (view === 'mate') setMateVisible(true);
    else if (view === 'comparison') setComparisonVisible(true);
    else if (view === 'thinking') setThinkingVisible(true);
    else if (view === 'review') setReviewVisible(true);
    const config = { continuation: CONTINUATION_CONFIG, mate: MATE_CONFIG, comparison: COMPARISON_CONFIG, thinking: THINKING_CONFIG, review: REVIEW_CONFIG }[view];
    focusSecondaryPanel(config.label);
    void WebviewWindow.getByLabel(config.label).then(async win => { if (win) { await win.show(); await win.setFocus(); } }).catch(console.error);
  };
  const available = (view: SecondaryView) => view === 'usi' ? Boolean(onOpenUsi) : view === 'evaluation' ? Boolean(onOpenEvaluation) : true;
  useSecondaryViewShortcuts(toggleSecondaryView, available);
  useEffect(() => {
    const open = (event: Event) => {
      const view = (event as CustomEvent<SecondaryView>).detail;
      if (secondaryViews.some(([id]) => id === view) && available(view)) openView(view);
    };
    window.addEventListener(SECONDARY_VIEW_OPEN_EVENT, open);
    return () => window.removeEventListener(SECONDARY_VIEW_OPEN_EVENT, open);
  });
  return <>
    <section hidden={poppedOut || !isVisible} className="secondary-panel-dock" aria-label="Candidate Moves panel">

              <SecondaryPanelFrame id="candidates" active={isVisible && !poppedOut}>{(floating, dock) =>
          <CandidateMoves payload={analysisPayload} onPositionAction={positionAction} onArchiveAction={archiveAction} onAnalysisAction={handleAnalysisAction} onContinuationChange={updateContinuation} onFollowLive={followLive} onDetachContinuation={detach} onEmbedContinuation={embed} isVisible onToggle={onToggle} onDock={floating ? dock : undefined} onPopOut={() => void popOut()} />
        }</SecondaryPanelFrame>
      {error && <p role="alert">{error}</p>}
    </section>
    <AnalysisPanelHost visible={detached} onReturn={detach} config={CONTINUATION_CONFIG} payload={analysisPayload} onDismiss={dismissContinuation}>
      <StudyManager library={workspace.library} onAction={libraryAction} />
      <PositionExplorer library={workspace.library} targetSfen={target.sfen} error={explorerError} onAction={explorerAction} />
      <button onClick={embed}>Reattach to Candidate Moves</button>{continuation && <ContinuationBoard annotationTarget={annotationTarget} onAnnotate={marks => annotationTarget && variationAction({ type: 'variation-annotate', id: annotationTarget.id, sfen: annotationTarget.sfen, annotations: { marks }, workspaceKey })} value={continuation} onAddMove={move => variationAction({ type: 'variation-board-add', ...move, workspaceKey })} onStep={step => updateContinuation({ ...continuation, step })} pieceThemeType={payload.pieceThemeType} boardBackground={payload.boardBackground} />}
      <PositionEditorLauncher workspaceKey={workspaceKey} initialSfen={target.sfen} gameId={archiveOwner?.gameId} pieceThemeType={payload.pieceThemeType} onAction={positionAction} />
      {targetError && <p role="alert">{targetError}</p>}
      {archiveSnapshot && <AnalysisArchivePanel snapshot={archiveSnapshot} error={archiveError} onAction={archiveAction} />}
      <VariationTree workspaceKey={workspaceKey} canLoadGame={Boolean(onLoadStudyGame)} study={displayedStudy} continuation={continuation} error={variationError || workspace.error} canUndo={variationHistory.length > 0} onAction={variationAction} />
    </AnalysisPanelHost>
    <AnalysisPanelHost visible={thinkingVisible} onReturn={() => setThinkingVisible(true)} config={THINKING_CONFIG} payload={thinkingPayload} onDismiss={dismissThinking}><EngineThinking payload={thinkingPayload} onHistoryAction={thinkingAction} onArchiveAction={archiveAction} /></AnalysisPanelHost>
    <AnalysisPanelHost visible={mateVisible} onReturn={() => setMateVisible(true)} config={MATE_CONFIG} payload={analysisPayload} onDismiss={dismissMate}>
      <MateSearch state={mate.state} engines={analysisPayload.mate!.engines} capabilities={mate.capabilities} currentSfen={target.sfen} targetLabel={target.label} onAction={mate.onAction} onPreview={value => { updateContinuation(value); setDetached(true); }} />
    </AnalysisPanelHost>
    <AnalysisPanelHost visible={comparisonVisible} onReturn={() => setComparisonVisible(true)} config={COMPARISON_CONFIG} payload={analysisPayload} onDismiss={dismissComparison}>
      <EngineComparison state={comparison.state} engines={analysisPayload.comparison!.engines} currentSfen={target.sfen} targetLabel={target.label} onAction={comparison.onAction} onPreview={value => { updateContinuation(value); setDetached(true); }} />
    </AnalysisPanelHost>
    <AnalysisPanelHost visible={reviewVisible} onReturn={() => setReviewVisible(true)} config={REVIEW_CONFIG} payload={analysisPayload} onDismiss={dismissReview}>
      <GameReview training={analysisPayload.training} onTrainingAction={training.onAction} onRetry={retryReview} selection={reviewSelection} state={review.state} record={record} branch={branchRecord} engines={engines} onStart={startReview} onStop={review.stop} onPreview={previewReview} />
    </AnalysisPanelHost>
  </>;
}
