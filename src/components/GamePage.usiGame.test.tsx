import { render, waitFor, act, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ShogiControllerProvider } from '../context/ShogiControllerContext';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ShogiController } from '../usi/controller';
import GamePage from './GamePage';
import { invoke } from '@tauri-apps/api/core';
import { InitialPositionSFEN } from 'tsshogi';
import { listen, type EventCallback } from '@tauri-apps/api/event';
import { StrictMode } from 'react';
import { generateCSA, generateKIF, type GameData } from '../utils/gameFormats';

vi.mock('./CandidateMovesHost', () => ({ CandidateMovesHost: () => null }));
vi.mock('../utils/pieceThemes', async importOriginal => ({ ...await importOriginal<typeof import('../utils/pieceThemes')>(), getAvailablePieceThemes: vi.fn().mockResolvedValue([]) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue({ success: true, data: [] }) }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(), emit: vi.fn(), emitTo: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ WebviewWindow: { getByLabel: vi.fn().mockResolvedValue(null) } }));
const saved = vi.hoisted(() => ({ game: null as GameData | null }));
vi.mock('./SaveGameModal', () => ({ default: (props: { gameData: typeof saved.game }) => { saved.game = props.gameData; return null; } }));
vi.mock('../utils/audio', () => ({ playPieceMoveSound: vi.fn(), playCheckmateSound: vi.fn(), playDrawSound: vi.fn(), setSoundsEnabled: vi.fn(), setVolume: vi.fn() }));

const handicap = 'lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1';
const engines = [{ id: 'black-config', name: 'Black', path: '/black-engine', enabled: true, is_builtin: true }, { id: 'white-config', name: 'White', path: '/white-engine', enabled: true }];
const handlers = new Map<string, Set<EventCallback<unknown>>>();
const commands = () => vi.mocked(invoke).mock.calls
  .filter(([name]) => name === 'send_usi_command')
  .map(([, args]) => args as { engineId: string; command: string });
const goes = () => commands().filter(call => call.command.startsWith('go '));
const positions = () => commands().filter(call => call.command.startsWith('position ')).map(call => call.command);

/** Moves the monotonic clock forward without waiting, as a stalled webview would see it. */
let skew = 0;
let restoreClock = () => {};

function emit(name: string, payload: unknown) {
  act(() => { for (const handler of handlers.get(name) ?? []) handler({ payload, id: 1, event: name }); });
}

async function mountGame(state: Record<string, unknown> = {}) {
  const controller = new ShogiController();
  await controller.initialize();
  const view = render(<StrictMode><MemoryRouter initialEntries={[{ pathname: '/game', state: {
    player1Type: 'ai', player2Type: 'ai', initialSfen: InitialPositionSFEN.STANDARD,
    player1EngineId: 'black-config', player2EngineId: 'white-config', ...state,
  } }]}><ShogiControllerProvider controller={controller}>
    <GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]}
      onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} />
  </ShogiControllerProvider></MemoryRouter></StrictMode>);
  if ((state.player1Type ?? 'ai') === 'ai' && (state.player2Type ?? 'ai') === 'ai') fireEvent.click(await screen.findByRole('button', { name: 'Play as is' }));
  return { controller, ...view };
}

const waitForGo = (count: number) => waitFor(() => expect(goes()).toHaveLength(count), { timeout: 3000 });

/** The engine asked by the latest `go` answers after `ms`, as measured by the backend. */
function answer(move: string, ms?: number) {
  const id = goes()[goes().length - 1].engineId;
  if (ms !== undefined) emit(`usi-search-time::${id}`, ms);
  emit(`usi-message::${id}`, `bestmove ${move}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  handlers.clear();
  localStorage.clear();
  skew = 0;
  const now = performance.now.bind(performance);
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => now() + skew);
  restoreClock = () => spy.mockRestore();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.mocked(listen).mockImplementation(async (name, handler) => {
    const listeners = handlers.get(name) ?? new Set();
    listeners.add(handler);
    handlers.set(name, listeners);
    return () => listeners.delete(handler);
  });
  vi.mocked(invoke).mockImplementation(async command => ({ success: true, data: command === 'get_engines' ? engines : command === 'get_engine_options' ? {} : [] }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  restoreClock();
});

describe('game history sent to engines', () => {
  it('sends every move played since the start of the game', async () => {
    await mountGame();
    await waitForGo(1);
    const cycle = ['5i5h', '5a5b', '5h5i', '5b5a'];
    for (const [index, move] of cycle.entries()) {
      answer(move, 1000);
      await waitForGo(index + 2);
    }
    expect(positions()).toEqual([
      'position startpos',
      'position startpos moves 5i5h',
      'position startpos moves 5i5h 5a5b',
      'position startpos moves 5i5h 5a5b 5h5i',
      'position startpos moves 5i5h 5a5b 5h5i 5b5a',
    ]);
  }, 15000);

  it('keeps the starting position of a handicap game', async () => {
    await mountGame({ initialSfen: handicap });
    await waitForGo(1);
    answer('3c3d', 1000);
    await waitForGo(2);
    expect(positions()[1]).toBe(`position sfen ${handicap} moves 3c3d`);
  });
});

describe('game clock', () => {
  it('charges each engine its thinking time, from the first move on', async () => {
    await mountGame();
    await waitForGo(1);
    expect(goes()[0].command).toBe('go btime 1800000 wtime 1800000 byoyomi 10000');
    answer('7g7f', 7000);
    await waitForGo(2);
    expect(goes()[1].command).toBe('go btime 1793000 wtime 1800000 byoyomi 10000');
    answer('3c3d', 3000);
    await waitForGo(3);
    expect(goes()[2].command).toBe('go btime 1793000 wtime 1797000 byoyomi 10000');
    const exported = generateKIF(saved.game!);
    expect(exported).toContain('( 0:07/');
    expect(exported).toContain('( 0:03/');
  }, 10000);

  it('does not charge an engine for a slow interface', async () => {
    await mountGame();
    await waitForGo(1);
    skew += 60000;
    answer('7g7f', 7000);
    await waitForGo(2);
    expect(goes()[1].command).toBe('go btime 1793000 wtime 1800000 byoyomi 10000');
  });

  it('measures elapsed time when the backend gives none', async () => {
    await mountGame();
    await waitForGo(1);
    skew += 20000;
    answer('7g7f');
    await waitForGo(2);
    const btime = Number(goes()[1].command.split(' ')[2]);
    expect(btime).toBeLessThanOrEqual(1780000);
    expect(btime).toBeGreaterThan(1777000);
  });

  it('shows real elapsed time when timer ticks fall behind', async () => {
    await mountGame();
    await waitForGo(1);
    skew += 120000;
    await waitFor(() => expect([...document.querySelectorAll('.clock-time')].map(node => node.textContent)).toContain('00:28:00'), { timeout: 2000 });
  });

  it('reports no main time during byoyomi and renews byoyomi for each move', async () => {
    await mountGame({ minutesPerSide: 1 });
    await waitForGo(1);
    answer('7g7f', 65000);
    await waitForGo(2);
    expect(goes()[1].command).toBe('go btime 0 wtime 60000 byoyomi 10000');
    answer('3c3d', 2000);
    await waitForGo(3);
    answer('2g2f', 9900);
    await waitForGo(4);
    expect(goes()[3].command).toBe('go btime 0 wtime 58000 byoyomi 10000');
  }, 12000);

  it('forfeits a move that used more than the main time and byoyomi', async () => {
    const { controller, findByText } = await mountGame({ minutesPerSide: 1 });
    await waitForGo(1);
    answer('7g7f', 72000);
    expect(await findByText('Gote (Player 2) wins on time.')).toBeTruthy();
    expect(controller.getRecord().current.ply).toBe(0);
  });

  it('records the result in the saved game', async () => {
    const { findByText } = await mountGame({ minutesPerSide: 1 });
    await waitForGo(1);
    expect(saved.game?.metadata.result).toBe('ongoing');
    answer('7g7f', 72000);
    await findByText('Gote (Player 2) wins on time.');
    expect(saved.game?.metadata.result).toBe('0-1');
    expect(generateCSA(saved.game!)).toContain('%TIME_UP');
  });

  it('forfeits an engine that never answers', async () => {
    const { findByText } = await mountGame({ minutesPerSide: 1 });
    await waitForGo(1);
    skew += 60000 + 10000 + 20000;
    expect(await findByText('Gote (Player 2) wins on time.', {}, { timeout: 2000 })).toBeTruthy();
  });

  it('keeps the clock running when the engine answers without a playable move', async () => {
    const { findByText } = await mountGame({ minutesPerSide: 1 });
    await waitForGo(1);
    answer('0000', 1000);
    skew += 60000 + 10000 + 20000;
    expect(await findByText('Gote (Player 2) wins on time.', {}, { timeout: 2000 })).toBeTruthy();
  });

  it('charges a human for real elapsed time', async () => {
    const { controller } = await mountGame({ player1Type: 'human', initialSfen: handicap });
    await waitForGo(1);
    answer('3c3d', 1000);
    await waitFor(() => expect(controller.getPosition().sfen).toContain(' b '));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)); });
    skew += 30000;
    await act(async () => { controller.handleUserMove('7g7f'); });
    await waitForGo(2);
    const btime = Number(goes()[1].command.split(' ')[2]);
    expect(btime).toBeLessThanOrEqual(1770000);
    expect(btime).toBeGreaterThan(1767000);
  });
});

describe('per-game engine options', () => {
  it('reach engines started from the home screen', async () => {
    await mountGame({ player1TempOptions: { USI_Threads: '8' }, player2TempOptions: { Threads: '8', FV_SCALE: '24' } });
    await waitForGo(1);
    const spawns = vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine').map(([, args]) => args as { engineId: string; tempOptions: unknown });
    expect(spawns.find(call => call.engineId.startsWith('black-config'))?.tempOptions).toEqual({ USI_Threads: '8' });
    expect(spawns.find(call => call.engineId.startsWith('white-config'))?.tempOptions).toEqual({ Threads: '8', FV_SCALE: '24' });
  });

  it('do not reach the hint engine of a human player', async () => {
    await mountGame({ player1Type: 'human', initialSfen: handicap, player1TempOptions: { USI_Threads: '8' } });
    await waitForGo(1);
    const spawns = vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine').map(([, args]) => args as { tempOptions: unknown });
    expect(spawns.map(call => call.tempOptions)).toEqual([{}, {}]);
  });
});
