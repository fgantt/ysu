import { useCallback, useEffect, useRef, useState } from 'react';
import type { ArchiveOwner } from '../utils/analysisProvenance';
import { analysisArchiveStore } from '../utils/analysisArchive';
import type { EngineConfig } from '../types/engine';
import { MateSearchSession, type MateSearchState, type MateSearchAction, type MateCapability } from '../usi/mateSearchSession';
import { analysisTransport } from './useAnalysisSession';
export function useMateSearch(engines: EngineConfig[], rootSfen: string, owner?: ArchiveOwner) {
  const runOwner = useRef<ArchiveOwner | undefined>(undefined);
  const latest = useRef<MateSearchState>({ status: 'idle' });
  const archiveResult = (value: MateSearchState) => {
    if (!runOwner.current || !value.searchId || !value.rootSfen || ['idle', 'starting', 'running', 'stopping'].includes(value.status)) return;
    analysisArchiveStore.saveSearch({ id: `mate:${value.searchId}`, source: 'mate', engineName: value.engineName ?? 'Mate engine',
      startedAt: value.provenance?.requestedAt ?? Date.now(), finishedAt: Date.now(), status: value.status === 'error' || value.status === 'unsupported' ? 'error' : value.status === 'timeout' || value.status === 'stopped' ? 'stopped' : 'complete',
      search: { engineId: value.searchId, rootSfen: value.rootSfen, complete: value.status !== 'stopped', metrics: value.metrics, lines: value.moves?.length ? [{ rank: 1, moves: [...value.moves] }] : [] },
      context: { ...runOwner.current, provenance: value.provenance, mateResult: { status: value.status, response: value.response, capability: value.capability } } });
  };
  const [state, setState] = useState<MateSearchState>({ status: 'idle' });
  const [capabilities, setCapabilities] = useState<Record<string, MateCapability>>({});
  const session = useRef<MateSearchSession | null>(null);
  useEffect(() => {
    const current = new MateSearchSession(analysisTransport, next => {
      latest.current = next;
      archiveResult(next);
      setState(next);
      if (next.engineId && next.capability && next.capability !== 'unverified') setCapabilities(previous => ({ ...previous, [next.engineId!]: next.capability! }));
    });
    session.current = current;
    return () => { session.current = null; if (['starting', 'running', 'stopping'].includes(latest.current.status)) archiveResult({ ...latest.current, status: 'stopped' }); void current.dispose(); };
  }, []);
  const onAction = useCallback((action: MateSearchAction) => {
    if (action.type === 'mate-stop') void session.current?.stop();
    else { const engine = engines.find(item => item.id === action.engineId && item.enabled); if (engine && !['starting', 'running', 'stopping'].includes(latest.current.status)) { runOwner.current = owner ? JSON.parse(JSON.stringify(owner)) : undefined; void session.current?.start({ engine, rootSfen: action.rootSfen ?? rootSfen, seconds: action.seconds }); } }
  }, [engines, rootSfen, owner]);
  return { state, capabilities, onAction };
}
