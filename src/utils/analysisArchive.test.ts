import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { AnalysisArchiveStore, ARCHIVE_PREFIX, parseAnalysisArchive } from './analysisArchive';
import { captureProvenance, type ArchiveOwner } from './analysisProvenance';
import { emptyReview, reviewPositions, type ReviewState } from '../usi/gameReview';
import { generateJSON, parseJSON, type GameData } from './gameFormats';
import type { ThinkingHistoryEntry } from './thinkingHistory';

const record = { initialSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'] };
const owner: ArchiveOwner = { gameId: 'archive-game-a', record };
const other: ArchiveOwner = { ...owner, gameId: 'archive-game-b' };
const positions = reviewPositions(record);
const provenance = captureProvenance({ id: 'config', name: 'Engine', display_name: 'My engine', path: '/engine', enabled: true, is_builtin: false,
  is_favorite: false, created_at: '', metadata: { name: 'Engine 9.0', options: [] } }, { kind: 'time', value: 5 }, 1, { Threads: '2', Hash: '128' });
const entry = (id = 'run', context = owner): ThinkingHistoryEntry => ({ id, source: 'analysis', engineName: 'My engine', startedAt: 1, finishedAt: 2, status: 'complete',
  search: { engineId: id, rootSfen: record.initialSfen, complete: true, lines: [{ rank: 1, moves: ['7g7f'], score: 42, depth: 10 }] },
  context: { ...context, provenance: structuredClone(provenance) } });
const review: ReviewState = { ...emptyReview, runId: 'review-run', method: 'forced', status: 'complete', record, engineId: 'config', engineName: 'Engine',
  completed: 2, total: 2, provenance, rows: [{ ply: 1, move: '7g7f', side: 'Sente', rootSfen: positions[0], afterSfen: positions[1], before: 42, after: 10, bestLine: ['2g2f'], playedLine: ['7g7f'] }] };
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe('Per-game analysis archive', () => {
  it('keeps games with identical moves separate and restores results without runtime state', () => {
    const store = new AnalysisArchiveStore();
    store.saveSearch(entry()); store.saveReview(owner, review); store.editNotes(owner, 'Opening notes', '');
    store.saveSearch(entry('other-run', other));
    const restored = new AnalysisArchiveStore().getSnapshot(owner).archive;
    expect(restored.searches.map(value => value.id)).toEqual(['run']);
    expect(restored.reviews[0].state.rows[0].before).toBe(42);
    expect(restored.notes).toBe('Opening notes');
    expect(new AnalysisArchiveStore().getSnapshot(other).archive.searches.map(value => value.id)).toEqual(['other-run']);
  });

  it('freezes options and lines, retains partial outcomes, and persists search notes', () => {
    const store = new AnalysisArchiveStore();
    const search = entry(); store.saveSearch(search);
    search.search.lines[0].moves.push('3c3d'); search.context!.provenance!.options!.Threads = '99';
    store.editNotes(owner, 'Try this move', '', 'run');
    store.saveSearch({ ...entry('partial'), status: 'stopped', search: { ...entry('partial').search, complete: false } });
    const archived = new AnalysisArchiveStore().getSnapshot(owner).archive;
    expect(archived.searches.find(value => value.id === 'run')?.search.lines[0].moves).toEqual(['7g7f']);
    expect(archived.searches.find(value => value.id === 'run')?.context?.provenance?.options?.Threads).toBe('2');
    expect(archived.searches.find(value => value.id === 'run')?.note).toBe('Try this move');
    expect(archived.searches.find(value => value.id === 'partial')?.search.complete).toBe(false);
    expect(() => store.editNotes(owner, 'Overwrite', 'stale', 'run')).toThrow(/changed/);
  });

  it('preserves completed rows when a review is archived during a longer run', () => {
    const store = new AnalysisArchiveStore();
    const extended = { ...record, moves: ['7g7f', '3c3d'] };
    store.saveReview(owner, { ...review, status: 'running', record: extended, completed: 2, total: 4 });
    const restored = new AnalysisArchiveStore().getSnapshot(owner).archive.reviews[0].state;
    expect(restored.status).toBe('stopped'); expect(restored.rows).toHaveLength(1);
    expect(restored.completed).toBe(2); expect(restored.total).toBe(4);
  });

  it('embeds a validated archive in JSON game backups and rejects foreign identities', () => {
    const store = new AnalysisArchiveStore(); store.saveSearch(entry()); store.saveReview(owner, review);
    const game: GameData = { position: record.initialSfen, moves: record.moves, metadata: { gameId: owner.gameId }, analysis: store.getSnapshot(owner).archive };
    const parsed = parseJSON(generateJSON(game));
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.analysis?.searches[0].context?.provenance?.engine.reportedName).toBe('Engine 9.0');
    expect(parseJSON(generateJSON({ ...game, metadata: { gameId: 'foreign' } })).success).toBe(false);
    expect(parseJSON(generateJSON({ ...game, analysis: { ...game.analysis!, rootSfen: record.initialSfen.replace(' b ', ' w ') } })).success).toBe(false);
  });

  it('merges a backup without replacing newer saved entries or notes', () => {
    let now = 10; const store = new AnalysisArchiveStore(() => localStorage, () => now);
    store.saveSearch(entry()); const old = JSON.stringify(store.getSnapshot(owner).archive);
    now = 20; store.editNotes(owner, 'Newest notes', ''); store.editNotes(owner, 'Newest search note', '', 'run');
    store.importArchive(owner, old);
    expect(store.getSnapshot(owner).archive.notes).toBe('Newest notes');
    expect(store.getSnapshot(owner).archive.searches[0].note).toBe('Newest search note');
    expect(() => store.importArchive(other, old)).toThrow(/different game/);
    const before = localStorage.getItem(ARCHIVE_PREFIX + owner.gameId);
    expect(() => store.importArchive(owner, '{bad')).toThrow();
    expect(localStorage.getItem(ARCHIVE_PREFIX + owner.gameId)).toBe(before);
  });

  it('retains damaged data, offers the previous backup, and repairs only on an explicit restore', () => {
    const store = new AnalysisArchiveStore(); store.saveSearch(entry()); store.editNotes(owner, 'Later notes', '');
    localStorage.setItem(ARCHIVE_PREFIX + owner.gameId, '{damaged');
    const restored = new AnalysisArchiveStore();
    expect(restored.getSnapshot(owner).blocked).toBe(true);
    expect(restored.getSnapshot(owner).recoverable).toBe(true);
    restored.saveSearch(entry('new-run'));
    expect(localStorage.getItem(ARCHIVE_PREFIX + owner.gameId)).toBe('{damaged');
    restored.recover(owner);
    expect(restored.getSnapshot(owner).blocked).toBe(false);
    expect(localStorage.getItem(ARCHIVE_PREFIX + owner.gameId + ':damaged')).toBe('{damaged');
    expect(parseAnalysisArchive(localStorage.getItem(ARCHIVE_PREFIX + owner.gameId)!).searches).toHaveLength(2);
  });

  it('keeps valid data available for download when local storage is full', () => {
    const store = new AnalysisArchiveStore(); store.getSnapshot(owner);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    store.saveSearch(entry());
    expect(store.getSnapshot(owner).error).toContain('download a backup');
    expect(parseAnalysisArchive(JSON.stringify(store.getSnapshot(owner).archive)).searches).toHaveLength(1);
  });

  it('rejects corrupted positions, provenance and oversized backups', () => {
    const store = new AnalysisArchiveStore(); store.saveSearch(entry()); store.saveReview(owner, review);
    const archive = store.getSnapshot(owner).archive;
    const forged = structuredClone(archive); forged.searches[0].search.lines[0].moves = ['1a1i'];
    expect(() => parseAnalysisArchive(JSON.stringify(forged))).toThrow(/Invalid/);
    const wrong = structuredClone(archive); wrong.searches[0].context!.provenance!.candidates = 99;
    expect(() => parseAnalysisArchive(JSON.stringify(wrong))).toThrow(/Invalid/);
    const wrongReview = structuredClone(archive); wrongReview.reviews[0].state.searchProvenance = { ...provenance, candidates: 99 };
    expect(() => parseAnalysisArchive(JSON.stringify(wrongReview))).toThrow(/Invalid/);
    const badSearch = structuredClone(archive); badSearch.reviews[0].state.search = { ...entry().search, lines: [{ rank: 1, moves: ['1a1i'] }] };
    expect(() => parseAnalysisArchive(JSON.stringify(badSearch))).toThrow(/Invalid/);
    expect(() => parseAnalysisArchive(' '.repeat(2000001))).toThrow(/limit/);
  });

  it('protects newer imported notes even if local searches finished more recently', () => {
    let now = 10;
    const source = new AnalysisArchiveStore(() => localStorage, () => now);
    source.saveSearch(entry());
    const original = JSON.stringify(source.getSnapshot(owner).archive);
    now = 20; source.editNotes(owner, 'Updated on another device', '');
    const backup = JSON.stringify(source.getSnapshot(owner).archive);
    localStorage.clear();
    const destination = new AnalysisArchiveStore(() => localStorage, () => now);
    destination.importArchive(owner, original);
    now = 30; destination.saveSearch(entry('later-search'));
    destination.importArchive(owner, backup);
    expect(destination.getSnapshot(owner).archive.notes).toBe('Updated on another device');
    expect(destination.getSnapshot(owner).archive.searches).toHaveLength(2);
  });

  it('preserves corruption introduced after the archive was loaded', () => {
    const store = new AnalysisArchiveStore(); store.saveSearch(entry());
    localStorage.setItem(ARCHIVE_PREFIX + owner.gameId, '{changed');
    store.saveSearch(entry('later'));
    expect(store.getSnapshot(owner).blocked).toBe(true);
    expect(localStorage.getItem(ARCHIVE_PREFIX + owner.gameId)).toBe('{changed');
  });
});
