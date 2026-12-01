import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { GameLibraryStore, parseGameLibrary } from '../utils/gameLibrary';
import type { EngineConfig } from '../types/engine';
import type { AnalysisTransport } from './analysisSession';
import { LibraryBatchRunner } from './libraryBatch';
const engine: EngineConfig = { id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, created_at: '', is_favorite: false };
async function settle() { for (let index = 0; index < 80; index++) await Promise.resolve(); }
beforeEach(() => localStorage.clear());
function fixture() {
  const store = new GameLibraryStore();
  store.add([{ name: 'Game', game: { position: InitialPositionSFEN.STANDARD, moves: ['7g7f', '3c3d'], metadata: {} } }]);
  const gameId = store.getSnapshot().library.games[0].id;
  const callbacks = new Map<string, (message: string) => void>();
  const roots = new Map<string, string>();
  let auto = true; let searches = 0; let pauseAfter = Infinity;
  const transport: AnalysisTransport = {
    listen: vi.fn(async (id, callback) => { callbacks.set(id, callback); return () => callbacks.delete(id); }),
    options: vi.fn(async () => ({ Threads: '99' })),
    spawn: vi.fn(async () => {}), terminate: vi.fn(async () => {}),
    send: vi.fn(async (id, command) => {
      if (command.startsWith('position sfen ')) roots.set(id, command.slice(14));
      if (command.startsWith('go ')) {
        searches++;
        if (!auto || searches > pauseAfter) return;
        if (command.startsWith('go mate ')) callbacks.get(id)?.('checkmate nomate');
        else {
          const forced = command.split(' searchmoves ')[1];
          const move = forced ?? (roots.get(id)?.includes(' w ') ? '8c8d' : '2g2f');
          callbacks.get(id)?.(`info depth 5 score cp ${forced ? 20 : 100} pv ${move}`); callbacks.get(id)?.(`bestmove ${move}`);
        }
      }
    }),
  };
  const states = vi.fn(); const runner = new LibraryBatchRunner(store, transport, states);
  return { store, gameId, callbacks, transport, runner, states, setAuto: (value: boolean) => { auto = value; }, pauseAfter: (value: number) => { pauseAfter = value; } };
}
describe('serial library engine jobs', () => {
  it('uses captured options, completes a review then mate search, archives both and skips them on another run', async () => {
    const f = fixture(); f.store.enqueue([f.gameId], 'review', engine, { Threads: '2' }, 1); f.store.enqueue([f.gameId], 'mate', engine, { Threads: '3' }, 1);
    await f.runner.start([engine]);
    const { games, jobs } = f.store.getSnapshot().library;
    expect(jobs.map(job => job.status)).toEqual(['complete', 'complete']); expect(jobs[0].review?.rows.map(row => row.loss)).toEqual([80, 80]);
    expect(games[0].game.analysis?.reviews).toHaveLength(1); expect(games[0].game.analysis?.searches[0].context?.mateResult?.status).toBe('nomate');
    expect(f.transport.options).not.toHaveBeenCalled(); expect(f.transport.spawn).toHaveBeenCalledTimes(5); expect(f.transport.terminate).toHaveBeenCalledTimes(5);
    expect(vi.mocked(f.transport.spawn).mock.calls.map(([, , options]) => options.Threads)).toEqual(['2', '2', '2', '2', '3']); expect(f.callbacks.size).toBe(0);
    expect(() => parseGameLibrary(f.store.export())).not.toThrow();
    await f.runner.start([engine]); expect(f.transport.spawn).toHaveBeenCalledTimes(5);
  });
  it('pauses mid-review and resumes after reload without repeating completed move pairs', async () => {
    const f = fixture(); f.pauseAfter(2); f.store.enqueue([f.gameId], 'review', engine, { Threads: '2' }, 1);
    const task = f.runner.start([engine]); await settle();
    expect(f.store.getSnapshot().library.jobs[0].review?.rows).toHaveLength(1);
    await f.runner.pause(); await task; expect(f.callbacks.size).toBe(0);
    const restored = new GameLibraryStore(); expect(restored.getSnapshot().library.jobs[0].status).toBe('paused');
    f.pauseAfter(Infinity); const resumed = new LibraryBatchRunner(restored, f.transport, f.states); await resumed.start([engine]);
    const roots = vi.mocked(f.transport.send).mock.calls.filter(([, command]) => command.startsWith('position sfen ')).map(([, command]) => command);
    expect(roots).toHaveLength(5); expect(roots[3]).toContain(' w '); expect(roots[4]).toBe(roots[3]);
    expect(restored.getSnapshot().library.jobs[0].review?.rows.map(row => row.ply)).toEqual([1, 2]);
    expect(restored.getSnapshot().library.jobs[0].status).toBe('complete');
    expect(() => parseGameLibrary(restored.export())).not.toThrow();
  });
  it('rejects a changed or disabled installed engine before spawning and continues to another valid job', async () => {
    const f = fixture(); f.store.enqueue([f.gameId], 'mate', { ...engine, path: '/old' }, {}, 1); f.store.enqueue([f.gameId], 'mate', engine, {}, 1);
    await f.runner.start([engine]); expect(f.store.getSnapshot().library.jobs.map(job => job.status)).toEqual(['error', 'complete']); expect(f.transport.spawn).toHaveBeenCalledOnce();
    expect(f.store.getSnapshot().library.jobs[0].error).toContain('changed');
  });
  it('keeps unsupported and timeout replies distinct from completed no-mate searches', async () => {
    const f = fixture(); f.setAuto(false); f.store.enqueue([f.gameId], 'mate', engine, {}, 1); f.store.enqueue([f.gameId], 'mate', engine, {}, 2);
    const task = f.runner.start([engine]); await settle(); f.callbacks.values().next().value?.('checkmate timeout'); await settle();
    f.callbacks.values().next().value?.('bestmove 7g7f'); await task;
    expect(f.store.getSnapshot().library.jobs.map(job => [job.status, job.mate?.status])).toEqual([['error', 'timeout'], ['error', 'unsupported']]);
    expect(f.callbacks.size).toBe(0); expect(() => parseGameLibrary(f.store.export())).not.toThrow();
  });
  it('stops the active mate job and leaves later work queued', async () => {
    const f = fixture(); f.setAuto(false); f.store.enqueue([f.gameId], 'mate', engine, {}, 1); f.store.enqueue([f.gameId], 'mate', engine, {}, 2);
    const task = f.runner.start([engine]); await settle(); await f.runner.pause(); await task;
    expect(f.store.getSnapshot().library.jobs.map(job => job.status)).toEqual(['paused', 'queued']); expect(f.callbacks.size).toBe(0); expect(f.transport.terminate).toHaveBeenCalledOnce();
  });
  it('halts on checkpoint storage failure without launching later jobs', async () => {
    const f = fixture(); f.store.enqueue([f.gameId], 'review', engine, {}, 1); f.store.enqueue([f.gameId], 'mate', engine, {}, 1);
    const original = Storage.prototype.setItem; let writes = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) { if (key === 'shogi-game-library' && ++writes > 2) throw new Error('Quota'); original.call(this, key, value); });
    try { await f.runner.start([engine]); expect(f.store.getSnapshot().error).toContain('Quota'); expect(f.store.getSnapshot().library.jobs[0].status).toBe('paused'); expect(f.store.getSnapshot().library.jobs[1].status).toBe('queued'); expect(f.callbacks.size).toBe(0); }
    finally { spy.mockRestore(); }
    f.store.retrySave();
    await f.runner.start([engine]);
    expect(f.store.getSnapshot().library.jobs.map(job => job.status)).toEqual(['complete', 'complete']);
    expect(() => parseGameLibrary(f.store.export())).not.toThrow();
  });
});
