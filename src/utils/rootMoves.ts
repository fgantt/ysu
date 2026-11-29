import { Position, Square, formatMove, type PieceType } from 'tsshogi';

export function legalRootMoves(sfen: string): Array<{ usi: string; label: string }> {
  const position = Position.newBySFEN(sfen);
  if (!position) return [];
  const sources: Array<Square | PieceType> = [...position.board.listSquaresByColor(position.color), ...position.hand(position.color).counts.filter(item => item.count > 0).map(item => item.type)];
  const moves = new Map<string, string>();
  for (const from of sources) for (const to of Square.all) {
    const move = position.createMove(from, to);
    if (!move) continue;
    for (const candidate of [move, move.withPromote()]) if (!moves.has(candidate.usi) && position.isValidMove(candidate)) moves.set(candidate.usi, formatMove(position, candidate));
  }
  return [...moves].map(([usi, label]) => ({ usi, label })).sort((a, b) => a.usi.localeCompare(b.usi));
}
export function validRootMoves(root: Position, moves: unknown): moves is string[] {
  return Array.isArray(moves) && moves.length >= 1 && moves.length <= 256 && new Set(moves).size === moves.length && moves.every(usi => {
    if (typeof usi !== 'string' || usi.length > 8) return false;
    const move = root.createMoveByUSI(usi);
    return !!move && move.usi === usi && root.isValidMove(move);
  });
}
