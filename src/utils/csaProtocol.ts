import { Color, formatCSAMove, importCSA, Move, parseCSAMove, type ImmutablePosition } from 'tsshogi';
import { pairedRoot } from './pairedMatches';
import { gameDataFromRecord, type GameData } from './gameFormats';

export interface CsaTime { unitMs: number; totalMs: number; byoyomiMs: number; incrementMs: number; delayMs: number; leastMs: number; roundup: boolean; unlimited: boolean }
export interface CsaSummary {
  version: string; gameId: string; names: { black: string; white: string }; localColor: Color; toMove: Color;
  declaration?: string; maxMoves?: number; clocks: Record<Color, CsaTime>;
  remaining: Record<Color, number>; game: GameData; raw: string[];
}
const color = (value: string | undefined): Color => { if (value === '+') return Color.BLACK; if (value === '-') return Color.WHITE; throw new Error('CSA summary has an invalid side.'); };
const integer = (value: string, name: string, max = 604800000): number => {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > max) throw new Error(`Unsupported CSA ${name}.`);
  return Number(value);
};
function fields(lines: string[]): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  for (const line of lines) {
    const split = line.indexOf(':'); if (split < 1) throw new Error('Malformed CSA summary field.');
    const key = line.slice(0, split), value = line.slice(split + 1);
    if (Object.prototype.hasOwnProperty.call(result, key)) throw new Error(`Duplicate CSA ${key}.`);
    result[key] = value;
  }
  return result;
}
function parseTime(lines?: string[]): CsaTime {
  const data = fields(lines ?? []);
  const known = ['Time_Unit', 'Total_Time', 'Byoyomi', 'Increment', 'Delay', 'Least_Time_Per_Move', 'Time_Roundup'];
  if (Object.keys(data).some(key => !known.includes(key))) throw new Error('The server offered an unsupported clock field.');
  const unit = /^(\d+)(msec|sec|min)$/.exec(data.Time_Unit ?? '1sec');
  if (!unit || Number(unit[1]) < 1) throw new Error('Unsupported CSA time unit.');
  const unitMs = Number(unit[1]) * (unit[2] === 'min' ? 60000 : unit[2] === 'sec' ? 1000 : 1);
  if (!Number.isSafeInteger(unitMs) || unitMs > 3600000) throw new Error('CSA clock unit exceeds one hour.');
  const ms = (key: string) => { const value = integer(data[key] ?? '0', key) * unitMs; if (!Number.isSafeInteger(value) || value > 604800000) throw new Error('CSA clock exceeds seven days.'); return value; };
  if (data.Time_Roundup && !['YES', 'NO'].includes(data.Time_Roundup)) throw new Error('Invalid CSA clock rounding.');
  return { unitMs, totalMs: ms('Total_Time'), byoyomiMs: ms('Byoyomi'), incrementMs: ms('Increment'), delayMs: ms('Delay'), leastMs: ms('Least_Time_Per_Move'), roundup: data.Time_Roundup === 'YES', unlimited: !['Total_Time', 'Byoyomi', 'Increment', 'Delay'].some(key => data[key] !== undefined) };
}
export function parseCsaSummary(raw: string[]): CsaSummary {
  if (raw.length > 5000 || raw.join('\n').length > 150000 || raw[0] !== 'BEGIN Game_Summary' || raw.at(-1) !== 'END Game_Summary') throw new Error('Invalid or oversized CSA game summary.');
  const general: string[] = []; const blocks = new Map<string, string[]>(); let block: string | undefined;
  for (const line of raw.slice(1, -1)) {
    if (line.startsWith('BEGIN ')) {
      const key = line.slice(6);
      if (block || !['Time', 'Time+', 'Time-', 'Position'].includes(key) || blocks.has(key)) throw new Error('Unsupported or duplicate CSA summary block.');
      block = key; blocks.set(key, []);
    } else if (line.startsWith('END ')) {
      if (!block || line !== `END ${block}`) throw new Error('Mismatched CSA summary block.'); block = undefined;
    } else if (block) blocks.get(block)!.push(line); else general.push(line);
  }
  if (block || !blocks.has('Position')) throw new Error('CSA summary has no complete position.');
  const data = fields(general);
  if (!['1.1', '1.2', '1.2.1'].includes(data.Protocol_Version) || data.Format !== 'Shogi 1.0' || (data.Protocol_Mode && data.Protocol_Mode !== 'Server') || (data.Rematch_On_Draw && data.Rematch_On_Draw !== 'NO') || (data.Declaration && data.Declaration !== 'Jishogi 1.1')) throw new Error('Unsupported CSA protocol, format, declaration or rematch policy.');
  if (Object.keys(data).some(key => !['Protocol_Version', 'Protocol_Mode', 'Format', 'Declaration', 'Game_ID', 'Name+', 'Name-', 'Your_Turn', 'Rematch_On_Draw', 'To_Move', 'Max_Moves'].includes(key))) throw new Error('Unsupported CSA general-information field.');
  const gameId = data.Game_ID ?? '';
  if (gameId.length > 256 || /[^\x21-\x7e]/.test(gameId) || !data['Name+'] || !data['Name-']) throw new Error('Invalid CSA game identity.');
  if (blocks.has('Time') && (blocks.has('Time+') || blocks.has('Time-'))) throw new Error('CSA common and per-side clocks cannot be combined.');
  if (blocks.has('Time+') !== blocks.has('Time-')) throw new Error('Both per-side CSA clocks are required.');
  const clocks = { [Color.BLACK]: parseTime(blocks.get('Time') ?? blocks.get('Time+')), [Color.WHITE]: parseTime(blocks.get('Time') ?? blocks.get('Time-')) };
  const remaining = { [Color.BLACK]: clocks.black.totalMs, [Color.WHITE]: clocks.white.totalMs };
  const position = blocks.get('Position')!;
  const setup: string[] = [], moves: Array<{ wire: string; spent: number }> = []; let turnSeen = false;
  for (const line of position) {
    if (/^[+-]$/.test(line)) { if (turnSeen) throw new Error('Duplicate CSA initial turn.'); turnSeen = true; setup.push(line); }
    else if (/^[+-]/.test(line)) {
      const match = /^([+-]\d{4}[A-Z]{2}),T(\d+)$/.exec(line); if (!turnSeen || !match) throw new Error('Invalid CSA initial move/time.');
      const side = color(match[1][0]); moves.push({ wire: match[1], spent: integer(match[2], 'move time') * clocks[side].unitMs });
    } else if (/^P[1-9]( \* ?|[-+][A-Z][A-Z]){9}$/.test(line) && !turnSeen && !setup.some(previous => previous.slice(0, 2) === line.slice(0, 2))) setup.push(line);
    else if (/^P[+-](?:00(?:FU|KY|KE|GI|KI|KA|HI))*$/.test(line) && !turnSeen && !setup.some(previous => previous.slice(0, 2) === line.slice(0, 2))) setup.push(line);
    else throw new Error('Unsupported CSA position notation.');
  }
  if (!turnSeen || !Array.from({ length: 9 }, (_, i) => `P${i + 1}`).every(rank => setup.some(line => line.startsWith(rank)))) throw new Error('CSA summary must include all nine ranks and an initial turn.');
  if (moves.length > 4096) throw new Error('CSA history exceeds the retained move limit.');
  const record = importCSA(['V2.2', ...setup].join('\n'));
  if (record instanceof Error) throw record;
  pairedRoot(record.initialPosition.sfen);
  const snapshots: NonNullable<GameData['clockSnapshots']> = [{ blackTime: remaining.black, whiteTime: remaining.white, isByoyomiBlack: false, isByoyomiWhite: false }];
  for (const { wire, spent } of moves) {
    const side = record.position.color;
    const move = csaMove(record.position, wire);
    if (!record.append(move)) throw new Error('Illegal historical CSA move.');
    if (!Number.isSafeInteger(spent) || spent > 604800000) throw new Error('Invalid historical CSA time.');
    remaining[side] = Math.max(0, remaining[side] + clocks[side].incrementMs - spent);
    record.current.setElapsedMs(spent);
    snapshots.push({ blackTime: remaining.black, whiteTime: remaining.white, isByoyomiBlack: remaining.black === 0 && clocks.black.byoyomiMs > 0, isByoyomiWhite: remaining.white === 0 && clocks.white.byoyomiMs > 0 });
  }
  const toMove = color(data.To_Move);
  if (record.position.color !== toMove) throw new Error('CSA To_Move disagrees with the supplied history.');
  const game = gameDataFromRecord(record);
  game.metadata = { ...game.metadata, player1Name: data['Name+'], player2Name: data['Name-'], gameType: 'CSA network game' };
  game.clockSnapshots = snapshots;
  return { version: data.Protocol_Version, gameId, names: { black: data['Name+'], white: data['Name-'] }, localColor: color(data.Your_Turn), toMove, declaration: data.Declaration, maxMoves: data.Max_Moves === undefined ? undefined : integer(data.Max_Moves, 'move limit', 4096), clocks, remaining, game, raw: [...raw] };
}
export function csaMove(position: ImmutablePosition, wire: string): Move {
  if (!/^[+-]\d{4}[A-Z]{2}$/.test(wire) || wire[0] !== (position.color === Color.BLACK ? '+' : '-')) throw new Error('CSA move has an invalid turn or syntax.');
  const move = parseCSAMove(position, wire);
  if (move instanceof Error || !position.isValidMove(move) || formatCSAMove(move) !== wire) throw new Error('The server sent a move that cannot be legally replayed.');
  return move;
}
export function networkThinkBudget(summary: CsaSummary, remaining: Record<Color, number>, color: Color, capMs: number, reserveMs: number): number {
  const clock = summary.clocks[color];
  const available = clock.unlimited ? capMs + reserveMs : remaining[color] + clock.byoyomiMs + clock.delayMs;
  // The server applies delay, least-time and rounding. We reserve delivery/rounding room, never adjudicate locally.
  return Math.max(1, Math.floor(Math.min(capMs, available - reserveMs - (clock.roundup ? clock.unitMs : 0))));
}
