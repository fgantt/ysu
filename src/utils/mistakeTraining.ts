import { Position } from 'tsshogi';
import type { ReviewRow, ReviewState } from '../usi/gameReview';
import { legalLine } from './reviewPersistence';

export interface TrainingExercise {
  id: string; label: string; rootSfen: string; bestLine: string[]; playedMove: string;
  source: { gameId?: string; ply: number; engineName: string; loss?: number };
  updatedAt: number; attempts: number; solved: number;
}
export interface TrainingLibrary { version: 1; exercises: TrainingExercise[] }
export interface TrainingLibrarySnapshot { library: TrainingLibrary; error: string; blocked: boolean }
export const TRAINING_KEY = 'shogi-mistake-exercises';
export const TRAINING_LIMIT = 100;
const MAX_SIZE = 2_000_000;
const string = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
export function legalTrainingMove(root: string, move: string): boolean {
  if (typeof move !== 'string' || move.length > 8) return false;
  const position = Position.newBySFEN(root);
  const candidate = position?.createMoveByUSI(move);
  return !!candidate && candidate.usi === move && position!.isValidMove(candidate);
}
export function validExercise(value: unknown): value is TrainingExercise {
  if (!value || typeof value !== 'object') return false;
  const item = value as TrainingExercise;
  try {
    return string(item.id, 128) && /^[\w-]+$/.test(item.id) && string(item.label, 160) && string(item.rootSfen, 4096) &&
      Array.isArray(item.bestLine) && item.bestLine.length > 0 && legalLine(item.rootSfen, item.bestLine) &&
      typeof item.playedMove === 'string' && legalTrainingMove(item.rootSfen, item.playedMove) &&
      !!item.source && count(item.source.ply) && item.source.ply >= 1 && string(item.source.engineName, 4096) &&
      (item.source.gameId === undefined || (string(item.source.gameId, 128) && /^[\w-]+$/.test(item.source.gameId))) &&
      (item.source.loss === undefined || (Number.isFinite(item.source.loss) && item.source.loss >= 0)) &&
      count(item.updatedAt) && count(item.attempts) && count(item.solved) && item.solved <= item.attempts;
  } catch { return false; }
}
export function createTrainingExercise(review: ReviewState, row: ReviewRow, gameId?: string): TrainingExercise {
  const exercise: TrainingExercise = { id: crypto.randomUUID(), label: `Move ${row.ply} · ${row.side}`, rootSfen: row.rootSfen,
    bestLine: [...row.bestLine], playedMove: row.move, source: { gameId, ply: row.ply, engineName: review.engineName ?? 'Review engine', loss: row.loss }, updatedAt: Date.now(), attempts: 0, solved: 0 };
  if (!validExercise(exercise)) throw new Error('This reviewed move has no legal saved solution to retry.');
  return exercise;
}
export function parseTrainingLibrary(raw: string): TrainingLibrary {
  if (raw.length > MAX_SIZE) throw new Error('Training backup exceeds 2 MB.');
  const value = JSON.parse(raw) as TrainingLibrary;
  if (value?.version !== 1 || !Array.isArray(value.exercises) || value.exercises.length > TRAINING_LIMIT ||
    !value.exercises.every(validExercise) || new Set(value.exercises.map(item => item.id)).size !== value.exercises.length) throw new Error('Invalid training backup.');
  return value;
}

export class TrainingLibraryStore {
  private snapshot?: TrainingLibrarySnapshot;
  private listeners = new Set<() => void>();
  constructor(private storage = () => globalThis.localStorage) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = (): TrainingLibrarySnapshot => {
    if (!this.snapshot) {
      this.snapshot = { library: { version: 1, exercises: [] }, error: '', blocked: false };
      try { const raw = this.storage().getItem(TRAINING_KEY); if (raw) this.snapshot.library = parseTrainingLibrary(raw); }
      catch { this.snapshot = { ...this.snapshot, error: 'Saved training data could not be read and has been retained. Import a valid backup to repair it. New exercises remain available in this session.', blocked: true }; }
    }
    return this.snapshot;
  };
  private write(library: TrainingLibrary, repair = false) {
    const current = this.getSnapshot();
    const raw = JSON.stringify(library);
    parseTrainingLibrary(raw);
    let error = ''; let blocked = current.blocked;
    try {
      if (blocked && !repair) throw new Error('Damaged training data has been retained. Import a valid backup to repair it.');
      const storage = this.storage(); const previous = storage.getItem(TRAINING_KEY);
      if (previous) {
        try { parseTrainingLibrary(previous); }
        catch {
          if (!repair) { blocked = true; throw new Error('Stored training data is damaged and has been retained.'); }
          storage.setItem(TRAINING_KEY + ':damaged', previous);
        }
      }
      storage.setItem(TRAINING_KEY, raw); blocked = false;
    } catch (cause) { error = `${cause instanceof Error ? cause.message : 'Training data could not be saved.'} Download a training backup to keep this session's exercises.`; }
    this.snapshot = { library, error, blocked };
    for (const listener of this.listeners) listener();
  }
  save(exercise: TrainingExercise) {
    if (!validExercise(exercise)) throw new Error('Invalid training exercise.');
    const current = this.getSnapshot().library;
    const previous = current.exercises.find(item => item.id === exercise.id);
    const saved = JSON.parse(JSON.stringify({ ...exercise, updatedAt: Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1) })) as TrainingExercise;
    this.write({ version: 1, exercises: [saved, ...current.exercises.filter(item => item.id !== saved.id)] });
  }
  remove(id: string) { this.write({ version: 1, exercises: this.getSnapshot().library.exercises.filter(item => item.id !== id) }); }
  import(raw: string) {
    const incoming = parseTrainingLibrary(raw);
    const merged = new Map(this.getSnapshot().library.exercises.map(item => [item.id, item]));
    for (const item of incoming.exercises) if (!merged.has(item.id) || merged.get(item.id)!.updatedAt < item.updatedAt) merged.set(item.id, item);
    this.write({ version: 1, exercises: [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt) }, true);
  }
}
export const trainingLibraryStore = new TrainingLibraryStore();
