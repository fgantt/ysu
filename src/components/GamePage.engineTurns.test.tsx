import { render, waitFor, act, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ShogiControllerProvider } from '../context/ShogiControllerContext';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ShogiController } from '../usi/controller';
import GamePage from './GamePage';
import { invoke } from '@tauri-apps/api/core';
import { InitialPositionSFEN, Record as ShogiRecord, exportKIF } from 'tsshogi';
import { generateGame, parseGame } from '../utils/gameFormats';
import { listen, type EventCallback } from '@tauri-apps/api/event';
import { StrictMode } from 'react';
import type { StudyGameBranch } from '../utils/studyGame';
vi.mock('./CandidateMovesHost', () => ({ CandidateMovesHost: ({ onLoadStudyGame }: { onLoadStudyGame: (value: StudyGameBranch) => void }) => <button onClick={() => onLoadStudyGame({ rootSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'], comments: ['Opening', 'Study note'], finalSfen: '', key: 'test' })}>Request study import</button> }));
vi.mock('../utils/pieceThemes', async importOriginal => ({ ...await importOriginal<typeof import('../utils/pieceThemes')>(), getAvailablePieceThemes: vi.fn().mockResolvedValue([]) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue({ success: true, data: [] }) }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(), emit: vi.fn(), emitTo: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ WebviewWindow: { getByLabel: vi.fn().mockResolvedValue(null) } }));
vi.mock('../utils/audio', () => ({ playPieceMoveSound: vi.fn(), playCheckmateSound: vi.fn(), playDrawSound: vi.fn(), setSoundsEnabled: vi.fn(), setVolume: vi.fn() }));


const rookHandicap = 'lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1';
const engines = [{ id: 'black-config', name: 'Black', path: '/black-engine', enabled: true, is_builtin: true }, { id: 'white-config', name: 'White', path: '/white-engine', enabled: true }];
const handlers = new Map<string, Set<EventCallback<unknown>>>();
const commands = () => vi.mocked(invoke).mock.calls
  .filter(([name]) => name === 'send_usi_command')
  .map(([, args]) => args as { engineId: string; command: string });
const goes = () => commands().filter(call => call.command.startsWith('go '));
function reply(id: string, message: string) {
  act(() => { for (const handler of handlers.get(`usi-message::${id}`) ?? []) handler({ payload: message, id: 1, event: `usi-message::${id}` }); });
}
async function mountGame(sfen: string, player1Type = 'ai', player2Type = 'ai') {
  const controller = new ShogiController();
  await controller.initialize();
  const move = vi.spyOn(controller, 'handleUserMove');
  const view = render(<StrictMode><MemoryRouter initialEntries={[{ pathname: '/game', state: {
    player1Type, player2Type, initialSfen: sfen, player1EngineId: 'black-config', player2EngineId: 'white-config',
  } }]}><ShogiControllerProvider controller={controller}>
    <GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]}
      onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} />
  </ShogiControllerProvider></MemoryRouter></StrictMode>);
  if (player1Type === 'ai' && player2Type === 'ai') fireEvent.click(await screen.findByRole('button', { name: 'Play as is' }));
  return { controller, move, ...view };
}
describe('playing engine turn ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    handlers.clear();
    localStorage.clear();
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.mocked(listen).mockImplementation(async (name, handler) => {
      const listeners = handlers.get(name) ?? new Set();
      listeners.add(handler);
      handlers.set(name, listeners);
      return () => listeners.delete(handler);
    });
    vi.mocked(invoke).mockImplementation(async command => ({ success: true, data: command === 'get_engines' ? engines : command === 'get_engine_options' ? {} : [] }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('loads and re-saves the complete imported tree, metadata, and result', async () => {
    const source = ShogiRecord.newByUSI('position startpos moves 7g7f 3c3d') as ShogiRecord;
    source.goto(1);
    source.append(source.position.createMoveByUSI('8c8d')!);
    source.current.comment = 'Keep this branch';
    const game = parseGame(exportKIF(source), 'kif').data!;
    game.metadata = { ...game.metadata, player1Name: 'Alice', player2Name: 'Bob', result: '1-0' };
    localStorage.setItem('shogi-saved-games', JSON.stringify({ Imported: generateGame(game, 'kif') }));
    const { controller } = await mountGame(InitialPositionSFEN.STANDARD, 'human', 'human');
    fireEvent.click(screen.getByRole('button', { name: /Load Game/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
    await waitFor(() => expect(controller.getSessionSettings().gameOver).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Load Game' })).toBeNull();
    expect(goes()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Save Game/ }));
    fireEvent.change(screen.getByLabelText('Game Name:'), { target: { value: 'Round trip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const restored = parseGame(JSON.parse(localStorage.getItem('shogi-saved-games')!)['Round trip'], 'json');
    expect(restored.success, restored.error).toBe(true);
    expect(restored.data?.moves).toEqual(['7g7f', '3c3d']);
    expect(restored.data?.metadata).toMatchObject({ player1Name: 'Alice', player2Name: 'Bob', result: '1-0' });
    expect(generateGame(restored.data!, 'kif')).toContain('Keep this branch');
  });

  it('switches the live board and both trays into a shared scene without changing the position', async () => {
    const { controller, container } = await mountGame(InitialPositionSFEN.STANDARD, 'human', 'human');
    const before = controller.getPosition().sfen;
    const historyPanel = screen.getByRole('region', { name: 'Move History panel' });
    const clockPanel = screen.getByRole('region', { name: 'Clocks panel' });
    const initialHistory = historyPanel.getAttribute('style');
    const initialClocks = clockPanel.getAttribute('style');
    expect(historyPanel.closest('.movable-game-group')).toBeNull();
    expect(clockPanel.closest('.movable-game-group')).toBeNull();

    expect(screen.getByRole('navigation', { name: 'Game navigation' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Expand navigation' }));
    const toggle = screen.getByRole('switch', { name: /Isometric view/ });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('shogi-isometric-view')).toBe('true');
    expect(container.querySelectorAll('.isometric-table .board')).toHaveLength(1);
    expect(container.querySelectorAll('.isometric-table .captured-pieces')).toHaveLength(2);
    expect(container.querySelectorAll('.solid-koma')).toHaveLength(40);
    expect(historyPanel.getAttribute('style')).toBe(initialHistory);
    expect(clockPanel.getAttribute('style')).toBe(initialClocks);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Resize game group se' }), { key: 'ArrowRight' });
    expect(historyPanel.getAttribute('style')).toBe(initialHistory);
    expect(clockPanel.getAttribute('style')).toBe(initialClocks);
    fireEvent.click(screen.getByRole('button', { name: 'Hide Clocks' }));
    expect(screen.queryByRole('region', { name: 'Clocks panel' })).toBeNull();
    expect(JSON.parse(localStorage.getItem('shogi-workspace-visibility')!).clocks).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }));
    expect(screen.getByRole('region', { name: 'Clocks panel' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Hide Clocks' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset layout' }));
    expect(screen.getByRole('region', { name: 'Clocks panel' })).toBeVisible();
    expect(localStorage.getItem('shogi-game-group-size')).toBe('1');
    await waitFor(() => expect(clockPanel.style.width).toBe('245px'));


    expect(controller.getPosition().sfen).toBe(before);
    fireEvent.click(toggle);
    expect(container.querySelector('.isometric-stage')).toBeNull();
    expect(controller.getPosition().sfen).toBe(before);
  });

  it.each([[InitialPositionSFEN.STANDARD, 'black-config'], [rookHandicap, 'white-config']])(
    'starts only the correct engine for %s', async (sfen, expected) => {
      let release!: () => void;
      const startup = new Promise<void>(resolve => { release = resolve; });
      vi.mocked(invoke).mockImplementation(async (command, args) => {
        if (command === 'spawn_engine' && String((args as { engineId: string }).engineId).startsWith('white-config')) await startup;
        return { success: true, data: command === 'get_engines' ? engines : command === 'get_engine_options' ? {} : [] };
      });
      const { unmount } = await mountGame(sfen);
      await waitFor(() => expect(invoke).toHaveBeenCalledWith('spawn_engine', expect.objectContaining({ engineId: expect.stringContaining('white-config') })), { timeout: 2000 });
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 650)); });
      expect(goes()).toHaveLength(0);
      await act(async () => { release(); });
      await waitFor(() => expect(goes()).toHaveLength(1), { timeout: 2500 });
      expect(goes()[0].engineId).toMatch(new RegExp(`^${expected}-`));
      expect(commands().find(call => call.command.startsWith('position '))?.command).toBe(sfen === InitialPositionSFEN.STANDARD ? 'position startpos' : `position sfen ${sfen}`);
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
      expect(goes()).toHaveLength(1);
      unmount();
    });

  it('ignores unsolicited, duplicate and wrong-side results across handicap turns', async () => {
    const { controller, move } = await mountGame(rookHandicap);
    await waitFor(() => expect(goes()).toHaveLength(1), { timeout: 2500 });
    const white = goes()[0].engineId;
    const black = vi.mocked(invoke).mock.calls.find(([command, args]) => command === 'spawn_engine' && String((args as { engineId: string }).engineId).startsWith('black-config'))![1] as { engineId: string };
    reply(black.engineId, 'bestmove resign');
    expect(controller.getSessionSettings().gameOver).toBe(false);
    expect(move).not.toHaveBeenCalled();
    reply(white, 'bestmove 3c3d');
    expect(move).toHaveBeenCalledTimes(1);
    expect(controller.getPosition().sfen).toContain(' b ');
    reply(white, 'bestmove 7g7f');
    expect(move).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(goes()).toHaveLength(2), { timeout: 2000 });
    expect(goes()[1].engineId).toBe(black.engineId);
    reply(white, 'bestmove 7g7f');
    expect(move).toHaveBeenCalledTimes(1);
    reply(black.engineId, 'bestmove 7g7f');
    expect(move).toHaveBeenCalledTimes(2);
    expect(controller.getPosition().sfen).toContain(' w ');
  });

  it.each([
    [InitialPositionSFEN.STANDARD, 'Sente (Player 1)', 'Gote (Player 2)'],
    [rookHandicap, 'Gote (Player 2)', 'Sente (Player 1)'],
  ])('ends the game when the active engine resigns from %s', async (sfen, loser, winner) => {
    const { controller, move, getByText } = await mountGame(sfen);
    const gameOver = vi.fn();
    controller.on('gameOver', gameOver);
    await waitFor(() => expect(goes()).toHaveLength(1), { timeout: 2500 });
    const engineId = goes()[0].engineId;
    reply(engineId, 'bestmove resign');
    expect(getByText(`${loser} has resigned. ${winner} wins!`)).toBeTruthy();
    expect(controller.getSessionSettings().gameOver).toBe(true);
    expect(move).not.toHaveBeenCalled();
    reply(engineId, 'bestmove resign');
    expect(gameOver).toHaveBeenCalledTimes(1);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
    expect(goes()).toHaveLength(1);
  });

  it('cancels a queued request if the turn changes before its delay expires', async () => {
    const { controller } = await mountGame(rookHandicap);
    await waitFor(() => expect(controller.getPosition().sfen).toBe(rookHandicap), { timeout: 2000 });
    const blackTurn = rookHandicap.replace(' w ', ' b ');
    await act(async () => controller.loadSfen(blackTurn));
    await waitFor(() => expect(goes()).toHaveLength(1), { timeout: 2000 });
    expect(goes()[0].engineId).toMatch(/^black-config-/);
    expect(commands().filter(call => call.command.startsWith('position sfen')).map(call => call.command)).toEqual([`position sfen ${blackTurn}`]);
  });

  it('stops and drains an obsolete search before starting the new turn', async () => {
    const { controller, move } = await mountGame(rookHandicap);
    await waitFor(() => expect(goes()).toHaveLength(1), { timeout: 2500 });
    const white = goes()[0].engineId;
    await act(async () => controller.loadSfen(rookHandicap.replace(' w ', ' b ')));
    await waitFor(() => expect(commands()).toContainEqual({ engineId: white, command: 'stop' }));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
    expect(goes()).toHaveLength(1);
    reply(white, 'bestmove resign');
    expect(controller.getSessionSettings().gameOver).toBe(false);
    expect(move).not.toHaveBeenCalled();
    await waitFor(() => expect(goes()).toHaveLength(2), { timeout: 2000 });
    expect(goes()[1].engineId).toMatch(/^black-config-/);
  });

  it('does not search for a human on the starting side when hints are off', async () => {
    const { unmount } = await mountGame(rookHandicap, 'ai', 'human');
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('spawn_engine', expect.objectContaining({ engineId: expect.stringContaining('black-config') })), { timeout: 2000 });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1500)); });
    expect(goes()).toHaveLength(0);
    unmount();
  });
});
