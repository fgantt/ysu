import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN, Position } from 'tsshogi';
import { legalRootMoves, validRootMoves } from './rootMoves';
describe('Selected analysis moves', () => {
  it('lists legal moves only for the captured side, including optional and forced promotion', () => {
    const moves = legalRootMoves(InitialPositionSFEN.STANDARD).map(move => move.usi);
    expect(moves).toContain('7g7f'); expect(moves).not.toContain('3c3d'); expect(moves).not.toContain('7g7e');
    const optional = legalRootMoves('4k4/9/2P6/9/9/9/9/9/4K4 b - 1').map(move => move.usi);
    expect(optional).toContain('7c7b'); expect(optional).toContain('7c7b+');
    const forced = legalRootMoves('4k4/2P6/9/9/9/9/9/9/4K4 b - 1').map(move => move.usi);
    expect(forced).toContain('7b7a+'); expect(forced).not.toContain('7b7a');
  });
  it('lists legal drops while respecting dead ranks and double pawns', () => {
    const moves = legalRootMoves('4k4/9/9/9/9/9/2P6/9/4K4 b PG 1').map(move => move.usi);
    expect(moves).toContain('P*6e'); expect(moves).toContain('G*5b');
    expect(moves).not.toContain('P*7e'); expect(moves).not.toContain('P*6a');
  });
  it('rejects empty, duplicate, malformed or illegal root selections', () => {
    const root = Position.newBySFEN(InitialPositionSFEN.STANDARD)!;
    expect(validRootMoves(root, ['7g7f', '2g2f'])).toBe(true);
    for (const moves of [[], ['7g7f', '7g7f'], ['7g7e'], ['bestmove'], null, '7g7f']) expect(validRootMoves(root, moves)).toBe(false);
  });
});
