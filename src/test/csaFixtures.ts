import { parseCsaSummary } from '../utils/csaProtocol';
import type { GameData } from '../utils/gameFormats';
export function csaOffer(options: { local?: '+' | '-'; history?: string[]; time?: string[]; perSide?: { black: string[]; white: string[] }; version?: string; gameId?: string } = {}): string[] {
  const empty = ' * ';
  const ranks = [
    ['-KY','-KE','-GI','-KI','-OU','-KI','-GI','-KE','-KY'],
    [empty,'-HI',empty,empty,empty,empty,empty,'-KA',empty],
    Array(9).fill('-FU'), Array(9).fill(empty), Array(9).fill(empty), Array(9).fill(empty), Array(9).fill('+FU'),
    [empty,'+KA',empty,empty,empty,empty,empty,'+HI',empty],
    ['+KY','+KE','+GI','+KI','+OU','+KI','+GI','+KE','+KY'],
  ].map((rank, index) => `P${index + 1}${rank.join('')}`);
  const time = options.perSide ? ['BEGIN Time+', ...options.perSide.black, 'END Time+', 'BEGIN Time-', ...options.perSide.white, 'END Time-'] : options.time === undefined ? ['BEGIN Time','Total_Time:60','Byoyomi:10','END Time'] : options.time.length ? ['BEGIN Time', ...options.time, 'END Time'] : [];
  return ['BEGIN Game_Summary', `Protocol_Version:${options.version ?? '1.2'}`, 'Protocol_Mode:Server', 'Format:Shogi 1.0', 'Declaration:Jishogi 1.1', `Game_ID:${options.gameId ?? 'fixture-game'}`, 'Name+:Black', 'Name-:White', `Your_Turn:${options.local ?? '+'}`, 'Rematch_On_Draw:NO', `To_Move:${(options.history?.length ?? 0) % 2 ? '-' : '+'}`, ...time, 'BEGIN Position', ...ranks, 'P+', 'P-', '+', ...(options.history ?? []), 'END Position', 'END Game_Summary'];
}

export function csaFixtureGame(id = 'csa-fixture'): GameData {
  const summary = parseCsaSummary(csaOffer());
  return { ...summary.game, metadata: { ...summary.game.metadata, gameId: id, name: 'CSA fixture', result: 'ongoing' }, network: {
    version: 1, host: 'localhost', port: 4081, serverGameId: 'fixture-game', protocol: '1.2', localColor: 'black',
    engine: { id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, is_favorite: false, created_at: '' },
    options: { Threads: '4' }, summary: summary.raw, capMs: 5000, reserveMs: 500, startedAt: 1, status: 'playing', diagnostics: [],
  } };
}
