import { Position } from 'tsshogi';
import { detectFormat, parseGame, parseJSON, type GameData } from './gameFormats';
import { parseSavedReview } from './reviewPersistence';
import { recordKey, type ReviewState } from '../usi/gameReview';
import type { EngineConfig } from '../types/engine';
import { validateMateLine } from '../usi/mateResult';
import { validProvenance } from './analysisArchive';

export const GAME_LIBRARY_KEY = 'shogi-game-library';
export const LIBRARY_LIMITS = { games: 200, jobs: 1000, bytes: 8 * 1024 * 1024 };
export interface LibraryGame { id: string; name: string; addedAt: number; game: GameData }
export type BatchKind = 'review' | 'mate';
export type BatchStatus = 'queued' | 'running' | 'paused' | 'complete' | 'error';
export interface BatchJob {
  id: string; gameId: string; kind: BatchKind; status: BatchStatus; engineId: string; engineName: string;
  engineKey: string; options: Record<string, string>; seconds: number; createdAt: number;
  review?: ReviewState; mate?: { status: 'found' | 'nomate' | 'timeout' | 'unsupported' | 'error' | 'stopped'; moves?: string[]; response?: string }; error?: string;
}
export interface GameLibrary { version: 1; games: LibraryGame[]; jobs: BatchJob[] }
export interface LibrarySnapshot { library: GameLibrary; error?: string; blocked: boolean }
const empty = (): GameLibrary => ({ version: 1, games: [], jobs: [] });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const text = (value: unknown, max = 4096): value is string => typeof value === 'string' && value.length <= max;
export function batchEngineKey(engine: EngineConfig): string { return JSON.stringify([engine.id, engine.path, engine.metadata ?? null]); }
export function libraryRecord(game: GameData) { return { initialSfen: Position.newBySFEN(game.position)!.sfen, moves: game.moves.filter(move => move !== 'resign') }; }
function sameRequest(a: BatchJob, b: BatchJob) {
  return a.gameId === b.gameId && a.kind === b.kind && a.engineKey === b.engineKey && a.seconds === b.seconds && JSON.stringify(Object.entries(a.options).sort()) === JSON.stringify(Object.entries(b.options).sort());
}
export function parseGameLibrary(raw: string): GameLibrary {
  if (new Blob([raw]).size > LIBRARY_LIMITS.bytes) throw new Error('The library exceeds 8 MB.');
  const value = JSON.parse(raw) as GameLibrary;
  if (value?.version !== 1 || !Array.isArray(value.games) || !Array.isArray(value.jobs) || value.games.length > LIBRARY_LIMITS.games || value.jobs.length > LIBRARY_LIMITS.jobs) throw new Error('Invalid game library or library limits exceeded.');
  const ids = new Set<string>();
  value.games = value.games.map(entry => {
    if (!entry || !text(entry.id, 128) || !entry.id || ids.has(entry.id) || !text(entry.name, 200) || !Number.isFinite(entry.addedAt)) throw new Error('Invalid library game.');
    const parsed = parseJSON(JSON.stringify(entry.game));
    if (!parsed.success || !parsed.data || parsed.data.metadata.gameId !== entry.id || parsed.data.moves.length > 4096) throw new Error(parsed.error ?? 'Invalid library record.');
    libraryRecord(parsed.data); ids.add(entry.id);
    return { id: entry.id, name: entry.name, addedAt: entry.addedAt, game: parsed.data };
  });
  const jobs = new Set<string>();
  value.jobs = value.jobs.map(job => {
    const game = value.games.find(entry => entry.id === job?.gameId);
    if (!job || !game || !text(job.id, 128) || !job.id || jobs.has(job.id) || !['review', 'mate'].includes(job.kind) || !['queued', 'running', 'paused', 'complete', 'error'].includes(job.status) || !text(job.engineId, 128) || !text(job.engineName) || !text(job.engineKey, 100000) || !Number.isFinite(job.createdAt) || !Number.isInteger(job.seconds) || job.seconds < 1 || job.seconds > 60 || !job.options || Array.isArray(job.options) || typeof job.options !== 'object' || Object.entries(job.options).length > 256 || Object.entries(job.options).some(([key, val]) => !text(key, 256) || !text(val)) || (job.error !== undefined && !text(job.error))) throw new Error('Invalid batch job.');
    const review = job.review ? parseSavedReview(job.review) : undefined;
    if (job.review && (!review || !review.settingsKey || !validProvenance(review.provenance) || !validProvenance(review.searchProvenance) || review.method !== 'forced' || review.engineId !== job.engineId || review.seconds !== job.seconds || !review.record || recordKey(review.record) !== recordKey(libraryRecord(game.game)) || review.completed < review.rows.length * 2 || review.rows.some((row, index) => row.ply !== index + 1))) throw new Error('Invalid review checkpoint.');
    if (job.kind === 'review' && job.status === 'complete' && (!review || review.status !== 'complete' || review.completed !== review.total || review.rows.length !== libraryRecord(game.game).moves.length)) throw new Error('Incomplete review marked finished.');
    if (job.mate) {
      if (!['found', 'nomate', 'timeout', 'unsupported', 'error', 'stopped'].includes(job.mate.status) || (job.mate.response !== undefined && !text(job.mate.response))) throw new Error('Invalid mate result.');
      if (job.mate.status === 'found') validateMateLine(game.game.position, job.mate.moves ?? []);
    }
    if (job.kind === 'mate' && job.status === 'complete' && (!job.mate || !['found', 'nomate'].includes(job.mate.status))) throw new Error('Inconclusive mate search marked finished.');
    jobs.add(job.id);
    return { id: job.id, gameId: job.gameId, kind: job.kind, status: job.status === 'running' ? 'paused' : job.status, engineId: job.engineId, engineName: job.engineName, engineKey: job.engineKey, options: job.options, seconds: job.seconds, createdAt: job.createdAt, review: review ?? undefined, mate: job.mate, error: job.error };
  });
  return value;
}

export function filterLibraryGames(games: LibraryGame[], query: string, result: string, work: string, jobs: BatchJob[]): LibraryGame[] {
  const words = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return games.filter(entry => {
    const metadata = entry.game.metadata;
    const haystack = [entry.name, metadata.name, metadata.player1Name, metadata.player2Name, metadata.date, metadata.gameType, metadata.location, metadata.opening].join(' ').toLocaleLowerCase();
    return words.every(word => haystack.includes(word)) && (!result || (metadata.result ?? 'ongoing') === result) && (!work || (work === 'unreviewed' ? !jobs.some(job => job.gameId === entry.id && job.kind === 'review' && job.status === 'complete') : jobs.some(job => job.gameId === entry.id && job.status === work)));
  });
}

/** Every mutation is a single persisted snapshot. Failed writes retain downloadable session data and halt the queue. */
export class GameLibraryStore {
  private snapshot: LibrarySnapshot;
  private listeners = new Set<() => void>();
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    try { const raw = storage.getItem(GAME_LIBRARY_KEY); this.snapshot = { library: raw ? parseGameLibrary(raw) : empty(), blocked: false }; }
    catch (error) { this.snapshot = { library: empty(), blocked: true, error: `Saved library could not be read: ${String(error)}. Export the stored data before replacing it.` }; }
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private publish(snapshot: LibrarySnapshot) { this.snapshot = snapshot; this.listeners.forEach(listener => listener()); }
  private write(library: GameLibrary) {
    if (this.snapshot.blocked) throw new Error('Export and replace the unreadable library before making changes.');
    const raw = JSON.stringify(library);
    if (library.games.length > LIBRARY_LIMITS.games || library.jobs.length > LIBRARY_LIMITS.jobs || new Blob([raw]).size > LIBRARY_LIMITS.bytes) throw new Error('Library limit reached: 200 games, 1000 jobs, 8 MB. Export and remove entries to make room.');
    try { this.storage.setItem(GAME_LIBRARY_KEY, raw); this.publish({ library, blocked: false }); }
    catch (error) { this.publish({ library, blocked: false, error: `Library could not be saved: ${String(error)}. Export a backup before leaving; batch processing is paused.` }); throw error; }
  }
  // Keep backups within the same byte limit as persisted data, even near capacity.
  export() { return JSON.stringify(this.snapshot.library); }
  raw() { return this.storage.getItem(GAME_LIBRARY_KEY) ?? ''; }
  replace(raw: string) {
    const library = parseGameLibrary(raw);
    this.storage.setItem(GAME_LIBRARY_KEY, JSON.stringify(library));
    this.publish({ library, blocked: false });
  }
  retrySave() { this.write(this.snapshot.library); }
  halt(cause: unknown) {
    const library = { ...this.snapshot.library, jobs: this.snapshot.library.jobs.map(job => job.status === 'running' ? { ...job, status: 'paused' as const } : job) };
    this.publish({ library, blocked: this.snapshot.blocked, error: this.snapshot.error ?? `Batch processing paused: ${String(cause)}. Export a backup and retry saving before resuming.` });
  }
  add(records: Array<{ name: string; game: GameData }>) {
    const library = clone(this.snapshot.library); let added = 0;
    for (const item of records) {
      const parsed = parseJSON(JSON.stringify(item.game));
      if (!parsed.success || !parsed.data || parsed.data.moves.length > 4096) throw new Error(parsed.error ?? 'Record exceeds 4096 moves.');
      const game = parsed.data;
      const key = recordKey(libraryRecord(game));
      const existing = library.games.find(entry => entry.id === game.metadata.gameId);
      if (existing && recordKey(libraryRecord(existing.game)) !== key) throw new Error('A different record already uses this game identity. Export and remove the old library copy before importing its replacement.');
      if (library.games.some(entry => game.metadata.gameId ? entry.id === game.metadata.gameId : recordKey(libraryRecord(entry.game)) === key && entry.name === item.name)) continue;
      game.metadata.gameId ??= crypto.randomUUID();
      library.games.push({ id: game.metadata.gameId, name: item.name.slice(0, 200) || game.metadata.name || 'Imported game', addedAt: Date.now(), game }); added++;
    }
    this.write(library); return added;
  }
  importText(name: string, raw: string) {
    if (new Blob([raw]).size > LIBRARY_LIMITS.bytes) throw new Error('Import exceeds 8 MB.');
    const format = detectFormat(raw);
    if (!format) throw new Error('Unsupported record format.');
    const parsed = parseGame(raw, format);
    if (!parsed.success || !parsed.data) throw new Error(parsed.error ?? 'Unsupported record.');
    return this.add([{ name, game: parsed.data }]);
  }
  importLocalSaves() {
    const saves = JSON.parse(this.storage.getItem('shogi-saved-games') ?? '{}') as Record<string, string>;
    const extras = JSON.parse(this.storage.getItem('shogi-saved-game-replay-metadata') ?? '{}');
    const records = Object.entries(saves).map(([name, raw]) => {
      const format = detectFormat(raw);
      if (!format) throw new Error(`${name}: Unsupported record format.`);
      const parsed = parseGame(raw, format);
      if (!parsed.success || !parsed.data) throw new Error(`${name}: ${parsed.error}`);
      const extra = extras[name];
      return { name, game: { ...parsed.data, appearance: parsed.data.appearance ?? extra?.appearance, clockSnapshots: parsed.data.clockSnapshots ?? extra?.clockSnapshots, analysis: parsed.data.analysis ?? extra?.analysis, matchup: parsed.data.matchup ?? extra?.matchup, network: parsed.data.network ?? extra?.network, metadata: { ...parsed.data.metadata, gameId: parsed.data.metadata.gameId ?? extra?.gameId } } };
    });
    return this.add(records);
  }
  removeGame(id: string) { this.write({ ...this.snapshot.library, games: this.snapshot.library.games.filter(game => game.id !== id), jobs: this.snapshot.library.jobs.filter(job => job.gameId !== id) }); }
  clearFinished() { this.write({ ...this.snapshot.library, jobs: this.snapshot.library.jobs.filter(job => job.status !== 'complete') }); }
  removeJob(id: string) { this.write({ ...this.snapshot.library, jobs: this.snapshot.library.jobs.filter(job => job.id !== id) }); }
  enqueue(gameIds: string[], kind: BatchKind, engine: EngineConfig, options: Record<string, string>, seconds: number) {
    if (!engine.enabled || !Number.isInteger(seconds) || seconds < 1 || seconds > 60 || Object.entries(options).length > 256 || Object.entries(options).some(([key, value]) => !text(key, 256) || !text(value))) throw new Error('Choose an enabled engine, valid options and 1–60 seconds.');
    const library = clone(this.snapshot.library); let added = 0;
    for (const game of library.games.filter(entry => gameIds.includes(entry.id))) {
      if (kind === 'review' && !libraryRecord(game.game).moves.length) continue;
      const job: BatchJob = { id: crypto.randomUUID(), gameId: game.id, kind, status: 'queued', engineId: engine.id, engineName: engine.display_name || engine.name, engineKey: batchEngineKey(engine), options: { ...options }, seconds, createdAt: Date.now() };
      if (library.jobs.some(existing => sameRequest(existing, job))) continue;
      library.jobs.push(job); added++;
    }
    this.write(library); return added;
  }
  updateJob(id: string, changes: Partial<BatchJob>, game?: GameData) {
    const library = { ...this.snapshot.library, jobs: this.snapshot.library.jobs.map(job => job.id === id ? { ...job, ...clone(changes) } : job) };
    if (game) library.games = library.games.map(entry => entry.id === game.metadata.gameId ? { ...entry, game: clone(game) } : entry);
    this.write(library);
  }
}
