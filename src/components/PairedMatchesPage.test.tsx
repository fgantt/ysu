import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { InitialPositionSFEN } from 'tsshogi';
import { matchupSide, type EngineMatchup } from '../utils/engineMatchup';
import type { EngineConfig } from '../types/engine';
import { PAIRED_MATCHES_KEY, PairedMatchesStore, seriesResults } from '../utils/pairedMatches';
import PairedMatchesPage from './PairedMatchesPage';
const callbacks = vi.hoisted(() => new Map<string, (line: string) => void>());
const transport = vi.hoisted(() => ({ listen: vi.fn(), spawn: vi.fn(), send: vi.fn(), terminate: vi.fn() }));
vi.mock('../usi/pairedTransport', () => ({ pairedTransport: transport }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('./EngineOptionsModal', () => ({ EngineOptionsModal: () => null }));
vi.mock('./Board', () => ({ default: ({ position }: { position: { sfen: string } }) => <p>Board: {position.sfen}</p> }));
vi.mock('./CapturedPieces', () => ({ default: () => null }));
const engines: EngineConfig[] = ['Engine A', 'Engine B'].map(id => ({ id, name: id, display_name: id, path: `/${id}`, enabled: true, is_builtin: false, is_favorite: false, created_at: '', metadata: { name: id, options: [{ name: 'Threads', option_type: 'spin', default: '1', min: '1', max: '16', var: [] }] } }));
function Target() { const location = useLocation(); const game = (location.state as { libraryGame: { metadata: { result: string } } }).libraryGame; return <p>Opened result: {game.metadata.result}</p>; }
function mount() { return render(<MemoryRouter initialEntries={['/matches']}><Routes><Route path="/matches" element={<PairedMatchesPage />} /><Route path="/game" element={<Target />} /></Routes></MemoryRouter>); }
function savedSeries(status?: 'running') {
  const matchup: EngineMatchup = { version: 1, checkedAt: 1, decision: 'as-is', sides: [matchupSide(engines[0], {}), matchupSide(engines[1], {})], minutesPerSide: 1, byoyomiInSeconds: 1, environment: {}, warnings: [] };
  const store = new PairedMatchesStore(); const id = store.create('Saved match', [InitialPositionSFEN.STANDARD], 1, 20, matchup);
  if (status) store.updateGame(id, { ...store.getSnapshot().library.series[0].games[0], status });
  return store;
}
beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); callbacks.clear();
  vi.mocked(invoke).mockImplementation(async command => ({ success: true, data: command === 'get_engines' ? engines : command === 'get_engine_options' ? { Threads: '2' } : { cpuCount: 8, memoryMiB: 8192, engines: [] } }));
  transport.listen.mockImplementation(async (id, callback) => { callbacks.set(id, callback); return () => callbacks.delete(id); });
  transport.spawn.mockResolvedValue(['id name Test engine']);
  transport.terminate.mockResolvedValue(undefined);
  transport.send.mockImplementation(async (id, command) => { if (command.startsWith('go ')) callbacks.get(id)?.('bestmove resign'); });
});
afterEach(cleanup);
describe('paired match workspace', () => {
  it('checks the series before spawning, completes swapped games, and opens/copies their saved records', async () => {
    mount(); await screen.findAllByRole('option', { name: 'Engine A' });
    fireEvent.click(screen.getByRole('button', { name: 'Check settings and start series' }));
    await screen.findByRole('heading', { name: 'Check engine matchup settings' }); expect(transport.spawn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Play as is' }));
    await waitFor(() => expect(seriesResults(new PairedMatchesStore().getSnapshot().library.series[0]).complete).toBe(2));
    expect(screen.getByText(/2\/2 games complete · 1\/1 full pairs/)).toBeTruthy();
    expect(transport.spawn.mock.calls.map(([, engine]) => engine.id)).toEqual(['Engine A', 'Engine B', 'Engine B', 'Engine A']);
    fireEvent.click(screen.getByRole('button', { name: 'Copy game to library' })); await screen.findByText('Game copied to Game Library.');
    expect(JSON.parse(localStorage.getItem('shogi-game-library')!).games).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Open match game' })); expect(screen.getByText('Opened result: 0-1')).toBeTruthy();
  });
  it('restores interrupted games as paused without launching anything and requires explicit resume', async () => {
    savedSeries('running'); mount(); await screen.findAllByRole('option', { name: 'Engine A' });
    expect(transport.spawn).not.toHaveBeenCalled(); expect(screen.getByText(/paused · 0 plies/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run / Resume captured series' }));
    await waitFor(() => expect(transport.spawn).toHaveBeenCalledTimes(4));
  });
  it('keeps cancellation and invalid starting positions from creating a series or spawning engines', async () => {
    mount(); await screen.findAllByRole('option', { name: 'Engine A' });
    fireEvent.change(screen.getByLabelText(/Starting positions/), { target: { value: 'bad' } }); fireEvent.click(screen.getByRole('button', { name: 'Check settings and start series' }));
    await screen.findByRole('alert'); expect(transport.spawn).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Starting positions/), { target: { value: '' } }); fireEvent.click(screen.getByRole('button', { name: 'Check settings and start series' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel matchup' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check settings and start series' })).toBeEnabled());
    expect(new PairedMatchesStore().getSnapshot().library.series).toHaveLength(0); expect(transport.spawn).not.toHaveBeenCalled();
  });
  it('shows corruption recovery without overwriting original bytes, and validates restore before replacing', async () => {
    localStorage.setItem(PAIRED_MATCHES_KEY, '{damaged'); mount();
    expect(screen.getByRole('button', { name: 'Export stored data' })).toBeTruthy(); expect(screen.getByRole('button', { name: 'Check settings and start series' })).toBeDisabled(); expect(localStorage.getItem(PAIRED_MATCHES_KEY)).toBe('{damaged');
    fireEvent.click(screen.getByRole('button', { name: 'Replace with empty match archive' }));
    await waitFor(() => expect(new PairedMatchesStore().getSnapshot().blocked).toBe(false)); expect(transport.spawn).not.toHaveBeenCalled();
  });
  it('pauses owned engines on leaving the workspace and retains an unscored checkpoint', async () => {
    savedSeries(); transport.send.mockResolvedValue(undefined); const view = mount(); await screen.findAllByRole('option', { name: 'Engine A' });
    fireEvent.click(screen.getByRole('button', { name: 'Run / Resume captured series' })); await waitFor(() => expect(transport.send.mock.calls.some(([, command]) => command.startsWith('go '))).toBe(true));
    view.unmount(); await waitFor(() => expect(transport.terminate).toHaveBeenCalledTimes(2));
    expect(new PairedMatchesStore().getSnapshot().library.series[0].games[0].status).toBe('paused'); expect(callbacks.size).toBe(0);
  });
});
