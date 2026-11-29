import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN, Move, Record as ShogiRecord, SpecialMoveType, exportKIF, importCSA, importKIF } from 'tsshogi';
import { detectFormat, generateGame, parseGame, type GameData } from './gameFormats';

const opening: GameData = {
  position: InitialPositionSFEN.STANDARD,
  moves: ['7g7f', '3c3d', '8h2b+', '3a2b', 'B*4e'],
  metadata: {
    player1Name: '先手', player2Name: '後手', date: '2026/11/28 12:00:00',
    gameType: 'Test match', location: 'Chicago', opening: 'Bishop exchange',
    comments: ['Starting position', 'Open the diagonal\nSecond line', '', 'Promote', 'Recapture', 'Drop'],
  },
};

describe.each(['kif', 'csa'] as const)('%s record interchange', format => {
  it('round-trips captures, promotions, drops, comments, and metadata', () => {
    const text = generateGame(opening, format);
    const parsed = parseGame(text, format);
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.position).toBe(opening.position);
    expect(parsed.data?.moves).toEqual(opening.moves);
    expect(parsed.data?.metadata).toMatchObject(opening.metadata);
    const record = format === 'kif' ? importKIF(text) : importCSA(text);
    expect(record).not.toBeInstanceOf(Error);
    expect((record as ShogiRecord).moves.filter(node => node.move instanceof Move)).toHaveLength(5);
    expect(text).toContain(format === 'kif' ? '２二角成(88)' : '+8822UM');
    expect(text).toContain(format === 'kif' ? '４五角打' : '+0045KA');
  });

  it.each([{ moves: [] }, { moves: ['5a4a', 'P*5e'] }])('preserves a custom Gote position and hands with moves $moves', ({ moves }) => {
    const game: GameData = { position: '4k4/9/9/9/9/9/9/9/4K4 w 2Pr 1', moves, metadata: {} };
    const parsed = parseGame(generateGame(game, format), format);
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.position).toBe(game.position);
    expect(parsed.data?.moves).toEqual(moves);
  });

  it.each(['ongoing', '1-0', '0-1', '1/2-1/2'] as const)('preserves result %s without inventing a resignation', result => {
    const game = { ...opening, metadata: { ...opening.metadata, result } };
    const parsed = parseGame(generateGame(game, format), format);
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.metadata.result).toBe(result);
    expect(parsed.data?.moves).toEqual(opening.moves);
  });

  it('keeps resignation as a terminal event and determines the winner', () => {
    const game = { ...opening, moves: [...opening.moves, 'resign'] };
    const parsed = parseGame(generateGame(game, format), format);
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.moves).toEqual(game.moves);
    expect(parsed.data?.metadata.result).toBe('1-0');
  });

  it.each([SpecialMoveType.RESIGN, SpecialMoveType.MATE, SpecialMoveType.TIMEOUT, SpecialMoveType.REPETITION_DRAW])('exports a known %s ending as a standard terminal event', termination => {
    const result = termination === SpecialMoveType.REPETITION_DRAW ? '1/2-1/2' : '1-0';
    const text = generateGame({ ...opening, metadata: { ...opening.metadata, result, termination } }, format);
    const record = (format === 'kif' ? importKIF(text) : importCSA(text)) as ShogiRecord;
    expect(record).not.toBeInstanceOf(Error);
    expect(record.moves.at(-1)?.move).toEqual({ type: termination });
    expect(parseGame(text, format).data?.metadata.result).toBe(result);
  });

  it('rejects illegal exports instead of producing a partial record', () => {
    expect(() => generateGame({ ...opening, moves: ['7g7f', '1a1i'] }, format)).toThrow(/move/i);
    expect(() => generateGame({ ...opening, position: 'invalid' }, format)).toThrow(/position/i);
  });

  it('rejects empty and unrelated input', () => {
    expect(parseGame('', format).success).toBe(false);
    expect(parseGame('This is not a game record', format).success).toBe(false);
  });

  it('rejects illegal imports instead of silently truncating them', () => {
    const valid = generateGame(opening, format);
    const invalid = format === 'csa' ? valid.replace('+7776FU', '+7771FU') : valid.replace('７六歩(77)', '７一歩(77)');
    expect(parseGame(invalid, format).success).toBe(false);
  });
});

describe('External records', () => {
  it('rejects malformed CSA moves emitted by the old exporter', () => {
    expect(parseGame('V2.2\nPI\n+\n+FU7776\n', 'csa').success).toBe(false);
  });
  it.each([
    ['%TORYO', '0-1'], ['%TIME_UP', '0-1'], ['%TSUMI', '0-1'],
    ['%SENNICHITE', '1/2-1/2'], ['%JISHOGI', '1/2-1/2'], ['%KACHI', '1-0'],
    ['%MAX_MOVES', '1/2-1/2'], ['%HIKIWAKE', '1/2-1/2'],
  ])('reads CSA ending %s', (ending, result) => {
    const parsed = parseGame(`V2.2\nPI\n+\n${ending}\n`, 'csa');
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.metadata.result).toBe(result);
    const reloaded = parseGame(generateGame(parsed.data!, 'csa'), 'csa');
    expect(reloaded.data?.metadata.result).toBe(result);
    expect(generateGame(parsed.data!, 'csa')).toContain(ending);
  });

  it('retains elapsed times through KIF, CSA, and JSON', () => {
    const parsed = parseGame('V2.2\nPI\n+\n+7776FU\nT7\n-3334FU\nT12\n', 'csa');
    expect(parsed.success, parsed.error).toBe(true);
    for (const format of ['kif', 'csa', 'json'] as const) {
      const restored = parseGame(generateGame(parsed.data!, format), format);
      const record = importKIF(generateGame(restored.data!, 'kif')) as ShogiRecord;
      expect(record.moves.slice(1).map(node => node.elapsedMs)).toEqual([7000, 12000]);
    }
  });

  it('keeps the full start and end timestamps in CSA exports', () => {
    const parsed = parseGame('V2.2\n$START_TIME:2026/11/28 12:00:00\n$END_TIME:2026/11/28 13:00:00\nPI\n+\n', 'csa');
    expect(parsed.success, parsed.error).toBe(true);
    const text = generateGame(parsed.data!, 'csa');
    expect(text).toContain('$START_TIME:2026/11/28 12:00:00');
    expect(text).toContain('$END_TIME:2026/11/28 13:00:00');
  });

  it('preserves KIF branches and their comments through KIF and JSON', () => {
    const record = ShogiRecord.newByUSI('position startpos moves 7g7f 3c3d') as ShogiRecord;
    record.goto(1);
    record.append(record.position.createMoveByUSI('8c8d')!);
    record.current.comment = 'Alternative reply';
    const parsed = parseGame(exportKIF(record), 'kif');
    expect(parsed.success, parsed.error).toBe(true);
    expect(parsed.data?.moves).toEqual(['7g7f', '3c3d']);
    for (const format of ['kif', 'json'] as const) {
      const restored = parseGame(generateGame(parsed.data!, format), format);
      const kif = generateGame(restored.data!, 'kif');
      expect(kif).toContain('変化：2手');
      expect(kif).toContain('Alternative reply');
      expect(kif).toContain('８四歩(83)');
    }
    expect(() => generateGame(parsed.data!, 'csa')).toThrow(/single line.*KIF.*JSON/i);
  });

  it.each([
    ["'Comment\nV2.2\nPI\n+\n", 'csa'],
    ['V3.0\nPI\n+\n', 'csa'],
    ['#KIF version=2.0\n手合割：飛車落ち\n手数----指手---------消費時間--\n', 'kif'],
  ])('detects records beginning with comments or handicap headers', (text, format) => {
    expect(detectFormat(text)).toBe(format);
  });
});
