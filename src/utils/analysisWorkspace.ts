import type { ContinuationState } from '../components/ContinuationBoard';
import type { EvaluationPoint } from '../components/EvaluationGraph';
import { recordKey, reviewPositions, type ReviewRecord, type ReviewState } from '../usi/gameReview';
import { replayContinuation } from './candidateAnalysis';
import type { VariationStudy } from './variationTree';

export function recordSelection(record: ReviewRecord, ply: number, source = 'Game history'): ContinuationState {
  if (!Number.isInteger(ply) || ply < 0 || ply > record.moves.length) throw new Error('Invalid selected move.');
  const snapshot = { initialSfen: record.initialSfen, moves: [...record.moves] };
  reviewPositions(snapshot);
  return { rootSfen: snapshot.initialSfen, moves: snapshot.moves, step: ply, pinned: true, source,
    context: { record: snapshot, rootPly: 0 } };
}

export function selectionSfen(selection: ContinuationState): string | null {
  if (!Number.isInteger(selection.step) || selection.step < 0 || selection.step > selection.moves.length) return null;
  const replay = replayContinuation(selection.rootSfen, selection.moves, selection.step);
  return replay && replay.applied === selection.step ? replay.position.sfen : null;
}

/** Express a continuation in its original record only when its captured root agrees. */
function selectionPath(selection: ContinuationState): { initialSfen: string; moves: string[] } {
  const prefix = selection.moves.slice(0, selection.step);
  const context = selection.context;
  if (context && Number.isInteger(context.rootPly) && context.rootPly >= 0) {
    try {
      if (reviewPositions(context.record)[context.rootPly] === selection.rootSfen) {
        return { initialSfen: context.record.initialSfen, moves: [...context.record.moves.slice(0, context.rootPly), ...prefix] };
      }
    } catch { /* An invalid context never changes the independently captured position. */ }
  }
  return { initialSfen: selection.rootSfen, moves: prefix };
}

export function selectedRecordPly(selection: ContinuationState | null | undefined, record: ReviewRecord): number | undefined {
  if (!selection || !selectionSfen(selection)) return undefined;
  const path = selectionPath(selection);
  return path.initialSfen === record.initialSfen && path.moves.length <= record.moves.length &&
    path.moves.every((move, index) => move === record.moves[index]) ? path.moves.length : undefined;
}

export function selectedVariationId(study: VariationStudy, selection: ContinuationState): string | null {
  if (!selectionSfen(selection)) return null;
  const paths = [{ initialSfen: selection.rootSfen, moves: selection.moves.slice(0, selection.step) }, selectionPath(selection)];
  for (const path of paths) {
    let node = study.roots.find(root => root.sfen === path.initialSfen);
    for (const move of path.moves) node = node?.children.find(child => child.move === move);
    if (node) return node.id;
  }
  return null;
}

export function analysisTarget(selection: ContinuationState | null | undefined, liveSfen: string) {
  return selection ? {
    sfen: selectionSfen(selection) ?? '',
    label: `${selection.source} · position ${selection.context ? selection.context.rootPly + selection.step : selection.step}`,
    key: JSON.stringify([selection.rootSfen, selection.moves.slice(0, selection.step)]),
    selected: true,
  } : { sfen: liveSfen, label: 'Live game position', key: JSON.stringify(['live', liveSfen]), selected: false };
}

/** Forced comparisons score the position BEFORE a move, including the played-move score. */
export function reviewEvaluationPoints(state: ReviewState): EvaluationPoint[] {
  if (!state.record) return [];
  let positions: string[];
  try { positions = reviewPositions(state.record); } catch { return []; }
  const points = new Map<number, EvaluationPoint>();
  for (const row of state.rows) {
    if (positions[row.ply - 1] !== row.rootSfen || state.record.moves[row.ply - 1] !== row.move) continue;
    if (state.method !== 'forced' && row.after !== undefined && Number.isFinite(row.after) && positions[row.ply] === row.afterSfen) {
      points.set(row.ply, { ply: row.ply, score: row.after, engineId: state.engineId ?? 'review', description: `Review position after move ${row.ply}` });
    }
    if (row.before !== undefined && Number.isFinite(row.before)) {
      points.set(row.ply - 1, { ply: row.ply - 1, score: row.before, engineId: state.engineId ?? 'review', description: `Best-move search before move ${row.ply}` });
    }
  }
  return [...points.values()].sort((a, b) => a.ply - b.ply);
}

export function sameRecord(a: ReviewRecord, b: ReviewRecord): boolean { return recordKey(a) === recordKey(b); }
