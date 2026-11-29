import type { EngineConfig } from '../types/engine';
import type { AnalysisBudget } from '../usi/analysisLimits';
import type { ReviewRecord } from '../usi/gameReview';
import type { MateSearchState } from '../usi/mateSearchSession';

export interface ArchiveOwner { gameId: string; record: ReviewRecord }
export interface SearchProvenance {
  mode?: 'analysis' | 'mate';
  engine: { configId: string; name: string; reportedName?: string; author?: string; path: string };
  requestedAt: number;
  budget: AnalysisBudget;
  candidates: number;
  options?: Record<string, string>;
  searchMoves?: string[];
}
export interface SearchArchiveContext extends ArchiveOwner { provenance?: SearchProvenance; mateResult?: Pick<MateSearchState, 'status' | 'response' | 'capability'> }
export function captureProvenance(engine: EngineConfig, budget: AnalysisBudget, candidates: number, options?: Record<string, string>, searchMoves?: string[]): SearchProvenance {
  return { engine: { configId: engine.id, name: engine.display_name || engine.name, reportedName: engine.metadata?.name,
    author: engine.metadata?.author, path: engine.path }, requestedAt: Date.now(), budget: { ...budget }, candidates,
    options: options ? { ...options } : undefined, searchMoves: searchMoves ? [...searchMoves] : undefined };
}
