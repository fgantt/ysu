import { Color, Piece, PieceType, Position, Square, unpromotedPieceType } from 'tsshogi';
import { ENGLISH_NAMES } from './pieceMaps';

export const EDITOR_PIECES = [PieceType.KING, PieceType.ROOK, PieceType.BISHOP, PieceType.GOLD, PieceType.SILVER, PieceType.KNIGHT, PieceType.LANCE, PieceType.PAWN];
export const EDITOR_HAND_PIECES = EDITOR_PIECES.filter(type => type !== PieceType.KING);
export const PIECE_STOCK: Partial<Record<PieceType, number>> = { king: 2, rook: 2, bishop: 2, gold: 4, silver: 4, knight: 4, lance: 4, pawn: 18 };
export type PositionEditorAction = { type: 'position-editor-use'; sfen: string; destination: 'analysis' | 'study'; gameId?: string; workspaceKey?: string };
export type EditorTool = { kind: 'place'; color: Color; type: PieceType } | { kind: 'remove' | 'move' | 'turn' | 'promote' };

/** Keep incomplete compositions editable, but require valid, bounded SFEN syntax. */
export function parseEditorSfen(raw: string): Position {
  if (typeof raw !== 'string' || raw.length > 4096) throw new Error('Enter a valid SFEN position.');
  const sfen = raw.trim().replace(/^sfen\s+/, '');
  const parts = sfen.split(/\s+/);
  if (parts.length !== 4 || !/^[1-9]\d{0,5}$/.test(parts[3])) throw new Error('SFEN needs a board, side to move, hands, and a positive move number (up to 999999).');
  const position = Position.newBySFEN(parts.join(' '));
  if (!position) throw new Error('The SFEN board, hands, or side to move is invalid.');
  for (const color of [Color.BLACK, Color.WHITE]) {
    if (EDITOR_HAND_PIECES.some(type => !Number.isInteger(position.hand(color).count(type)) || position.hand(color).count(type) < 0 || position.hand(color).count(type) > 99)) throw new Error('Each hand count must be between 0 and 99.');
  }
  return position;
}

/** Composition rules needed before handing an arbitrary diagram to an engine. One-king tsume is supported. */
export function editorPositionErrors(position: Position): string[] {
  const errors: string[] = [];
  const totals: Partial<Record<PieceType, number>> = {};
  for (const color of [Color.BLACK, Color.WHITE]) {
    const name = color === Color.BLACK ? 'Sente' : 'Gote';
    const squares = position.board.listSquaresByColor(color);
    const kings = squares.filter(square => position.board.at(square)?.type === PieceType.KING);
    if (kings.length > 1) errors.push(`${name} has more than one king.`);
    for (let file = 1; file <= 9; file++) {
      if (squares.filter(square => square.file === file && position.board.at(square)?.type === PieceType.PAWN).length > 1) errors.push(`${name} has two unpromoted pawns on file ${file}.`);
    }
    for (const square of squares) {
      const piece = position.board.at(square)!;
      const base = unpromotedPieceType(piece.type);
      totals[base] = (totals[base] ?? 0) + 1;
      const last = color === Color.BLACK ? 1 : 9;
      const nextLast = color === Color.BLACK ? 2 : 8;
      if (((piece.type === PieceType.PAWN || piece.type === PieceType.LANCE) && square.rank === last) ||
        (piece.type === PieceType.KNIGHT && [last, nextLast].includes(square.rank))) errors.push(`${name} ${ENGLISH_NAMES[piece.type].toLowerCase()} on ${square.usi} must be promoted.`);
    }
    for (const type of EDITOR_HAND_PIECES) totals[type] = (totals[type] ?? 0) + position.hand(color).count(type);
  }
  for (const type of EDITOR_PIECES) if ((totals[type] ?? 0) > PIECE_STOCK[type]!) errors.push(`Too many ${ENGLISH_NAMES[type].toLowerCase()} pieces across the board and hands (maximum ${PIECE_STOCK[type]}).`);
  const defendingColor = position.color === Color.BLACK ? Color.WHITE : Color.BLACK;
  if (!position.board.findKing(defendingColor)) errors.push('Add a king for the side that is not to move. One-king tsume positions are supported.');
  if (position.board.isChecked(defendingColor)) errors.push('The side that is not to move is in check. Change the turn or adjust the position.');
  return errors;
}

export function validatedEditorSfen(raw: string): string {
  const position = parseEditorSfen(raw);
  const errors = editorPositionErrors(position);
  if (errors.length) throw new Error(errors.join(' '));
  return position.sfen;
}

export function editSquare(position: Position, square: Square, tool: EditorTool, from?: Square | null): Position {
  const next = position.clone();
  const piece = next.board.at(square);
  if (tool.kind === 'place') next.board.set(square, new Piece(tool.color, tool.type));
  else if (tool.kind === 'remove') next.board.remove(square);
  else if (tool.kind === 'turn' && piece) next.board.set(square, piece.withColor(piece.color === Color.BLACK ? Color.WHITE : Color.BLACK));
  else if (tool.kind === 'promote' && piece) next.board.set(square, piece.isPromotable() ? piece.promoted() : piece.unpromoted());
  else if (tool.kind === 'move' && from && !from.equals(square)) {
    const moving = next.board.remove(from);
    if (moving) next.board.set(square, moving);
  }
  return next;
}
