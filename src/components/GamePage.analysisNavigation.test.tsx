import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  vi.mocked(invoke).mockImplementation(async name => ({ success: true, data: name === 'get_engines' ? [{ id: 'analysis', name: 'Analysis', enabled: true, path: '/engine', is_builtin: true }] : name === 'get_engine_options' ? {} : [] }));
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
  it('requests a depth-limited selected move at a history position while leaving play unchanged', async () => {
    const controller = await mountGame(); const liveSfen = controller.getPosition().sfen;
    fireEvent.click(screen.getByRole('button', { name: /Inspect game position after move 1:/ }));
    const panel = within(screen.getByRole('region', { name: 'Candidate Moves panel' }));
    fireEvent.change(panel.getByLabelText('Analysis search limit'), { target: { value: 'depth' } });
    fireEvent.change(panel.getByLabelText('Analysis depth'), { target: { value: '18' } });
    fireEvent.click(panel.getByLabelText('Restrict analysis to selected moves'));
    fireEvent.click(panel.getByLabelText('Analyze root move 3c3d'));
    fireEvent.click(panel.getByRole('button', { name: 'Analyze position' }));
    expect(analysis.onAction).toHaveBeenLastCalledWith(expect.objectContaining({ rootSfen: positions[1], candidates: 1, budget: { kind: 'depth', value: 18 }, searchMoves: ['3c3d'] }));
    expect(controller.getPosition().sfen).toBe(liveSfen);
  });
  it('explores a repertoire continuation and persists its role without navigating the live game', async () => {
    const { newStudyLibrary, editStudyLibrary, STUDY_LIBRARY_KEY } = await import('../utils/studyLibrary');
    const { emptyStudy, saveVariation } = await import('../utils/variationTree');
    let library = newStudyLibrary(saveVariation(emptyStudy(), record.initialSfen, ['2g2f', '8c8d'], 'Opening line'));
    library = editStudyLibrary(library, { type: 'chapter-repertoire', side: 'sente' });
    localStorage.setItem(STUDY_LIBRARY_KEY, JSON.stringify(library));
    const controller = await mountGame(); const liveSfen = controller.getPosition().sfen;
    const spawns = vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine').length;
    act(() => window.dispatchEvent(new CustomEvent('secondary-view:open', { detail: 'continuation' })));
    const panel = within(screen.getByRole('region', { name: 'Continuation Board panel' }));
    fireEvent.click(panel.getByText('Opening and position explorer', { selector: 'summary' }));
    fireEvent.click(panel.getByLabelText('Follow analysis target'));
    fireEvent.change(panel.getByLabelText('Explorer SFEN'), { target: { value: record.initialSfen } });
    fireEvent.click(panel.getByRole('button', { name: 'Explore 2g2f' }));
    fireEvent.change(panel.getByLabelText('Repertoire move role'), { target: { value: 'preferred' } });
    fireEvent.click(panel.getByRole('button', { name: 'Save position annotations' }));
    fireEvent.click(screen.getByRole('button', { name: 'Analyze position' }));
    const root = reviewPositions({ initialSfen: record.initialSfen, moves: ['2g2f'] })[1];
    expect(analysis.onAction).toHaveBeenLastCalledWith(expect.objectContaining({ rootSfen: root }));
    const saved = JSON.parse(localStorage.getItem(STUDY_LIBRARY_KEY)!);
    expect(saved.studies[0].chapters[0]).toMatchObject({ repertoireFor: 'sente', tree: { roots: [{ children: [{ repertoireRole: 'preferred' }] }] } });
    expect(controller.getPosition().sfen).toBe(liveSfen);
    expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine')).toHaveLength(spawns);
  });
  it('retries and saves a reviewed move with solutions hidden while the live game stays unchanged', async () => {
    const controller = await mountGame();
    const liveSfen = controller.getPosition().sfen;
    const spawns = vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine').length;
    act(() => window.dispatchEvent(new CustomEvent('secondary-view:open', { detail: 'review' })));
    const panel = within(screen.getByRole('region', { name: 'Game Review panel' }));
    fireEvent.click(panel.getByRole('button', { name: 'Retry move 1 as exercise' }));
    expect(panel.queryByRole('button', { name: 'Preview best line 1' })).toBeNull();
    expect(panel.queryByLabelText('Continuation moves')).toBeNull();
    fireEvent.change(panel.getByLabelText('Your move (USI)'), { target: { value: '7g7f' } });
    fireEvent.click(panel.getByRole('button', { name: 'Check my move' }));
    expect(panel.getByText('Good move')).toBeTruthy();
    fireEvent.click(panel.getByRole('button', { name: 'Save training position' }));
    const saved = JSON.parse(localStorage.getItem('shogi-mistake-exercises')!);
    expect(saved.exercises[0]).toMatchObject({ rootSfen: positions[0], bestLine: ['7g7f'], attempts: 1, solved: 1 });
    expect(controller.getPosition().sfen).toBe(liveSfen);
    expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine')).toHaveLength(spawns);
    fireEvent.click(panel.getByRole('button', { name: 'Back to review' }));
    expect(panel.getByRole('button', { name: 'Preview best line 1' })).toBeTruthy();
  });
  it('sends a composed tsume directly to analysis and study while keeping the running game unchanged', async () => {
    const controller = await mountGame();
    const liveSfen = controller.getPosition().sfen;
    const liveMoves = controller.getRecord().moves.map(node => node.move);
    const spawnedBeforeEditing = vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine').length;
    const candidates = within(screen.getByRole('region', { name: 'Candidate Moves panel' }));
    fireEvent.click(candidates.getByRole('button', { name: 'Edit position…' }));
    fireEvent.click(candidates.getByRole('button', { name: 'Tsume template' }));
    fireEvent.click(candidates.getByRole('button', { name: 'Use position for analysis' }));
    expect(analysis.onAction).not.toHaveBeenCalled();
    fireEvent.click(candidates.getByRole('button', { name: 'Analyze position' }));
    expect(analysis.onAction).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'start', rootSfen: InitialPositionSFEN.TSUME_SHOGI }));
    fireEvent.click(candidates.getByRole('button', { name: 'Save position to study' }));
    const saved = JSON.parse(localStorage.getItem('shogi-variation-study')!);
    expect(saved.roots[0]).toMatchObject({ sfen: InitialPositionSFEN.TSUME_SHOGI, move: null, children: [] });
    expect(controller.getPosition().sfen).toBe(liveSfen);
    expect(controller.getRecord().moves.map(node => node.move)).toEqual(liveMoves);
    expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'spawn_engine')).toHaveLength(spawnedBeforeEditing);
  });
  it('opens saved analysis even when no engines are installed or enabled', async () => {
    vi.mocked(invoke).mockResolvedValue({ success: true, data: [] });
    const controller = await mountGame();
    const candidates = within(screen.getByRole('region', { name: 'Candidate Moves panel' }));
    expect(candidates.getByRole('button', { name: 'Analyze position' })).toBeDisabled();
    fireEvent.click(candidates.getByText(/Saved analysis for this game/, { selector: 'summary' }));
    fireEvent.click(candidates.getByRole('button', { name: 'Open saved review' }));
    expect(screen.getByLabelText('Reviewed move')).toHaveValue('1');
    expect(controller.getPosition().sfen).toBe(positions[3]);
    expect(vi.mocked(invoke).mock.calls.some(([name]) => name === 'spawn_engine')).toBe(false);
  });
  it('keeps analysis and notes with JSON and KIF local saves across game switches', async () => {
    const controller = await mountGame();
    let candidates = within(screen.getByRole('region', { name: 'Candidate Moves panel' }));
    fireEvent.click(candidates.getByText(/Saved analysis for this game/, { selector: 'summary' }));
    fireEvent.change(candidates.getByLabelText('Game analysis notes'), { target: { value: 'Remember this opening' } });
    fireEvent.click(candidates.getByRole('button', { name: 'Save analysis notes' }));
    fireEvent.click(screen.getByRole('button', { name: /Save Game/ }));
    fireEvent.change(screen.getByLabelText('Game Name:'), { target: { value: 'Archive JSON' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const savedJson = JSON.parse(JSON.parse(localStorage.getItem('shogi-saved-games')!)['Archive JSON']);
    expect(savedJson.analysis.notes).toBe('Remember this opening');
    expect(savedJson.analysis.reviews).toHaveLength(1);
    expect(savedJson.metadata.gameId).toBe(savedJson.analysis.gameId);
    fireEvent.click(screen.getByRole('button', { name: /Save Game/ }));
    fireEvent.change(screen.getByLabelText('Game Name:'), { target: { value: 'Archive KIF' } });
    fireEvent.change(screen.getByLabelText('Save Format:'), { target: { value: 'kif' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const extras = JSON.parse(localStorage.getItem('shogi-saved-game-replay-metadata')!)['Archive KIF'];
    expect(extras.gameId).toBe(savedJson.metadata.gameId);
    expect(extras.analysis.notes).toBe('Remember this opening');

    fireEvent.click(screen.getByRole('button', { name: /Load Game/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Import/Paste' }));
    fireEvent.change(screen.getByLabelText('Game Data:'), { target: { value: JSON.stringify({ position: record.initialSfen, moves: record.moves, metadata: { gameId: crypto.randomUUID() } }) } });
    fireEvent.click(screen.getByRole('button', { name: 'Import Game' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Load Game' })).toBeNull());
    candidates = within(screen.getByRole('region', { name: 'Candidate Moves panel' }));
    await waitFor(() => expect(candidates.getByLabelText('Game analysis notes')).toHaveValue(''));
    expect(candidates.queryByRole('button', { name: 'Open saved review' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Load Game/ }));
    fireEvent.click(screen.getByRole('button', { name: 'From Storage' }));
    fireEvent.click(within(screen.getByText('Archive KIF').closest('li')!).getByRole('button', { name: 'Load' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Load Game' })).toBeNull());
    candidates = within(screen.getByRole('region', { name: 'Candidate Moves panel' }));
    await waitFor(() => expect(candidates.getByLabelText('Game analysis notes')).toHaveValue('Remember this opening'));
    fireEvent.click(candidates.getByRole('button', { name: 'Open saved review' }));
    expect(screen.getByLabelText('Reviewed move')).toHaveValue('1');
    expect(controller.getPosition().sfen).toBe(positions[3]);
    expect(vi.mocked(invoke).mock.calls.some(([name, args]) => name === 'send_usi_command' && String((args as { command?: string }).command).startsWith('go '))).toBe(false);
  });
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
