import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Color, InitialPositionSFEN, Record as ShogiRecord } from 'tsshogi';
import type { EngineConfig } from '../types/engine';
import { matchupSide, type EngineMatchup } from '../utils/engineMatchup';
import { PairedMatchesStore, parsePairedLibrary, seriesResults } from '../utils/pairedMatches';
import { PairedMatchRunner, type PairedTransport } from './pairedMatchRunner';
import { generateGame, parseGame, parseJSON } from '../utils/gameFormats';
const engines: [EngineConfig, EngineConfig] = ['A', 'B'].map(id => ({ id, name: id, display_name: id, path: `/${id}`, enabled: true, is_builtin: false, is_favorite: false, created_at: '' })) as [EngineConfig, EngineConfig];
async function settle() { for (let index = 0; index < 80; index++) await Promise.resolve(); }
function fixture(root: string = InitialPositionSFEN.STANDARD, maxPlies = 20, minutes = 1, byoyomi = 1) {
  const store = new PairedMatchesStore();
  const matchup: EngineMatchup = { version: 1, checkedAt: 1, decision: 'as-is', sides: [matchupSide(engines[0], { Threads: '4' }), matchupSide(engines[1], { Threads: '1' })], minutesPerSide: minutes, byoyomiInSeconds: byoyomi, environment: {}, warnings: [] };
  const id = store.create('Match', [root], 1, maxPlies, matchup);
  const callbacks = new Map<string, { message: (line: string) => void; error: (line: string) => void; time: (elapsed: number) => void }>();
  const installed = new Map<string, EngineConfig>(); const positions = new Map<string, ShogiRecord>();
  let now = 0; let auto = true; let measured = 100; let duplicate = false;
  let answer = (_engine: EngineConfig, _record: ShogiRecord) => 'resign';
  const transport: PairedTransport = {
    listen: vi.fn(async (id, message, error, time) => { callbacks.set(id, { message, error, time }); return () => callbacks.delete(id); }),
    spawn: vi.fn(async (id, engine) => { installed.set(id, engine); return [`id name ${engine.id} actual`, 'info string ready']; }),
    send: vi.fn(async (id, command) => {
      if (command.startsWith('position ')) { const record = ShogiRecord.newByUSI(command); if (record instanceof Error) throw record; positions.set(id, record); }
      if (command.startsWith('go ')) {
        if (!auto) return;
        const reply = answer(installed.get(id)!, positions.get(id)!);
        now += 5000; callbacks.get(id)?.time(measured); callbacks.get(id)?.message(`bestmove ${reply}`);
        if (duplicate) callbacks.get(id)?.message(`bestmove ${reply}`);
      }
    }),
    terminate: vi.fn(async () => {}),
  };
  const state = vi.fn(); const runner = new PairedMatchRunner(store, transport, state, () => now);
  return { store, id, transport, callbacks, runner, state, series: () => store.getSnapshot().library.series.find(series => series.id === id)!, setAnswer: (value: typeof answer) => { answer = value; }, setAuto: (value: boolean) => { auto = value; }, advance: (ms: number) => { now += ms; }, setMeasured: (ms: number) => { measured = ms; }, duplicate: () => { duplicate = true; } };
}
beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());
describe('paired engine series execution', () => {
  it('scores fixed engine A correctly in both colors, freezes options, saves legal records and skips completed work', async () => {
    const f = fixture(); f.setAnswer((engine, record) => engine.id === 'B' ? 'resign' : record.position.color === Color.BLACK ? '7g7f' : '3c3d');
    await f.runner.start(f.id, engines);
    expect(seriesResults(f.series())).toMatchObject({ aWins: 2, bWins: 0, complete: 2, completePairs: 1, aPoints: 2 });
    expect(f.series().games.map(game => game.data.metadata.result)).toEqual(['1-0', '0-1']);
    expect(vi.mocked(f.transport.spawn).mock.calls.map(([, engine, options]) => [engine.id, options.Threads])).toEqual([['A','4'], ['B','1'], ['B','1'], ['A','4']]);
    expect(f.transport.terminate).toHaveBeenCalledTimes(4); expect(f.callbacks.size).toBe(0);
    expect(f.series().games[0].data.clockSnapshots?.[1].blackTime).toBe(59900); // backend 100ms, not delayed UI 5000ms
    expect(f.series().games.every(game => parseJSON(JSON.stringify(game.data)).success)).toBe(true);
    for (const game of f.series().games) for (const format of ['kif', 'csa'] as const) {
      const parsed = parseGame(generateGame(game.data, format), format);
      expect(parsed.success).toBe(true); expect(parsed.data?.metadata.result).toBe(game.data.metadata.result);
    }
    expect(() => parsePairedLibrary(f.store.export())).not.toThrow();
    await f.runner.start(f.id, engines); expect(f.transport.spawn).toHaveBeenCalledTimes(4);
  });
  it('keeps separate runtime instances for the same engine configuration and applies no analysis resource caps', async () => {
    const f = fixture(); const library = JSON.parse(f.store.export()); const series = library.series[0];
    series.matchup.sides[1].engine = engines[0];
    series.games[0].data.matchup.sides[1].engine = engines[0]; series.games[1].data.matchup.sides[0].engine = engines[0];
    f.store.replace(JSON.stringify(library)); await f.runner.start(f.id, [engines[0]]);
    expect(new Set(vi.mocked(f.transport.spawn).mock.calls.map(([id]) => id)).size).toBe(4);
    expect(vi.mocked(f.transport.spawn).mock.calls.map(([, engine]) => engine.id)).toEqual(['A', 'A', 'A', 'A']);
    expect(seriesResults(f.series()).complete).toBe(2);
  });
  it('ignores duplicate and wrong-side replies and resumes full historical positions after pause/reload', async () => {
    const f = fixture(); f.setAuto(false); f.duplicate(); const task = f.runner.start(f.id, engines); await settle();
    const ids = [...f.callbacks.keys()]; f.callbacks.get(ids[1])?.message('bestmove 3c3d');
    f.callbacks.get(ids[0])?.time(100); f.callbacks.get(ids[0])?.message('bestmove 7g7f'); f.callbacks.get(ids[0])?.message('bestmove 7g7f'); await settle();
    expect(f.series().games[0].data.moves).toEqual(['7g7f']);
    f.advance(75); await f.runner.pause(); await task; expect(f.callbacks.size).toBe(0); expect(f.series().games[0].status).toBe('paused');
    const restored = new PairedMatchesStore(); const resumed = new PairedMatchRunner(restored, f.transport, f.state, () => 0);
    f.setAuto(true); await resumed.start(f.id, engines);
    const positions = vi.mocked(f.transport.send).mock.calls.filter(([, command]) => command.startsWith('position ')).map(([, command]) => command);
    expect(positions).toContain('position startpos moves 7g7f'); expect(restored.getSnapshot().library.series[0].games.every(game => game.status === 'complete')).toBe(true);
    expect(() => parsePairedLibrary(restored.export())).not.toThrow();
  });
  it('retains the unfinished byoyomi period on pause and renews it only after a move', async () => {
    const f = fixture(InitialPositionSFEN.STANDARD, 1, 0.01, 1); const game = f.series().games[0];
    game.data.clockSnapshots![0] = { blackTime: 200, whiteTime: 600, isByoyomiBlack: true, isByoyomiWhite: false }; f.store.updateGame(f.id, game);
    f.setAuto(false); const task = f.runner.start(f.id, engines); await settle(); f.advance(75); await f.runner.pause(); await task;
    expect(f.series().games[0].data.clockSnapshots![0].blackTime).toBe(125);
    const commands = vi.mocked(f.transport.send).mock.calls.map(([, command]) => command); expect(commands).toContain('go btime 0 wtime 600 byoyomi 200');
    f.setAuto(true); f.setAnswer((_engine, record) => record.position.color === Color.BLACK ? '7g7f' : '3c3d'); await f.runner.start(f.id, engines);
    expect(vi.mocked(f.transport.send).mock.calls.map(([, command]) => command)).toContain('go btime 0 wtime 600 byoyomi 125');
    expect(f.series().games[0].data.clockSnapshots!.at(-1)!.blackTime).toBe(1000);
  });
  it('labels configured move-limit draws and never uses evaluation-score adjudication', async () => {
    const f = fixture(InitialPositionSFEN.STANDARD, 2); f.setAnswer((_engine, record) => record.position.color === Color.BLACK ? '7g7f' : '3c3d');
    await f.runner.start(f.id, engines); expect(f.series().games.map(game => game.outcome?.reason)).toEqual(['move-limit', 'move-limit']); expect(seriesResults(f.series())).toMatchObject({ draws: 2, aPoints: 1, bPoints: 1 });
    expect(() => parsePairedLibrary(f.store.export())).not.toThrow();
  });
  it('adjudicates fourfold repetition separately from perpetual-check losses', async () => {
    const root = '4k4/9/9/9/9/9/9/9/4K4 b - 1'; const f = fixture(root);
    f.setAnswer((_engine, record) => { const white = record.position.color === Color.WHITE; const square = record.position.board.findKing(record.position.color)!.usi; return white ? square === '5a' ? '5a4a' : '4a5a' : square === '5i' ? '5i4i' : '4i5i'; });
    await f.runner.start(f.id, engines); expect(f.series().games.map(game => game.outcome?.reason ?? game.error)).toEqual(['repetition', 'repetition']); expect(seriesResults(f.series()).draws).toBe(2);
    const checking = fixture('4k4/5R3/9/9/9/9/9/9/4K4 b - 1');
    checking.setAnswer((_engine, record) => ['4b5b', '5a4a', '5b4b', '4a5a'][record.moves.length - 1 & 3]);
    await checking.runner.start(checking.id, engines); expect(checking.series().games.map(game => game.outcome?.reason)).toEqual(['perpetual-check', 'perpetual-check']); expect(checking.series().games.map(game => game.data.metadata.result)).toEqual(['0-1', '0-1']);
    expect(() => parsePairedLibrary(checking.store.export())).not.toThrow();
  });
  it('validates entering-king claims and checks mate/no legal moves using the board', async () => {
    const invalid = fixture(); invalid.setAnswer(() => 'win'); await invalid.runner.start(invalid.id, engines);
    expect(invalid.series().games.every(game => game.outcome?.reason === 'invalid-declaration')).toBe(true);
    const valid = fixture('RRBBGGGG1/SS7/4K4/9/9/9/9/9/4k4 b 2P 1'); valid.setAnswer(() => 'win'); await valid.runner.start(valid.id, engines);
    expect(valid.series().games.every(game => game.outcome?.reason === 'declaration')).toBe(true);
    const mate = fixture('4k4/9/4G4/9/9/9/9/9/4K4 b G 1'); mate.setAnswer(() => 'G*5b'); await mate.runner.start(mate.id, engines);
    expect(mate.series().games.every(game => game.outcome?.reason === 'no-legal-moves')).toBe(true); expect(() => parsePairedLibrary(mate.store.export())).not.toThrow();
  });
  it('forfeits illegal moves and late measured replies while keeping process failures unscored', async () => {
    const illegal = fixture(); illegal.setAnswer(() => '7g7e'); await illegal.runner.start(illegal.id, engines);
    expect(illegal.series().games.every(game => game.outcome?.reason === 'illegal-move')).toBe(true);
    const late = fixture(InitialPositionSFEN.STANDARD, 20, 0.01, 0); late.setMeasured(1800); await late.runner.start(late.id, engines);
    expect(late.series().games.every(game => game.outcome?.reason === 'timeout')).toBe(true);
    const crash = fixture(); crash.setAuto(false); const task = crash.runner.start(crash.id, engines); await settle(); crash.callbacks.values().next().value?.error('Engine process died'); await task;
    expect(crash.series().games[0].status).toBe('error'); expect(seriesResults(crash.series()).complete).toBe(0); expect(crash.transport.terminate).toHaveBeenCalledTimes(2); expect(crash.callbacks.size).toBe(0);
  });
  it('times out a silent engine after budget and bounded transport grace, then permits pause', async () => {
    vi.useFakeTimers(); const f = fixture(InitialPositionSFEN.STANDARD, 20, 0.01, 0); f.setAuto(false); const task = f.runner.start(f.id, engines); await settle();
    await vi.advanceTimersByTimeAsync(16600); await settle();
    expect(f.series().games[0].outcome?.reason).toBe('timeout'); await f.runner.pause(); await task; expect(f.series().games[1].status).toBe('paused'); expect(f.callbacks.size).toBe(0);
  });
  it('retires partially started engines on startup failure or pause without scoring a game', async () => {
    const f = fixture(); vi.mocked(f.transport.spawn).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Startup failure')); await f.runner.start(f.id, engines);
    expect(f.series().games.map(game => game.status)).toEqual(['error', 'queued']); expect(f.transport.terminate).toHaveBeenCalledTimes(2); expect(f.callbacks.size).toBe(0);
    const pending = fixture(); let release!: (messages: string[]) => void; vi.mocked(pending.transport.spawn).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const task = pending.runner.start(pending.id, engines); await settle(); const pause = pending.runner.pause(); release([]); await pause; await task;
    expect(pending.transport.spawn).toHaveBeenCalledOnce(); expect(pending.transport.terminate).toHaveBeenCalledOnce(); expect(pending.series().games[0].status).toBe('paused');
  });
  it('does not launch further games until failed process cleanup succeeds', async () => {
    const f = fixture(); vi.mocked(f.transport.terminate).mockRejectedValue(new Error('Process cannot be retired'));
    await f.runner.start(f.id, engines); expect(f.transport.spawn).toHaveBeenCalledTimes(2); expect(f.series().games[1].status).toBe('queued');
    await f.runner.start(f.id, engines); expect(f.transport.spawn).toHaveBeenCalledTimes(2);
    vi.mocked(f.transport.terminate).mockResolvedValue(undefined); await f.runner.start(f.id, engines);
    expect(f.transport.spawn).toHaveBeenCalledTimes(4); expect(seriesResults(f.series()).complete).toBe(2);
  });
  it('rejects changed configurations and stops after storage failure while preserving downloadable checkpoints', async () => {
    const changed = fixture(); await changed.runner.start(changed.id, [{ ...engines[0], path: '/changed' }, engines[1]]); expect(changed.transport.spawn).not.toHaveBeenCalled(); expect(changed.series().games[0].status).toBe('error');
    const f = fixture(); const original = Storage.prototype.setItem; let writes = 0;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) { if (key === 'shogi-paired-matches' && ++writes > 1) throw new Error('Quota'); original.call(this, key, value); });
    try { await f.runner.start(f.id, engines); expect(f.store.getSnapshot().error).toContain('Quota'); expect(f.transport.spawn).toHaveBeenCalledTimes(2); expect(f.series().games[1].status).toBe('queued'); expect(f.callbacks.size).toBe(0); expect(() => parsePairedLibrary(f.store.export())).not.toThrow(); }
    finally { spy.mockRestore(); }
    f.store.retrySave(); await f.runner.start(f.id, engines); expect(seriesResults(f.series()).complete).toBe(2);
  });
});
