import type { EngineConfig } from '../types/engine';
import { legalTrainingMove, validExercise, type TrainingExercise } from '../utils/mistakeTraining';
import { GameReviewRunner, type ReviewState } from './gameReview';
import type { AnalysisTransport } from './analysisSession';
import type { SearchProvenance } from '../utils/analysisProvenance';
import { legalLine } from '../utils/reviewPersistence';

export interface TrainingResult { outcome: 'accepted' | 'retry' | 'inconclusive'; message: string; move: string; loss?: number; responseLine?: string[]; bestLine?: string[]; provenance?: SearchProvenance }
export interface TrainingState { key: string; exercise?: TrainingExercise; checking: boolean; revealed: boolean; result?: TrainingResult; error?: string }
export const emptyTraining = (): TrainingState => ({ key: crypto.randomUUID(), checking: false, revealed: false });
export const TRAINING_TOLERANCE = 50;
export type TrainingAction = { type: 'training-open'; id: string } | { type: 'training-import'; text: string } | { type: 'training-remove'; id: string } |
  { type: 'training-submit'; key: string; move: string; engineId: string; seconds: number } |
  { type: 'training-stop' | 'training-reset' | 'training-reveal' | 'training-save' | 'training-close'; key: string };

/** Main-owned exercise state: checking never exposes live PVs or changes the game. */
export class MistakeTrainingSession {
  private state = emptyTraining();
  private runner?: GameReviewRunner;
  private disposed = false;
  constructor(private transport: AnalysisTransport, private publish: (state: TrainingState, completedAttempt?: boolean) => void) {}
  private update(state: TrainingState, completedAttempt = false) { this.state = state; if (!this.disposed) this.publish(state, completedAttempt); }
  open(exercise: TrainingExercise) {
    if (this.state.checking || !validExercise(exercise)) return;
    this.update({ ...emptyTraining(), exercise: JSON.parse(JSON.stringify(exercise)) });
  }
  act(action: Exclude<TrainingAction, { type: 'training-open' | 'training-import' | 'training-remove' }>, engines: EngineConfig[]) {
    if (action.key !== this.state.key || !this.state.exercise) return;
    if (action.type === 'training-stop') { void this.runner?.stop(); return; }
    if (this.state.checking) return;
    if (action.type === 'training-close') this.update(emptyTraining());
    else if (action.type === 'training-reset') this.open(this.state.exercise);
    else if (action.type === 'training-reveal') this.update({ ...this.state, revealed: true });
    else if (action.type === 'training-submit' && !this.state.result) void this.submit(action, engines);
  }
  private finish(result: TrainingResult) {
    const exercise = this.state.exercise!;
    this.update({ ...this.state, checking: false, error: undefined, result, exercise: { ...exercise, attempts: exercise.attempts + 1,
      solved: exercise.solved + (result.outcome === 'accepted' && !this.state.revealed ? 1 : 0) } }, true);
  }
  private async submit(action: Extract<TrainingAction, { type: 'training-submit' }>, engines: EngineConfig[]) {
    const exercise = this.state.exercise!;
    if (!legalTrainingMove(exercise.rootSfen, action.move)) { this.update({ ...this.state, error: 'Choose a legal move, including any required promotion.' }); return; }
    if (action.move === exercise.bestLine[0]) {
      this.finish({ outcome: 'accepted', move: action.move, message: `Matches the saved recommendation from ${exercise.source.engineName}.`, bestLine: [...exercise.bestLine] }); return;
    }
    const engine = engines.find(item => item.id === action.engineId && item.enabled);
    if (!engine || !Number.isFinite(action.seconds) || action.seconds < 1 || action.seconds > 60) {
      this.update({ ...this.state, error: 'An enabled engine and a 1–60 second budget are required to check an alternative. You can reveal the saved solution offline.' }); return;
    }
    this.update({ ...this.state, checking: true, error: undefined });
    const key = this.state.key;
    const runner = new GameReviewRunner(this.transport, (review: ReviewState) => {
      if (this.disposed || this.state.key !== key || !['complete', 'stopped', 'error'].includes(review.status)) return;
      const row = review.rows[0];
      if (review.status !== 'complete' || row?.loss === undefined || !row.bestLine.length || !legalLine(exercise.rootSfen, row.bestLine) || !row.playedLine?.length || !legalLine(exercise.rootSfen, row.playedLine)) {
        this.finish({ outcome: 'inconclusive', move: action.move, message: review.error ?? (review.status === 'stopped' ? 'Checking stopped. This attempt was not graded.' : 'The engine did not return comparable finite scores. This attempt was not graded.'), provenance: review.provenance });
      } else {
        const accepted = row.loss <= TRAINING_TOLERANCE;
        this.finish({ outcome: accepted ? 'accepted' : 'retry', move: action.move, loss: row.loss,
          message: accepted ? `A good alternative within ${TRAINING_TOLERANCE} cp of this engine's best move.` : `Estimated loss: ${row.loss} cp. The engine's continuation shows a response to your move.`,
          responseLine: row.playedLine ? [...row.playedLine] : undefined, bestLine: [...row.bestLine], provenance: review.provenance });
      }
    });
    this.runner = runner;
    try { await runner.start({ initialSfen: exercise.rootSfen, moves: [action.move] }, engine, action.seconds, 'forced'); }
    finally { await runner.dispose(); if (this.runner === runner) this.runner = undefined; }
  }
  async dispose() { this.disposed = true; await this.runner?.dispose(); }
}
