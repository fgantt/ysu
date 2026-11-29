import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { invoke } from '@tauri-apps/api/core';
import { trainingLibraryStore } from '../utils/mistakeTraining';
import PracticePage from './PracticePage';
import MistakePracticePage from './MistakePracticePage';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockRejectedValue(new Error('No desktop engine')) }));
vi.mock('./Board', () => ({ default: () => <div>Exercise board</div> }));
vi.mock('./CapturedPieces', () => ({ default: () => <div>Hand</div> }));
describe('Practice entry for personal exercises', () => {
  it('opens the saved library from Practice and grades its saved recommendation offline without spawning an engine', async () => {
    trainingLibraryStore.save({ id: crypto.randomUUID(), label: 'Personal opening exercise', rootSfen: InitialPositionSFEN.STANDARD, bestLine: ['2g2f', '8c8d'], playedMove: '7g7f', source: { ply: 1, engineName: 'Saved engine' }, updatedAt: 1, attempts: 0, solved: 0 });
    render(<MemoryRouter initialEntries={['/practice']}><Routes><Route path="/practice" element={<PracticePage />} /><Route path="/practice/mistakes" element={<MistakePracticePage />} /></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Mistake retries/ }));
    await screen.findByText('Desktop engines are unavailable. Saved solutions remain available offline.');
    fireEvent.click(screen.getByText(/Saved training positions \(/, { selector: 'summary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Practice saved position' }));
    expect(screen.queryByLabelText('Continuation moves')).toBeNull();
    fireEvent.change(screen.getByLabelText('Your move (USI)'), { target: { value: '2g2f' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check my move' }));
    await waitFor(() => expect(screen.getByText('Good move')).toBeTruthy());
    expect(trainingLibraryStore.getSnapshot().library.exercises[0]).toMatchObject({ attempts: 1, solved: 1 });
    expect(vi.mocked(invoke).mock.calls.map(call => call[0])).toEqual(['get_engines']);
  });
});
