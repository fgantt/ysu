import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { invoke } from '@tauri-apps/api/core';
import { GameLibraryStore } from '../utils/gameLibrary';
import GameLibraryPage from './GameLibraryPage';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
function Target() { const location = useLocation(); return <p>Opened {(location.state as { libraryGame: { metadata: { name: string } } }).libraryGame.metadata.name}</p>; }
function mount() { return render(<MemoryRouter initialEntries={['/library']}><Routes><Route path="/library" element={<GameLibraryPage />} /><Route path="/game" element={<Target />} /></Routes></MemoryRouter>); }
beforeEach(() => { localStorage.clear(); vi.mocked(invoke).mockResolvedValue({ success: true, data: [{ id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true }] }); });
afterEach(cleanup);
describe('game library workspace', () => {
  it('imports a pasted game, searches it, selects it, captures settings without spawning and opens its record', async () => {
    mount();
    const record = JSON.stringify({ position: InitialPositionSFEN.STANDARD, moves: ['7g7f'], metadata: { name: 'Final', player1Name: 'Alice', result: '1-0' } });
    fireEvent.change(screen.getByLabelText('Record text'), { target: { value: record } }); fireEvent.click(screen.getByRole('button', { name: 'Import pasted record' }));
    await screen.findByText('Imported 1 games.');
    fireEvent.change(screen.getByLabelText('Search games'), { target: { value: 'Bob' } }); expect(screen.queryByRole('button', { name: 'Open game' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search games'), { target: { value: 'Alice' } }); fireEvent.click(screen.getByRole('button', { name: 'Select filtered games' }));
    vi.mocked(invoke).mockResolvedValue({ success: true, data: { Threads: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Queue selected games' }));
    await waitFor(() => expect(new GameLibraryStore().getSnapshot().library.jobs).toHaveLength(1));
    expect(screen.getByText(/Queued 1 jobs/)).toBeTruthy(); expect(new GameLibraryStore().getSnapshot().library.jobs[0].options).toEqual({ Threads: '2' });
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'spawn_engine')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Open game' })); expect(screen.getByText('Opened Final')).toBeTruthy();
  });
  it('paginates larger libraries and selects all matching games across pages', async () => {
    new GameLibraryStore().add(Array.from({ length: 45 }, (_, index) => ({ name: `Game ${index}`, game: { position: InitialPositionSFEN.STANDARD, moves: [], metadata: {} } })));
    mount(); expect(screen.getAllByRole('checkbox')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); expect(screen.getByLabelText('Select Game 20')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Select filtered games' })); expect(screen.getByText(/45 of 45 games · 45 selected/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); expect(screen.getAllByRole('checkbox')).toHaveLength(5);
    await waitFor(() => expect(screen.getByRole('option', { name: 'Engine' })).toBeTruthy());
  });
  it('restores interrupted work without launching engines and keeps damaged storage recoverable', async () => {
    localStorage.setItem('shogi-game-library', '{damaged'); mount();
    expect(screen.getByRole('button', { name: 'Import local saves' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Export stored data' })).toBeTruthy();
    expect(localStorage.getItem('shogi-game-library')).toBe('{damaged');
    fireEvent.click(screen.getByRole('button', { name: 'Replace with empty library' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Import local saves' })).toBeEnabled());
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'spawn_engine')).toBe(false);
  });
});
