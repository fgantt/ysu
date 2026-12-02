import { Color, formatCSAMove, type Record as ShogiRecord } from 'tsshogi';
import type { EngineConfig } from '../types/engine';
import { createGameRecord, gameDataFromRecord, type GameData } from '../utils/gameFormats';
import { csaMove, networkThinkBudget, parseCsaSummary, type CsaSummary } from '../utils/csaProtocol';
import { parseCsaCapture } from '../utils/csaNetworkRecord';
import { CsaGamesStore } from '../utils/csaGames';
import type { PairedTransport } from './pairedMatchRunner';
import type { CsaCredentials, CsaSocketEvent, CsaTransport } from './csaTransport';

export type CsaPhase = 'disconnected' | 'connecting' | 'logging-in' | 'waiting' | 'offered' | 'preparing' | 'awaiting-start' | 'playing' | 'finishing' | 'error';
export interface CsaState { phase: CsaPhase; summary?: CsaSummary; game?: GameData; thinking?: boolean; pending?: string; error?: string; log: string[] }
interface Connection { id: string; host: string; port: number; username: string; active: boolean; setup: Promise<void>; unlisten?: () => void }
interface EngineRun { id: string; unlisten?: () => void; setup: Promise<void>; release?: Promise<void>; spawned: boolean; accepting: boolean; watchdog?: ReturnType<typeof setTimeout> }
const reasons = ['#SENNICHITE', '#OUTE_SENNICHITE', '#ILLEGAL_MOVE', '#ILLEGAL_ACTION', '#TIME_UP', '#RESIGN', '#JISHOGI', '#MAX_MOVES'];
export class CsaSession {
  private state: CsaState = { phase: 'disconnected', log: [] };
  private connection?: Connection;
  private engine?: EngineRun;
  private record?: ShogiRecord;
  private game?: GameData;
  private summary?: CsaSummary;
  private remaining?: Record<Color, number>;
  private collecting?: string[];
  private reason?: string;
  private invalidEcho = false;
  private queue: Promise<void> = Promise.resolve();
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  private orphans = new Set<string>();
  constructor(private socket: CsaTransport, private usi: PairedTransport, private store: CsaGamesStore, private publish: (state: CsaState) => void) {}
  private update(changes: Partial<CsaState>) { this.state = { ...this.state, ...changes }; if (!this.disposed) this.publish(this.state); }
  private log(line: string) { this.update({ log: [...this.state.log, line.slice(0, 8192)].slice(-200) }); }
  private enqueue(action: () => Promise<void>) { this.queue = this.queue.then(action).catch(error => this.fail(error)); }
  private arm(ms: number, message: string) { clearTimeout(this.timer); this.timer = setTimeout(() => { void this.fail(new Error(message)); }, ms); }
  private async send(line: string) {
    const connection = this.connection;
    if (!connection?.active) throw new Error('CSA connection is closed.');
    this.log(`> ${line}`);
    try { await this.socket.send(connection.id, line); } catch (error) { await this.fail(error); throw error; }
  }
  async connect(request: CsaCredentials) {
    if (this.disposed || this.connection) throw new Error('Disconnect the current session first.');
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(request.username) || !/^[\x21-\x7e]{1,32}$/.test(request.password) || !request.host.trim() || !Number.isInteger(request.port) || request.port < 1 || request.port > 65535) throw new Error('Enter a valid CSA host, port and ASCII login (1–32 bytes, no spaces).');
    await this.retireOrphans();
    const connection: Connection = { id: `csa-${crypto.randomUUID()}`, host: request.host.trim(), port: request.port, username: request.username, active: true, setup: Promise.resolve() };
    this.connection = connection; this.collecting = undefined; this.summary = undefined; this.reason = undefined;
    this.update({ phase: 'connecting', summary: undefined, pending: undefined, error: undefined, log: [], thinking: false });
    connection.setup = (async () => {
      connection.unlisten = await this.socket.listen(connection.id, event => this.enqueue(async () => {
        if (this.connection !== connection || !connection.active) return;
        await this.onEvent(event, connection);
      }));
      if (!connection.active) { connection.unlisten(); return; }
      await this.socket.connect(connection.id, request);
      if (!connection.active) await this.socket.disconnect(connection.id);
      else if (['connecting', 'logging-in'].includes(this.state.phase)) this.arm(15000, 'CSA login response timed out.');
    })();
    try { await connection.setup; } catch (error) { await this.fail(error); }
  }
  private async onEvent(event: CsaSocketEvent, connection: Connection) {
    if (event.kind === 'connected') { if (this.state.phase === 'connecting') this.update({ phase: 'logging-in' }); return; }
    if (event.kind === 'error') throw new Error(event.message ?? 'CSA socket failed.');
    if (event.kind === 'disconnected') { await this.close('The CSA server disconnected.'); return; }
    const line = event.line ?? '';
    if (!line) return; // Optional server keepalive response.
    if (line.startsWith('LOGIN')) {
      if (!['logging-in', 'connecting'].includes(this.state.phase)) throw new Error('Unexpected CSA login response.');
      if (line !== `LOGIN:${connection.username} OK`) throw new Error('CSA login was rejected or the response was invalid.');
      clearTimeout(this.timer); this.log('< LOGIN accepted'); this.update({ phase: 'waiting' }); return;
    }
    this.log(`< ${line}`);
    if (line === 'BEGIN Game_Summary') {
      if (this.state.phase !== 'waiting' || this.collecting) throw new Error('Unexpected CSA game offer.');
      this.collecting = [line]; this.arm(15000, 'CSA game summary timed out.'); return;
    }
    if (this.collecting) {
      this.collecting.push(line);
      if (this.collecting.length > 5000 || this.collecting.reduce((length, entry) => length + entry.length + 1, 0) > 150000) throw new Error('CSA summary exceeded its limit.');
      if (line === 'END Game_Summary') {
        const raw = this.collecting; this.collecting = undefined; clearTimeout(this.timer);
        try { this.summary = parseCsaSummary(raw); this.update({ phase: 'offered', summary: this.summary, error: undefined }); }
        catch (error) { this.log(`Offer rejected: ${String(error)}`); await this.send('REJECT'); this.update({ phase: 'waiting', summary: undefined, error: `Unsupported offer rejected: ${String(error)}` }); }
      }
      return;
    }
    if (line.startsWith('REJECT:')) {
      clearTimeout(this.timer);
      this.summary = undefined; this.update({ phase: 'waiting', summary: undefined, thinking: false, pending: undefined });
      await this.stopEngine(); this.interruptRecord('Game agreement was rejected.'); return;
    }
    if (line.startsWith('START:')) {
      if (this.state.phase !== 'awaiting-start' || !this.summary || line.slice(6) !== this.summary.gameId) throw new Error('Unexpected or mismatched CSA START.');
      clearTimeout(this.timer); this.reason = undefined; this.invalidEcho = false;
      this.game!.network!.status = 'playing'; this.update({ phase: 'playing' }); await this.beginTurn(); return;
    }
    if (line === 'LOGOUT:completed') { await this.close('Logged out.'); return; }
    if (!['playing', 'finishing'].includes(this.state.phase)) throw new Error('Unexpected CSA message while waiting for a game.');
    if (line === '#CHUDAN') { await this.finish('interrupted', '#CHUDAN'); return; }
    if (reasons.includes(line)) {
      if (this.reason) throw new Error('Duplicate CSA game-end reason.');
      this.reason = line; this.update({ phase: 'finishing', thinking: false }); await this.stopEngine(); this.arm(15000, 'CSA result was not completed.'); return;
    }
    if (['#WIN', '#LOSE', '#DRAW', '#CENSORED'].includes(line)) {
      if (!this.reason) throw new Error('CSA outcome arrived without a reason.');
      await this.finish(line === '#WIN' ? 'win' : line === '#LOSE' ? 'lose' : line === '#DRAW' ? 'draw' : 'censored', this.reason); return;
    }
    if (/^[+%-]/.test(line)) { await this.echo(line); return; }
    throw new Error('Unsupported CSA server message.');
  }
  async accept(engine: EngineConfig, overrides: Record<string, string>, capMs: number, reserveMs: number) {
    const summary = this.summary, connection = this.connection;
    if (!connection?.active || this.state.phase !== 'offered' || !summary || !engine.enabled) throw new Error('Choose an enabled engine and a current CSA game offer.');
    if (!Number.isInteger(capMs) || capMs < 1 || capMs > 300000 || !Number.isInteger(reserveMs) || reserveMs < 0 || reserveMs > 10000 || Object.entries(overrides).some(([key, value]) => typeof value !== 'string' || /[\r\n]/.test(key + value))) throw new Error('Choose a valid per-move cap (up to 300s), reserve (up to 10s), and option map.');
    this.store.assertReady(); await this.retireOrphans();
    this.update({ phase: 'preparing', error: undefined });
    this.record = createGameRecord(summary.game); this.remaining = { ...summary.remaining };
    this.game = { ...JSON.parse(JSON.stringify(summary.game)), metadata: { ...summary.game.metadata, gameId: crypto.randomUUID(), name: `CSA ${summary.gameId || 'game'}`, date: new Date().toISOString(), result: 'ongoing', player1Type: summary.localColor === Color.BLACK ? 'ai' : 'human', player2Type: summary.localColor === Color.WHITE ? 'ai' : 'human', timeControl: 'CSA server-authoritative clocks (see network capture)' }, network: { version: 1, host: connection.host, port: connection.port, serverGameId: summary.gameId, protocol: summary.version, localColor: summary.localColor, engine: JSON.parse(JSON.stringify(engine)), options: { ...overrides }, summary: [...summary.raw], capMs, reserveMs, startedAt: Date.now(), status: 'interrupted', diagnostics: ['Prepared locally; awaiting server START.'] } };
    const runtime: EngineRun = { id: `csa-engine-${crypto.randomUUID()}`, setup: Promise.resolve(), spawned: false, accepting: false };
    this.engine = runtime;
    runtime.setup = (async () => {
      runtime.unlisten = await this.usi.listen(runtime.id, line => this.enqueue(async () => {
        if (this.engine !== runtime || !connection.active) return;
        if (line.startsWith('info string ')) this.diagnostic(line);
        if (runtime.accepting && /^bestmove(?:\s|$)/.test(line.trim())) { runtime.accepting = false; clearTimeout(runtime.watchdog); await this.bestMove(line.trim()); }
      }), error => this.enqueue(async () => {
        if (this.engine !== runtime || !connection.active) return;
        this.diagnostic(`stderr: ${error}`); if (error === 'Engine process died') throw new Error(error);
      }), () => {});
      if (!connection.active || !['preparing'].includes(this.state.phase) || this.summary !== summary) return;
      runtime.spawned = true;
      const diagnostics = await this.usi.spawn(runtime.id, engine, overrides);
      diagnostics.forEach(line => this.diagnostic(line));
      if (diagnostics.some(line => /(?:failed|cannot|unable).*(?:load|open).*(?:nnue|eval|network)|(?:nnue|eval|network).*(?:not found|failed to load)/i.test(line))) throw new Error('The local engine reported an evaluation loading failure.');
      if (!connection.active || !['preparing'].includes(this.state.phase) || this.summary !== summary) return;
      await this.usi.send(runtime.id, 'usinewgame');
    })();
    try {
      this.game!.network = parseCsaCapture(this.game!.network);
      this.save(); await runtime.setup;
      if (!connection.active || !['preparing'].includes(this.state.phase) || this.summary !== summary) { await this.release(runtime); return; }
      this.update({ phase: 'awaiting-start' }); this.arm(30000, 'CSA server did not start the agreed game.');
      await this.send(summary.gameId ? `AGREE ${summary.gameId}` : 'AGREE');
    } catch (error) { await this.fail(error); }
  }
  async reject() {
    if (this.state.phase !== 'offered' || !this.summary) return;
    const id = this.summary.gameId; this.summary = undefined; this.update({ phase: 'waiting', summary: undefined, error: undefined }); await this.send(id ? `REJECT ${id}` : 'REJECT');
  }
  private diagnostic(line: string) { if (this.game?.network && this.game.network.diagnostics.length < 128) this.game.network.diagnostics.push(line.slice(0, 1024)); }
  private save() {
    if (!this.record || !this.game || !this.remaining || !this.summary) return;
    const converted = gameDataFromRecord(this.record);
    this.game = { ...this.game, ...converted, metadata: { ...this.game.metadata, comments: converted.metadata.comments }, clockSnapshots: this.game.clockSnapshots };
    this.game.network = parseCsaCapture(this.game.network);
    this.update({ game: JSON.parse(JSON.stringify(this.game)) }); this.store.save(this.game);
  }
  private clockSnapshot() { return { blackTime: this.remaining!.black, whiteTime: this.remaining!.white, isByoyomiBlack: this.remaining!.black === 0 && this.summary!.clocks.black.byoyomiMs > 0, isByoyomiWhite: this.remaining!.white === 0 && this.summary!.clocks.white.byoyomiMs > 0 }; }
  private async beginTurn() {
    if (!this.record || !this.summary || !this.remaining || !this.game || this.state.phase !== 'playing') return;
    const side = this.record.position.color;
    this.remaining[side] += this.summary.clocks[side].incrementMs;
    if (!Number.isSafeInteger(this.remaining[side]) || this.remaining[side] > 604800000) throw new Error('CSA clock exceeded supported bounds.');
    this.game.clockSnapshots![this.game.clockSnapshots!.length - 1] = this.clockSnapshot(); this.save();
    if (side !== this.summary.localColor) { this.update({ thinking: false, pending: undefined }); return; }
    const runtime = this.engine;
    if (!runtime) throw new Error('The local USI engine is unavailable.');
    if (this.record.moves.length > 4096) throw new Error('CSA game exceeded the retained move limit.');
    await this.usi.send(runtime.id, this.record.usi);
    if (!this.connection?.active || this.state.phase !== 'playing' || this.engine !== runtime) return;
    const budget = networkThinkBudget(this.summary, this.remaining, side, this.game.network!.capMs, this.game.network!.reserveMs);
    runtime.accepting = true;
    runtime.watchdog = setTimeout(() => { void this.fail(new Error('The local engine did not finish its bounded search.')); }, budget + 5000);
    this.update({ thinking: true, pending: undefined }); await this.usi.send(runtime.id, `go movetime ${budget}`);
  }
  private async bestMove(line: string) {
    if (this.state.phase !== 'playing' || this.state.pending || !this.summary || !this.record || this.record.position.color !== this.summary.localColor) return;
    const parts = line.split(/\s+/); const move = parts[1];
    if (!(parts.length === 2 || (parts.length === 4 && parts[2] === 'ponder'))) throw new Error('The local engine returned a malformed bestmove.');
    let wire: string;
    if (move === 'resign') wire = '%TORYO';
    else if (move === 'win') {
      if (this.summary.declaration !== 'Jishogi 1.1') throw new Error('The engine declared a win without an agreed declaration rule.');
      wire = '%KACHI';
    } else {
      if (!/^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/.test(move)) throw new Error('The local engine returned an invalid move.');
      const legal = this.record.position.createMoveByUSI(move);
      if (!legal || legal.usi !== move || !this.record.position.isValidMove(legal)) throw new Error('The local engine returned an illegal move.');
      wire = formatCSAMove(legal);
    }
    this.update({ thinking: false, pending: wire }); this.arm(15000, 'CSA move confirmation timed out.'); await this.send(wire);
  }
  private async echo(line: string) {
    if (this.state.phase !== 'playing' || !this.record || !this.summary || !this.remaining || this.invalidEcho) throw new Error('Unexpected CSA move confirmation.');
    const match = /^([^,]+),T(\d+)$/.exec(line);
    if (!match) throw new Error('CSA confirmation has no valid server time.');
    const side = this.record.position.color; const spent = Number(match[2]) * this.summary.clocks[side].unitMs;
    if (!Number.isSafeInteger(spent) || spent < 0 || spent > 604800000) throw new Error('CSA consumed time exceeds supported bounds.');
    clearTimeout(this.timer);
    this.remaining[side] = Math.max(0, this.remaining[side] - spent); // The server already applied delay/rounding.
    const wire = match[1];
    if (wire.startsWith('%')) {
      if (!['%TORYO', '%KACHI'].includes(wire)) throw new Error('Unsupported CSA terminal confirmation.');
      this.game!.clockSnapshots![this.game!.clockSnapshots!.length - 1] = this.clockSnapshot();
      this.update({ phase: 'finishing', thinking: false, pending: undefined }); this.save(); await this.stopEngine(); this.arm(15000, 'CSA terminal outcome timed out.'); return;
    }
    if (this.game!.moves.length >= 4096) throw new Error('CSA game exceeded the retained move limit; export the partial record.');
    try {
      if (side === this.summary.localColor && this.state.pending !== wire) throw new Error('CSA confirmed a different local move.');
      const move = csaMove(this.record.position, wire);
      if (!this.record.append(move)) throw new Error('Illegal CSA move.');
      this.record.current.setElapsedMs(spent); this.game!.clockSnapshots!.push(this.clockSnapshot());
    } catch (error) {
      this.game!.clockSnapshots![this.game!.clockSnapshots!.length - 1] = this.clockSnapshot();
      this.invalidEcho = true; this.diagnostic(`Unreplayable server confirmation retained for adjudication: ${line}`);
      this.update({ phase: 'finishing', pending: undefined, thinking: false }); await this.stopEngine(); this.save(); this.arm(15000, `CSA illegal-move outcome timed out: ${String(error)}`); return;
    }
    this.update({ pending: undefined }); await this.beginTurn();
  }
  private async finish(outcome: 'win' | 'lose' | 'draw' | 'censored' | 'interrupted', reason: string) {
    clearTimeout(this.timer); this.update({ phase: 'finishing', thinking: false, pending: undefined }); await this.stopEngine();
    if (this.game?.network && this.record && this.summary) {
      this.game.network.status = outcome === 'interrupted' ? 'interrupted' : 'complete'; this.game.network.result = { reason, outcome };
      this.record.current.comment += `${this.record.current.comment ? '\n' : ''}CSA server: ${reason} / ${outcome}`;
      const winner = outcome === 'win' ? this.summary.localColor : this.summary.localColor === Color.BLACK ? Color.WHITE : Color.BLACK;
      this.game.metadata.result = outcome === 'draw' ? '1/2-1/2' : outcome === 'win' || outcome === 'lose' ? winner === Color.BLACK ? '1-0' : '0-1' : 'ongoing';
      this.save();
    }
    this.reason = undefined; this.summary = undefined; this.update({ phase: 'waiting', summary: undefined });
  }
  async resign() {
    if (this.state.phase !== 'playing' || !this.summary || this.record?.position.color !== this.summary.localColor || this.state.pending) return;
    try {
      const engine = this.engine; if (engine) { engine.accepting = false; clearTimeout(engine.watchdog); await this.usi.send(engine.id, 'stop'); }
      this.update({ thinking: false, pending: '%TORYO' }); this.arm(15000, 'CSA resignation outcome timed out.'); await this.send('%TORYO');
    } catch (error) { await this.fail(error); }
  }
  private async release(runtime: EngineRun) {
    if (!runtime.release) runtime.release = (async () => {
      runtime.accepting = false; clearTimeout(runtime.watchdog);
      await runtime.setup.catch(() => {}); runtime.unlisten?.();
      if (runtime.spawned) { await this.usi.send(runtime.id, 'stop').catch(() => {}); try { await this.usi.terminate(runtime.id); } catch (error) { this.orphans.add(runtime.id); throw error; } }
    })();
    return runtime.release;
  }
  private async stopEngine() { const runtime = this.engine; this.engine = undefined; if (runtime) await this.release(runtime); }
  private async retireOrphans() { for (const id of [...this.orphans]) { await this.usi.terminate(id); this.orphans.delete(id); } }
  private interruptRecord(message: string) {
    if (this.game?.network && this.game.network.status !== 'complete') {
      this.game.network.status = 'interrupted'; this.diagnostic(message);
      this.update({ game: JSON.parse(JSON.stringify(this.game)) });
      if (!this.store.getSnapshot().error) this.store.save(this.game);
    }
  }
  private async close(message: string) {
    clearTimeout(this.timer); const connection = this.connection; if (connection) connection.active = false;
    this.collecting = undefined; this.update({ phase: 'disconnected', thinking: false, pending: undefined, summary: undefined });
    let cleanupError: unknown;
    try { await this.stopEngine(); } catch (error) { cleanupError = error; }
    try { this.interruptRecord(message); } catch (error) { cleanupError = error; }
    if (connection) {
      await connection.setup.catch(() => {});
      connection.unlisten?.();
      try { await this.socket.disconnect(connection.id); } catch (error) { cleanupError = error; }
      if (this.connection === connection) this.connection = undefined;
    }
    this.summary = undefined;
    if (cleanupError) this.update({ phase: 'error', error: `CSA cleanup failed: ${String(cleanupError)}` });
  }
  private async fail(error: unknown) { await this.close('Connection or engine failure; no server outcome was assumed.'); this.update({ phase: 'error', error: String(error) }); }
  async disconnect() { await this.close('Disconnected locally; the server may adjudicate a forfeit.'); }
  async dispose() { this.disposed = true; await this.disconnect(); await this.retireOrphans().catch(() => {}); }
}
