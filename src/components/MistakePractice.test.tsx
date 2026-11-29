import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN, Square } from 'tsshogi';
import { MistakePractice, type TrainingPayload } from './MistakePractice';
import { emptyTraining } from '../usi/mistakeTraining';

vi.mock('./Board', () => ({ default: ({ onSquareClick }: { onSquareClick: (row: number, col: number) => void }) => <div>{Square.all.map(square => <button key={square.usi} aria-label={square.usi} onClick={() => onSquareClick(square.y, square.x)}>{square.usi}</button>)}</div> }));
vi.mock('./CapturedPieces', () => ({ default: () => <div>Hand</div> }));
afterEach(cleanup);
const exercise = { id: 'test-exercise', label: 'Move 1', rootSfen: InitialPositionSFEN.STANDARD, bestLine: ['2g2f', '8c8d'], playedMove: '7g7f', source: { ply: 1, engineName: 'Saved engine' }, updatedAt: 1, attempts: 0, solved: 0 };
const payload: TrainingPayload = { state: { ...emptyTraining(), exercise }, library: { library: { version: 1, exercises: [exercise] }, error: '', blocked: false }, error: '', engines: [] };
describe('Hidden-solution mistake exercises', () => {
  it('keeps solutions out of the rendered view until explicit reveal and sends a legal board answer', () => {
    const onAction = vi.fn(); const view = render(<MistakePractice payload={payload} onAction={onAction} />);
    expect(view.queryByText('2g2f 8c8d')).toBeNull(); expect(view.queryByLabelText('Continuation moves')).toBeNull();
    fireEvent.click(view.getByRole('button', { name: '7g' })); fireEvent.click(view.getByRole('button', { name: '7f' }));
    expect(view.getByLabelText('Your move (USI)')).toHaveValue('7g7f');
    fireEvent.click(view.getByRole('button', { name: 'Check my move' }));
    expect(onAction).toHaveBeenLastCalledWith({ type: 'training-submit', key: payload.state.key, engineId: '', seconds: 1, move: '7g7f' });
    fireEvent.click(view.getByRole('button', { name: 'Reveal solution' }));
    expect(onAction).toHaveBeenLastCalledWith({ type: 'training-reveal', key: payload.state.key });
    view.rerender(<MistakePractice payload={{ ...payload, state: { ...payload.state, revealed: true } }} onAction={onAction} />);
    expect(view.getByLabelText('Continuation moves')).toBeTruthy();
    expect(view.getByText(/Solution revealed; this attempt is assisted/)).toBeTruthy();
  });
  it('supports drops and promotion choice without submitting before the user checks the move', () => {
    const onAction = vi.fn();
    const view = render(<MistakePractice payload={{ ...payload, state: { ...payload.state, exercise: { ...exercise, rootSfen: '4k4/9/2P6/9/9/9/9/9/4K4 b G 1' } } }} onAction={onAction} />);
    fireEvent.click(view.getByRole('button', { name: '7c' })); fireEvent.click(view.getByRole('button', { name: '7b' }));
    fireEvent.click(view.getByRole('button', { name: 'Promote' }));
    expect(view.getByLabelText('Your move (USI)')).toHaveValue('7c7b+'); expect(onAction).not.toHaveBeenCalled();
    fireEvent.change(view.getByLabelText('Exercise drop piece'), { target: { value: 'gold' } });
    fireEvent.click(view.getByRole('button', { name: '5b' }));
    expect(view.getByLabelText('Your move (USI)')).toHaveValue('G*5b');
  });
  it('shows an engine response only after grading, preserves the hidden solution, and exposes saved-position controls', () => {
    const onAction = vi.fn();
    const state = { ...payload.state, result: { outcome: 'retry' as const, move: '7g7f', message: 'Estimated loss: 200 cp.', loss: 200, responseLine: ['7g7f', '8c8d'], bestLine: exercise.bestLine } };
    const view = render(<MistakePractice payload={{ ...payload, state }} onAction={onAction} />);
    expect(view.getByText('Try another move')).toBeTruthy(); expect(view.getByText('Engine response to your move')).toBeTruthy();
    expect(view.queryByRole('button', { name: /Go to preview move 1: 2g2f/ })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Save training position' }));
    expect(onAction).toHaveBeenLastCalledWith({ type: 'training-save', key: state.key });
    fireEvent.click(view.getByText(/Saved training positions \(/, { selector: 'summary' }));
    fireEvent.click(view.getByRole('button', { name: 'Practice saved position' }));
    expect(onAction).toHaveBeenLastCalledWith({ type: 'training-open', id: exercise.id });
    expect(view.getByRole('link', { name: 'Download training backup' })).toBeTruthy();
  });
});
