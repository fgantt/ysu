import { useState } from 'react';
import { Color, InitialPositionSFEN, isPromotable, PieceType, Position, promotedPieceType, Square } from 'tsshogi';
import { EDITOR_HAND_PIECES, EDITOR_PIECES, editSquare, editorPositionErrors, parseEditorSfen, type EditorTool, type PositionEditorAction } from '../utils/positionEditor';
import { ENGLISH_NAMES } from '../utils/pieceMaps';
import SvgPiece from './SvgPiece';
import './PositionEditor.css';

interface Props { initialSfen: string; gameId?: string; workspaceKey?: string; pieceThemeType?: string; onAction: (action: PositionEditorAction) => void }
export function PositionEditorLauncher(props: Props) {
  const [draft, setDraft] = useState<{ sfen: string; gameId?: string; workspaceKey?: string } | null>(null);
  return <div className="position-editor-launcher">
    {!draft ? <button onClick={() => setDraft({ sfen: props.initialSfen, gameId: props.gameId, workspaceKey: props.workspaceKey })}>Edit position…</button>
      : <PositionEditor {...props} workspaceKey={draft.workspaceKey} initialSfen={draft.sfen} gameId={draft.gameId} onClose={() => setDraft(null)} />}
  </div>;
}

export function PositionEditor({ initialSfen, gameId, workspaceKey, pieceThemeType, onAction, onClose }: Props & { onClose: () => void }) {
  const [position, setPosition] = useState(() => {
    try { return parseEditorSfen(initialSfen); } catch { return Position.newBySFEN(InitialPositionSFEN.STANDARD)!; }
  });
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [tool, setTool] = useState<EditorTool>({ kind: 'move' });
  const [color, setColor] = useState(Color.BLACK);
  const [promoted, setPromoted] = useState(false);
  const [from, setFrom] = useState<Square | null>(null);
  const [importText, setImportText] = useState('');
  const [error, setError] = useState('');
  const issues = editorPositionErrors(position);
  const change = (next: Position) => {
    setFrom(null); setError('');
    if (next.sfen === position.sfen) return;
    setPast(values => [...values.slice(-49), position.sfen]); setFuture([]); setPosition(next);
  };
  const choose = (next: EditorTool) => { setTool(next); setFrom(null); };
  const clickSquare = (square: Square) => {
    if (tool.kind === 'move' && !from) { if (position.board.at(square)) setFrom(square); return; }
    change(editSquare(position, square, tool, from));
  };
  const palette = (type: PieceType) => ({ kind: 'place', color, type: promoted ? promotedPieceType(type) : type } as const);
  const undo = () => {
    const previous = past.at(-1);
    if (!previous) return;
    setFuture(values => [position.sfen, ...values]); setPast(values => values.slice(0, -1)); setPosition(parseEditorSfen(previous)); setFrom(null); setError('');
  };
  const redo = () => {
    if (!future[0]) return;
    setPast(values => [...values, position.sfen]); setPosition(parseEditorSfen(future[0])); setFuture(values => values.slice(1)); setFrom(null); setError('');
  };
  const usePosition = (destination: PositionEditorAction['destination']) => {
    if (issues.length) return;
    onAction({ type: 'position-editor-use', sfen: position.sfen, destination, gameId, ...(workspaceKey === undefined ? {} : { workspaceKey }) });
  };
  return <section className="position-editor" aria-label="Position editor">
    <div className="position-editor-heading"><h4>Position editor</h4><button onClick={onClose}>Close editor</button></div>
    <p>Compose a diagram or tsume. Choose a piece and click a square, or use an editing tool. Placement and movement replace a destination piece; hand counts are edited separately. Your game continues unchanged.</p>
    <div className="position-editor-actions">
      <button onClick={() => change(parseEditorSfen(InitialPositionSFEN.STANDARD))}>Standard position</button>
      <button onClick={() => change(parseEditorSfen(InitialPositionSFEN.EMPTY))}>Empty board and hands</button>
      <button onClick={() => change(parseEditorSfen(InitialPositionSFEN.TSUME_SHOGI))}>Tsume template</button>
      <button disabled={!past.length} onClick={undo}>Undo edit</button><button disabled={!future.length} onClick={redo}>Redo edit</button>
    </div>
    <div className="position-editor-palette-settings">
      <label>Piece side<select value={color} onChange={event => {
        const next = event.target.value as Color; setColor(next); if (tool.kind === 'place') choose({ ...tool, color: next });
      }}><option value={Color.BLACK}>Sente (Black)</option><option value={Color.WHITE}>Gote (White)</option></select></label>
      <label><input type="checkbox" checked={promoted} onChange={event => {
        setPromoted(event.target.checked);
        if (tool.kind === 'place') {
          const base = EDITOR_PIECES.find(type => promotedPieceType(type) === tool.type) ?? tool.type;
          choose({ ...tool, type: event.target.checked ? promotedPieceType(base) : base });
        }
      }} /> Promoted pieces</label>
    </div>
    <div className="position-editor-palette" role="group" aria-label="Piece palette">{EDITOR_PIECES.map(type => {
      const choice = palette(type);
      return <button key={type} aria-label={`Place ${color === Color.BLACK ? 'Sente' : 'Gote'} ${ENGLISH_NAMES[choice.type]}`} aria-pressed={tool.kind === 'place' && tool.type === choice.type && tool.color === color} onClick={() => choose(choice)}>
        <span aria-hidden="true"><SvgPiece type={choice.type} player={color === Color.BLACK ? 'player1' : 'player2'} pieceThemeType={pieceThemeType} size={36} /></span><small>{ENGLISH_NAMES[type]}{promoted && isPromotable(type) ? '+' : ''}</small>
      </button>;
    })}</div>
    <div className="position-editor-actions" role="group" aria-label="Editing tools">{([
      ['move', 'Move piece'], ['remove', 'Remove piece'], ['turn', 'Change piece side'], ['promote', 'Promote / unpromote'],
    ] as const).map(([kind, label]) => <button key={kind} aria-pressed={tool.kind === kind} onClick={() => choose({ kind })}>{label}</button>)}</div>
    <p role="status">{tool.kind === 'move' ? from ? `Move from ${from.usi}: choose a destination.` : 'Select a piece to move.' : tool.kind === 'place' ? `Placing ${color === Color.BLACK ? 'Sente' : 'Gote'} ${ENGLISH_NAMES[tool.type]}.` : 'Click a square to edit its piece.'}</p>
    <div className="position-editor-grid" role="group" aria-label="Editable board">
      <span />{[9, 8, 7, 6, 5, 4, 3, 2, 1].map(file => <span className="position-editor-coordinate" key={file}>{file}</span>)}
      {Array.from({ length: 9 }, (_, row) => <div className="position-editor-rank" key={row}>
        <span className="position-editor-coordinate">{String.fromCharCode(97 + row)}</span>{Array.from({ length: 9 }, (_, col) => {
          const square = Square.newByXY(col, row); const piece = position.board.at(square);
          return <button key={col} aria-label={`${square.usi}: ${piece ? `${piece.color === Color.BLACK ? 'Sente' : 'Gote'} ${ENGLISH_NAMES[piece.type]}` : 'empty'}`} aria-pressed={from?.equals(square) ?? false} onClick={() => clickSquare(square)}>
            {piece && <span aria-hidden="true"><SvgPiece type={piece.type} player={piece.color === Color.BLACK ? 'player1' : 'player2'} pieceThemeType={pieceThemeType} size={42} /></span>}
          </button>;
        })}
      </div>)}
    </div>
    <label>Side to move<select value={position.color} onChange={event => { const next = position.clone(); next.setColor(event.target.value as Color); change(next); }}><option value={Color.BLACK}>Sente (Black)</option><option value={Color.WHITE}>Gote (White)</option></select></label>
    <div className="position-editor-hands">{[Color.WHITE, Color.BLACK].map(side => <fieldset key={side}><legend>{side === Color.BLACK ? 'Sente' : 'Gote'} pieces in hand</legend>
      {EDITOR_HAND_PIECES.map(type => <label key={type}>{ENGLISH_NAMES[type]}<input aria-label={`${side === Color.BLACK ? 'Sente' : 'Gote'} hand ${ENGLISH_NAMES[type]}`} type="number" min={0} max={99} step={1} value={position.hand(side).count(type)} onChange={event => {
        const count = Number(event.target.value); if (!Number.isInteger(count) || count < 0 || count > 99) return;
        const next = position.clone(); next.hand(side).set(type, count); change(next);
      }} /></label>)}
    </fieldset>)}</div>
    {issues.length > 0 && <div className="position-editor-issues"><p>Fix these setup issues before using the position:</p><ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
    <div className="position-editor-actions"><button disabled={issues.length > 0} onClick={() => usePosition('analysis')}>Use position for analysis</button><button disabled={issues.length > 0} onClick={() => usePosition('study')}>Save position to study</button></div>
    <p>Using a position selects it for Candidate Moves, Mate Search, and Engine Comparison. Start the desired search there. Saving adds a study starting position and selects it; study undo and export remain available.</p>
    <details><summary>SFEN import / export</summary>
      <label>Draft SFEN<textarea readOnly value={position.sfen} /></label>
      <a download="shogi-position.sfen" href={`data:text/plain;charset=utf-8,${encodeURIComponent(position.sfen)}`}>Download position SFEN</a>
      <label>Import position SFEN<textarea value={importText} maxLength={4096} onChange={event => setImportText(event.target.value)} /></label>
      <button disabled={!importText.trim()} onClick={() => { try { change(parseEditorSfen(importText)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Invalid SFEN.'); } }}>Import into editor</button>
      <small>Import changes only this draft. Export uses move number 1; save a study to keep the diagram.</small>
      {error && <p role="alert">{error}</p>}
    </details>
  </section>;
}
