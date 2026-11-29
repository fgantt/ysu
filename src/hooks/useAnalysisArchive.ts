import { useSyncExternalStore } from 'react';
import { analysisArchiveStore } from '../utils/analysisArchive';
import type { ArchiveOwner } from '../utils/analysisProvenance';

export function useAnalysisArchive(owner?: ArchiveOwner) {
  return useSyncExternalStore(analysisArchiveStore.subscribe, () => owner ? analysisArchiveStore.getSnapshot(owner) : undefined);
}
