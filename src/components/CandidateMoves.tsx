import AnalysisInstructions from './AnalysisInstructions';
import { SecondaryWindowControls } from './SecondaryWindowControls';
import type { MateSearchState, MateCapability } from '../usi/mateSearchSession';
import type { MateEngine } from './MateSearch';
import type { ComparisonState } from '../usi/engineComparison';
import type { ComparisonEngine } from './EngineComparison';
import type { VariationStudy } from '../utils/variationTree';
import { useEffect, useMemo, useState } from 'react';
import { ContinuationBoard, continuationKey, type ContinuationState } from './ContinuationBoard';
import { candidateScore, type CandidateSearch } from '../utils/candidateAnalysis';
import './CandidateMoves.css';
import { analysisMoveLabels } from '../utils/analysisNotation';
import type { ReviewRecord, ReviewState } from '../usi/gameReview';
import type { ReviewEngineChoice } from './GameReview';
import type { AnalysisAction, AnalysisState } from '../usi/analysisSession';
import { AnalysisArchivePanel, type ArchiveAction } from './AnalysisArchive';
import type { ArchiveSnapshot } from '../utils/analysisArchive';
import { PositionEditorLauncher } from './PositionEditor';
import type { PositionEditorAction } from '../utils/positionEditor';
import { analysisBudgetLabel, validAnalysisBudget, type AnalysisBudget } from '../usi/analysisLimits';
import { legalRootMoves } from '../utils/rootMoves';

export interface CandidatePayload {
  explorerError?: string;
  annotationTarget?: import('./ContinuationBoard').AnnotationTarget;
  studyLibrary?: import('../utils/studyLibrary').StudyLibrary;
  studyWorkspaceKey?: string;
  training?: import('./MistakePractice').TrainingPayload;
  analysisArchive?: ArchiveSnapshot;
  archiveError?: string;
  targetError?: string;
  analysisTarget?: ReturnType<typeof import('../utils/analysisWorkspace').analysisTarget>;
  reviewSelection?: import('./GameReview').ReviewSelection;
  canLoadStudyGame?: boolean;
  thinkingHistory?: import('../utils/thinkingHistory').ThinkingHistoryEntry[];
  searches: CandidateSearch[];
  engineNames: Record<string, string>;
  currentSfen: string;
  pieceThemeType?: string;
  boardBackground?: string;
  review?: { state: ReviewState; record: ReviewRecord; branch?: ReviewRecord; engines: ReviewEngineChoice[] };
  continuation?: ContinuationState | null;
  continuationDetached?: boolean;
  mate?: { state: MateSearchState; engines: MateEngine[]; capabilities: Record<string, MateCapability> };
  comparison?: { state: ComparisonState; engines: ComparisonEngine[] };
  variationStudy?: VariationStudy;
  variationError?: string;
  variationCanUndo?: boolean;
  analysis?: AnalysisState;
  analysisEngines?: Array<{ id: string; name: string; maxCandidates: number }>;
}
interface Props { payload: CandidatePayload; isVisible: boolean; onToggle: () => void; onDock?: () => void; onPopOut?: () => void; externalWindow?: boolean; onPositionAction?: (action: PositionEditorAction) => void; onArchiveAction?: (action: ArchiveAction) => void; onAnalysisAction?: (action: AnalysisAction) => void; onContinuationChange?: (value: ContinuationState, select?: boolean) => void; onFollowLive?: () => void; onDetachContinuation?: () => void; onEmbedContinuation?: () => void }

function AnalysisControls({ payload, onAction, onFollowLive }: { payload: CandidatePayload; onAction: (action: AnalysisAction) => void; onFollowLive?: () => void }) {
  const engines = payload.analysisEngines ?? [];
  const [engineId, setEngineId] = useState('');
  const [count, setCount] = useState(3);
  const [seconds, setSeconds] = useState(5);
  const [budgetKind, setBudgetKind] = useState<AnalysisBudget['kind']>('time');
  const [depth, setDepth] = useState(12);
  const [nodes, setNodes] = useState(1000000);
  const [maxSeconds, setMaxSeconds] = useState(300);
  const [restricted, setRestricted] = useState(false);
  const [rootSelection, setRootSelection] = useState<{ sfen: string; moves: string[] }>({ sfen: '', moves: [] });
  const [moveFilter, setMoveFilter] = useState('');
  const engine = engines.find(item => item.id === engineId) ?? engines.find(item => item.maxCandidates > 1) ?? engines[0];
  const status = payload.analysis?.status ?? 'idle';
  const busy = ['starting', 'running', 'stopping'].includes(status);
  const target = payload.analysisTarget;
  const targetSfen = target?.sfen ?? payload.currentSfen;
  const budget: AnalysisBudget = budgetKind === 'infinite' ? { kind: 'infinite', maxSeconds } : { kind: budgetKind, value: budgetKind === 'time' ? seconds : budgetKind === 'depth' ? depth : nodes };
  const legalMoves = useMemo(() => restricted ? legalRootMoves(targetSfen) : [], [restricted, targetSfen]);
  const selectedMoves = rootSelection.sfen === targetSfen ? rootSelection.moves : [];
  const candidateLimit = Math.min(engine?.maxCandidates ?? 1, restricted ? Math.max(1, selectedMoves.length) : 5);
  const matchingMoves = legalMoves.filter(move => `${move.usi} ${move.label}`.toLowerCase().includes(moveFilter.toLowerCase()));
  useEffect(() => { setRootSelection({ sfen: targetSfen, moves: [] }); setMoveFilter(''); }, [targetSfen]);
  const selectMove = (usi: string, selected: boolean) => setRootSelection(current => ({ sfen: targetSfen, moves: selected ? [...(current.sfen === targetSfen ? current.moves : []), usi] : current.moves.filter(move => move !== usi) }));
  const labels = { idle: 'Ready to analyze', starting: 'Starting analysis engine…', running: 'Analyzing the selected position…', stopping: 'Closing analysis engine…', complete: 'Analysis complete', stopped: 'Analysis stopped', error: 'Analysis failed' };
  return <section className="analysis-controls" aria-label="Dedicated analysis">
    <h4>Analyze this position</h4>
    <p>Runs a separate engine on {target?.selected ? 'the selected preview position' : 'the live game position'}. The running game is unchanged.</p>
    <p aria-label="Analysis target">{target?.label ?? 'Live game position'}</p>
    {!engine && <p>Add or enable an engine to start a new search. Saved analysis remains available.</p>}
    {payload.targetError && <p role="alert">{payload.targetError}</p>}
    {target?.selected && onFollowLive && <button onClick={onFollowLive}>Use live game position</button>}
    {!targetSfen && <p role="alert">The selected position cannot be replayed. Choose another position or use the live game.</p>}
    <div className="analysis-fields">
      <label>Analysis engine<select aria-label="Analysis engine" value={engine?.id ?? ''} disabled={busy} onChange={event => setEngineId(event.target.value)}>{engines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Candidates<select aria-label="Analysis candidates" value={Math.min(count, candidateLimit)} disabled={busy || !engine || candidateLimit === 1} onChange={event => setCount(Number(event.target.value))}>{Array.from({ length: candidateLimit }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
      <label>Search limit<select aria-label="Analysis search limit" value={budgetKind} disabled={busy} onChange={event => setBudgetKind(event.target.value as AnalysisBudget['kind'])}><option value="time">Time</option><option value="depth">Depth</option><option value="nodes">Nodes</option><option value="infinite">Continuous</option></select></label>
      {budgetKind === 'time' && <label>Search time<select aria-label="Analysis search time" value={seconds} disabled={busy} onChange={event => setSeconds(Number(event.target.value))}>{[1, 5, 10, 30, 60].map(value => <option key={value} value={value}>{value} seconds</option>)}</select></label>}
      {budgetKind === 'depth' && <label>Analysis depth<input aria-label="Analysis depth" type="number" min={1} max={100} step={1} value={depth} disabled={busy} onChange={event => setDepth(Number(event.target.value))} /></label>}
      {budgetKind === 'nodes' && <label>Analysis node budget<input aria-label="Analysis node budget" type="number" min={1} max={1000000000} step={1} value={nodes} disabled={busy} onChange={event => setNodes(Number(event.target.value))} /></label>}
      {budgetKind === 'infinite' && <label>Continuous safety stop<select value={maxSeconds} disabled={busy} onChange={event => setMaxSeconds(Number(event.target.value))}>{[60, 300, 900, 1800].map(value => <option key={value} value={value}>{value / 60} minute{value === 60 ? '' : 's'}</option>)}</select></label>}
    </div>
    {budgetKind === 'infinite' && <p>Continuous analysis runs until Stop analysis, an engine reply, or the selected safety stop. It stays on its captured position when you navigate. Hiding the panel does not stop it; leaving the game releases its engine.</p>}
    {(budgetKind === 'depth' || budgetKind === 'nodes') && <p>Depth accepts 1–100; nodes accepts 1–1,000,000,000. A 60-second safety limit retains partial results if the engine does not finish. Engine support varies.</p>}
    {!validAnalysisBudget(budget) && <p role="alert">Choose a search limit within the supported range.</p>}
    <label className="analysis-reuse"><input type="checkbox" checked={restricted} disabled={busy} onChange={event => setRestricted(event.target.checked)} />Restrict analysis to selected moves</label>
    {restricted && <div className="analysis-root-moves">
      <label>Find legal root move<input value={moveFilter} disabled={busy} maxLength={40} onChange={event => setMoveFilter(event.target.value)} placeholder="USI or Japanese notation" /></label>
      <p>{selectedMoves.length} selected of {legalMoves.length} legal root moves. Choose at least one; candidates are limited to the selected move count. Selection resets when the target position changes.</p>
      <button disabled={busy || !selectedMoves.length} onClick={() => setRootSelection({ sfen: targetSfen, moves: [] })}>Clear selected moves</button>
      {selectedMoves.length > 0 && <p>Selected root moves: {selectedMoves.join(' ')}</p>}
      <div className="analysis-root-options" role="group" aria-label="Legal root move choices">{matchingMoves.slice(0, 80).map(move => <label key={move.usi}><input type="checkbox" aria-label={`Analyze root move ${move.usi}`} checked={selectedMoves.includes(move.usi)} disabled={busy || (selectedMoves.length >= 256 && !selectedMoves.includes(move.usi))} onChange={event => selectMove(move.usi, event.target.checked)} />{move.label} ({move.usi})</label>)}</div>
      {matchingMoves.length > 80 && <small>Showing the first 80 moves. Use the filter to find others.</small>}
      <small>Only the first move is restricted; subsequent moves are searched normally. Both drops and promotion choices are listed when legal. Incompatible engine replies are reported as errors.</small>
    </div>}
    {engine?.maxCandidates === 1 && <p>This engine does not advertise multiple candidates; analysis will request one line.</p>}
    <label className="analysis-reuse"><input type="checkbox" checked={payload.analysis?.reuseEnabled ?? false} disabled={busy} onChange={event => onAction({ type: 'reuse', enabled: event.target.checked })} />Keep analysis engine ready between searches</label>
    {payload.analysis?.reuseEnabled && <p>Matching settings reuse the engine. Settings changes restart it; Stop and errors close it. Idle engines close after two minutes.</p>}
    {payload.analysis?.engineReady && <p role="status">Analysis engine ready for the next position.</p>}
    {payload.analysis?.reused && <p>This search reused the analysis engine.</p>}
    <div className="analysis-buttons">
      <button disabled={busy || !engine || !targetSfen || !validAnalysisBudget(budget) || (restricted && !selectedMoves.length)} onClick={() => engine && onAction({ type: 'start', engineId: engine.id, rootSfen: targetSfen, candidates: Math.min(count, candidateLimit), seconds: budgetKind === 'time' ? seconds : 60, ...(budgetKind === 'time' ? {} : { budget }), ...(restricted ? { searchMoves: [...selectedMoves] } : {}), ...(target ? { targetKey: target.key } : {}) })}>Analyze position</button>
      {payload.analysis?.engineRetained && <button disabled={busy} onClick={() => onAction({ type: 'release' })}>Close analysis engine</button>}
      <button disabled={!busy || status === 'stopping'} onClick={() => onAction({ type: 'stop' })}>Stop analysis</button>
      {payload.analysis?.search && <button disabled={busy} onClick={() => onAction({ type: 'clear' })}>Show game searches</button>}
    </div>
    <p role="status">{payload.analysis?.stopReason === 'safety' && status === 'stopped' ? 'Continuous analysis stopped at its safety limit' : labels[status]}{payload.analysis?.engineName ? ` · ${payload.analysis.engineName}` : ''}</p>
    {payload.analysis?.provenance && <p>Captured request: {analysisBudgetLabel(payload.analysis.provenance.budget)} · {payload.analysis.provenance.candidates} candidate(s){payload.analysis.provenance.searchMoves ? ` · root moves ${payload.analysis.provenance.searchMoves.join(' ')}` : ' · all legal root moves'}.</p>}
    {payload.analysis?.diagnostic && <p className="candidate-history">Engine message: {payload.analysis.diagnostic}</p>}
    {payload.analysis?.error && <p role="alert">{payload.analysis.error}</p>}
  </section>;
}

export function CandidateMoves({ payload, isVisible, onToggle, onDock, onPopOut, externalWindow = false, onAnalysisAction, onArchiveAction, onPositionAction, onContinuationChange, onFollowLive, onDetachContinuation, onEmbedContinuation }: Props) {
  const [localContinuation, setLocalContinuation] = useState<ContinuationState | null>(null);
  const continuation = onContinuationChange ? payload.continuation : localContinuation;
  const setContinuation = (value: ContinuationState, select = true) => {
    if (onContinuationChange) onContinuationChange(value, select); else setLocalContinuation(value);
  };
  const [selection, setSelection] = useState<{ engineId: string; rank: number } | null>(null);
  const selectedSearch = payload.searches.find(search => search.engineId === selection?.engineId) ?? payload.searches.find(search => search.lines.length > 0);
  const selectedLine = selectedSearch?.lines.find(line => line.rank === selection?.rank) ?? selectedSearch?.lines[0];
  const selectedKey = selectedSearch && selectedLine ? continuationKey({ rootSfen: selectedSearch.rootSfen, moves: selectedLine.moves }) : '';
  useEffect(() => {
    if (!selectedSearch || !selectedLine || continuation?.pinned) return;
    if (!continuation || continuationKey(continuation) !== selectedKey) setContinuation({ rootSfen: selectedSearch.rootSfen, moves: [...selectedLine.moves], step: 0, pinned: false, source: `${payload.engineNames[selectedSearch.engineId] ?? 'Engine'} candidate ${selectedLine.rank}` }, false);
  }, [selectedKey, continuation?.pinned]);
  if (!isVisible) return null;
  return <div className="usi-monitor candidate-panel">
    <div className="usi-monitor-header"><h3>Candidate Moves</h3><SecondaryWindowControls title="Candidate Moves" onDock={onDock} onPopOut={onPopOut} onHide={onToggle} externalWindow={externalWindow} /></div>
    <div className="candidate-content"><AnalysisInstructions guide="candidates" />
      {onAnalysisAction && <AnalysisControls payload={payload} onAction={onAnalysisAction} onFollowLive={onFollowLive} />}
      {onPositionAction && <PositionEditorLauncher workspaceKey={payload.studyWorkspaceKey} initialSfen={payload.analysisTarget?.sfen ?? payload.currentSfen} gameId={payload.analysisArchive?.archive.gameId} pieceThemeType={payload.pieceThemeType} onAction={onPositionAction} />}
      {payload.analysisArchive && onArchiveAction && <AnalysisArchivePanel snapshot={payload.analysisArchive} error={payload.archiveError} onAction={onArchiveAction} />}
      <p>Positive scores favor Sente; negative scores favor Gote. Japanese notation is shown alongside USI. Select a line to preview it.</p>
      {!payload.searches.some(search => search.lines.length) && <p role="status">{payload.analysis?.status === 'complete' ? 'The engine completed without reporting a continuation. Try another engine or position.' : 'Waiting for an engine to report a continuation. More candidates appear when the engine’s MultiPV setting is enabled.'}</p>}
      {payload.searches.map(search => <section key={search.engineId} aria-label={`${payload.engineNames[search.engineId] ?? 'Engine'} candidates`}>
        <h4>{payload.engineNames[search.engineId] ?? search.engineId} · {search.complete ? 'Last search' : 'Searching'}</h4>
        {search.rootSfen !== (payload.analysisTarget?.sfen ?? payload.currentSfen) && <p className="candidate-history">{payload.analysisTarget?.selected ? 'These lines describe a different captured position from the analysis target.' : 'These lines describe an earlier searched position.'}</p>}
        {search.lines.slice(0, 5).map(line => <button key={line.rank} className="candidate-line" aria-pressed={search === selectedSearch && line === selectedLine} onClick={() => {
          setSelection({ engineId: search.engineId, rank: line.rank });
          setContinuation({ rootSfen: search.rootSfen, moves: [...line.moves], step: 0, pinned: Boolean(onContinuationChange), source: `${payload.engineNames[search.engineId] ?? 'Engine'} candidate ${line.rank}` });
        }}>
          <strong>#{line.rank} {line.moves[0]} · {candidateScore(line, search.rootSfen)}</strong>
          <span>{analysisMoveLabels(search.rootSfen, line.moves).join(' ')}</span><span>{line.moves.join(' ')}</span>
          <small>{line.depth !== undefined && `Depth ${line.depth} · `}{line.time !== undefined && `${(line.time / 1000).toFixed(1)} s · `}{line.nodes !== undefined && `${line.nodes.toLocaleString()} nodes`}</small>
        </button>)}
        {search.lines.length === 1 && <p className="candidate-history">The engine has reported one candidate. Enable MultiPV in its options for more, if supported.</p>}
      </section>)}
      {continuation && <>
        <button className="continuation-pin" onClick={() => { if (continuation.pinned && onFollowLive) onFollowLive(); else setContinuation({ ...continuation, pinned: !continuation.pinned }); }}>{continuation.pinned ? 'Unpin continuation' : 'Pin continuation'}</button>
        {continuation.pinned && <p role="status">Continuation pinned. Candidate results can update while you explore this line.</p>}
        {payload.continuationDetached ? <button onClick={onEmbedContinuation}>Reattach Continuation Board</button> : <>
          {onDetachContinuation && <button onClick={onDetachContinuation}>Separate Continuation Board</button>}
          <ContinuationBoard annotationTarget={payload.annotationTarget} value={continuation} onStep={step => setContinuation({ ...continuation, step })} pieceThemeType={payload.pieceThemeType} boardBackground={payload.boardBackground} />
        </>}
      </>}
    </div>
  </div>;
}
