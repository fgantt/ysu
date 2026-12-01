import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { invoke } from '@tauri-apps/api/core';
import { ShogiControllerProvider } from '../context/ShogiControllerContext';
import { ShogiController } from '../usi/controller';
import type { EngineConfig } from '../types/engine';
import type { GameData } from '../utils/gameFormats';
import { parseJSON } from '../utils/gameFormats';
import { MATCHUP_PREFERENCES_KEY } from '../utils/engineMatchup';
import { saveNewGameSettings } from '../utils/persistence';
import GamePage from './GamePage';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}), emit: vi.fn(), emitTo: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ WebviewWindow: { getByLabel: vi.fn().mockResolvedValue(null) } }));
vi.mock('../utils/audio', () => ({ playPieceMoveSound: vi.fn(), playCheckmateSound: vi.fn(), playDrawSound: vi.fn(), setSoundsEnabled: vi.fn(), setVolume: vi.fn() }));
vi.mock('../utils/pieceThemes', async importOriginal => ({ ...await importOriginal<typeof import('../utils/pieceThemes')>(), getAvailablePieceThemes: vi.fn().mockResolvedValue([]) }));
vi.mock('./CandidateMovesHost', () => ({ CandidateMovesHost: () => null }));
const saved = vi.hoisted(() => ({ game: null as GameData | null }));
vi.mock('./SaveGameModal', () => ({ default: (props: { gameData: GameData }) => { saved.game = props.gameData; return null; } }));
const engine = (id: string, threadsName: string, threads: string): EngineConfig => ({ id, name: id, display_name: id, path: `/${id}/engine`, enabled: true, is_builtin: true, is_favorite: false, created_at: '', metadata: { name: `${id} version 1`, options: [{ name: threadsName, option_type: 'spin', default: threads, min: '1', max: '64', var: [] }, { name: 'Hash', option_type: 'spin', default: '16', min: '1', max: '1024', var: [] }] } });
const engines = [engine('first', 'Threads', '16'), engine('second', 'USI_Threads', '1')];
let failSecond = false;
const spawns = () => vi.mocked(invoke).mock.calls.filter(([command]) => command === 'spawn_engine');
async function mount(state: Record<string, unknown> = { player1Type: 'ai', player2Type: 'ai', player1EngineId: 'first', player2EngineId: 'second' }) {
  const controller = new ShogiController(); await controller.initialize();
  const view = render(<MemoryRouter initialEntries={[{ pathname: '/game', state }]}><ShogiControllerProvider controller={controller}><GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]} onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} /></ShogiControllerProvider></MemoryRouter>);
  return { controller, ...view };
}
beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); failSecond = false; saved.game = null;
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    if (command === 'get_engines') return { success: true, data: engines };
    if (command === 'get_engine_options') return { success: true, data: (args as { engineId: string }).engineId === 'first' ? { Threads: '8', Hash: '256', EvalFile: 'saved.nnue' } : { USI_Threads: '1', Hash: '16' } };
    if (command === 'inspect_engine_matchup') return { success: true, data: { cpuCount: 16, memoryMiB: 8192, cpuSource: 'test CPUs', memorySource: 'test memory', engines: [{ id: 'first', side: 0, executableStamp: 'original', files: [] }, { id: 'second', side: 1, executableStamp: 'original', files: [] }] } };
    if (command === 'spawn_engine') return failSecond && (args as { name: string }).name === 'second' ? { success: false, message: 'Network load failed', data: { startupMessages: ['stderr: unable to load NNUE file'] } } : { success: true, data: { startupMessages: ['id name Actual startup identity', 'info string ready'] } };
    return { success: true, data: [] };
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('real playing-engine matchup path', () => {
  it('gates both launches, submits merged saved and per-game settings, and saves inspectable provenance', async () => {
    await mount({ player1Type: 'ai', player2Type: 'ai', player1EngineId: 'first', player2EngineId: 'second', player1TempOptions: { Threads: '4' } });
    await screen.findByRole('heading', { name: 'Check engine matchup settings' }); expect(spawns()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Play as is' }));
    await waitFor(() => expect(saved.game?.matchup?.launches).toHaveLength(2), { timeout: 2500 });
    expect(spawns().map(([, args]) => (args as { tempOptions: unknown }).tempOptions)).toEqual([{ Threads: '4', Hash: '256', EvalFile: 'saved.nnue' }, { USI_Threads: '1', Hash: '16' }]);
    expect(saved.game?.matchup?.sides[0].engine.id).toBe('first'); expect(saved.game?.matchup?.decision).toBe('as-is');
    expect(parseJSON(JSON.stringify(saved.game)).data?.matchup?.launches?.[0].messages).toContain('id name Actual startup identity');
    expect(vi.mocked(invoke).mock.calls.some(([name]) => name === 'save_engine_options')).toBe(false);
  });
  it('applies reviewed resource matching to separate runtime instances of the same configuration', async () => {
    await mount({ player1Type: 'ai', player2Type: 'ai', player1EngineId: 'first', player2EngineId: 'first', player1TempOptions: { Threads: '16' }, player2TempOptions: { Threads: '2' }, byoyomiInSeconds: 0 });
    fireEvent.click(await screen.findByRole('button', { name: 'Match settings' })); expect(spawns()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Play with matched settings' }));
    await waitFor(() => expect(spawns()).toHaveLength(2), { timeout: 2500 });
    const args = spawns().map(([, args]) => args as { engineId: string; tempOptions: { Threads: string; Hash: string } });
    expect(args[0].engineId).not.toBe(args[1].engineId); expect(args.map(value => value.tempOptions.Threads)).toEqual(['2', '2']); expect(args[0].tempOptions.Hash).toBe('256');
    expect(saved.game?.matchup?.decision).toBe('matched'); expect(saved.game?.matchup?.byoyomiInSeconds).toBe(0);
  });
  it('settles a pending comparison on unmount without launching captured engines', async () => {
    const view = await mount(); await screen.findByRole('heading', { name: 'Check engine matchup settings' });
    view.unmount(); await act(async () => { await Promise.resolve(); }); expect(spawns()).toHaveLength(0);
  });
  it('cancels without launching either engine', async () => {
    await mount(); fireEvent.click(await screen.findByRole('button', { name: 'Cancel matchup' }));
    await act(async () => { await Promise.resolve(); }); expect(spawns()).toHaveLength(0); expect(saved.game?.matchup).toBeUndefined();
  });
  it('does not hide startup failures for a remembered comparison and retires the engine already started', async () => {
    const first = await mount(); fireEvent.click(await screen.findByRole('button', { name: 'Don’t ask again for this pair' }));
    await waitFor(() => expect(saved.game?.matchup?.launches).toHaveLength(2), { timeout: 2500 });
    const preference = localStorage.getItem(MATCHUP_PREFERENCES_KEY)!; first.unmount();
    vi.mocked(invoke).mockClear(); localStorage.setItem(MATCHUP_PREFERENCES_KEY, preference); failSecond = true;
    await mount(); await screen.findByText(/Engine startup failed: Error: Network load failed/, {}, { timeout: 2500 });
    expect(screen.queryByRole('heading', { name: 'Check engine matchup settings' })).toBeNull(); expect(saved.game?.matchup?.decision).toBe('dismissed');
    expect(saved.game?.matchup?.launches?.find(launch => launch.side === 1)?.status).toBe('failed');
    expect(vi.mocked(invoke).mock.calls.some(([name, args]) => name === 'stop_engine' && String((args as { engineId: string }).engineId).startsWith('first-'))).toBe(true);
    expect(vi.mocked(invoke).mock.calls.some(([name, args]) => name === 'send_usi_command' && (args as { command: string }).command.startsWith('go '))).toBe(false);
  });
  it('loads captured matchup data for inspection without launching engines or applying its options', async () => {
    const view = await mount(); fireEvent.click(await screen.findByRole('button', { name: 'Play as is' }));
    await waitFor(() => expect(saved.game?.matchup?.launches).toHaveLength(2), { timeout: 2500 }); const game = structuredClone(saved.game!); view.unmount();
    vi.mocked(invoke).mockClear(); await mount({ libraryGame: { ...game, position: InitialPositionSFEN.STANDARD, moves: [] } });
    await screen.findByText('Engine matchup settings'); expect(spawns()).toHaveLength(0); expect(saved.game?.matchup).toEqual(game.matchup);
  });
  it('checks New Game before altering the existing record or stopping its engines', async () => {
    saveNewGameSettings({ player1Type: 'ai', player2Type: 'ai', player1EngineId: 'first', player2EngineId: 'second', minutesPerSide: 10, byoyomiInSeconds: 5, initialSfen: '', selectedCannedPosition: 'Standard', isInitialPositionCollapsed: true });
    const { controller } = await mount({ libraryGame: { position: InitialPositionSFEN.STANDARD, moves: ['7g7f'], metadata: { gameId: 'existing' } } });
    await waitFor(() => expect(controller.getPosition().sfen).toContain(' w ')); const original = controller.getPosition().sfen;
    fireEvent.click(screen.getByRole('button', { name: 'Expand navigation' })); fireEvent.click(screen.getByRole('button', { name: 'New Game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Game' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel matchup' }));
    expect(controller.getPosition().sfen).toBe(original); expect(spawns()).toHaveLength(0);
  });
});
