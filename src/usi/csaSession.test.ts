import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { csaOffer } from '../test/csaFixtures';
import type { EngineConfig } from '../types/engine';
import { CsaGamesStore, parseCsaGames } from '../utils/csaGames';
import { generateGame, parseGame, parseJSON } from '../utils/gameFormats';
import type { CsaSocketEvent, CsaTransport } from './csaTransport';
import type { PairedTransport } from './pairedMatchRunner';
import { CsaSession, type CsaState } from './csaSession';
const engine: EngineConfig = { id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, is_favorite: false, created_at: '' };
async function settle() { for (let i = 0; i < 150; i++) await Promise.resolve(); }
function fixture() {
  const store = new CsaGamesStore(); let callback: (event: CsaSocketEvent) => void = () => {}; let engineReply: (line: string) => void = () => {}; let auto = true;
  const states: CsaState[] = [];
  const socket: CsaTransport = {
    listen: vi.fn(async (_id, handler) => { callback = handler; return () => { callback = () => {}; }; }),
    connect: vi.fn(async (_id, request) => { callback({ kind: 'connected' }); callback({ kind: 'line', line: `LOGIN:${request.username} OK` }); }),
    send: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
  };
  const usi: PairedTransport = {
    listen: vi.fn(async (_id, message) => { engineReply = message; return () => { engineReply = () => {}; }; }),
    spawn: vi.fn(async () => ['id name Actual Engine']), terminate: vi.fn(async () => {}),
    send: vi.fn(async (_id, command) => { if (auto && command.startsWith('go ')) engineReply('bestmove 7g7f'); }),
  };
  const session = new CsaSession(socket, usi, store, state => states.push(state));
  const emit = (line: string) => callback({ kind: 'line', line });
  const offer = async (raw = csaOffer()) => { raw.forEach(emit); await settle(); };
  const connect = async () => { await session.connect({ host: 'localhost', port: 4081, username: 'user', password: 'fixture-secret' }); await settle(); };
  return { session, socket, usi, store, states, emit, offer, connect, state: () => states.at(-1)!, reply: (line: string) => engineReply(line), setAuto: (value: boolean) => { auto = value; }, disconnected: () => callback({ kind: 'disconnected' }) };
}
beforeEach(() => localStorage.clear()); afterEach(() => vi.useRealTimers());
describe('CSA local-engine session', () => {
  it('initializes before agreement, waits for echoes and uses server results rather than predicting them', async () => {
    const f = fixture(); await f.connect(); await f.offer(); expect(f.state().phase).toBe('offered'); expect(f.usi.spawn).not.toHaveBeenCalled();
    await f.session.accept(engine, { Threads: '4' }, 5000, 500); expect(f.state().phase).toBe('awaiting-start');
    expect(vi.mocked(f.usi.spawn).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(f.socket.send).mock.invocationCallOrder[0]);
    f.emit('START:fixture-game'); await settle();
    expect(f.state().game?.moves).toEqual([]); expect(f.state().pending).toBe('+7776FU'); expect(f.socket.send).toHaveBeenCalledWith(expect.any(String), '+7776FU');
    f.emit('+7776FU,T2'); await settle(); expect(f.state().game?.moves).toEqual(['7g7f']); expect(f.state().game?.clockSnapshots?.at(-1)?.blackTime).toBe(58000);
    f.emit('%TORYO,T3'); f.emit('#RESIGN'); f.emit('#WIN'); await settle();
    expect(f.state().phase).toBe('waiting'); expect(f.state().game?.metadata.result).toBe('1-0'); expect(f.state().game?.network?.result).toEqual({ reason: '#RESIGN', outcome: 'win' }); expect(f.usi.terminate).toHaveBeenCalledOnce();
    expect(parseJSON(JSON.stringify(f.state().game)).success).toBe(true); expect(() => parseCsaGames(f.store.export())).not.toThrow();
    for (const format of ['kif', 'csa'] as const) expect(parseGame(generateGame(f.state().game!, format), format).data?.metadata.result).toBe('1-0');
    expect(JSON.stringify(f.states)).not.toContain('fixture-secret'); expect(f.store.export()).not.toContain('fixture-secret'); await f.session.dispose();
  });
  it('searches only the assigned color and supplies all server history with before-turn increments', async () => {
    const f = fixture(); f.setAuto(false); await f.connect(); await f.offer(csaOffer({ local: '-' })); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle();
    expect(vi.mocked(f.usi.send).mock.calls.some(([, command]) => command.startsWith('go '))).toBe(false);
    f.emit('+7776FU,T1'); await settle(); f.reply('bestmove 3c3d'); await settle(); expect(f.state().pending).toBe('-3334FU'); expect(f.state().game?.moves).toEqual(['7g7f']);
    f.emit('-3334FU,T2'); await settle(); expect(f.state().game?.moves).toEqual(['7g7f', '3c3d']); await f.session.dispose();
    const history = fixture(); await history.connect(); await history.offer(csaOffer({ history: ['+7776FU,T12', '-3334FU,T6'], time: ['Total_Time:600', 'Increment:10', 'Delay:3'] })); history.setAuto(false); await history.session.accept(engine, {}, 10000, 500); history.emit('START:fixture-game'); await settle();
    expect(history.usi.send).toHaveBeenCalledWith(expect.any(String), 'position startpos moves 7g7f 3c3d'); expect(history.state().game?.clockSnapshots?.at(-1)?.blackTime).toBe(608000); await history.session.dispose();
  });
  it('rejects unsupported offers and cancelled agreements without launching an engine or accepting another offer automatically', async () => {
    const f = fixture(); await f.connect(); await f.offer(csaOffer({ version: '9' })); expect(f.socket.send).toHaveBeenCalledWith(expect.any(String), 'REJECT'); expect(f.usi.spawn).not.toHaveBeenCalled();
    await f.offer(); await f.session.reject(); expect(f.socket.send).toHaveBeenCalledWith(expect.any(String), 'REJECT fixture-game'); expect(f.usi.spawn).not.toHaveBeenCalled(); await f.session.dispose();
  });
  it('does not send AGREE if the server rejects while engine initialization is pending', async () => {
    const f = fixture(); await f.connect(); await f.offer(); let release!: (messages: string[]) => void;
    vi.mocked(f.usi.spawn).mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const accepting = f.session.accept(engine, {}, 5000, 500); await settle(); f.emit('REJECT:fixture-game by other'); await settle(); release([]); await accepting; await settle();
    expect(f.socket.send).not.toHaveBeenCalledWith(expect.any(String), 'AGREE fixture-game'); expect(f.usi.terminate).toHaveBeenCalledOnce(); expect(f.state().phase).toBe('waiting'); await f.session.dispose();
  });
  it('preserves a partial unscored record on disconnect, without applying a pending local move', async () => {
    const f = fixture(); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle();
    await f.session.disconnect(); expect(f.state().game?.moves).toEqual([]); expect(f.state().game?.metadata.result).toBe('ongoing'); expect(f.state().game?.network?.status).toBe('interrupted'); expect(f.usi.terminate).toHaveBeenCalledOnce(); expect(f.socket.disconnect).toHaveBeenCalled();
    expect(() => parseCsaGames(f.store.export())).not.toThrow();
  });
  it('retains an illegal server echo for the following authoritative result without corrupting the legal record', async () => {
    const f = fixture(); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle();
    f.emit('+9999ZZ,T1'); f.emit('#ILLEGAL_MOVE'); f.emit('#LOSE'); await settle(); expect(f.state().game?.moves).toEqual([]); expect(f.state().game?.metadata.result).toBe('0-1'); expect(f.state().game?.network?.diagnostics.join('\n')).toContain('+9999ZZ'); expect(f.state().phase).toBe('waiting'); await f.session.dispose();
  });
  it('keeps censored and interrupted outcomes distinct from draws', async () => {
    const f = fixture(); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle();
    f.emit('#MAX_MOVES'); f.emit('#CENSORED'); await settle(); expect(f.state().game?.network?.status).toBe('complete'); expect(f.state().game?.metadata.result).toBe('ongoing'); expect(() => parseCsaGames(f.store.export())).not.toThrow();
    await f.offer(csaOffer({ gameId: 'another' })); await f.session.accept(engine, {}, 5000, 500); f.emit('START:another'); await settle(); f.emit('#CHUDAN'); await settle(); expect(f.state().game?.network?.status).toBe('interrupted'); expect(f.state().game?.metadata.result).toBe('ongoing'); await f.session.dispose();
  });
  it('closes the connection after an illegal local bestmove or startup failure, without sending an invalid move', async () => {
    const f = fixture(); f.setAuto(false); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle(); f.reply('bestmove 7g7e'); await settle();
    expect(f.state().phase).toBe('error'); expect(f.socket.send).not.toHaveBeenCalledWith(expect.any(String), '+7775FU'); expect(f.state().game?.metadata.result).toBe('ongoing');
    const startup = fixture(); await startup.connect(); await startup.offer(); vi.mocked(startup.usi.spawn).mockRejectedValueOnce(new Error('Network file missing')); await startup.session.accept(engine, {}, 5000, 500);
    expect(startup.socket.send).not.toHaveBeenCalledWith(expect.any(String), 'AGREE fixture-game'); expect(startup.usi.terminate).toHaveBeenCalledOnce(); expect(startup.state().phase).toBe('error');
  });
  it('handles resignation only on our turn and does not let an old search send another move', async () => {
    const f = fixture(); f.setAuto(false); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle(); await f.session.resign(); f.reply('bestmove 7g7f'); await settle();
    expect(f.socket.send).toHaveBeenCalledWith(expect.any(String), '%TORYO'); expect(f.socket.send).not.toHaveBeenCalledWith(expect.any(String), '+7776FU');
    f.emit('%TORYO,T1'); f.emit('#RESIGN'); f.emit('#LOSE'); await settle(); expect(f.state().game?.metadata.result).toBe('0-1'); await f.session.dispose();
  });
  it('times out a login or missing confirmation without inventing a server result', async () => {
    vi.useFakeTimers(); const f = fixture(); vi.mocked(f.socket.connect).mockResolvedValue(undefined); await f.connect(); await vi.advanceTimersByTimeAsync(15000); await settle(); expect(f.state().phase).toBe('error'); expect(f.socket.disconnect).toHaveBeenCalled();
    const echo = fixture(); await echo.connect(); await echo.offer(); await echo.session.accept(engine, {}, 5000, 500); echo.emit('START:fixture-game'); await settle(); await vi.advanceTimersByTimeAsync(15000); await settle(); expect(echo.state().phase).toBe('error'); expect(echo.state().game?.metadata.result).toBe('ongoing');
  });
  it('cancels the agreement deadline when the peer rejects and stays ready for another offer', async () => {
    vi.useFakeTimers(); const f = fixture(); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500);
    f.emit('REJECT:fixture-game by opponent'); await settle(); await vi.advanceTimersByTimeAsync(30001); await settle();
    expect(f.state().phase).toBe('waiting'); expect(f.usi.terminate).toHaveBeenCalledOnce();
    await f.offer(csaOffer({ gameId: 'next' })); expect(f.state().phase).toBe('offered'); expect(f.usi.spawn).toHaveBeenCalledOnce(); await f.session.dispose();
  });
  it('disconnects with an unscored exportable capture if progress cannot be saved', async () => {
    const f = fixture(); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle();
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    try {
      f.emit('+7776FU,T1'); await settle();
      expect(f.state().phase).toBe('error'); expect(f.state().game?.moves).toEqual(['7g7f']); expect(f.state().game?.metadata.result).toBe('ongoing'); expect(f.state().game?.network?.status).toBe('interrupted');
      expect(f.socket.disconnect).toHaveBeenCalled(); expect(f.usi.terminate).toHaveBeenCalledOnce(); expect(f.store.export()).toContain('7g7f'); expect(f.store.getSnapshot().error).toContain('quota');
    } finally { write.mockRestore(); await f.session.dispose(); }
  });
  it('closes safely if stopping a search for resignation fails', async () => {
    const f = fixture(); f.setAuto(false); await f.connect(); await f.offer(); await f.session.accept(engine, {}, 5000, 500); f.emit('START:fixture-game'); await settle();
    vi.mocked(f.usi.send).mockRejectedValueOnce(new Error('stop transport failed')); await f.session.resign();
    expect(f.state().phase).toBe('error'); expect(f.socket.send).not.toHaveBeenCalledWith(expect.any(String), '%TORYO'); expect(f.state().game?.network?.status).toBe('interrupted'); expect(f.usi.terminate).toHaveBeenCalledOnce();
  });
});
