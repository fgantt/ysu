import { describe, expect, it } from 'vitest';
import { Color, InitialPositionSFEN, Piece, PieceType, Square } from 'tsshogi';
import { editSquare, editorPositionErrors, parseEditorSfen, validatedEditorSfen } from './positionEditor';

const kings = '4k4/9/9/9/9/9/9/9/4K4 b - 1';
describe('Position composition', () => {
  it('places, moves, changes ownership, promotes, and erases pieces without mutating the source', () => {
    const original = parseEditorSfen(kings);
    const from = Square.newByUSI('7c')!; const to = Square.newByUSI('7b')!;
    let next = editSquare(original, from, { kind: 'place', color: Color.BLACK, type: PieceType.PAWN });
    next = editSquare(next, to, { kind: 'move' }, from);
    expect(next.board.at(from)).toBeNull(); expect(next.board.at(to)?.type).toBe(PieceType.PAWN);
    next = editSquare(next, to, { kind: 'promote' });
    expect(next.board.at(to)?.type).toBe(PieceType.PROM_PAWN);
    next = editSquare(next, to, { kind: 'turn' });
    expect(next.board.at(to)?.color).toBe(Color.WHITE);
    next = editSquare(next, to, { kind: 'promote' });
    expect(next.board.at(to)?.type).toBe(PieceType.PAWN);
    next = editSquare(next, to, { kind: 'remove' });
    expect(next.sfen).toBe(kings); expect(original.sfen).toBe(kings);
  });

  it('round-trips custom boards, promoted pieces, hands and side to move', () => {
    const sfen = '4k4/9/2+P6/9/9/9/9/9/4K4 w 2R3p 17';
    const parsed = parseEditorSfen(`sfen ${sfen}`);
    expect(parsed.color).toBe(Color.WHITE);
    expect(parsed.blackHand.count(PieceType.ROOK)).toBe(2);
    expect(parsed.whiteHand.count(PieceType.PAWN)).toBe(3);
    expect(parsed.board.at(Square.newByUSI('7c')!)?.type).toBe(PieceType.PROM_PAWN);
    expect(validatedEditorSfen(sfen)).toBe(parsed.sfen);
  });

  it('accepts normal positions and one-king tsume without inventing an attacking king', () => {
    expect(editorPositionErrors(parseEditorSfen(InitialPositionSFEN.STANDARD))).toEqual([]);
    expect(editorPositionErrors(parseEditorSfen(InitialPositionSFEN.TSUME_SHOGI))).toEqual([]);
    expect(validatedEditorSfen('4k4/9/4G4/9/9/9/9/9/9 b G 1')).toContain(' b G 1');
  });

  it('counts promoted pieces against physical stock and rejects extra kings and hand pieces', () => {
    const position = parseEditorSfen(kings);
    position.blackHand.set(PieceType.PAWN, 18);
    position.board.set(Square.newByUSI('7c')!, new Piece(Color.WHITE, PieceType.PROM_PAWN));
    position.board.set(Square.newByUSI('7g')!, new Piece(Color.BLACK, PieceType.KING));
    expect(editorPositionErrors(position).join(' ')).toContain('Too many pawn');
    expect(editorPositionErrors(position).join(' ')).toContain('Sente has more than one king');
    expect(() => validatedEditorSfen(position.sfen)).toThrow(/Too many pawn/);
  });

  it('identifies doubled pawns, dead unpromoted pieces, missing defending kings and impossible turns', () => {
    expect(editorPositionErrors(parseEditorSfen('4k4/9/2P6/9/2P6/9/9/9/4K4 b - 1')).join(' ')).toContain('two unpromoted pawns on file 7');
    expect(editorPositionErrors(parseEditorSfen('2N1k4/9/9/9/9/9/9/9/4K4 b - 1')).join(' ')).toContain('must be promoted');
    expect(editorPositionErrors(parseEditorSfen(InitialPositionSFEN.EMPTY)).join(' ')).toContain('Add a king');
    expect(editorPositionErrors(parseEditorSfen('4k4/4R4/9/9/9/9/9/9/4K4 b - 1')).join(' ')).toContain('not to move is in check');
    expect(editorPositionErrors(parseEditorSfen('4k4/4R4/9/9/9/9/9/9/4K4 w - 1'))).toEqual([]);
  });

  it.each(['bad', `${kings} trailing`, kings.replace(' b ', ' x '), kings.replace(' - ', ' K '), kings.replace(' 1', ' 0'), kings.replace(' - ', ' 100P ')])('rejects malformed or unbounded SFEN: %s', sfen => {
    expect(() => parseEditorSfen(sfen)).toThrow();
  });
});
