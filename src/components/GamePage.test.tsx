import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ShogiControllerProvider } from '../context/ShogiControllerContext';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ShogiController } from '../usi/controller';
import GamePage from './GamePage';
import { invoke } from '@tauri-apps/api/core';
import { InitialPositionSFEN } from 'tsshogi';
import type { StudyGameBranch } from '../utils/studyGame';
import { csaFixtureGame } from '../test/csaFixtures';
vi.mock('./CandidateMovesHost', () => ({ CandidateMovesHost: ({ onLoadStudyGame }: { onLoadStudyGame: (value: StudyGameBranch) => void }) => <button onClick={() => onLoadStudyGame({ rootSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'], comments: ['Opening', 'Study note'], finalSfen: '', key: 'test' })}>Request study import</button> }));
vi.mock('../utils/pieceThemes', async importOriginal => ({ ...await importOriginal<typeof import('../utils/pieceThemes')>(), getAvailablePieceThemes: vi.fn().mockResolvedValue([]) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue({ success: true, data: [] }) }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn().mockResolvedValue(() => {}), emit: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ WebviewWindow: { getByLabel: vi.fn().mockResolvedValue(null) } }));
vi.mock('../utils/audio', () => ({ playPieceMoveSound: vi.fn(), playCheckmateSound: vi.fn(), playDrawSound: vi.fn(), setSoundsEnabled: vi.fn(), setVolume: vi.fn() }));

describe('GamePage', () => {
  beforeEach(() => vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }));
  afterEach(() => vi.unstubAllGlobals());
  it('loads a library record through the real game loader without starting a playing engine', async () => {
    vi.mocked(invoke).mockResolvedValue({ success: true, data: [] });
    const controller = new ShogiController(); await controller.initialize();
    const load = vi.spyOn(controller, 'loadGame');
    render(<MemoryRouter initialEntries={[{ pathname: '/game', state: { libraryGame: { position: InitialPositionSFEN.STANDARD, moves: ['7g7f'], metadata: { gameId: 'library-game', name: 'Library final', result: '1-0' } } } }]}>
      <ShogiControllerProvider controller={controller}><GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]} onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} /></ShogiControllerProvider>
    </MemoryRouter>);
    await waitFor(() => expect(load).toHaveBeenCalledWith(expect.objectContaining({ moves: ['7g7f'], metadata: expect.objectContaining({ gameId: 'library-game', result: '1-0' }) })));
    expect(controller.getPosition().sfen).toContain(' w ');
    expect(controller.getSessionSettings()).toMatchObject({ player1Type: 'human', player2Type: 'human' });
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'spawn_engine')).toBe(false);
  });
  it('plays a legal move through the real controller and board', async () => {
    const controller = new ShogiController();
    await controller.initialize();
    const move = vi.spyOn(controller, 'handleUserMove');
    render(<MemoryRouter initialEntries={[{ pathname: '/game', state: { player1Type: 'human', player2Type: 'human' } }]}>
      <ShogiControllerProvider controller={controller}>
        <GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand=""
          communicationHistory={[]} sessions={[]} onToggleUsiMonitor={vi.fn()}
          onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} />
      </ShogiControllerProvider>
    </MemoryRouter>);
    fireEvent.click(await screen.findByTestId('square-6-8'));
    fireEvent.click(screen.getByTestId('square-5-8'));
    expect(move).toHaveBeenCalledWith('1g1f');
    expect(controller.getPosition().sfen).toContain(' w ');
  });
  it('preserves a CSA capture in exported JSON and named non-JSON saves without reconnecting', async () => {
    localStorage.clear(); vi.mocked(invoke).mockResolvedValue({ success: true, data: [] });
    const controller = new ShogiController(); await controller.initialize();
    const game = csaFixtureGame();
    render(<MemoryRouter initialEntries={[{ pathname: '/game', state: { libraryGame: game } }]}>
      <ShogiControllerProvider controller={controller}><GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]} onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} /></ShogiControllerProvider>
    </MemoryRouter>);
    await screen.findByText('CSA network game settings');
    fireEvent.keyDown(window, { code: 'KeyS', ctrlKey: !/Mac|iPhone|iPad/.test(navigator.platform), metaKey: /Mac|iPhone|iPad/.test(navigator.platform) });
    await screen.findByRole('dialog', { name: 'Save Game' }); fireEvent.click(screen.getByRole('button', { name: 'Export/Copy' }));
    expect(JSON.parse((screen.getByLabelText('Export Text:') as HTMLTextAreaElement).value).network).toEqual(game.network);
    fireEvent.click(screen.getByRole('button', { name: 'Save to Storage' })); fireEvent.change(screen.getByLabelText('Game Name:'), { target: { value: 'Network capture' } });
    fireEvent.change(screen.getByLabelText('Save Format:'), { target: { value: 'kif' } }); fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(JSON.parse(localStorage.getItem('shogi-saved-game-replay-metadata')!)['Network capture'].network).toEqual(game.network);
    expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'spawn_engine' || command === 'csa_connect')).toBe(false);
  });
  it('reviews a branch before replacement, cancels safely, then loads and continues playing', async () => {
    let releaseStartup!: () => void;
    const startup = new Promise<void>(resolve => { releaseStartup = resolve; });
    vi.mocked(invoke).mockImplementation(async command => {
      if (command === 'spawn_engine') await startup;
      if (command === 'get_engine_options') return { success: true, data: {} };
      return { success: true, data: [{ id: 'analysis', name: 'Analysis', display_name: 'Analysis', enabled: true }] };
    });
    const controller = new ShogiController();
    await controller.initialize();
    const load = vi.spyOn(controller, 'loadStudyBranch');
    render(<MemoryRouter initialEntries={[{ pathname: '/game', state: { player1Type: 'human', player2Type: 'human' } }]}>
      <ShogiControllerProvider controller={controller}>
        <GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]} onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} />
      </ShogiControllerProvider>
    </MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Request study import' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Request study import' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace game with this branch' }));
    await waitFor(() => expect(load).toHaveBeenCalledWith(InitialPositionSFEN.STANDARD, ['7g7f'], ['Opening', 'Study note']));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(controller.getSessionSettings()).toMatchObject({ player1Type: 'human', player2Type: 'human', btime: 1800000, wtime: 1800000 });
    await act(async () => { releaseStartup(); await startup; });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('stop_engine', expect.any(Object)));
    expect(controller.getRecord().current.comment).toBe('Study note');
    fireEvent.click(screen.getByTestId('square-2-6'));
    fireEvent.click(screen.getByTestId('square-3-6'));
    expect(controller.getPosition().sfen).toContain(' b ');
  });

});
