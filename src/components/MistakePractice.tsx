import { useEffect, useMemo, useState } from 'react';
import { Color, Position, Square, type Move, type PieceType } from 'tsshogi';
import type { TrainingAction, TrainingState } from '../usi/mistakeTraining';
import { TRAINING_TOLERANCE } from '../usi/mistakeTraining';
import type { TrainingLibrarySnapshot } from '../utils/mistakeTraining';
import type { ReviewEngineChoice } from './GameReview';
import { ENGLISH_NAMES } from '../utils/pieceMaps';
import Board from './Board';
import CapturedPieces from './CapturedPieces';
import { ContinuationBoard } from './ContinuationBoard';
import { AnalysisProvenance } from './AnalysisArchive';
import AnalysisInstructions from './AnalysisInstructions';
import './MistakePractice.css';

export interface TrainingPayload { state: TrainingState; library: TrainingLibrarySnapshot; error: string; engines: ReviewEngineChoice[]; pieceThemeType?: string; boardBackground?: string }
function ExerciseBoard({ root, onChoose, disabled, pieceThemeType, boardBackground }: { root: string; onChoose: (move: string) => void; disabled: boolean; pieceThemeType?: string; boardBackground?: string }) {
  const position = useMemo(() => Position.newBySFEN(root)!, [root]);
  const [selection, setSelection] = useState<Square | PieceType | null>(null);
  const [promotion, setPromotion] = useState<Move | null>(null);
  const choices = (square: Square) => {
    if (selection === null) return [];
    const move = position.createMove(selection, square);
    return move ? [move, move.withPromote()].filter(item => position.isValidMove(item)) : [];
  };
  const choose = (move: Move) => { if (!disabled) onChoose(move.usi); setSelection(null); setPromotion(null); };
  const click = (row: number, col: number) => {
    if (disabled || promotion) return;
    const square = Square.newByXY(col, row);
    const piece = position.board.at(square);
    if (piece?.color === position.color) { setSelection(square); return; }
    const moves = choices(square);
    if (moves.length === 2) setPromotion(moves[0]); else if (moves[0]) choose(moves[0]);
  };
  const hand = position.hand(position.color).counts.filter(item => item.count > 0);
  return <div aria-label="Exercise position">
    <p>{position.color === Color.BLACK ? 'Sente (Black)' : 'Gote (White)'} to move. Choose on the board or enter a USI move below.</p>
    <div className="continuation-hands">{[Color.WHITE, Color.BLACK].map(color => <CapturedPieces key={color} captured={position.hand(color)} player={color === Color.BLACK ? 'player1' : 'player2'} pieceThemeType={pieceThemeType} selectedCapturedPiece={typeof selection === 'string' ? selection : null} onPieceClick={!disabled && position.color === color ? type => setSelection(type) : undefined} />)}</div>
    {hand.length > 0 && <label>Exercise drop piece<select disabled={disabled} value={typeof selection === 'string' ? selection : ''} onChange={event => setSelection(event.target.value as PieceType || null)}><option value="">Select a piece in hand</option>{hand.map(item => <option key={item.type} value={item.type}>{ENGLISH_NAMES[item.type]} × {item.count}</option>)}</select></label>}
    {promotion && !disabled && <div role="dialog" aria-label="Exercise promotion choice"><p>Promote this piece?</p><button onClick={() => choose(promotion.withPromote())}>Promote</button><button onClick={() => choose(promotion)}>Do not promote</button><button onClick={() => setPromotion(null)}>Cancel</button></div>}
    <div className="continuation-board" onDragStart={event => event.preventDefault()}><Board position={position} selectedSquare={selection instanceof Square ? selection : null} legalMoves={!disabled && selection !== null ? Square.all.filter(square => choices(square).length) : []} lastMove={null} onSquareClick={click} pieceThemeType={pieceThemeType} boardBackground={boardBackground} showPieceTooltips /></div>
  </div>;
}

export function MistakePractice({ payload, onAction, returnLabel = 'Back to review' }: { payload: TrainingPayload; onAction: (action: TrainingAction) => void; returnLabel?: string }) {
  const { state, library } = payload;
  const exercise = state.exercise;
  const [move, setMove] = useState('');
  const [engineId, setEngineId] = useState('');
  const [seconds, setSeconds] = useState(1);
  const [savedId, setSavedId] = useState('');
  const [importText, setImportText] = useState('');
  const [responseStep, setResponseStep] = useState(0);
  const [solutionStep, setSolutionStep] = useState(0);
  useEffect(() => { setMove(''); setResponseStep(0); setSolutionStep(0); }, [state.key]);
  const engine = payload.engines.find(item => item.enabled && item.id === engineId) ?? payload.engines.find(item => item.enabled && item.is_favorite) ?? payload.engines.find(item => item.enabled);
  const saved = library.library.exercises.find(item => item.id === savedId) ?? library.library.exercises[0];
  const backup = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(library.library))}`;
  const send = (type: 'training-reset' | 'training-reveal' | 'training-close' | 'training-save' | 'training-stop') => onAction({ type, key: state.key });
  return <section className="mistake-practice" aria-label="Mistake retry exercises">
    <h4>Mistake retry exercises</h4><AnalysisInstructions guide="mistakes" windowControls={false} />
    {(payload.error || library.error || state.error) && <p role="alert">{payload.error || library.error || state.error}</p>}
    {exercise ? <>
      <div className="training-actions"><button disabled={state.checking} onClick={() => send('training-close')}>{returnLabel}</button><button disabled={state.checking} onClick={() => send('training-reset')}>Try again with solution hidden</button><button onClick={() => send('training-save')}>Save training position</button></div>
      <p>{library.library.exercises.some(item => item.id === exercise.id) ? library.error ? 'Kept in this session. Download a training backup to preserve it.' : 'Saved in your personal training library.' : 'Save this position to practice it later.'}</p>
      <p>{exercise.label} · From {exercise.source.engineName}. {state.revealed ? 'Solution revealed; this attempt is assisted.' : 'Solution hidden.'}</p>
      <ExerciseBoard key={state.key} root={exercise.rootSfen} disabled={state.checking || !!state.result} onChoose={setMove} pieceThemeType={payload.pieceThemeType} boardBackground={payload.boardBackground} />
      <form onSubmit={event => { event.preventDefault(); onAction({ type: 'training-submit', key: state.key, move: move.trim(), engineId: engine?.id ?? '', seconds }); }}>
        <label>Your move (USI)<input value={move} disabled={state.checking || !!state.result} onChange={event => setMove(event.target.value)} placeholder="7g7f, 2b3c+, or P*5e" maxLength={8} /></label>
        <label>Alternative-check engine<select value={engine?.id ?? ''} disabled={state.checking} onChange={event => setEngineId(event.target.value)}>{payload.engines.filter(item => item.enabled).map(item => <option key={item.id} value={item.id}>{item.display_name || item.name}</option>)}</select></label>
        <label>Time per checking search<select value={seconds} disabled={state.checking} onChange={event => setSeconds(Number(event.target.value))}>{[1, 3, 5, 10].map(value => <option key={value} value={value}>{value} seconds</option>)}</select></label>
        <div className="training-actions"><button type="submit" disabled={!move.trim() || state.checking || !!state.result}>Check my move</button><button type="button" disabled={!state.checking} onClick={() => send('training-stop')}>Stop checking</button><button type="button" disabled={state.revealed || state.checking} onClick={() => send('training-reveal')}>Reveal solution</button></div>
      </form>
      <p>The saved first move works offline. Other legal moves use two searches with frozen settings; moves within {TRAINING_TOLERANCE} cp of that engine's best are accepted. Missing, bounded, mate, interrupted, and failed searches are inconclusive.</p>
      {state.checking && <p role="status">Checking the best move and your move. Solutions stay hidden while the engine works.</p>}
      {state.result && <div className="training-feedback" role="status"><strong>{state.result.outcome === 'accepted' ? 'Good move' : state.result.outcome === 'retry' ? 'Try another move' : 'Inconclusive'}</strong><p>{state.result.message}</p><p>Attempted move: {state.result.move}. These are engine estimates, not a proof of the best move.</p><AnalysisProvenance value={state.result.provenance} /></div>}
      {state.result?.responseLine && state.result.responseLine.length > 1 && <details><summary>Engine response to your move</summary><p>This continuation illustrates a response; it is not an exhaustive proof against all defenses.</p><ContinuationBoard value={{ rootSfen: exercise.rootSfen, moves: state.result.responseLine, step: responseStep, pinned: true, source: 'Engine continuation after your move' }} onStep={setResponseStep} pieceThemeType={payload.pieceThemeType} boardBackground={payload.boardBackground} /></details>}
      {state.revealed && <ContinuationBoard value={{ rootSfen: exercise.rootSfen, moves: state.result?.bestLine?.length ? state.result.bestLine : exercise.bestLine, step: solutionStep, pinned: true, source: state.result?.provenance ? 'Checking engine best continuation' : 'Saved review solution' }} onStep={setSolutionStep} pieceThemeType={payload.pieceThemeType} boardBackground={payload.boardBackground} />}
    </> : <p>Retry a reviewed move from Game Review, save it here, then return through Home → Practice → Mistake retries. Solutions stay hidden until you choose to reveal them.</p>}
    <details className="training-library"><summary>Saved training positions ({library.library.exercises.length})</summary>
      {saved ? <><label>Training position<select disabled={state.checking} value={saved.id} onChange={event => setSavedId(event.target.value)}>{library.library.exercises.map(item => <option key={item.id} value={item.id}>{item.label} · {item.solved}/{item.attempts} unassisted successes/attempts</option>)}</select></label>
        <div className="training-actions"><button disabled={state.checking} onClick={() => onAction({ type: 'training-open', id: saved.id })}>Practice saved position</button><button disabled={state.checking} onClick={() => onAction({ type: 'training-remove', id: saved.id })}>Remove training position</button></div></> : <p>No saved training positions yet.</p>}
      <p>Up to 100 exercises within 2 MB. Saving keeps progress locally. Game JSON and study JSON do not include this separate training library.</p>
      <a download="shogi-training.json" href={backup}>Download training backup</a>
      <label>Import training backup<textarea maxLength={2000000} value={importText} onChange={event => setImportText(event.target.value)} /></label><button disabled={!importText.trim() || state.checking} onClick={() => onAction({ type: 'training-import', text: importText })}>Import training positions</button>
      <small>Import validates positions and lines, merges IDs, and retains newer entries. Backups contain solutions.</small>
    </details>
  </section>;
}
