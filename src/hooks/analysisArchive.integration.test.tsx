import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen, type EventCallback } from '@tauri-apps/api/event';
import { InitialPositionSFEN } from 'tsshogi';
import { useAnalysisSession } from './useAnalysisSession';
import { useGameReview } from './useGameReview';
import { useMateSearch } from './useMateSearch';
import { analysisArchiveStore } from '../utils/analysisArchive';
import { emptyReview, reviewPositions, type ReviewState } from '../usi/gameReview';
import type { EngineConfig } from '../types/engine';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
const callbacks = new Map<string, EventCallback<unknown>>();
const engine: EngineConfig = { id: 'engine', name: 'Engine', display_name: 'Engine', enabled: true, path: '/engine', is_builtin: false,
  is_favorite: false, created_at: '', metadata: { name: 'Engine 9.0', options: [
    { name: 'Threads', option_type: 'spin', min: '1', max: '32', var: [] }, { name: 'Hash', option_type: 'spin', min: '1', max: '1024', var: [] },
  ] } };
const record = { initialSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'] };
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); callbacks.clear();
  vi.mocked(invoke).mockImplementation(async name => ({ success: true, data: name === 'get_engine_options' ? { Threads: '8', Hash: '512', EvalFile: '/eval' } : undefined }));
  vi.mocked(listen).mockImplementation(async (name, callback) => { callbacks.set(name, callback); return () => { callbacks.delete(name); }; });
});
afterEach(() => { localStorage.clear(); });

describe('Analysis archive lifecycle', () => {
  it.each([
    ['checkmate G*5b', 'found'], ['checkmate timeout', 'timeout'], ['checkmate nomate', 'nomate'], ['bestmove G*5b', 'unsupported'],
  ] as const)('retains the dedicated mate outcome of %s', async (reply, outcome) => {
    const owner = { gameId: crypto.randomUUID(), record };
    const root = '4k4/9/4G4/9/9/9/9/9/4K4 b G 1';
    const view = renderHook(() => useMateSearch([engine], root, owner));
    act(() => view.result.current.onAction({ type: 'mate-start', engineId: engine.id, seconds: 1 }));
    await waitFor(() => expect(view.result.current.state.status).toBe('running'));
    const spawned = vi.mocked(invoke).mock.calls.find(([name]) => name === 'spawn_engine')![1] as { engineId: string };
    act(() => callbacks.get(`usi-message::${spawned.engineId}`)!({ payload: reply, event: '', id: 0 }));
    await waitFor(() => expect(view.result.current.state.status).toBe(outcome));
    const saved = analysisArchiveStore.getSnapshot(owner).archive.searches[0];
    expect(saved.source).toBe('mate');
    expect(saved.context?.provenance?.mode).toBe('mate');
    expect(saved.context?.mateResult).toMatchObject({ status: outcome, response: reply });
    expect(saved.search.lines).toHaveLength(outcome === 'found' ? 1 : 0);
    view.unmount();
  });
  it('captures effective settings and keeps an in-flight search with its original game', async () => {
    const ownerA = { gameId: crypto.randomUUID(), record };
    const ownerB = { gameId: crypto.randomUUID(), record };
    const view = renderHook(({ owner }) => useAnalysisSession([engine], owner), { initialProps: { owner: ownerA } });
    act(() => view.result.current.onAction({ type: 'start', engineId: engine.id, rootSfen: record.initialSfen, candidates: 1, seconds: 1 }));
    await waitFor(() => expect(view.result.current.state.status).toBe('running'));
    const spawned = vi.mocked(invoke).mock.calls.find(([name]) => name === 'spawn_engine')![1] as { engineId: string; tempOptions: Record<string, string> };
    view.rerender({ owner: ownerB });
    act(() => {
      const callback = callbacks.get(`usi-message::${spawned.engineId}`)!;
      callback({ payload: 'info depth 10 nodes 100 score cp 42 pv 7g7f 3c3d', event: '', id: 0 });
      callback({ payload: 'bestmove 7g7f', event: '', id: 0 });
    });
    await waitFor(() => expect(view.result.current.state.status).toBe('complete'));
    const saved = analysisArchiveStore.getSnapshot(ownerA).archive.searches[0];
    expect(saved.context?.provenance?.options).toEqual(spawned.tempOptions);
    expect(saved.context?.provenance?.options?.Threads).toBe('2');
    expect(saved.context?.provenance?.engine.reportedName).toBe('Engine 9.0');
    expect(saved.context?.provenance?.budget).toEqual({ kind: 'time', value: 1 });
    expect(saved.search.lines[0].score).toBe(42);
    expect(analysisArchiveStore.getSnapshot(ownerB).archive.searches).toEqual([]);
    view.unmount();
  });

  it('switches between per-game reviews without starting an engine or adopting another game’s last-review cache', async () => {
    const ownerA = { gameId: crypto.randomUUID(), record };
    const ownerB = { gameId: crypto.randomUUID(), record };
    const positions = reviewPositions(record);
    const review: ReviewState = { ...emptyReview, runId: crypto.randomUUID(), status: 'complete', method: 'forced', record, total: 2, completed: 2,
      rows: [{ ply: 1, move: '7g7f', side: 'Sente', rootSfen: positions[0], afterSfen: positions[1], before: 42, after: 10, bestLine: ['2g2f'] }] };
    analysisArchiveStore.saveReview(ownerA, review);
    const view = renderHook(({ owner }) => useGameReview(record, [engine], owner), { initialProps: { owner: ownerA } });
    await waitFor(() => expect(view.result.current.state.rows).toHaveLength(1));
    view.rerender({ owner: ownerB });
    await waitFor(() => expect(view.result.current.state.status).toBe('idle'));
    expect(analysisArchiveStore.getSnapshot(ownerB).archive.reviews).toEqual([]);
    view.rerender({ owner: ownerA });
    await waitFor(() => expect(view.result.current.state.rows[0]?.before).toBe(42));
    expect(vi.mocked(invoke).mock.calls.some(([name]) => name === 'spawn_engine' || name === 'send_usi_command')).toBe(false);
    view.unmount();
  });
});

it('passes continuous limits and selected moves to the engine and archives a stopped run with its captured settings', async () => {
  const owner = { gameId: crypto.randomUUID(), record };
  const view = renderHook(() => useAnalysisSession([engine], owner));
  act(() => view.result.current.onAction({ type: 'start', engineId: engine.id, rootSfen: record.initialSfen, candidates: 1, seconds: 60, budget: { kind: 'infinite', maxSeconds: 300 }, searchMoves: ['7g7f'] }));
  await waitFor(() => expect(view.result.current.state.status).toBe('running'));
  expect(vi.mocked(invoke).mock.calls.some(([name, args]) => name === 'send_usi_command' && (args as { command?: string }).command === 'go infinite searchmoves 7g7f')).toBe(true);
  const spawned = vi.mocked(invoke).mock.calls.find(([name]) => name === 'spawn_engine')![1] as { engineId: string };
  act(() => callbacks.get(`usi-message::${spawned.engineId}`)!({ payload: 'info depth 8 score cp 30 pv 7g7f 3c3d', event: '', id: 0 }));
  act(() => view.result.current.onAction({ type: 'stop' }));
  await waitFor(() => expect(view.result.current.state.status).toBe('stopped'));
  const saved = analysisArchiveStore.getSnapshot(owner).archive.searches[0];
  expect(saved.status).toBe('stopped');
  expect(saved.context?.provenance).toMatchObject({ budget: { kind: 'infinite', maxSeconds: 300 }, searchMoves: ['7g7f'], candidates: 1 });
  expect(saved.search.lines[0].moves).toEqual(['7g7f', '3c3d']);
  const { parseAnalysisArchive } = await import('../utils/analysisArchive');
  expect(parseAnalysisArchive(JSON.stringify(analysisArchiveStore.getSnapshot(owner).archive)).searches[0].context?.provenance?.budget).toEqual({ kind: 'infinite', maxSeconds: 300 });
  view.unmount();
});
