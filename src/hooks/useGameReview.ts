import { thinkingHistoryStore, thinkingStatus } from '../utils/thinkingHistory';
import { useCallback, useEffect, useRef, useState } from 'react';
import { analysisTransport } from './useAnalysisSession';
import { emptyReview, GameReviewRunner, recordKey, type ReviewRecord, type ReviewState } from '../usi/gameReview';
import type { EngineConfig } from '../types/engine';
import type { ArchiveOwner } from '../utils/analysisProvenance';
import { analysisArchiveStore } from '../utils/analysisArchive';
import { parseSavedReview } from '../utils/reviewPersistence';

const STORAGE_KEY = 'shogi-last-game-review';
export function restoreReview(record: ReviewRecord, owner?: ArchiveOwner): ReviewState | null {
  if (owner) {
    const saved = analysisArchiveStore.getSnapshot(owner).archive.reviews.find(value => value.state.record && recordKey(value.state.record) === recordKey(record));
    if (saved) return saved.state;
  }
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (owner && raw?.gameId !== undefined && raw.gameId !== owner.gameId) return null;
    const value = parseSavedReview(raw);
    return value?.record && recordKey(value.record) === recordKey(record) ? value : null;
  } catch { return null; }
}
export function useGameReview(record: ReviewRecord, engines: EngineConfig[], owner?: ArchiveOwner) {
  const [state, setState] = useState<ReviewState>(() => restoreReview(record, owner) ?? emptyReview);
  const runner = useRef<GameReviewRunner | null>(null);
  const stateRef = useRef(state);
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const recordRef = useRef(record); recordRef.current = record;
  const runOwner = useRef(owner);
  useEffect(() => {
    let disposed = false;
    runOwner.current = ownerRef.current ? JSON.parse(JSON.stringify(ownerRef.current)) : undefined;
    const restored = restoreReview(recordRef.current, ownerRef.current) ?? emptyReview;
    stateRef.current = restored;
    const current = new GameReviewRunner(analysisTransport, value => {
      if (disposed) return;
      stateRef.current = value;
      if (value.search) thinkingHistoryStore.record(value.search, value.engineName ?? 'Review engine', 'review', thinkingStatus(value.status === 'stopped' && !value.search.complete ? 'stopped' : value.searchStatus ?? value.status, value.search), runOwner.current ? { ...runOwner.current, provenance: value.searchProvenance } : undefined);
      if (runOwner.current) analysisArchiveStore.saveReview(runOwner.current, value);
      setState(value);
    });
    current.restore(restored);
    runner.current = current;
    return () => {
      disposed = true;
      runner.current = null;
      const value = stateRef.current;
      if (value.search && !value.search.complete) thinkingHistoryStore.record(value.search, value.engineName ?? 'Review engine', 'review', 'stopped', runOwner.current ? { ...runOwner.current, provenance: value.searchProvenance } : undefined);
      if (runOwner.current) analysisArchiveStore.saveReview(runOwner.current, value);
      void current.dispose();
    };
  }, [owner?.gameId, owner?.record.initialSfen]);
  const key = recordKey(record);
  useEffect(() => {
    if (stateRef.current.status === 'idle' && !stateRef.current.record) runner.current?.restore(restoreReview(record, owner) ?? emptyReview);
  }, [key, owner?.gameId]);
  useEffect(() => {
    if (state.record && ['complete', 'stopped', 'error'].includes(state.status)) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, gameId: owner?.gameId })); } catch { /* The archive reports its own storage failures. */ }
    }
  }, [state]);
  const start = useCallback((engineId: string, seconds: number, snapshot: ReviewRecord = record) => {
    const engine = engines.find(value => value.id === engineId && value.enabled);
    if (engine && !['running', 'stopping'].includes(stateRef.current.status)) {
      runOwner.current = owner ? JSON.parse(JSON.stringify(owner)) : undefined;
      void runner.current?.start(snapshot, engine, seconds, 'forced');
    }
  }, [engines, key, owner]);
  const stop = useCallback(() => { void runner.current?.stop(); }, []);
  const restoreSaved = useCallback((saved: ReviewState) => {
    if (['running', 'stopping'].includes(stateRef.current.status)) return false;
    const valid = parseSavedReview(saved);
    if (!valid) return false;
    runner.current?.restore(valid);
    return true;
  }, []);
  return { state, start, stop, restoreSaved };
}
