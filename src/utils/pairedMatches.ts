import { Color, InitialPositionSFEN, Position } from 'tsshogi';
import { parseMatchup, type EngineMatchup } from './engineMatchup';
import { createGameRecord, gameDataFromRecord, parseJSON, type GameData } from './gameFormats';
import { validatedEditorSfen } from './positionEditor';

export const PAIRED_MATCHES_KEY = 'shogi-paired-matches';
export const PAIRED_LIMITS = { series: 10, games: 200, bytes: 8 * 1024 * 1024 };
export type MatchReason = 'resignation' | 'no-legal-moves' | 'timeout' | 'illegal-move' | 'declaration' | 'invalid-declaration' | 'repetition' | 'perpetual-check' | 'move-limit';
export interface MatchOutcome { winner: 'A' | 'B' | 'draw'; reason: MatchReason }
export interface PairedGame {
  id: string; pair: number; leg: 0 | 1; opening: number;
  status: 'queued' | 'running' | 'paused' | 'complete' | 'error';
  data: GameData; outcome?: MatchOutcome; error?: string;
}
export interface PairedSeries {
  id: string; name: string; createdAt: number; matchup: EngineMatchup;
  roots: string[]; repetitions: number; maxPlies: number; games: PairedGame[];
}
export interface PairedLibrary { version: 1; series: PairedSeries[] }
export interface PairedSnapshot { library: PairedLibrary; blocked: boolean; error?: string }
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const text = (value: unknown, max = 4096): value is string => typeof value === 'string' && value.length <= max;
export function pairedRoot(raw: string): string {
  const root = validatedEditorSfen(raw);
  const position = Position.newBySFEN(root)!;
  if (!position.board.findKing(Color.BLACK) || !position.board.findKing(Color.WHITE)) throw new Error('Paired games require both kings.');
  return root;
}
export function pairedSchedule(roots: string[], repetitions: number) {
  return roots.flatMap((root, opening) => Array.from({ length: repetitions }, (_, repeat) => [0, 1].map(leg => ({ root, opening, pair: opening * repetitions + repeat + 1, leg: leg as 0 | 1 })))).flat();
}
export function matchupForLeg(value: EngineMatchup, leg: 0 | 1): EngineMatchup {
  const matchup = clone(value); matchup.launches = undefined;
  if (leg === 1) {
    matchup.sides.reverse();
    matchup.warnings = matchup.warnings.map(warning => ({ ...warning, ...(warning.side === undefined ? {} : { side: warning.side === 0 ? 1 as const : 0 as const }) }));
    if (matchup.environment.engines) matchup.environment.engines = matchup.environment.engines.map(engine => ({ ...engine, side: engine.side === 0 ? 1 : 0 }));
  }
  return matchup;
}
export function resultForWinner(leg: 0 | 1, winner: MatchOutcome['winner']): '1-0' | '0-1' | '1/2-1/2' {
  return winner === 'draw' ? '1/2-1/2' : (winner === 'A') === (leg === 0) ? '1-0' : '0-1';
}
export function winnerForColor(leg: 0 | 1, color: Color): 'A' | 'B' { return (color === Color.BLACK) === (leg === 0) ? 'A' : 'B'; }
export function seriesResults(series: PairedSeries) {
  const complete = series.games.filter(game => game.status === 'complete');
  const aWins = complete.filter(game => game.outcome?.winner === 'A').length;
  const bWins = complete.filter(game => game.outcome?.winner === 'B').length;
  const draws = complete.filter(game => game.outcome?.winner === 'draw').length;
  const completePairs = Array.from(new Set(complete.map(game => game.pair))).filter(pair => complete.filter(game => game.pair === pair).length === 2).length;
  return { aWins, bWins, draws, aPoints: aWins + draws / 2, bPoints: bWins + draws / 2, complete: complete.length, completePairs, total: series.games.length };
}
function validSeriesShape(roots: string[], repetitions: number, maxPlies: number) {
  if (!Array.isArray(roots) || !roots.length || roots.length > 20 || !roots.every(root => text(root, 4096)) || !Number.isInteger(repetitions) || repetitions < 1 || repetitions > 50 || roots.length * repetitions * 2 > 100 || !Number.isInteger(maxPlies) || maxPlies < 1 || maxPlies > 1024) throw new Error('Choose 1–20 starting positions, 1–50 pairs per position (at most 100 games), and 1–1024 plies per game.');
}
export function parsePairedLibrary(raw: string): PairedLibrary {
  if (new Blob([raw]).size > PAIRED_LIMITS.bytes) throw new Error('Paired-match backup exceeds 8 MB.');
  const value = JSON.parse(raw) as PairedLibrary;
  if (value?.version !== 1 || !Array.isArray(value.series) || value.series.length > PAIRED_LIMITS.series) throw new Error('Invalid paired-match backup.');
  const ids = new Set<string>(); let count = 0;
  for (const series of value.series) {
    if (!series || !text(series.id, 128) || !series.id || ids.has(series.id) || !text(series.name, 200) || !Number.isFinite(series.createdAt) || !Array.isArray(series.games)) throw new Error('Invalid match series.');
    ids.add(series.id); validSeriesShape(series.roots, series.repetitions, series.maxPlies);
    series.roots = series.roots.map(pairedRoot); series.matchup = parseMatchup(series.matchup);
    if (Math.round(series.matchup.minutesPerSide * 60000) < 1 || series.matchup.minutesPerSide > 240 || !Number.isInteger(series.matchup.byoyomiInSeconds) || series.matchup.byoyomiInSeconds > 600) throw new Error('Match clocks exceed supported limits.');
    const schedule = pairedSchedule(series.roots, series.repetitions);
    if (series.games.length !== schedule.length) throw new Error('Paired schedule is incomplete.');
    series.games = series.games.map((game, index) => {
      const expected = schedule[index];
      if (!game || !text(game.id, 128) || !game.id || ids.has(game.id) || game.pair !== expected.pair || game.leg !== expected.leg || game.opening !== expected.opening || !['queued', 'running', 'paused', 'complete', 'error'].includes(game.status) || (game.error !== undefined && !text(game.error))) throw new Error('Invalid paired game.');
      ids.add(game.id);
      const parsed = parseJSON(JSON.stringify(game.data));
      if (!parsed.success || !parsed.data || parsed.data.metadata.gameId !== game.id || parsed.data.position !== expected.root || !parsed.data.matchup) throw new Error(parsed.error ?? 'The game does not belong to this paired schedule.');
      const data = parsed.data; const frozen = matchupForLeg(series.matchup, game.leg);
      if (JSON.stringify(data.matchup!.sides.map(side => [side.engine.id, side.engine.path, side.submitted])) !== JSON.stringify(frozen.sides.map(side => [side.engine.id, side.engine.path, side.submitted]))) throw new Error('Game engine settings differ from the frozen series.');
      const moves = data.moves.filter(move => move !== 'resign');
      if (moves.length > series.maxPlies || !data.clockSnapshots || data.clockSnapshots.length !== moves.length + 1 || data.clockSnapshots.some(clock => !clock || [clock.blackTime, clock.whiteTime].some(time => typeof time !== 'number' || !Number.isFinite(time) || time < 0) || [clock.isByoyomiBlack, clock.isByoyomiWhite].some(flag => typeof flag !== 'boolean'))) throw new Error('Invalid match clock checkpoint.');
      const mainMs = Math.round(series.matchup.minutesPerSide * 60000), periodMs = series.matchup.byoyomiInSeconds * 1000;
      const timing = data.metadata.timeControl;
      if (!timing || typeof timing !== 'object' || timing.btime !== mainMs || timing.wtime !== mainMs || timing.byoyomi !== periodMs || data.clockSnapshots.some(clock => clock.blackTime > (clock.isByoyomiBlack ? periodMs : mainMs) || clock.whiteTime > (clock.isByoyomiWhite ? periodMs : mainMs) || ((clock.isByoyomiBlack || clock.isByoyomiWhite) && periodMs === 0))) throw new Error('Match clocks differ from the captured series limits.');
      if (game.status === 'complete') {
        if (!game.outcome || !['A', 'B', 'draw'].includes(game.outcome.winner) || !['resignation', 'no-legal-moves', 'timeout', 'illegal-move', 'declaration', 'invalid-declaration', 'repetition', 'perpetual-check', 'move-limit'].includes(game.outcome.reason) || data.metadata.result !== resultForWinner(game.leg, game.outcome.winner)) throw new Error('Invalid completed match outcome.');
      } else if (game.outcome || (data.metadata.result && data.metadata.result !== 'ongoing') || data.moves.includes('resign') || data.metadata.termination) throw new Error('Unfinished games must not carry a scored outcome.');
      return { id: game.id, pair: game.pair, leg: game.leg, opening: game.opening, status: game.status === 'running' ? 'paused' : game.status, data, outcome: game.outcome, error: game.error };
    });
    count += series.games.length;
  }
  if (count > PAIRED_LIMITS.games) throw new Error('At most 200 paired games can be retained.');
  return value;
}
export class PairedMatchesStore {
  private snapshot: PairedSnapshot;
  private listeners = new Set<() => void>();
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    try { const raw = storage.getItem(PAIRED_MATCHES_KEY); this.snapshot = { library: raw ? parsePairedLibrary(raw) : { version: 1, series: [] }, blocked: false }; }
    catch (error) { this.snapshot = { library: { version: 1, series: [] }, blocked: true, error: `Saved paired matches could not be read: ${String(error)}. Export stored data before replacing it.` }; }
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private publish(snapshot: PairedSnapshot) { this.snapshot = snapshot; this.listeners.forEach(listener => listener()); }
  private write(library: PairedLibrary) {
    if (this.snapshot.blocked) throw new Error('Export and replace unreadable match data before making changes.');
    const raw = JSON.stringify(library);
    if (library.series.length > 10 || library.series.reduce((count, series) => count + series.games.length, 0) > 200 || new Blob([raw]).size > PAIRED_LIMITS.bytes) throw new Error('Match storage limit reached: 10 series, 200 games, 8 MB. Export and remove older series.');
    try { this.storage.setItem(PAIRED_MATCHES_KEY, raw); this.publish({ library, blocked: false }); }
    catch (error) { this.publish({ library, blocked: false, error: `Match progress could not be saved: ${String(error)}. Processing is paused; export session data before leaving.` }); throw error; }
  }
  export() { return JSON.stringify(this.snapshot.library); }
  raw() { return this.storage.getItem(PAIRED_MATCHES_KEY) ?? ''; }
  replace(raw: string) { const library = parsePairedLibrary(raw); this.storage.setItem(PAIRED_MATCHES_KEY, JSON.stringify(library)); this.publish({ library, blocked: false }); }
  retrySave() { this.write(this.snapshot.library); }
  halt(error: unknown) {
    const library = { ...this.snapshot.library, series: this.snapshot.library.series.map(series => ({ ...series, games: series.games.map(game => game.status === 'running' ? { ...game, status: 'paused' as const } : game) })) };
    this.publish({ library, blocked: this.snapshot.blocked, error: this.snapshot.error ?? `Matches paused: ${String(error)}. Export a backup and retry saving.` });
  }
  create(name: string, roots: string[], repetitions: number, maxPlies: number, matchup: EngineMatchup): string {
    validSeriesShape(roots, repetitions, maxPlies); roots = roots.map(pairedRoot);
    matchup = parseMatchup(matchup);
    if (Math.round(matchup.minutesPerSide * 60000) < 1 || matchup.minutesPerSide > 240 || !Number.isInteger(matchup.byoyomiInSeconds) || matchup.byoyomiInSeconds > 600) throw new Error('Use at most 240 minutes and 600 seconds byoyomi.');
    if (new Blob([JSON.stringify(matchup)]).size * roots.length * repetitions * 2 > PAIRED_LIMITS.bytes) throw new Error('Captured settings would exceed the 8 MB series limit. Use fewer games.');
    const series: PairedSeries = { id: crypto.randomUUID(), name: name.trim().slice(0, 200) || 'Engine match', createdAt: Date.now(), matchup: clone(matchup), roots, repetitions, maxPlies, games: [] };
    series.games = pairedSchedule(roots, repetitions).map(item => {
      const id = crypto.randomUUID(); const gameMatchup = matchupForLeg(matchup, item.leg);
      const initial = gameDataFromRecord(createGameRecord({ position: item.root, moves: [], metadata: {} }));
      return { id, pair: item.pair, leg: item.leg, opening: item.opening, status: 'queued', data: { ...initial, matchup: gameMatchup, metadata: { ...initial.metadata, gameId: id, name: `${series.name} — pair ${item.pair}, game ${item.leg + 1}`, gameType: 'Paired engine match', player1Type: 'ai', player2Type: 'ai', player1Name: gameMatchup.sides[0].engine.display_name || gameMatchup.sides[0].engine.name, player2Name: gameMatchup.sides[1].engine.display_name || gameMatchup.sides[1].engine.name, result: 'ongoing', timeControl: { btime: Math.round(matchup.minutesPerSide * 60000), wtime: Math.round(matchup.minutesPerSide * 60000), byoyomi: matchup.byoyomiInSeconds * 1000 } }, clockSnapshots: [{ blackTime: Math.round(matchup.minutesPerSide * 60000), whiteTime: Math.round(matchup.minutesPerSide * 60000), isByoyomiBlack: false, isByoyomiWhite: false }] } };
    });
    this.write({ ...this.snapshot.library, series: [...this.snapshot.library.series, series] }); return series.id;
  }
  updateGame(seriesId: string, game: PairedGame) {
    this.write({ ...this.snapshot.library, series: this.snapshot.library.series.map(series => series.id === seriesId ? { ...series, games: series.games.map(item => item.id === game.id ? clone(game) : item) } : series) });
  }
  removeSeries(id: string) { this.write({ ...this.snapshot.library, series: this.snapshot.library.series.filter(series => series.id !== id) }); }
  retryGame(seriesId: string, id: string) {
    const game = this.snapshot.library.series.find(series => series.id === seriesId)?.games.find(game => game.id === id);
    if (game?.status === 'error') this.updateGame(seriesId, { ...game, status: 'paused', error: undefined });
  }
}
export const standardMatchRoot = InitialPositionSFEN.STANDARD;
