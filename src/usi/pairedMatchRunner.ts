import { Color, JishogiDeclarationResult, JishogiDeclarationRule, judgeJishogiDeclaration, Move, SpecialMoveType, Square, type ImmutablePosition, type ImmutableRecord } from 'tsshogi';
import type { EngineConfig } from '../types/engine';
import { batchEngineKey } from '../utils/gameLibrary';
import { createGameRecord, gameDataFromRecord } from '../utils/gameFormats';
import { clockAfter, clockForNextMove, mainTimeLeft, CLOCK_GRACE_MS, type SideClock } from '../utils/gameClock';
import { PairedMatchesStore, resultForWinner, winnerForColor, type MatchReason, type PairedGame, type PairedSeries } from '../utils/pairedMatches';

export interface PairedTransport {
  listen(id: string, message: (line: string) => void, error: (error: string) => void, time: (ms: number) => void): Promise<() => void>;
  spawn(id: string, engine: EngineConfig, options: Record<string, string>): Promise<string[]>;
  send(id: string, command: string): Promise<void>;
  terminate(id: string): Promise<void>;
}
export interface PairedRunState { running: boolean; seriesId?: string; gameId?: string; phase?: 'starting' | 'thinking' | 'pausing'; activeColor?: Color; error?: string }
interface Turn { id: string; color: Color; started: number; measured?: number; settled: boolean; timer?: ReturnType<typeof setTimeout>; resolve: (reply: string) => void; reject: (error: Error) => void }
interface Run { cancelled: boolean; ids: string[]; unlisten: Array<() => void>; turn?: Turn; task: Promise<void>; failure?: Error }
export function hasLegalMatchMove(position: ImmutablePosition): boolean {
  for (const from of Square.all) {
    if (position.board.at(from)?.color !== position.color) continue;
    for (const to of Square.all) {
      const move = position.createMove(from, to);
      if (move && (position.isValidMove(move) || position.isValidMove(move.withPromote()))) return true;
    }
  }
  for (const { type, count } of position.hand(position.color).counts) {
    if (!count) continue;
    for (const to of Square.all) { const move = position.createMove(type, to); if (move && position.isValidMove(move)) return true; }
  }
  return false;
}
/** Check the repeated cycle explicitly; tsshogi 2.0's getter dereferences past a repeated root. */
export function perpetualMatchChecker(record: ImmutableRecord): Color | null {
  const key = (sfen: string) => sfen.split(' ').slice(0, 3).join(' ');
  const target = key(record.position.sfen);
  const nodes = record.moves;
  const occurrences = nodes.flatMap((node, index) => key(node.sfen) === target ? [index] : []);
  if (occurrences.length < 4) return null;
  const first = occurrences[occurrences.length - 4];
  const checks = { [Color.BLACK]: true, [Color.WHITE]: true };
  const moved = { [Color.BLACK]: false, [Color.WHITE]: false };
  for (const node of nodes.slice(first + 1)) {
    if (!(node.move instanceof Move)) continue;
    const color = node.nextColor === Color.BLACK ? Color.WHITE : Color.BLACK;
    moved[color] = true;
    if (!node.isCheck) checks[color] = false;
  }
  return moved.black && checks.black ? Color.BLACK : moved.white && checks.white ? Color.WHITE : null;
}
const opposite = (color: Color) => color === Color.BLACK ? Color.WHITE : Color.BLACK;
/** Owns two fresh runtime instances per game; never uses the live game controller or analysis limits. */
export class PairedMatchRunner {
  private run?: Run;
  private disposed = false;
  private cleanupPending = new Set<string>();
  constructor(private store: PairedMatchesStore, private transport: PairedTransport, private publish: (state: PairedRunState) => void, private now = () => performance.now()) {}
  start(seriesId: string, engines: EngineConfig[]) {
    if (this.run || this.disposed) return this.run?.task ?? Promise.resolve();
    const run: Run = { cancelled: false, ids: [], unlisten: [], task: Promise.resolve() };
    this.run = run;
    this.publish({ running: true, seriesId, phase: 'starting' });
    run.task = this.execute(run, seriesId, JSON.parse(JSON.stringify(engines))).catch(error => {
      if (!this.disposed) this.publish({ running: false, seriesId, error: String(error) });
    }).finally(() => { if (this.run === run) this.run = undefined; if (!this.disposed) this.publish({ running: false, seriesId }); });
    return run.task;
  }
  private async execute(run: Run, seriesId: string, engines: EngineConfig[]) {
    await this.retirePending();
    const snapshot = this.store.getSnapshot();
    if (snapshot.blocked || snapshot.error) throw new Error('Resolve the paired-match storage error before running.');
    const series = snapshot.library.series.find(series => series.id === seriesId);
    if (!series) throw new Error('Match series no longer exists.');
    for (const scheduled of series.games) {
      if (run.cancelled) break;
      const current = this.store.getSnapshot().library.series.find(series => series.id === seriesId)?.games.find(game => game.id === scheduled.id);
      if (!current || current.status === 'complete') continue;
      if (current.status === 'error') throw new Error('Retry the failed game before continuing this series.');
      const configs = series.matchup.sides.map(side => engines.find(engine => engine.id === side.engine.id && engine.enabled));
      if (configs.some((engine, index) => !engine || batchEngineKey(engine) !== batchEngineKey(series.matchup.sides[index].engine))) {
        this.store.updateGame(seriesId, { ...current, status: 'error', error: 'An installed engine is missing, disabled or changed. Create a new series with current configurations.' });
        throw new Error('Frozen series configurations no longer match the installed engines.');
      }
      const resolved = configs as [EngineConfig, EngineConfig];
      const game = await this.play(run, series, current, current.leg === 0 ? resolved : [resolved[1], resolved[0]]);
      if (game.status !== 'complete' || run.cancelled || this.store.getSnapshot().error) break;
    }
  }
  private async play(run: Run, series: PairedSeries, original: PairedGame, engines: [EngineConfig, EngineConfig]): Promise<PairedGame> {
    let game: PairedGame = JSON.parse(JSON.stringify(original));
    const record = createGameRecord(game.data);
    const period = series.matchup.byoyomiInSeconds * 1000;
    const snapshot = game.data.clockSnapshots!.at(-1)!;
    const clocks: Record<Color, SideClock> = { [Color.BLACK]: { time: snapshot.blackTime, inByoyomi: snapshot.isByoyomiBlack! }, [Color.WHITE]: { time: snapshot.whiteTime, inByoyomi: snapshot.isByoyomiWhite! } };
    const startedAt = game.data.metadata.date ?? new Date().toISOString();
    const clockSnapshot = () => ({ blackTime: clocks.black.time, whiteTime: clocks.white.time, isByoyomiBlack: clocks.black.inByoyomi, isByoyomiWhite: clocks.white.inByoyomi });
    const save = () => {
      const recordData = gameDataFromRecord(record);
      game.data = { ...game.data, ...recordData, metadata: { ...game.data.metadata, ...recordData.metadata } };
      // Record format conversion does not carry custom names/settings/clocks; retain their explicit capture.
      game.data.metadata = { ...game.data.metadata, gameId: game.id, name: original.data.metadata.name, player1Name: original.data.metadata.player1Name, player2Name: original.data.metadata.player2Name, gameType: original.data.metadata.gameType, timeControl: original.data.metadata.timeControl, date: startedAt, player1Type: 'ai', player2Type: 'ai', result: game.outcome ? resultForWinner(game.leg, game.outcome.winner) : 'ongoing' };
      try { this.store.updateGame(series.id, game); }
      catch (error) { run.cancelled = true; this.store.halt(error); throw error; }
    };
    const finish = (winner: Color | 'draw', reason: MatchReason, ending: SpecialMoveType) => {
      record.append(ending);
      game.data.clockSnapshots![game.data.clockSnapshots!.length - 1] = clockSnapshot();
      game = { ...game, status: 'complete', outcome: { winner: winner === 'draw' ? 'draw' : winnerForColor(game.leg, winner), reason }, error: undefined };
      save();
    };
    const adjudicatePosition = () => {
      if (record.repetition) {
        const checker = perpetualMatchChecker(record);
        const winner = checker ? opposite(checker) : 'draw';
        finish(winner, checker ? 'perpetual-check' : 'repetition', checker ? winner === record.position.color ? SpecialMoveType.FOUL_WIN : SpecialMoveType.FOUL_LOSE : SpecialMoveType.REPETITION_DRAW);
        return true;
      }
      if (!hasLegalMatchMove(record.position)) { finish(opposite(record.position.color), 'no-legal-moves', SpecialMoveType.MATE); return true; }
      if (record.moves.filter(node => node.move instanceof Move).length >= series.maxPlies) { finish('draw', 'move-limit', SpecialMoveType.MAX_MOVES); return true; }
      return false;
    };
    const charge = (turn: Turn): boolean => {
      const elapsed = turn.measured ?? Math.max(0, this.now() - turn.started);
      const before = clocks[turn.color];
      const after = clockAfter(before, elapsed, before.inByoyomi ? before.time : period);
      clocks[turn.color] = { time: after.expired ? 0 : after.time, inByoyomi: before.inByoyomi || after.inByoyomi };
      return after.expired;
    };
    game.status = 'running'; game.error = undefined;
    game.data.matchup!.launches = [];
    run.failure = undefined; run.ids = []; run.unlisten = [];
    const collect = (side: 0 | 1, line: string) => {
      const launch = game.data.matchup?.launches?.find(launch => launch.side === side);
      if (launch && launch.messages.length < 128) launch.messages.push(line.slice(0, 4096));
    };
    try {
      save();
      this.publish({ running: true, seriesId: series.id, gameId: game.id, phase: 'starting' });
      if (adjudicatePosition()) return game;
      for (const index of [0, 1] as const) {
        if (run.cancelled) break;
        const id = `paired-${game.id}-${index}-${crypto.randomUUID()}`;
        const unlisten = await this.transport.listen(id, line => {
          if (run.cancelled) return;
          if (line.startsWith('id ') || line.startsWith('info string ')) collect(index, line);
          const turn = run.turn;
          if (!turn || turn.id !== id || turn.settled || !/^bestmove(?:\s|$)/.test(line.trim())) return;
          turn.settled = true; clearTimeout(turn.timer); turn.resolve(line.trim());
        }, error => {
          if (run.cancelled) return;
          collect(index, `stderr: ${error}`);
          if (error !== 'Engine process died') return;
          run.failure = new Error(error);
          const turn = run.turn;
          if (turn && !turn.settled) { turn.settled = true; clearTimeout(turn.timer); turn.reject(run.failure); }
        }, elapsed => { const turn = run.turn; if (turn?.id === id && !turn.settled && Number.isFinite(elapsed) && elapsed >= 0) turn.measured = elapsed; });
        run.unlisten.push(unlisten);
        if (run.cancelled) break;
        run.ids.push(id); // A partially failed spawn still belongs to this runner.
        game.data.matchup!.launches!.push({ side: index, runtimeId: id, status: 'failed', messages: [] });
        const messages = await this.transport.spawn(id, engines[index], game.data.matchup!.sides[index].submitted);
        const launch = game.data.matchup!.launches!.find(launch => launch.side === index)!;
        launch.status = 'ready'; for (const message of messages) collect(index, message);
        if (run.cancelled) break;
        if (run.failure) throw run.failure;
        if (messages.some(message => /(?:failed|cannot|unable).*(?:load|open).*(?:nnue|eval|network)|(?:nnue|eval|network).*(?:not found|failed to load)/i.test(message))) throw new Error('An engine reported an evaluation loading failure. Inspect the captured launch diagnostics.');
        await this.transport.send(id, 'usinewgame');
      }
      while (!run.cancelled) {
        if (run.failure) throw run.failure;
        const color = record.position.color;
        const id = run.ids[color === Color.BLACK ? 0 : 1];
        if (!id) throw new Error('Both engine instances must be ready before starting a turn.');
        await this.transport.send(id, record.usi);
        if (run.cancelled) break;
        this.publish({ running: true, seriesId: series.id, gameId: game.id, phase: 'thinking', activeColor: color });
        const reply = new Promise<string>((resolve, reject) => {
          const turn: Turn = { id, color, started: this.now(), settled: false, resolve, reject };
          run.turn = turn;
          const allowance = clocks[color].inByoyomi ? clocks[color].time : clocks[color].time + period;
          turn.timer = setTimeout(() => { if (!turn.settled) { turn.settled = true; resolve('paired-timeout'); } }, allowance + CLOCK_GRACE_MS + 15000);
        });
        // Attach a rejection handler immediately, including while the send itself is pending.
        void reply.catch(() => {});
        await this.transport.send(id, `go btime ${mainTimeLeft(clocks.black)} wtime ${mainTimeLeft(clocks.white)} byoyomi ${clocks[color].inByoyomi ? clocks[color].time : period}`);
        const line = await reply;
        const turn = run.turn!;
        clearTimeout(turn.timer);
        const expired = charge(turn);
        run.turn = undefined;
        if (run.cancelled) { game.data.clockSnapshots![game.data.clockSnapshots!.length - 1] = clockSnapshot(); break; }
        if (line === 'paired-timeout' || expired) { game.data.clockSnapshots![game.data.clockSnapshots!.length - 1] = clockSnapshot(); finish(opposite(color), 'timeout', SpecialMoveType.TIMEOUT); break; }
        const tokens = line.split(/\s+/); const moveText = tokens[1];
        const validReply = tokens.length === 2 || (tokens.length === 4 && tokens[2] === 'ponder');
        if (!validReply) { finish(opposite(color), 'illegal-move', SpecialMoveType.FOUL_LOSE); break; }
        if (moveText === 'resign') { finish(opposite(color), 'resignation', SpecialMoveType.RESIGN); break; }
        if (moveText === 'win') {
          const valid = judgeJishogiDeclaration(JishogiDeclarationRule.GENERAL27, record.position, color) === JishogiDeclarationResult.WIN;
          finish(valid ? color : opposite(color), valid ? 'declaration' : 'invalid-declaration', valid ? SpecialMoveType.ENTERING_OF_KING : SpecialMoveType.FOUL_LOSE); break;
        }
        const move = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/.test(moveText) ? record.position.createMoveByUSI(moveText) : null;
        if (!move || move.usi !== moveText || !record.append(move)) { finish(opposite(color), 'illegal-move', SpecialMoveType.FOUL_LOSE); break; }
        record.current.setElapsedMs(turn.measured ?? Math.max(0, this.now() - turn.started));
        clocks[color] = clockForNextMove(clocks[color], period);
        game.data.clockSnapshots!.push(clockSnapshot());
        if (adjudicatePosition()) break;
        save();
      }
      if (run.cancelled && !game.outcome) { game.status = 'paused'; save(); }
    } catch (error) {
      if (run.turn) { clearTimeout(run.turn.timer); charge(run.turn); game.data.clockSnapshots![game.data.clockSnapshots!.length - 1] = clockSnapshot(); run.turn = undefined; }
      if (this.store.getSnapshot().error) this.store.halt(error);
      else {
        game.status = run.cancelled ? 'paused' : 'error'; game.error = run.cancelled ? undefined : String(error).slice(0, 4096);
        try { save(); } catch (cause) { this.store.halt(cause); }
      }
      if (!run.cancelled) this.publish({ running: true, seriesId: series.id, gameId: game.id, error: String(error) });
    } finally {
      if (run.turn) { clearTimeout(run.turn.timer); run.turn = undefined; }
      for (const unlisten of run.unlisten) unlisten(); run.unlisten = [];
      const stopped = await Promise.allSettled(run.ids.map(async (id, index) => {
        if (game.status === 'complete' && game.outcome) {
          const color = index === 0 ? Color.BLACK : Color.WHITE;
          const result = game.outcome.winner === 'draw' ? 'draw' : game.outcome.winner === winnerForColor(game.leg, color) ? 'win' : 'lose';
          await this.transport.send(id, `gameover ${result}`).catch(() => {});
        } else await this.transport.send(id, 'stop').catch(() => {});
        try { await this.transport.terminate(id); this.cleanupPending.delete(id); }
        catch (error) { this.cleanupPending.add(id); throw error; }
      }));
      run.ids = [];
      if (stopped.some(result => result.status === 'rejected')) { run.cancelled = true; this.publish({ running: true, seriesId: series.id, error: 'An owned engine could not be retired. Processing stopped; close that process before resuming.' }); }
    }
    return game;
  }
  private async retirePending() {
    const results = await Promise.allSettled([...this.cleanupPending].map(async id => { await this.transport.terminate(id); this.cleanupPending.delete(id); }));
    if (results.some(result => result.status === 'rejected')) throw new Error('A previously owned engine could not be retired. No new games were started.');
  }
  async pause() {
    const run = this.run; if (!run) return;
    run.cancelled = true;
    if (!this.disposed) this.publish({ running: true, phase: 'pausing' });
    if (run.turn && !run.turn.settled) { run.turn.settled = true; clearTimeout(run.turn.timer); run.turn.resolve('paired-paused'); }
    await run.task;
  }
  async dispose() { this.disposed = true; await this.pause(); await this.retirePending().catch(() => {}); }
}
