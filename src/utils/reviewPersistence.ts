import { reviewPositions, type ReviewState } from '../usi/gameReview';
import { Position } from 'tsshogi';

export function validReviewRecord(value: unknown): value is ReviewState['record'] & {} {
  if (!value || typeof value !== 'object') return false;
  const record = value as { initialSfen?: unknown; moves?: unknown };
  if (typeof record.initialSfen !== 'string' || !Array.isArray(record.moves) || record.moves.length > 4096 || record.moves.some(move => typeof move !== 'string')) return false;
  try { reviewPositions(record as NonNullable<ReviewState['record']>); return true; } catch { return false; }
}
export function legalLine(root: string, moves: unknown): moves is string[] {
  if (!Array.isArray(moves) || moves.length > 256) return false;
  const position = Position.newBySFEN(root);
  if (!position) return false;
  for (const usi of moves) {
    if (typeof usi !== 'string') return false;
    const move = position.createMoveByUSI(usi);
    if (!move || move.usi !== usi || !position.doMove(move)) return false;
  }
  return true;
}

/** Shared validation for the legacy cache, per-game archive and portable imports. */
export function parseSavedReview(value: unknown): ReviewState | null {
  try {
    const state = value as ReviewState;
    if ([state?.engineId, state?.engineName, state?.error].some(item => item !== undefined && (typeof item !== 'string' || item.length > 4096))) return null;
    if (state?.seconds !== undefined && (typeof state.seconds !== 'number' || !Number.isFinite(state.seconds) || state.seconds < 1 || state.seconds > 60)) return null;
    if (state?.searchStatus !== undefined && !['idle', 'starting', 'running', 'stopping', 'complete', 'stopped', 'error'].includes(state.searchStatus)) return null;
    if (state?.runId !== undefined && (typeof state.runId !== 'string' || !/^[\w-]{1,128}$/.test(state.runId))) return null;
    if (state?.settingsKey !== undefined && (typeof state.settingsKey !== 'string' || state.settingsKey.length > 100000)) return null;
    if (!state || state.version !== 1 || !validReviewRecord(state.record) || !Array.isArray(state.rows) || state.rows.length > state.record.moves.length ||
      !['complete', 'stopped', 'error'].includes(state.status) || (state.method !== undefined && !['forced', 'adjacent'].includes(state.method)) ||
      !Number.isInteger(state.completed) || state.completed < 0 || state.total !== (state.method === 'forced' ? state.record.moves.length * 2 : state.record.moves.length + 1) || state.completed > state.total) return null;
    const positions = reviewPositions(state.record);
    if (state.search) {
      const search = state.search;
      if (typeof search.engineId !== 'string' || (search.searchId !== undefined && typeof search.searchId !== 'string') ||
        !positions.includes(search.rootSfen) || typeof search.complete !== 'boolean' || !Array.isArray(search.lines) || search.lines.length > 5) return null;
      const ranks = new Set<number>();
      for (const line of search.lines) {
        if (!Number.isInteger(line.rank) || line.rank < 1 || line.rank > 5 || ranks.has(line.rank) || !legalLine(search.rootSfen, line.moves) ||
          [line.score, line.depth, line.nodes, line.nps, line.time].some(score => score !== undefined && (typeof score !== 'number' || !Number.isFinite(score))) ||
          (line.mate !== undefined && line.mate !== '+' && line.mate !== '-' && (typeof line.mate !== 'number' || !Number.isFinite(line.mate))) ||
          (line.bound !== undefined && !['lowerbound', 'upperbound'].includes(line.bound))) return null;
        ranks.add(line.rank);
      }
      if (search.metrics && (typeof search.metrics !== 'object' || Object.entries(search.metrics).some(([key, metric]) => key === 'currentMove' ? typeof metric !== 'string' : !['depth', 'seldepth', 'nodes', 'nps', 'time', 'hashfull'].includes(key) || typeof metric !== 'number' || !Number.isFinite(metric) || metric < 0))) return null;
    }
    const seen = new Set<number>();
    for (const row of state.rows) {
      if (!Number.isInteger(row.ply) || row.ply < 1 || seen.has(row.ply) || row.move !== state.record.moves[row.ply - 1] ||
        row.rootSfen !== positions[row.ply - 1] || row.afterSfen !== positions[row.ply] || !['Sente', 'Gote'].includes(row.side) ||
        !legalLine(row.rootSfen, row.bestLine) || (row.playedLine !== undefined && !legalLine(row.rootSfen, row.playedLine)) ||
        [row.before, row.after, row.loss].some(score => score !== undefined && (typeof score !== 'number' || !Number.isFinite(score)))) return null;
      seen.add(row.ply);
    }
    return state;
  } catch { return null; }
}
