import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { PositionEditor, PositionEditorLauncher } from './PositionEditor';

afterEach(cleanup);
const kings = '4k4/9/9/9/9/9/9/9/4K4 b - 1';
const setup = () => {
  const onAction = vi.fn(); const onClose = vi.fn();
  return { ...render(<PositionEditor initialSfen={kings} gameId="game-a" onAction={onAction} onClose={onClose} />), onAction, onClose };
};
describe('Visual position editor', () => {
  it('places promoted pieces and hand counts, changes turn and sends a composed position for analysis', () => {
    const view = setup();
    fireEvent.click(view.getByLabelText('Promoted pieces'));
    fireEvent.click(view.getByRole('button', { name: 'Place Sente Promoted Pawn' }));
    fireEvent.click(view.getByRole('button', { name: '7c: empty' }));
    fireEvent.change(view.getByLabelText('Gote hand Rook'), { target: { value: '1' } });
    fireEvent.change(view.getByLabelText('Side to move'), { target: { value: 'white' } });
    fireEvent.click(view.getByRole('button', { name: 'Use position for analysis' }));
    expect(view.onAction).toHaveBeenCalledWith({ type: 'position-editor-use', destination: 'analysis', gameId: 'game-a', sfen: '4k4/9/2+P6/9/9/9/9/9/4K4 w r 1' });
  });

  it('moves, turns, removes and restores pieces through undo and redo', () => {
    const view = setup();
    fireEvent.click(view.getByRole('button', { name: '5i: Sente King' }));
    fireEvent.click(view.getByRole('button', { name: '4h: empty' }));
    expect(view.getByRole('button', { name: '4h: Sente King' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Change piece side' }));
    fireEvent.click(view.getByRole('button', { name: '4h: Sente King' }));
    expect(view.getByRole('button', { name: '4h: Gote King' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Remove piece' }));
    fireEvent.click(view.getByRole('button', { name: '4h: Gote King' }));
    fireEvent.click(view.getByRole('button', { name: 'Undo edit' }));
    expect(view.getByRole('button', { name: '4h: Gote King' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Redo edit' }));
    expect(view.getByRole('button', { name: '4h: empty' })).toBeTruthy();
  });

  it('validates setup, keeps bad imports out of the draft, and exports a one-king tsume', () => {
    const view = setup();
    fireEvent.click(view.getByRole('button', { name: 'Empty board and hands' }));
    expect(view.getByRole('button', { name: 'Use position for analysis' })).toBeDisabled();
    fireEvent.click(view.getByText('SFEN import / export'));
    fireEvent.change(view.getByLabelText('Import position SFEN'), { target: { value: 'bad SFEN' } });
    fireEvent.click(view.getByRole('button', { name: 'Import into editor' }));
    expect(view.getByRole('alert')).toHaveTextContent('SFEN');
    expect(view.getByLabelText('Draft SFEN')).toHaveValue(InitialPositionSFEN.EMPTY);
    fireEvent.click(view.getByRole('button', { name: 'Tsume template' }));
    expect(view.getByRole('button', { name: 'Save position to study' })).toBeEnabled();
    fireEvent.click(view.getByRole('button', { name: 'Save position to study' }));
    expect(view.onAction).toHaveBeenCalledWith(expect.objectContaining({ sfen: InitialPositionSFEN.TSUME_SHOGI, destination: 'study' }));
    expect(decodeURIComponent(view.getByRole('link', { name: 'Download position SFEN' }).getAttribute('href')!)).toContain(InitialPositionSFEN.TSUME_SHOGI);
  });

  it('keeps a draft stable while the analysis target or current game changes, and captures the new target on reopen', () => {
    const onAction = vi.fn();
    const view = render(<PositionEditorLauncher initialSfen={kings} gameId="game-a" onAction={onAction} />);
    fireEvent.click(view.getByRole('button', { name: 'Edit position…' }));
    fireEvent.change(view.getByLabelText('Sente hand Gold'), { target: { value: '1' } });
    view.rerender(<PositionEditorLauncher initialSfen={InitialPositionSFEN.STANDARD} gameId="game-b" onAction={onAction} />);
    fireEvent.click(view.getByRole('button', { name: 'Use position for analysis' }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ gameId: 'game-a', sfen: kings.replace(' - ', ' G ') }));
    fireEvent.click(view.getByRole('button', { name: 'Close editor' }));
    fireEvent.click(view.getByRole('button', { name: 'Edit position…' }));
    expect(within(view.getByRole('group', { name: 'Editable board' })).getByRole('button', { name: '7g: Sente Pawn' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Use position for analysis' }));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ gameId: 'game-b', sfen: InitialPositionSFEN.STANDARD }));
  });
});
