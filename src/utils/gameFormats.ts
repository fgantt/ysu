import { parseCsaCapture, type CsaNetworkRecord } from './csaNetworkRecord';
import { parseMatchup, type EngineMatchup } from './engineMatchup';
import { Color, Move, Position, Record as ShogiRecord, RecordMetadataKey, SpecialMoveType,
  exportCSA, exportKIF, getBlackPlayerName, getWhitePlayerName, importCSA, importKIF,
  type ImmutableRecord } from 'tsshogi';
import { parseAnalysisArchive, validGameId, type AnalysisArchive } from './analysisArchive';

/**
 * Game Format Utilities for Shogi
 * 
 * Supports parsing and generating games in multiple formats:
 * - SFEN: Internal format for positions
 * - CSA: Computer Shogi Association format
 * - KIF: Japanese Shogi format
 */

export type GameFormat = 'sfen' | 'csa' | 'kif' | 'json';

export interface GameMetadata {
  gameId?: string;
  name?: string;
  date?: string;
  player1Name?: string;
  player2Name?: string;
  player1Type?: 'human' | 'ai';
  player2Type?: 'human' | 'ai';
  timeControl?: string | {
    btime: number;
    wtime: number;
    byoyomi: number;
  };
  result?: 'ongoing' | '1-0' | '0-1' | '1/2-1/2';
  termination?: SpecialMoveType;
  comments?: string[];
  gameType?: string;
  location?: string;
  opening?: string;
}

export interface GameData {
  position: string; // Initial SFEN, before moves
  moves: string[]; // Move history in USI format
  metadata: GameMetadata;
  // Standard KIF retains the full tree, terminal events, comments and elapsed times.
  // position/moves remain available for older saves and replay consumers.
  recordKif?: string;
  analysis?: AnalysisArchive;
  matchup?: EngineMatchup;
  network?: CsaNetworkRecord;
  appearance?: {
    boardBackground: string;
    pieceThemeType: string;
    notation?: 'western' | 'kifu' | 'usi' | 'csa';
  };
  clockSnapshots?: Array<{
    blackTime: number;
    whiteTime: number;
    isByoyomiBlack?: boolean;
    isByoyomiWhite?: boolean;
  }>;
}

export interface ParsedGame {
  success: boolean;
  data?: GameData;
  error?: string;
}

/** Legacy single-move helper. Full records use the position-aware library parser. */
export function kifToUsiMove(kifMove: string): string {
  // Handle resignation
  if (kifMove.includes('投了')) {
    return 'resign';
  }
  
  // Handle "同" (same piece as previous move) promotion moves first
  // This is complex and requires game context, so we'll handle specific known cases
  // Let the normal "同" resolution logic handle these instead of hardcoding
  // if (kifMove === '同　飛成(76)') return '7g7f+';
  // if (kifMove === '同　桂成(85)') return '8h7g+';
  
  // Handle "同" (same square) moves - these require game context
  // For now, we'll return a placeholder that indicates we need more context
  if (kifMove.startsWith('同　')) {
    const match = kifMove.match(/同　([歩香桂銀金角飛玉王と])(\((\d)(\d)\))/);
    if (match) {
      const fromFile = parseInt(match[3]);
      const fromRank = parseInt(match[4]);
      const piece = match[1];
      const isPromotion = piece.includes('成');
      // Return a placeholder - in a full implementation, we'd need game context
      return `同${fromFile}${fromRank}${isPromotion ? '+' : ''}`;
    }
  }
  
  const sameSquarePromotionMatch = kifMove.match(/同　([歩香桂銀金角飛玉王])成(\((\d)(\d)\))/);
  if (sameSquarePromotionMatch) {
    const fromFile = parseInt(sameSquarePromotionMatch[3]);
    const fromRank = parseInt(sameSquarePromotionMatch[4]);
    // For other "同" moves, we'd need game context to determine destination
    // For now, return a placeholder that indicates we need more context
    return `同${fromFile}${fromRank}+`;
  }

  // Handle promotion moves first (most specific)
  const promotionMatch = kifMove.match(/([１２３４５６７８９])([一二三四五六七八九])([歩香桂銀金角飛玉王])成(\((\d)(\d)\))/);
  if (promotionMatch) {
    const toFile = kifMoveToNumber(promotionMatch[1]);
    const toRank = kifRankToNumber(promotionMatch[2]);
    const fromFile = parseInt(promotionMatch[5]);
    const fromRank = parseInt(promotionMatch[6]);
    // Convert to USI format (numeric files, letter ranks)
    const fromRankChar = String.fromCharCode(97 + fromRank - 1);
    const toRankChar = String.fromCharCode(97 + parseInt(toRank) - 1);
    return `${fromFile}${fromRankChar}${toFile}${toRankChar}+`;
  }

  // Handle promoted piece moves (e.g., "２二と(13)")
  const promotedMatch = kifMove.match(/([１２３４５６７８９])([一二三四五六七八九])([と杏圭全金馬龍])(\((\d)(\d)\))/);
  if (promotedMatch) {
    const toFile = kifMoveToNumber(promotedMatch[1]);
    const toRank = kifRankToNumber(promotedMatch[2]);
    const fromFile = parseInt(promotedMatch[5]);
    const fromRank = parseInt(promotedMatch[6]);
    // Convert to USI format (numeric files, letter ranks)
    const fromRankChar = String.fromCharCode(97 + fromRank - 1);
    const toRankChar = String.fromCharCode(97 + parseInt(toRank) - 1);
    // Promoted pieces don't have + suffix in USI when they're already promoted
    return `${fromFile}${fromRankChar}${toFile}${toRankChar}`;
  }

  // Handle normal moves (e.g., "２六歩(27)")
  const match = kifMove.match(/([１２３４５６７８９])([一二三四五六七八九])([歩香桂銀金角飛玉王])(\((\d)(\d)\))/);
  if (match) {
    const toFile = kifMoveToNumber(match[1]);
    const toRank = kifRankToNumber(match[2]);
    const piece = match[3];
    const fromFile = match[5] ? parseInt(match[5]) : null;
    const fromRank = match[6] ? parseInt(match[6]) : null;
    
    if (fromFile && fromRank) {
      // Normal move - convert to USI format
      const promotion = piece.includes('成') ? '+' : '';
      
      // Convert to USI format (numeric files, letter ranks)
      // KIF format: TO coordinates first, then FROM coordinates in parentheses
      // USI format: FROM coordinates first, then TO coordinates
      // Files: 1-9 stay numeric, Ranks: 1-9 -> a-i
      const fromRankChar = String.fromCharCode(97 + fromRank - 1); // 1->a, 2->b, ..., 9->i
      const toRankChar = String.fromCharCode(97 + parseInt(toRank) - 1);
      return `${fromFile}${fromRankChar}${toFile}${toRankChar}${promotion}`;
    } else {
      // Drop move without coordinates
      const pieceMap: { [key: string]: string } = {
        '歩': 'P', '香': 'L', '桂': 'N', '銀': 'S', '金': 'G', 
        '角': 'B', '飛': 'R', '玉': 'K', '王': 'K'
      };
      const pieceChar = piece.replace('成', '');
      const toRankChar = String.fromCharCode(97 + parseInt(toRank) - 1);
      return `${pieceMap[pieceChar] || 'P'}*${toFile}${toRankChar}`;
    }
  }

  // Handle drop moves (e.g., "５六角打" or "１四歩打")
  if (kifMove.includes('打')) {
    const pieceMap: { [key: string]: string } = {
      '歩': 'P', '香': 'L', '桂': 'N', '銀': 'S', '金': 'G', 
      '角': 'B', '飛': 'R', '玉': 'K', '王': 'K'
    };
    
    const dropMatch = kifMove.match(/([１２３４５６７８９])([一二三四五六七八九])([歩香桂銀金角飛玉王])打/);
    if (dropMatch) {
      const file = kifMoveToNumber(dropMatch[1]);
      const rank = kifRankToNumber(dropMatch[2]);
      const piece = pieceMap[dropMatch[3]] || 'P';
      const rankChar = String.fromCharCode(97 + parseInt(rank) - 1);
      return `${piece}*${file}${rankChar}`;
    }
  }
  
  return kifMove; // Fallback
}

/**
 * Convert KIF number characters to digits
 */
function kifMoveToNumber(kifChar: string): string {
  const map: { [key: string]: string } = {
    '１': '1', '２': '2', '３': '3', '４': '4', '５': '5',
    '６': '6', '７': '7', '８': '8', '９': '9'
  };
  return map[kifChar] || kifChar;
}

/**
 * Convert KIF rank characters to digits
 */
function kifRankToNumber(kifChar: string): string {
  const map: { [key: string]: string } = {
    '一': '1', '二': '2', '三': '3', '四': '4', '五': '5',
    '六': '6', '七': '7', '八': '8', '九': '9'
  };
  return map[kifChar] || kifChar;
}

const RESULT_KEY = 'YggdrasilResult';
const CSA_RESULT_KEY = 'YGGDRASIL_RESULT';
const RESULTS = ['ongoing', '1-0', '0-1', '1/2-1/2'] as const;

/** A record's result from the game's winner. Player 1 plays Black (sente). */
export function gameResult(winner: 'player1' | 'player2' | 'draw' | null): NonNullable<GameMetadata['result']> {
  if (winner === 'player1') return '1-0';
  if (winner === 'player2') return '0-1';
  if (winner === 'draw') return '1/2-1/2';
  return 'ongoing';
}

function recordMoves(record: ImmutableRecord): string[] {
  return record.moves.flatMap(node => node.move instanceof Move ? [node.move.usi]
    : node.move.type === SpecialMoveType.RESIGN ? ['resign'] : []);
}

/** Infer only outcomes represented by an actual terminal event. */
export function recordResult(record: ImmutableRecord): NonNullable<GameMetadata['result']> {
  const last = record.moves.at(-1)!;
  if (last.move instanceof Move) return 'ongoing';
  switch (last.move.type) {
    case SpecialMoveType.RESIGN:
    case SpecialMoveType.MATE:
    case SpecialMoveType.TIMEOUT:
    case SpecialMoveType.FOUL_LOSE:
    case SpecialMoveType.LOSE_BY_DEFAULT:
      return last.nextColor === Color.BLACK ? '0-1' : '1-0';
    case SpecialMoveType.FOUL_WIN:
    case SpecialMoveType.ENTERING_OF_KING:
    case SpecialMoveType.WIN_BY_DEFAULT:
    case SpecialMoveType.TRY:
      return last.nextColor === Color.BLACK ? '1-0' : '0-1';
    case SpecialMoveType.MAX_MOVES:
    case SpecialMoveType.IMPASS:
    case SpecialMoveType.DRAW:
    case SpecialMoveType.REPETITION_DRAW:
      return '1/2-1/2';
    default:
      return 'ongoing';
  }
}

function validateRecord(record: ImmutableRecord): void {
  record.forEach(node => {
    if (!(node.move instanceof Move)) return;
    const position = Position.newBySFEN(node.prev!.sfen);
    const move = position?.createMoveByUSI(node.move.usi);
    if (!position || !move || !position.doMove(move)) {
      throw new Error(`Illegal move ${node.ply}: ${node.move.usi}`);
    }
  });
}

/** Build separately so malformed records never partially replace a live game. */
export function createGameRecord(game: GameData): ShogiRecord {
  if (game.metadata.result !== undefined && !RESULTS.includes(game.metadata.result)) {
    throw new Error('Invalid game result.');
  }
  const position = Position.newBySFEN(game.position);
  if (!position) throw new Error('Invalid starting position.');
  let record: ShogiRecord;
  if (game.recordKif !== undefined) {
    const parsed = importKIF(game.recordKif);
    if (parsed instanceof Error) throw parsed;
    record = parsed;
    record.goto(0);
    for (const usi of game.moves) {
      let child = record.current.next;
      while (child && (child.move instanceof Move ? child.move.usi : child.move.type) !== usi) child = child.branch;
      if (!child || !record.gotoNode(child)) throw new Error('The full record does not match its moves.');
    }
    if (record.initialPosition.sfen !== position.sfen ||
        JSON.stringify(recordMoves(record)) !== JSON.stringify(game.moves)) {
      throw new Error('The full record does not match its starting position and moves.');
    }
    validateRecord(record);
  } else {
    record = new ShogiRecord(position);
    for (const [index, usi] of game.moves.entries()) {
      if (usi === 'resign') {
        if (index !== game.moves.length - 1) throw new Error('Resignation must be the final move.');
        record.append(SpecialMoveType.RESIGN);
      } else {
        const move = record.position.createMoveByUSI(usi);
        if (!move || !record.append(move)) throw new Error(`Illegal move ${index + 1}: ${usi}`);
      }
    }
  }
  const metadata = game.metadata;
  if (metadata.termination !== undefined) {
    if (!Object.values(SpecialMoveType).includes(metadata.termination) || metadata.termination === SpecialMoveType.START) {
      throw new Error('Invalid game termination.');
    }
    record.goto(record.length);
    const last = record.current.move;
    if (last instanceof Move || last.type === SpecialMoveType.START) record.append(metadata.termination);
    else if (last.type !== metadata.termination) {
      // KIF uses 持将棋 for several CSA draw endings. Restore the original
      // CSA distinction when rebuilding the portable KIF representation.
      const drawEndings: string[] = [SpecialMoveType.DRAW, SpecialMoveType.IMPASS, SpecialMoveType.MAX_MOVES];
      if (!drawEndings.includes(last.type) || !drawEndings.includes(metadata.termination)) {
        throw new Error('The full record does not match its termination.');
      }
      const { comment, elapsedMs } = record.current;
      record.removeCurrentMove();
      record.append(metadata.termination);
      record.current.comment = comment;
      record.current.setElapsedMs(elapsedMs);
    }
  }
  const fields: Array<[RecordMetadataKey, string | undefined]> = [
    [RecordMetadataKey.TITLE, metadata.name],
    [RecordMetadataKey.BLACK_NAME, metadata.player1Name],
    [RecordMetadataKey.WHITE_NAME, metadata.player2Name],
    [RecordMetadataKey.START_DATETIME, metadata.date],
    [RecordMetadataKey.TOURNAMENT, metadata.gameType],
    [RecordMetadataKey.PLACE, metadata.location],
    [RecordMetadataKey.STRATEGY, metadata.opening],
    [RecordMetadataKey.TIME_LIMIT, typeof metadata.timeControl === 'string' ? metadata.timeControl : undefined],
  ];
  for (const [key, value] of fields) {
    if (value !== undefined) record.metadata.setStandardMetadata(key, value.replace(/[\r\n]+/g, ' '));
  }
  const result = metadata.result ?? recordResult(record);
  if (recordResult(record) !== 'ongoing' && result !== recordResult(record)) {
    throw new Error('The game result does not match its terminal move.');
  }
  record.metadata.setCustomMetadata(RESULT_KEY, result);
  if (metadata.comments) {
    record.moves.forEach((node, index) => {
      if (metadata.comments?.[index] !== undefined) node.comment = metadata.comments[index];
    });
  }
  record.goto(record.length);
  return record;
}

/** Keep a portable full record alongside the legacy mainline fields. */
export function gameDataFromRecord(record: ImmutableRecord): GameData {
  const metadata = record.metadata;
  const get = (key: RecordMetadataKey) => metadata.getStandardMetadata(key);
  const explicit = metadata.getCustomMetadata(RESULT_KEY) ?? metadata.getCustomMetadata(CSA_RESULT_KEY);
  const inferred = recordResult(record);
  const result = inferred !== 'ongoing' ? inferred : RESULTS.find(value => value === explicit) ?? inferred;
  const last = record.moves.at(-1)!.move;
  return {
    position: record.initialPosition.sfen,
    moves: recordMoves(record),
    metadata: {
      name: get(RecordMetadataKey.TITLE),
      player1Name: getBlackPlayerName(metadata), player2Name: getWhitePlayerName(metadata),
      date: get(RecordMetadataKey.START_DATETIME) ?? get(RecordMetadataKey.DATE),
      gameType: get(RecordMetadataKey.TOURNAMENT) ?? get(RecordMetadataKey.TITLE),
      location: get(RecordMetadataKey.PLACE), opening: get(RecordMetadataKey.STRATEGY),
      timeControl: get(RecordMetadataKey.TIME_LIMIT), result,
      termination: !(last instanceof Move) && last.type !== SpecialMoveType.START && last.type !== 'any' ? last.type : undefined,
      comments: record.moves.map(node => node.comment.replace(/\n$/, '')),
    },
    recordKif: exportKIF(record, { returnCode: '\n' }),
  };
}

export function generateCSA(game: GameData): string {
  const record = createGameRecord(game);
  let branched = false;
  record.forEach(node => { if (node.branch) branched = true; });
  if (branched) throw new Error('CSA supports a single line. Use KIF or JSON to preserve variations.');
  // tsshogi 2.1.0 truncates the date in START_TIME. Restore the complete header.
  const date = record.metadata.getStandardMetadata(RecordMetadataKey.START_DATETIME);
  const endDate = record.metadata.getStandardMetadata(RecordMetadataKey.END_DATETIME);
  let text = exportCSA(record, { returnCode: '\n' });
  if (date) text = text.replace(/^\$START_TIME:.*$/m, () => `$START_TIME:${date}`);
  if (endDate) {
    text = text.replace(/^\$END_TIME:.*\n/gm, '');
    text = text.replace('V2.2\n', () => `V2.2\n$END_TIME:${endDate}\n`);
  }
  // A result alone does not identify resignation, timeout, etc. Retain it as
  // optional metadata instead of fabricating a terminal move.
  return text.replace('V2.2\n', `V2.2\n$${CSA_RESULT_KEY}:${game.metadata.result ?? recordResult(record)}\n`);
}

export function generateKIF(game: GameData): string {
  return exportKIF(createGameRecord(game), { returnCode: '\n' });
}

export function generateJSON(game: GameData): string {
  return JSON.stringify(game, null, 2);
}

function parseRecord(text: string, format: 'kif' | 'csa'): ParsedGame {
  try {
    if (detectFormat(text) !== format) throw new Error(`No ${format.toUpperCase()} record found.`);
    if (format === 'csa') {
      for (const line of text.split(/\r?\n/)) {
        if (/^['N$]/.test(line)) continue;
        for (const token of line.split(',')) {
          if (/^[+-]/.test(token) && !/^[+-](?:\d{4}[A-Z]{2})?$/.test(token)) {
            throw new Error(`Invalid CSA move: ${token}`);
          }
        }
      }
    }
    const record = format === 'kif' ? importKIF(text) : importCSA(text);
    if (record instanceof Error) throw record;
    validateRecord(record);
    return { success: true, data: gameDataFromRecord(record) };
  } catch (error) {
    return { success: false, error: `Failed to parse ${format.toUpperCase()} format: ${error}` };
  }
}

export function parseCSA(text: string): ParsedGame {
  return parseRecord(text, 'csa');
}

export function parseKIF(text: string): ParsedGame {
  return parseRecord(text, 'kif');
}

/**
 * Parse SFEN format into game data
 */
export function parseSFEN(sfenText: string): ParsedGame {
  try {
    const parsed = Position.newBySFEN(sfenText.trim());
    if (!parsed) throw new Error('Invalid starting position.');
    const position = parsed.sfen;
    const metadata: GameMetadata = {
      date: new Date().toISOString()
    };
    
    return {
      success: true,
      data: {
        position,
        moves: [], // SFEN only contains position, not move history
        metadata
      }
    };
  } catch (error) {
    return {
      success: false,
      error: `Failed to parse SFEN format: ${error}`
    };
  }
}

/**
 * Parse JSON format into game data
 */
export function parseJSON(jsonText: string): ParsedGame {
  try {
    const data = JSON.parse(jsonText);
    if (!data || typeof data.position !== 'string' || !Array.isArray(data.moves) ||
        data.moves.some((move: unknown) => typeof move !== 'string') ||
        (data.metadata !== undefined && (!data.metadata || typeof data.metadata !== 'object')) ||
        (data.recordKif !== undefined && typeof data.recordKif !== 'string')) {
      throw new Error('Invalid game data.');
    }
    createGameRecord({ ...data, metadata: data.metadata ?? {} });
    if (data.metadata?.gameId !== undefined && !validGameId(data.metadata.gameId)) throw new Error('Invalid game identifier.');
    const network = data.network === undefined ? undefined : parseCsaCapture(data.network);
    const matchup = data.matchup === undefined ? undefined : parseMatchup(data.matchup);
    const analysis = data.analysis === undefined ? undefined : parseAnalysisArchive(JSON.stringify(data.analysis));
    if (analysis && (analysis.rootSfen !== Position.newBySFEN(data.position)?.sfen || (data.metadata?.gameId !== undefined && analysis.gameId !== data.metadata.gameId))) {
      throw new Error('The analysis archive belongs to a different game.');
    }
    
    return {
      success: true,
      data: {
        position: data.position || '',
        moves: data.moves || [],
        metadata: { ...data.metadata, ...(analysis ? { gameId: analysis.gameId } : {}) },
        recordKif: data.recordKif,
        analysis,
        matchup,
        network,
        appearance: data.appearance,
        clockSnapshots: data.clockSnapshots,
      }
    };
  } catch (error) {
    return {
      success: false,
      error: `Failed to parse JSON format: ${error}`
    };
  }
}

/**
 * Parse game data from any supported format
 */
export function parseGame(text: string, format: GameFormat): ParsedGame {
  switch (format) {
    case 'csa':
      return parseCSA(text);
    case 'kif':
      return parseKIF(text);
    case 'sfen':
      return parseSFEN(text);
    case 'json':
      return parseJSON(text);
    default:
      return {
        success: false,
        error: `Unsupported format: ${format}`
      };
  }
}

/**
 * Generate game data in specified format
 */
export function generateGame(gameData: GameData, format: GameFormat): string {
  switch (format) {
    case 'csa':
      return generateCSA(gameData);
    case 'kif':
      return generateKIF(gameData);
    case 'json':
      return generateJSON(gameData);
    case 'sfen':
      return gameData.position;
    default:
      throw new Error(`Unsupported format: ${format}`);
  }
}

/**
 * Detect format from text content
 */
export function detectFormat(text: string): GameFormat | null {
  const trimmed = text.trim();
  
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return 'json';
  if (trimmed.includes('/') && / [bw] /.test(trimmed) && !trimmed.includes('\n')) return 'sfen';
  if (/^(?:V[23]\.\d|N[+-]|PI|P[1-9+-]|\$[A-Z_]+:)/m.test(trimmed)) return 'csa';
  if (/^(?:#KIF|開始日時[：:]|先手[：:]|後手[：:]|下手[：:]|上手[：:]|手合割[：:]|[先後]手の持駒[：:]|手数[-ー])/m.test(trimmed)) return 'kif';

  return null;
}

/**
 * Test function to debug KIF parsing
 */
export function testKifParsing() {
  const testKif = `開始日時：2018/06/04 20:00:00
終了日時：2018/06/05 7:36:00
棋戦：竜王戦
場所：関西将棋会館
持ち時間：５時間
手合割：平手
先手：石田直裕 五段
後手：藤井聡太 七段
戦型：角換わり腰掛銀
手数----指手---------消費時間--
1 ２六歩(27) (00:00/00:00:00)
2 ８四歩(83) (00:00/00:00:00)
3 ７六歩(77) (00:00/00:00:00)
4 ８五歩(84) (00:00/00:00:00)
5 ７七角(88) (00:00/00:00:00)`;

  console.log('Testing KIF parsing...');
  console.log('Testing move conversion:');
  console.log('２六歩(27) ->', kifToUsiMove('２六歩(27)'), '(should be 2726, matches CSA +2726FU)');
  console.log('８四歩(83) ->', kifToUsiMove('８四歩(83)'), '(should be 8384, matches CSA -8384FU)');
  console.log('７六歩(77) ->', kifToUsiMove('７六歩(77)'), '(should be 7776, matches CSA +7776FU)');
  console.log('８五歩(84) ->', kifToUsiMove('８五歩(84)'), '(should be 8485, matches CSA -8485FU)');
  console.log('５六角打 ->', kifToUsiMove('５六角打'), '(should be B*56)');
  console.log('７七角(88) ->', kifToUsiMove('７七角(88)'), '(should be 8887, matches CSA +8877KA)');
  
  console.log('KIF coordinates: TO first, then FROM in parentheses');
  console.log('USI coordinates: FROM first, then TO');
  console.log('CSA coordinates: FROM first, then TO (same as USI)');
  
  const result = parseKIF(testKif);
  console.log('Parse result:', result);
  if (result.success && result.data) {
    console.log('Parsed moves:', result.data.moves);
  }
  return result;
}
