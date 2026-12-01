import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { GAME_LIBRARY_KEY, GameLibraryStore, batchEngineKey, filterLibraryGames, parseGameLibrary } from './gameLibrary';
import type { GameData } from './gameFormats';
import type { EngineConfig } from '../types/engine';
const engine: EngineConfig = { id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, created_at: '', is_favorite: false };
const game = (name = 'Tournament'): GameData => ({ position: InitialPositionSFEN.STANDARD, moves: ['7g7f', '3c3d'], metadata: { name, player1Name: 'Alice', player2Name: 'Bob', date: '2026-11-30', result: '1-0', opening: 'Ranging rook' } });
function fixture() {
  const data = new Map<string, string>(); let fail = false;
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { if (fail) throw new Error('Disk full'); data.set(key, value); } };
  return { data, storage, store: new GameLibraryStore(storage), fail: () => { fail = true; } };
}
describe('game library persistence and search', () => {
  it('imports records atomically, deduplicates reimports and keeps stable game identities', () => {
    const f = fixture(); expect(f.store.add([{ name: 'First', game: game() }])).toBe(1);
    expect(f.store.add([{ name: 'First', game: game() }])).toBe(0);
    const saved = f.store.getSnapshot().library.games[0];
    expect(saved.game.metadata.gameId).toBe(saved.id);
    expect(new GameLibraryStore(f.storage).getSnapshot().library.games).toEqual([saved]);
    expect(() => f.store.add([{ name: 'Valid', game: game() }, { name: 'Invalid', game: { ...game(), moves: ['7g7f', '7g7f'] } }])).toThrow();
    expect(f.store.getSnapshot().library.games).toHaveLength(1);
  });
  it('searches multiple metadata terms and combines result and work filters', () => {
    const f = fixture(); f.store.add([{ name: 'Final', game: game() }, { name: 'Practice', game: { ...game(), metadata: { result: 'ongoing' } } }]);
    const library = f.store.getSnapshot().library;
    expect(filterLibraryGames(library.games, 'ALICE rook 2026', '1-0', 'unreviewed', [])).toEqual([library.games[0]]);
    expect(filterLibraryGames(library.games, 'Alice', 'ongoing', '', [])).toEqual([]);
  });
  it('copies local named saves with their replay metadata without changing originals', () => {
    const f = fixture(); const source = JSON.stringify({ 'Named save': JSON.stringify(game()) });
    f.data.set('shogi-saved-games', source);
    f.data.set('shogi-saved-game-replay-metadata', JSON.stringify({ 'Named save': { gameId: 'saved-id', appearance: { boardBackground: 'wood', pieceThemeType: 'kanji' } } }));
    expect(f.store.importLocalSaves()).toBe(1); expect(f.store.importLocalSaves()).toBe(0);
    expect(f.store.getSnapshot().library.games[0].game.appearance?.boardBackground).toBe('wood');
    expect(f.data.get('shogi-saved-games')).toBe(source);
  });
  it('leaves damaged storage untouched and blocks mutations until explicit replacement', () => {
    const f = fixture(); f.data.set(GAME_LIBRARY_KEY, '{damaged');
    const store = new GameLibraryStore(f.storage);
    expect(store.getSnapshot().blocked).toBe(true);
    expect(() => store.add([{ name: 'New', game: game() }])).toThrow();
    expect(store.raw()).toBe('{damaged');
    expect(() => store.replace('{"version":1,"games":[{}],"jobs":[]}')).toThrow();
    expect(store.raw()).toBe('{damaged');
    store.replace('{"version":1,"games":[],"jobs":[]}'); expect(store.getSnapshot().blocked).toBe(false);
  });
  it('retains downloadable new data after quota failure and preserves the previous stored snapshot', () => {
    const f = fixture(); f.store.add([{ name: 'First', game: game() }]); const before = f.store.raw(); f.fail();
    expect(() => f.store.add([{ name: 'Second', game: game() }])).toThrow('Disk full');
    expect(f.store.raw()).toBe(before); expect(JSON.parse(f.store.export()).games).toHaveLength(2); expect(f.store.getSnapshot().error).toContain('paused');
  });
  it('enforces bounds before writing while supporting a full 200-game searchable library', () => {
    const f = fixture(); f.store.add(Array.from({ length: 200 }, (_, index) => ({ name: `Game ${index}`, game: game() })));
    expect(filterLibraryGames(f.store.getSnapshot().library.games, 'Alice', '', '', [])).toHaveLength(200);
    const before = f.store.raw(); expect(() => f.store.add([{ name: 'Too many', game: game() }])).toThrow('Library limit'); expect(f.store.raw()).toBe(before);
  });
});
describe('batch requests', () => {
  it('skips matching queued and completed requests but distinguishes settings, budgets and job kinds', () => {
    const f = fixture(); f.store.add([{ name: 'Game', game: game() }]); const id = f.store.getSnapshot().library.games[0].id;
    expect(f.store.enqueue([id], 'mate', engine, { Threads: '2' }, 1)).toBe(1);
    const job = f.store.getSnapshot().library.jobs[0]; f.store.updateJob(job.id, { status: 'complete', mate: { status: 'nomate' } });
    expect(f.store.enqueue([id], 'mate', engine, { Threads: '2' }, 1)).toBe(0);
    expect(f.store.enqueue([id], 'mate', engine, { Threads: '4' }, 1)).toBe(1);
    expect(f.store.enqueue([id], 'mate', engine, { Threads: '2' }, 2)).toBe(1);
    expect(f.store.enqueue([id], 'review', engine, { Threads: '2' }, 1)).toBe(1);
    expect(batchEngineKey({ ...engine, path: '/changed' })).not.toBe(job.engineKey);
  });
  it('restores interrupted jobs as paused without launching anything and validates imported results', () => {
    const f = fixture(); f.store.add([{ name: 'Game', game: game() }]); const id = f.store.getSnapshot().library.games[0].id;
    f.store.enqueue([id], 'mate', engine, {}, 1); f.store.updateJob(f.store.getSnapshot().library.jobs[0].id, { status: 'running' });
    expect(new GameLibraryStore(f.storage).getSnapshot().library.jobs[0].status).toBe('paused');
    const backup = JSON.parse(f.store.export()); backup.jobs[0].status = 'complete'; backup.jobs[0].mate = { status: 'timeout' };
    expect(() => parseGameLibrary(JSON.stringify(backup))).toThrow('Inconclusive');
    backup.jobs[0].mate = { status: 'found', moves: ['7g7f'] };
    expect(() => parseGameLibrary(JSON.stringify(backup))).toThrow();
  });
  it('removes game-owned jobs and allows a deliberate new request after removing a job', () => {
    const f = fixture(); f.store.add([{ name: 'Game', game: game() }]); const id = f.store.getSnapshot().library.games[0].id;
    f.store.enqueue([id], 'mate', engine, {}, 1); f.store.removeJob(f.store.getSnapshot().library.jobs[0].id);
    expect(f.store.enqueue([id], 'mate', engine, {}, 1)).toBe(1); f.store.removeGame(id); expect(f.store.getSnapshot().library).toEqual({ version: 1, games: [], jobs: [] });
  });
});
