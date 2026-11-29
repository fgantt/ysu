import { useState } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InitialPositionSFEN, Square } from 'tsshogi';
import { ContinuationBoard } from './ContinuationBoard';
import type { BoardMark } from '../utils/studyAnnotations';
vi.mock('./Board', () => ({ default: ({ onSquareClick, studyMarks }: { onSquareClick: (row: number, col: number) => void; studyMarks?: BoardMark[] }) => <div data-testid="board" data-mark-count={studyMarks?.length ?? 0}>{Square.all.map(square => <button key={square.usi} aria-label={square.usi} onClick={() => onSquareClick(square.y, square.x)}>{square.usi}</button>)}</div> }));
vi.mock('./CapturedPieces', () => ({ default: () => null }));
afterEach(cleanup);
it('draws and removes arrows with square controls without adding a move, then hides marks away from the saved node', () => {
  const onAddMove = vi.fn();
  function Test({ step = 0 }: { step?: number }) {
    const [marks, setMarks] = useState<BoardMark[]>([]);
    return <ContinuationBoard value={{ rootSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'], step, source: 'Saved', pinned: true }} annotationTarget={{ id: 'saved-root', sfen: InitialPositionSFEN.STANDARD, marks }} onAnnotate={setMarks} onAddMove={onAddMove} onStep={vi.fn()} />;
  }
  const view = render(<Test />);
  fireEvent.click(view.getByLabelText('Annotate saved position'));
  fireEvent.change(view.getByLabelText('Drawing from square'), { target: { value: '7g' } });
  fireEvent.change(view.getByLabelText('Drawing to square'), { target: { value: '7f' } });
  fireEvent.click(view.getByRole('button', { name: 'Toggle drawing' }));
  expect(view.getByTestId('board')).toHaveAttribute('data-mark-count', '1');
  fireEvent.click(view.getByRole('button', { name: 'Toggle drawing' }));
  expect(view.getByTestId('board')).toHaveAttribute('data-mark-count', '0');
  fireEvent.click(view.getByRole('button', { name: 'Toggle drawing' }));
  view.rerender(<Test step={1} />);
  expect(view.getByTestId('board')).toHaveAttribute('data-mark-count', '0');
  expect(view.getByLabelText('Annotate saved position')).toBeDisabled();
  expect(onAddMove).not.toHaveBeenCalled();
});
it('accepts two board clicks for an arrow and a single click for a circle', async () => {
  const onAnnotate = vi.fn();
  const view = render(<ContinuationBoard value={{ rootSfen: InitialPositionSFEN.STANDARD, moves: [], step: 0, source: 'Saved', pinned: true }} annotationTarget={{ id: 'root', sfen: InitialPositionSFEN.STANDARD, marks: [] }} onAnnotate={onAnnotate} onStep={vi.fn()} />);
  fireEvent.click(view.getByLabelText('Annotate saved position'));
  await act(async () => fireEvent.click(view.getByRole('button', { name: '7g' })));
  await act(async () => fireEvent.click(view.getByRole('button', { name: '7f' })));
  expect(onAnnotate).toHaveBeenLastCalledWith([{ kind: 'arrow', from: '7g', to: '7f', color: 'green' }]);
  fireEvent.change(view.getByLabelText('Drawing tool'), { target: { value: 'circle' } });
  await act(async () => fireEvent.click(view.getByRole('button', { name: '5e' })));
  expect(onAnnotate).toHaveBeenLastCalledWith([{ kind: 'circle', from: '5e', color: 'green' }]);
});
