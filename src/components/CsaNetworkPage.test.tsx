import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { csaOffer, csaFixtureGame } from '../test/csaFixtures';
import { CSA_GAMES_KEY, CsaGamesStore } from '../utils/csaGames';
import type { CsaSocketEvent } from '../usi/csaTransport';
import CsaNetworkPage from './CsaNetworkPage';
const callbacks = vi.hoisted(() => ({ socket: (_event: unknown) => {}, engine: (_line: string) => {} }));
const socket = vi.hoisted(() => ({ listen: vi.fn(), connect: vi.fn(), send: vi.fn(), disconnect: vi.fn() }));
const engine = vi.hoisted(() => ({ listen: vi.fn(), spawn: vi.fn(), send: vi.fn(), terminate: vi.fn() }));
vi.mock('../usi/csaTransport', () => ({ csaTransport: socket }));
vi.mock('../usi/pairedTransport', () => ({ pairedTransport: engine }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('./EngineOptionsModal', () => ({ EngineOptionsModal: () => null }));
vi.mock('./Board', () => ({ default: () => <p>Read-only network board</p> }));
vi.mock('./CapturedPieces', () => ({ default: () => null }));
function Target() { const location = useLocation(); return <p>Opened network record: {(location.state as { libraryGame: { network: { serverGameId: string } } }).libraryGame.network.serverGameId}</p>; }
function mount() { return render(<MemoryRouter initialEntries={['/network']}><Routes><Route path="/network" element={<CsaNetworkPage />} /><Route path="/game" element={<Target />} /></Routes></MemoryRouter>); }
function line(value: string) { callbacks.socket({ kind: 'line', line: value } satisfies CsaSocketEvent); }
beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); callbacks.socket = () => {}; callbacks.engine = () => {};
  vi.mocked(invoke).mockImplementation(async command => ({ success: true, data: command === 'get_engines' ? [{ id: 'engine', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true }] : { Threads: '4' } }));
  socket.listen.mockImplementation(async (_id, handler) => { callbacks.socket = handler; return () => { callbacks.socket = () => {}; }; });
  socket.connect.mockImplementation(async (_id, request) => { callbacks.socket({ kind: 'connected' }); line(`LOGIN:${request.username} OK`); });
  socket.send.mockResolvedValue(undefined); socket.disconnect.mockResolvedValue(undefined);
  engine.listen.mockImplementation(async (_id, handler) => { callbacks.engine = handler; return () => { callbacks.engine = () => {}; }; });
  engine.spawn.mockResolvedValue(['id name Actual engine']); engine.terminate.mockResolvedValue(undefined);
  engine.send.mockImplementation(async (_id, command) => { if (command.startsWith('go ')) callbacks.engine('bestmove 7g7f'); });
});
afterEach(cleanup);
describe('CSA network workspace', () => {
  it('requires a login and offer decision, clears the password, saves confirmed results and opens an offline record', async () => {
    mount(); expect(socket.connect).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'user' } }); fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'fixture-secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect and log in' })); await screen.findByText(/Connection: waiting/); expect(screen.getByLabelText('Password')).toHaveValue('');
    csaOffer().forEach(line); await screen.findByRole('heading', { name: 'Server game conditions' }); expect(engine.spawn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Initialize engine and agree' })); await waitFor(() => expect(socket.send).toHaveBeenCalledWith(expect.any(String), 'AGREE fixture-game'));
    line('START:fixture-game'); await waitFor(() => expect(socket.send).toHaveBeenCalledWith(expect.any(String), '+7776FU'));
    expect(new CsaGamesStore().getSnapshot().archive.games[0].moves).toEqual([]);
    line('+7776FU,T1'); line('%TORYO,T1'); line('#RESIGN'); line('#WIN');
    await waitFor(() => expect(new CsaGamesStore().getSnapshot().archive.games[0].metadata.result).toBe('1-0'));
    expect(localStorage.getItem(CSA_GAMES_KEY)).not.toContain('fixture-secret');
    fireEvent.click(screen.getByRole('button', { name: 'Copy completed game to library' })); await screen.findByText('CSA game copied to Game Library.');
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' })); await waitFor(() => expect(screen.getByRole('button', { name: 'Open CSA game for analysis' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Open CSA game for analysis' })); expect(screen.getByText('Opened network record: fixture-game')).toBeTruthy();
  });
  it('inspects restored records without reconnecting or launching captured paths', async () => {
    new CsaGamesStore().save(csaFixtureGame()); mount(); await screen.findByRole('option', { name: 'Engine' }); expect(screen.getByText('Read-only network board')).toBeTruthy(); expect(socket.connect).not.toHaveBeenCalled(); expect(engine.spawn).not.toHaveBeenCalled();
  });
  it('keeps damaged storage intact until explicit replacement', async () => {
    localStorage.setItem(CSA_GAMES_KEY, '{damaged'); mount(); expect(screen.getByRole('button', { name: 'Export stored data' })).toBeTruthy(); expect(localStorage.getItem(CSA_GAMES_KEY)).toBe('{damaged');
    fireEvent.click(screen.getByRole('button', { name: 'Replace with empty CSA archive' })); await waitFor(() => expect(new CsaGamesStore().getSnapshot().blocked).toBe(false)); expect(socket.connect).not.toHaveBeenCalled();
  });
});
