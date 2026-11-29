import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { invoke } from '@tauri-apps/api/core';
import { listen, type EventCallback } from '@tauri-apps/api/event';
import { ShogiControllerProvider } from '../context/ShogiControllerContext';
import { ShogiController } from '../usi/controller';
import { emptyReview, recordKey, reviewPositions, reviewSnapshotKey, type ReviewState } from '../usi/gameReview';
import GamePage from './GamePage';

const analysis = vi.hoisted(() => ({ state: { status: 'idle' }, onAction: vi.fn() }));
vi.mock('../hooks/useAnalysisSession', async importOriginal => ({ ...await importOriginal<typeof import('../hooks/useAnalysisSession')>(), useAnalysisSession: () => analysis }));
vi.mock('../utils/pieceThemes', async importOriginal => ({ ...await importOriginal<typeof import('../utils/pieceThemes')>(), getAvailablePieceThemes: vi.fn().mockResolvedValue([]) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(), emit: vi.fn(), emitTo: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ label: 'main' }) }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ WebviewWindow: { getByLabel: vi.fn().mockResolvedValue(null) } }));
vi.mock('../utils/audio', () => ({ playPieceMoveSound: vi.fn(), playCheckmateSound: vi.fn(), playDrawSound: vi.fn(), setSoundsEnabled: vi.fn(), setVolume: vi.fn() }));

const record = { initialSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f', '3c3d', '2g2f'] };
const positions = reviewPositions(record);
const review: ReviewState = { ...emptyReview, status: 'complete', method: 'forced', record,
  engineId: 'analysis', engineName: 'Analysis', seconds: 1, completed: 6, total: 6,
  rows: record.moves.map((move, index) => ({ ply: index + 1, move, side: index % 2 ? 'Gote' : 'Sente',
    rootSfen: positions[index], afterSfen: positions[index + 1], before: (index + 1) * 100, after: 20,
    bestLine: [move], playedLine: [move] })) };
const handlers = new Map<string, Set<EventCallback<unknown>>>();
beforeEach(() => {
  vi.clearAllMocks(); handlers.clear(); localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.mocked(listen).mockImplementation(async (name, handler) => {
    const callbacks = handlers.get(name) ?? new Set(); callbacks.add(handler); handlers.set(name, callbacks);
    return () => callbacks.delete(handler);
  });
  vi.mocked(invoke).mockImplementation(async name => ({ success: true, data: name === 'get_engines' ? [{ id: 'analysis', name: 'Analysis', enabled: true, path: '/engine', is_builtin: true }] : [] }));
  localStorage.setItem('shogi-last-game-review', JSON.stringify(review));
  localStorage.setItem('shogi-saved-games', JSON.stringify({ Navigation: JSON.stringify({ position: record.initialSfen, moves: record.moves, metadata: {} }) }));
});
afterEach(() => vi.unstubAllGlobals());

async function mountGame() {
  const controller = new ShogiController(); await controller.initialize();
  render(<MemoryRouter initialEntries={[{ pathname: '/game', state: { player1Type: 'human', player2Type: 'human' } }]}><ShogiControllerProvider controller={controller}>
    <GamePage isUsiMonitorVisible={false} lastSentCommand="" lastReceivedCommand="" communicationHistory={[]} sessions={[]}
      onToggleUsiMonitor={vi.fn()} onDismissUsiMonitor={vi.fn()} clearUsiHistory={vi.fn()} />
  </ShogiControllerProvider></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /Load Game/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Load' }));
  await screen.findByRole('button', { name: /Inspect position 1: 200 cp/ });
  return controller;
}

describe('Connected analysis navigation', () => {
  it('shares history, graph, review, and analysis selection while play stays on the live board', async () => {
    const controller = await mountGame();
    const liveRecord = controller.getRecord();
    const liveSfen = controller.getPosition().sfen;
    fireEvent.click(screen.getByRole('button', { name: /Inspect game position after move 1:/ }));
    expect(screen.getByText('Move 1 / 3')).toBeTruthy();
    fireEvent.keyDown(window, { code: 'Digit6', ctrlKey: true, altKey: true });
    expect(screen.getByLabelText('Reviewed move')).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Analyze position' }));
    expect(analysis.onAction).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'start', rootSfen: positions[1] }));
    fireEvent.click(screen.getByRole('button', { name: /Inspect position 2: 300 cp/ }));
    expect(screen.getByLabelText('Reviewed move')).toHaveValue('3');
    expect(screen.getByRole('button', { name: /Inspect game position after move 2:/ })).toHaveAttribute('aria-current', 'step');
    fireEvent.click(screen.getByRole('button', { name: 'Show best continuation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: /Inspect game position after move 3:/ })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('Selected position has no score')).toBeTruthy();
    expect(controller.getRecord()).toBe(liveRecord);
    expect(controller.getPosition().sfen).toBe(liveSfen);
    expect(controller.getRecord().current.ply).toBe(3);
    expect(vi.mocked(invoke).mock.calls.some(([name, args]) => name === 'send_usi_command' && String((args as { command?: string }).command).startsWith('go '))).toBe(false);
  });

  it('routes native graph clicks to captured positions and ignores stale graph snapshots', async () => {
    const controller = await mountGame();
    const snapshot = JSON.stringify(['review', recordKey(record), reviewSnapshotKey(review)]);
    const emit = (key: string, ply: number) => act(() => {
      for (const handler of handlers.get('evaluation-monitor:action') ?? []) handler({ payload: { type: 'select', ply, snapshot: key }, event: '', id: 0 });
    });
    emit('earlier graph', 0);
    expect(screen.queryByText('Move 0 / 3')).toBeNull();
    emit(snapshot, 0);
    await waitFor(() => expect(screen.getByText('Move 0 / 3')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Analyze position' }));
    expect(analysis.onAction).toHaveBeenLastCalledWith(expect.objectContaining({ rootSfen: positions[0] }));
    expect(controller.getPosition().sfen).toBe(positions[3]);
  });
});
