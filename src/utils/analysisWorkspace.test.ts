import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { emptyReview, reviewPositions } from '../usi/gameReview';
import { analysisTarget, recordSelection, reviewEvaluationPoints, selectedRecordPly, selectedVariationId, selectionSfen } from './analysisWorkspace';
import { emptyStudy, saveVariation } from './variationTree';

const record = { initialSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f', '3c3d', '2g2f'] };
const positions = reviewPositions(record);

describe('Independent analysis selection', () => {
  it('captures history positions and preserves them while the live record grows', () => {
    const selection = recordSelection(record, 1);
    const target = analysisTarget(selection, positions[3]);
    expect(target.sfen).toBe(positions[1]);
    expect(selectedRecordPly(selection, record)).toBe(1);
    expect(selectedRecordPly(selection, { ...record, moves: [...record.moves, '8c8d'] })).toBe(1);
    expect(analysisTarget(null, positions[3]).sfen).toBe(positions[3]);
    expect(record.moves).toEqual(['7g7f', '3c3d', '2g2f']);
  });

  it('matches a review continuation to history only while it follows the same moves', () => {
    const selection = { rootSfen: positions[1], moves: ['3c3d', '2g2f'], step: 1, pinned: true, source: 'Review', context: { record, rootPly: 1 } };
    expect(selectedRecordPly(selection, record)).toBe(2);
    expect(selectedRecordPly({ ...selection, moves: ['8c8d'] }, record)).toBeUndefined();
    const study = saveVariation(emptyStudy(), record.initialSfen, record.moves, 'Study');
    expect(selectedVariationId(study, { ...selection, step: 2 })).toBe(study.selectedId);
    const independent = saveVariation(emptyStudy(), positions[1], ['3c3d'], 'Captured root');
    expect(selectedVariationId(independent, selection)).toBe(independent.selectedId);
  });

  it('distinguishes repeated positions by their move path', () => {
    const repetition = { initialSfen: record.initialSfen, moves: ['5i5h', '5a5b', '5h5i', '5b5a'] };
    const start = recordSelection(repetition, 0);
    const returned = recordSelection(repetition, 4);
    expect(selectionSfen(start)).toBe(selectionSfen(returned));
    expect(selectedRecordPly(returned, repetition)).toBe(4);
    expect(analysisTarget(start, '').key).not.toBe(analysisTarget(returned, '').key);
  });

  it('does not silently analyze a partial or invalid replay', () => {
    const selection = { rootSfen: record.initialSfen, moves: ['7g7f', '7g7f'], step: 2, pinned: true, source: 'Invalid' };
    expect(selectionSfen(selection)).toBeNull();
    expect(analysisTarget(selection, positions[3]).sfen).toBe('');
    expect(() => recordSelection(record, 9)).toThrow(/Invalid/);
  });
});

describe('Game Review evaluation graph', () => {
  const rows = record.moves.map((move, index) => ({ ply: index + 1, move, side: 'Sente' as const,
    rootSfen: positions[index], afterSfen: positions[index + 1], before: (index + 1) * 100, after: -500,
    bestLine: [move] }));

  it('plots forced-search best scores at their captured pre-move positions', () => {
    const points = reviewEvaluationPoints({ ...emptyReview, record, method: 'forced', rows });
    expect(points.map(point => [point.ply, point.score])).toEqual([[0, 100], [1, 200], [2, 300]]);
    expect(points.some(point => point.score === -500)).toBe(false);
  });

  it('retains the final post-move score only for adjacent-position reviews', () => {
    const points = reviewEvaluationPoints({ ...emptyReview, record, method: 'adjacent', rows });
    expect(points.map(point => [point.ply, point.score])).toEqual([[0, 100], [1, 200], [2, 300], [3, -500]]);
  });

  it('skips unavailable, nonfinite, and mismatched captured scores', () => {
    const points = reviewEvaluationPoints({ ...emptyReview, record, method: 'forced', rows: [
      { ...rows[0], before: undefined }, { ...rows[1], before: NaN }, { ...rows[2], rootSfen: positions[0] },
    ] });
    expect(points).toEqual([]);
  });
});
