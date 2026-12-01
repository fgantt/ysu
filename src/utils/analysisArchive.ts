import { Position } from 'tsshogi';
import type { ThinkingHistoryEntry } from './thinkingHistory';
import type { ArchiveOwner, SearchProvenance } from './analysisProvenance';
import { validAnalysisBudget } from '../usi/analysisLimits';
import type { ReviewState } from '../usi/gameReview';
import { legalLine, parseSavedReview, validReviewRecord } from './reviewPersistence';
import { validateMateLine } from '../usi/mateResult';
import { validRootMoves } from './rootMoves';

export const ARCHIVE_PREFIX = 'shogi-analysis-archive:';
export const ARCHIVE_SEARCH_LIMIT = 100;
export const ARCHIVE_REVIEW_LIMIT = 10;
const MAX_SIZE = 2_000_000;
export interface ArchivedSearch extends ThinkingHistoryEntry { updatedAt: number; note?: string }
export interface ArchivedReview { id: string; updatedAt: number; state: ReviewState }
export interface AnalysisArchive {
  version: 1; gameId: string; rootSfen: string; updatedAt: number; notes: string;
  notesUpdatedAt?: number;
  searches: ArchivedSearch[]; reviews: ArchivedReview[];
}
export interface ArchiveSnapshot { archive: AnalysisArchive; error: string; recoverable: boolean; blocked: boolean }
const text = (value: unknown, limit = 4096): value is string => typeof value === 'string' && value.length <= limit;
const time = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
export const validGameId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
function validOptions(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).length <= 256 && Object.entries(value).every(([key, item]) => text(key) && text(item));
}
export function validProvenance(value: SearchProvenance | undefined): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object') return false;
  if (value.mode !== undefined && !['analysis', 'mate'].includes(value.mode)) return false;
  return !!value.engine && [value.engine.configId, value.engine.name, value.engine.path].every(item => text(item)) &&
    [value.engine.reportedName, value.engine.author].every(item => item === undefined || text(item)) && time(value.requestedAt) &&
    !!value.budget && validAnalysisBudget(value.budget) && Number.isInteger(value.candidates) && value.candidates >= 1 && value.candidates <= 5 &&
    (value.options === undefined || validOptions(value.options)) &&
    (value.searchMoves === undefined || (Array.isArray(value.searchMoves) && value.searchMoves.length <= 256 && value.searchMoves.every(move => text(move, 8))));
}
function validSearch(entry: ArchivedSearch, archive: Pick<AnalysisArchive, 'gameId' | 'rootSfen'>): boolean {
  const search = entry.search;
  if (!text(entry.id) || !text(entry.engineName) || !['game', 'analysis', 'review', 'comparison', 'mate'].includes(entry.source) ||
    !['complete', 'stopped', 'error', 'interrupted'].includes(entry.status) || !time(entry.startedAt) || !time(entry.updatedAt) ||
    (entry.finishedAt !== undefined && !time(entry.finishedAt)) || (entry.note !== undefined && !text(entry.note, 10000)) ||
    (entry.warning !== undefined && !text(entry.warning)) ||
    !entry.context || entry.context.gameId !== archive.gameId || !validReviewRecord(entry.context.record) || entry.context.record.initialSfen !== archive.rootSfen ||
    !validProvenance(entry.context.provenance) || !search || !text(search.engineId) || !text(search.rootSfen) || !Position.newBySFEN(search.rootSfen) ||
    typeof search.complete !== 'boolean' || !Array.isArray(search.lines) || search.lines.length > 5) return false;
  const ranks = new Set<number>();
  const restrictions = entry.context.provenance?.searchMoves;
  if (restrictions && (!validRootMoves(Position.newBySFEN(search.rootSfen)!, restrictions) || entry.context.provenance!.candidates > restrictions.length)) return false;
  for (const line of search.lines) {
    if (!line || !Number.isInteger(line.rank) || line.rank < 1 || line.rank > 5 || ranks.has(line.rank) || !legalLine(search.rootSfen, line.moves) ||
      [line.score, line.depth, line.nodes, line.nps, line.time].some(value => value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) ||
      (line.mate !== undefined && line.mate !== '+' && line.mate !== '-' && (typeof line.mate !== 'number' || !Number.isFinite(line.mate))) ||
      (line.bound !== undefined && !['lowerbound', 'upperbound'].includes(line.bound))) return false;
    ranks.add(line.rank);
  }
  if (search.metrics && (typeof search.metrics !== 'object' || Object.entries(search.metrics).some(([key, value]) => key === 'currentMove' ? !text(value) : !['depth', 'seldepth', 'nodes', 'nps', 'time', 'hashfull'].includes(key) || !time(value)))) return false;
  if (entry.source === 'mate') {
    const result = entry.context.mateResult;
    if (!result || !['found', 'nomate', 'timeout', 'unsupported', 'error', 'stopped'].includes(result.status) ||
      (result.response !== undefined && !text(result.response)) || (result.capability !== undefined && !['unverified', 'responded', 'unsupported'].includes(result.capability))) return false;
    if (result.status === 'found') {
      try { if (search.lines.length !== 1) return false; validateMateLine(search.rootSfen, search.lines[0].moves); } catch { return false; }
    }
  }
  return true;
}

export function parseAnalysisArchive(raw: string): AnalysisArchive {
  if (raw.length > MAX_SIZE) throw new Error('Analysis backup exceeds the 2 MB limit.');
  const archive = JSON.parse(raw) as AnalysisArchive;
  if (!archive || archive.version !== 1 || !validGameId(archive.gameId) || !text(archive.rootSfen) || !Position.newBySFEN(archive.rootSfen) ||
    !time(archive.updatedAt) || !text(archive.notes, 10000) || !Array.isArray(archive.searches) || archive.searches.length > ARCHIVE_SEARCH_LIMIT ||
    (archive.notesUpdatedAt !== undefined && !time(archive.notesUpdatedAt)) ||
    !Array.isArray(archive.reviews) || archive.reviews.length > ARCHIVE_REVIEW_LIMIT ||
    archive.searches.some(entry => !entry || typeof entry !== 'object') || archive.reviews.some(entry => !entry || typeof entry !== 'object') ||
    new Set(archive.searches.map(entry => entry.id)).size !== archive.searches.length || archive.searches.some(entry => !validSearch(entry, archive)) ||
    new Set(archive.reviews.map(entry => entry.id)).size !== archive.reviews.length || archive.reviews.some(entry => !text(entry.id) || !time(entry.updatedAt) || !parseSavedReview(entry.state) || !validProvenance(entry.state.provenance) || !validProvenance(entry.state.searchProvenance))) {
    throw new Error('Invalid or incompatible analysis backup.');
  }
  return archive;
}
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const blank = (owner: ArchiveOwner): AnalysisArchive => ({ version: 1, gameId: owner.gameId, rootSfen: owner.record.initialSfen, updatedAt: 0, notesUpdatedAt: 0, notes: '', searches: [], reviews: [] });
function legacyReviewId(state: ReviewState): string {
  const key = JSON.stringify([state.record, state.settingsKey, state.engineId, state.method]);
  let first = 2166136261; let second = 3339675911;
  for (const character of key) { first = Math.imul(first ^ character.charCodeAt(0), 16777619); second = Math.imul(second ^ character.charCodeAt(0), 16777619); }
  return `legacy-${(first >>> 0).toString(16)}-${(second >>> 0).toString(16)}`;
}

/** Per-game storage. Read/restore never starts engines or writes over damaged data. */
export class AnalysisArchiveStore {
  private captured = new WeakSet<ThinkingHistoryEntry>();
  private validatedRaw = new Map<string, string>();
  private snapshots = new Map<string, ArchiveSnapshot>();
  private listeners = new Set<() => void>();
  constructor(private storage = () => globalThis.localStorage, private now = Date.now) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private cacheKey(owner: ArchiveOwner) { return JSON.stringify([owner.gameId, owner.record.initialSfen]); }
  private publish(owner: ArchiveOwner, snapshot: ArchiveSnapshot) { this.snapshots.set(this.cacheKey(owner), snapshot); for (const listener of this.listeners) listener(); }
  getSnapshot = (owner: ArchiveOwner): ArchiveSnapshot => {
    const cached = this.snapshots.get(this.cacheKey(owner));
    if (cached?.archive.rootSfen === owner.record.initialSfen) return cached;
    const key = ARCHIVE_PREFIX + owner.gameId;
    let archive = blank(owner); let error = ''; let blocked = false; let recoverable = false;
    try {
      const storage = this.storage();
      const raw = storage.getItem(key);
      const backup = storage.getItem(key + ':backup');
      let previous: AnalysisArchive | undefined;
      try { if (backup) previous = parseAnalysisArchive(backup); } catch { /* Preserve an unreadable backup too. */ }
      recoverable = previous?.gameId === owner.gameId && previous.rootSfen === owner.record.initialSfen;
      if (raw) {
        try {
          const value = parseAnalysisArchive(raw);
          if (value.gameId !== owner.gameId || value.rootSfen !== owner.record.initialSfen) throw new Error('Record identity mismatch.');
          archive = value;
          this.validatedRaw.set(this.cacheKey(owner), raw);
        } catch {
          if (recoverable) archive = previous!;
          blocked = true;
          error = recoverable ? 'The saved archive is damaged. A previous backup is available; restore it or download the recovered data. The damaged copy has been retained.' : 'The saved archive could not be read and has been retained. Import a valid analysis backup to repair it.';
        }
      }
    } catch { error = 'Local storage is unavailable. Analysis remains in this session; download a backup to keep it.'; }
    const snapshot = { archive, error, blocked, recoverable };
    this.snapshots.set(this.cacheKey(owner), snapshot);
    return snapshot;
  };
  private write(owner: ArchiveOwner, archive: AnalysisArchive, explicit = false) {
    const current = this.getSnapshot(owner);
    let error = current.error; let blocked = current.blocked; let recoverable = current.recoverable;
    try {
      const raw = JSON.stringify(archive);
      if (raw.length > MAX_SIZE) {
        this.publish(owner, { ...current, error: 'The archive reached its 2 MB limit. Download a backup and remove older results. New results remain in session history.' });
        return;
      }
      if (blocked && !explicit) throw new Error(current.error);
      const storage = this.storage(); const key = ARCHIVE_PREFIX + owner.gameId;
      const previous = storage.getItem(key);
      let previousValid = false;
      if (previous) {
        previousValid = this.validatedRaw.get(this.cacheKey(owner)) === previous;
        if (!previousValid) {
          try { const value = parseAnalysisArchive(previous); previousValid = value.gameId === owner.gameId && value.rootSfen === owner.record.initialSfen; } catch { /* Retain damaged data. */ }
        }
        if (!previousValid && !explicit) { blocked = true; throw new Error('The stored archive changed or is damaged. Import a valid backup to repair it.'); }
        if (!previousValid) storage.setItem(key + ':damaged', previous);
      }
      storage.setItem(key, raw);
      this.validatedRaw.set(this.cacheKey(owner), raw);
      blocked = false; error = '';
      try { storage.setItem(key + ':backup', previous && previousValid ? previous : raw); recoverable = true; }
      catch { error = 'Analysis was saved, but the previous-version backup could not be updated. Download a backup to keep another copy.'; }
    } catch (cause) { error = `${cause instanceof Error ? cause.message : 'Analysis could not be saved.'} Analysis remains in this session; download a backup to keep it.`; }
    this.publish(owner, { archive, error, blocked, recoverable });
  }
  saveSearch(entry: ThinkingHistoryEntry) {
    if (!entry.context || entry.status === 'searching' || this.captured.has(entry)) return;
    const owner = entry.context;
    const current = this.getSnapshot(owner).archive;
    const stamp = Math.max(this.now(), current.updatedAt + 1);
    const previous = current.searches.find(value => value.id === entry.id);
    const value: ArchivedSearch = { ...clone(entry), updatedAt: stamp, note: previous?.note };
    // Invalid engine PVs remain visible in live telemetry, but are not restored as valid archived lines.
    value.search.lines = value.search.lines.filter(line => legalLine(value.search.rootSfen, line.moves));
    if (value.search.lines.length !== entry.search.lines.length) value.warning = 'Some engine continuations could not be legally replayed and were omitted from this archive. The original reports remain in session history.';
    if (!validSearch(value, current)) return;
    this.captured.add(entry);
    if (previous && JSON.stringify({ ...previous, updatedAt: 0 }) === JSON.stringify({ ...value, updatedAt: 0 })) return;
    this.write(owner, { ...current, updatedAt: stamp, searches: [value, ...current.searches.filter(item => item.id !== entry.id)].slice(0, ARCHIVE_SEARCH_LIMIT) });
  }
  saveReview(owner: ArchiveOwner, state: ReviewState) {
    if (!state.record || (!state.completed && !['complete', 'stopped', 'error'].includes(state.status))) return;
    const saved = clone({ ...state, status: ['running', 'stopping'].includes(state.status) ? 'stopped' as const : state.status });
    if (!parseSavedReview(saved) || !validProvenance(saved.provenance) || !validProvenance(saved.searchProvenance)) return;
    const current = this.getSnapshot(owner).archive;
    const stamp = Math.max(this.now(), current.updatedAt + 1);
    const id = state.runId ?? legacyReviewId(state);
    const previous = current.reviews.find(value => value.id === id);
    if (previous && JSON.stringify(previous.state) === JSON.stringify(saved)) return;
    this.write(owner, { ...current, updatedAt: stamp, reviews: [{ id, updatedAt: stamp, state: saved }, ...current.reviews.filter(value => value.id !== id)].slice(0, ARCHIVE_REVIEW_LIMIT) });
  }
  editNotes(owner: ArchiveOwner, notes: string, expected: string, searchId?: string) {
    if (!text(notes, 10000)) throw new Error('Notes may contain at most 10000 characters.');
    const current = this.getSnapshot(owner).archive;
    const stamp = Math.max(this.now(), current.updatedAt + 1);
    if (searchId) {
      const entry = current.searches.find(value => value.id === searchId);
      if (!entry || (entry.note ?? '') !== expected) throw new Error('These notes changed in another window. Reopen them before saving.');
      this.write(owner, { ...current, updatedAt: stamp, searches: current.searches.map(value => value.id === searchId ? { ...value, note: notes, updatedAt: stamp } : value) });
    } else {
      if (current.notes !== expected) throw new Error('These notes changed in another window. Reopen them before saving.');
      this.write(owner, { ...current, updatedAt: stamp, notesUpdatedAt: stamp, notes });
    }
  }
  importArchive(owner: ArchiveOwner, raw: string) {
    const incoming = parseAnalysisArchive(raw);
    if (incoming.gameId !== owner.gameId || incoming.rootSfen !== owner.record.initialSfen) throw new Error('This analysis backup belongs to a different game. Open its matching JSON game first.');
    const current = this.getSnapshot(owner).archive;
    const merge = <T extends { id: string; updatedAt: number }>(a: T[], b: T[], limit: number) => {
      const values = new Map(a.map(value => [value.id, value]));
      for (const value of b) if (!values.has(value.id) || values.get(value.id)!.updatedAt < value.updatedAt) values.set(value.id, value);
      return [...values.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
    };
    const incomingNotes = (incoming.notesUpdatedAt ?? incoming.updatedAt) > (current.notesUpdatedAt ?? current.updatedAt);
    const merged: AnalysisArchive = { ...current, notes: incomingNotes ? incoming.notes : current.notes,
      notesUpdatedAt: incomingNotes ? incoming.notesUpdatedAt ?? incoming.updatedAt : current.notesUpdatedAt,
      updatedAt: Math.max(current.updatedAt, incoming.updatedAt),
      searches: merge(current.searches, incoming.searches, ARCHIVE_SEARCH_LIMIT), reviews: merge(current.reviews, incoming.reviews, ARCHIVE_REVIEW_LIMIT) };
    if (JSON.stringify(merged).length > MAX_SIZE) throw new Error('The merged archive exceeds 2 MB. Keep the original backup and remove older results before importing.');
    this.write(owner, merged, true);
  }
  recover(owner: ArchiveOwner) {
    const raw = this.storage().getItem(ARCHIVE_PREFIX + owner.gameId + ':backup');
    if (!raw) throw new Error('No previous analysis backup is available.');
    this.importArchive(owner, raw);
  }
  remove(owner: ArchiveOwner, id: string, kind: 'search' | 'review') {
    const current = this.getSnapshot(owner).archive;
    this.write(owner, { ...current, updatedAt: this.now(), searches: kind === 'search' ? current.searches.filter(value => value.id !== id) : current.searches,
      reviews: kind === 'review' ? current.reviews.filter(value => value.id !== id) : current.reviews });
  }
}
export const analysisArchiveStore = new AnalysisArchiveStore();
