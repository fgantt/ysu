import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { createTrainingExercise, parseTrainingLibrary, TrainingLibraryStore, TRAINING_KEY } from './mistakeTraining';
import { emptyReview, reviewPositions } from '../usi/gameReview';
const record = { initialSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'] };
const positions = reviewPositions(record);
const row = { ply: 1, side: 'Sente' as const, move: '7g7f', rootSfen: positions[0], afterSfen: positions[1], bestLine: ['2g2f', '8c8d'], loss: 200 };
const exercise = () => createTrainingExercise({ ...emptyReview, engineName: 'Engine 9' }, row, 'game-a');
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
describe('Personal training library', () => {
  it('persists independent captured positions, solutions, provenance and progress across reload', () => {
    const store = new TrainingLibraryStore(); const item = exercise(); store.save(item); item.bestLine.push('2f2e');
    const saved = new TrainingLibraryStore().getSnapshot().library.exercises[0];
    expect(saved.bestLine).toEqual(['2g2f', '8c8d']); expect(saved.source).toMatchObject({ gameId: 'game-a', ply: 1, engineName: 'Engine 9', loss: 200 });
    store.save({ ...saved, attempts: 2, solved: 1 });
    expect(new TrainingLibraryStore().getSnapshot().library.exercises[0]).toMatchObject({ attempts: 2, solved: 1 });
  });
  it('imports valid backups, merges IDs conservatively and rejects bad lines before overwriting', () => {
    const store = new TrainingLibraryStore(); const item = exercise(); store.save(item);
    const old = JSON.stringify(store.getSnapshot().library); store.save({ ...item, attempts: 2, solved: 1 }); store.import(old);
    expect(store.getSnapshot().library.exercises[0].attempts).toBe(2);
    const damaged = { version: 1, exercises: [{ ...item, bestLine: ['1a1i'] }] };
    expect(() => store.import(JSON.stringify(damaged))).toThrow(/Invalid/);
    expect(() => parseTrainingLibrary(' '.repeat(2000001))).toThrow(/2 MB/);
    expect(store.getSnapshot().library.exercises[0].attempts).toBe(2);
  });
  it('retains corrupt storage until explicit validated import and keeps a damaged copy', () => {
    localStorage.setItem(TRAINING_KEY, '{bad'); const store = new TrainingLibraryStore(); const item = exercise();
    expect(store.getSnapshot().blocked).toBe(true); store.save(item);
    expect(localStorage.getItem(TRAINING_KEY)).toBe('{bad');
    store.import(JSON.stringify({ version: 1, exercises: [item] }));
    expect(store.getSnapshot().blocked).toBe(false); expect(localStorage.getItem(TRAINING_KEY + ':damaged')).toBe('{bad');
  });
  it('keeps exercises downloadable when local storage fails and removes entries explicitly', () => {
    const store = new TrainingLibraryStore(); const item = exercise();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    store.save(item); expect(store.getSnapshot().error).toContain('Download a training backup');
    expect(parseTrainingLibrary(JSON.stringify(store.getSnapshot().library)).exercises).toHaveLength(1);
    store.remove(item.id); expect(store.getSnapshot().library.exercises).toEqual([]);
  });
});
