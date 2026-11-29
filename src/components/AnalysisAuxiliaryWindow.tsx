import { AnalysisArchivePanel } from './AnalysisArchive';
import { PositionEditorLauncher } from './PositionEditor';
import { StudyManager } from './StudyManager';
import { PositionExplorer } from './PositionExplorer';
import { emitTo } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useDynamicTheme } from '../hooks/useDynamicTheme';
import { returnSecondaryWindow, readSecondaryWindowPayload, useSecondaryWindow } from '../hooks/useSecondaryWindow';
import { AnalysisPanel, AUXILIARY_ACTION_EVENT, CONTINUATION_CONFIG, THINKING_CONFIG, REVIEW_CONFIG, COMPARISON_CONFIG, MATE_CONFIG } from './AnalysisPanel';
import { emptyStudy } from '../utils/variationTree';
import { VariationTree } from './VariationTree';
import { ContinuationBoard, continuationKey } from './ContinuationBoard';
import { MateSearch } from './MateSearch';
import { EngineComparison } from './EngineComparison';
import { reviewSnapshotKey } from '../usi/gameReview';
import { GameReview } from './GameReview';
import { EngineThinking } from './EngineThinking';
import type { CandidatePayload } from './CandidateMoves';
import './UsiMonitor.css';
import '../styles/themes.css';

export function AnalysisAuxiliaryWindow({ kind }: { kind: 'thinking' | 'continuation' | 'review' | 'comparison' | 'mate' }) {
  useDynamicTheme();
  const config = kind === 'mate' ? MATE_CONFIG : kind === 'comparison' ? COMPARISON_CONFIG : kind === 'thinking' ? THINKING_CONFIG : kind === 'review' ? REVIEW_CONFIG : CONTINUATION_CONFIG;
  const payload = useSecondaryWindow(config, readSecondaryWindowPayload<CandidatePayload>('state', { searches: [], engineNames: {}, currentSfen: '' }));
  const reviewSnapshot = payload.review ? reviewSnapshotKey(payload.review.state) : '';
  const close = () => { void getCurrentWindow().close(); };
  return <main className="usi-monitor-window"><AnalysisPanel title={config.title} externalWindow onDock={() => void returnSecondaryWindow(config).catch(console.error)} onClose={close}>
    {kind === 'mate' ? payload.mate ? <MateSearch state={payload.mate.state} engines={payload.mate.engines} capabilities={payload.mate.capabilities} targetLabel={payload.analysisTarget?.label} currentSfen={payload.analysisTarget?.sfen ?? payload.currentSfen}
      onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)}
      onPreview={value => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'continuation-change', value }).then(() => emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'continuation-detach' })).catch(console.error)}
    /> : <p>Waiting for mate search state.</p> : kind === 'comparison' ? payload.comparison ? <EngineComparison state={payload.comparison.state} engines={payload.comparison.engines} targetLabel={payload.analysisTarget?.label} currentSfen={payload.analysisTarget?.sfen ?? payload.currentSfen}
      onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)}
      onPreview={value => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'continuation-change', value }).then(() => emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'continuation-detach' })).catch(console.error)}
    /> : <p>Waiting for comparison state.</p> : kind === 'thinking' ? <EngineThinking payload={payload} onArchiveAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} onHistoryAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} /> : kind === 'review' ? payload.review ? <GameReview
      training={payload.training} onTrainingAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)}
      onRetry={row => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'training-create', ply: row.ply, rootSfen: row.rootSfen, snapshot: reviewSnapshot, gameId: payload.analysisArchive?.archive.gameId }).catch(console.error)}
      state={payload.review.state} selection={payload.reviewSelection} record={payload.review.record} branch={payload.review.branch} engines={payload.review.engines}
      onStart={(engineId, seconds, scope) => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'review-start', engineId, seconds, scope }).catch(console.error)}
      onStop={() => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'review-stop' }).catch(console.error)}
      onPreview={(row, best) => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'review-preview', ply: row.ply, best, rootSfen: row.rootSfen, snapshot: reviewSnapshot }).catch(console.error)}
    /> : <p>Waiting for the game snapshot.</p> : <>
      {payload.studyLibrary && <StudyManager library={payload.studyLibrary} onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} />}
      {payload.studyLibrary && <PositionExplorer library={payload.studyLibrary} targetSfen={payload.analysisTarget?.sfen ?? payload.currentSfen} error={payload.explorerError} onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} />}
      <button onClick={() => { void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'continuation-embed' }).then(close).catch(console.error); }}>Reattach to Candidate Moves</button>
      {payload.continuation && <ContinuationBoard annotationTarget={payload.annotationTarget} onAnnotate={marks => payload.annotationTarget && void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'variation-annotate', id: payload.annotationTarget.id, sfen: payload.annotationTarget.sfen, annotations: { marks }, workspaceKey: payload.studyWorkspaceKey }).catch(console.error)} onAddMove={move => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'variation-board-add', ...move, workspaceKey: payload.studyWorkspaceKey }).catch(console.error)} value={payload.continuation} pieceThemeType={payload.pieceThemeType} boardBackground={payload.boardBackground} onStep={step => void emitTo('main', AUXILIARY_ACTION_EVENT, { type: 'continuation-step', step, key: continuationKey(payload.continuation!) }).catch(console.error)} />}
      <PositionEditorLauncher workspaceKey={payload.studyWorkspaceKey} initialSfen={payload.analysisTarget?.sfen ?? payload.currentSfen} gameId={payload.analysisArchive?.archive.gameId} pieceThemeType={payload.pieceThemeType} onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} />
      {payload.targetError && <p role="alert">{payload.targetError}</p>}
      {payload.analysisArchive && <AnalysisArchivePanel snapshot={payload.analysisArchive} error={payload.archiveError} onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} />}
      <VariationTree workspaceKey={payload.studyWorkspaceKey} canLoadGame={payload.canLoadStudyGame} study={payload.variationStudy ?? emptyStudy()} continuation={payload.continuation} error={payload.variationError} canUndo={payload.variationCanUndo} onAction={action => void emitTo('main', AUXILIARY_ACTION_EVENT, action).catch(console.error)} />
    </>}
  </AnalysisPanel></main>;
}
