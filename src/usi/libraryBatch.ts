import type { EngineConfig } from '../types/engine';
import { GameReviewRunner, type ReviewState } from './gameReview';
import { MateSearchSession, type MateSearchState } from './mateSearchSession';
import type { AnalysisTransport } from './analysisSession';
import { batchEngineKey, GameLibraryStore, libraryRecord, type BatchJob, type LibraryGame } from '../utils/gameLibrary';
import { analysisArchiveStore } from '../utils/analysisArchive';

/** One owned engine job at a time. Restoring a store never starts this coordinator. */
export class LibraryBatchRunner {
  private task?: Promise<void>;
  private cancelled = false;
  private current?: GameReviewRunner | MateSearchSession;
  constructor(private store: GameLibraryStore, private transport: AnalysisTransport, private publish: (running: boolean, error?: string) => void) {}
  start(engines: EngineConfig[]) {
    if (this.task) return this.task;
    this.cancelled = false;
    this.publish(true);
    const ids = this.store.getSnapshot().library.jobs.filter(job => ['queued', 'paused'].includes(job.status)).map(job => job.id);
    this.task = this.execute(ids, JSON.parse(JSON.stringify(engines))).catch(error => { this.store.halt(error); this.publish(true, String(error)); }).finally(() => {
      this.current = undefined; this.task = undefined; this.publish(false);
    });
    return this.task;
  }
  private save(job: BatchJob, changes: Partial<BatchJob>) {
    if (this.store.getSnapshot().error) return;
    try { this.store.updateJob(job.id, changes); }
    catch (error) {
      this.cancelled = true;
      this.store.halt(error);
      // Callbacks must not throw into a USI session, whose completion still needs to settle.
      void Promise.resolve().then(() => this.current?.stop()).catch(error => this.publish(true, String(error)));
      this.publish(true, String(error));
    }
  }
  private async execute(ids: string[], engines: EngineConfig[]) {
    if (this.store.getSnapshot().blocked || this.store.getSnapshot().error) throw new Error('Resolve the library storage error before starting jobs.');
    for (const id of ids) {
      if (this.cancelled) break;
      const library = this.store.getSnapshot().library;
      const job = library.jobs.find(item => item.id === id);
      const entry = library.games.find(item => item.id === job?.gameId);
      if (!job || !entry) continue;
      const engine = engines.find(item => item.id === job.engineId && item.enabled);
      if (!engine || batchEngineKey(engine) !== job.engineKey) {
        this.save(job, { status: 'error', error: 'The installed engine is missing, disabled, or changed. Remove this job and queue it with a current engine.' }); continue;
      }
      this.save(job, { status: 'running', error: '' });
      if (this.cancelled) break;
      const transport = { ...this.transport, options: async () => ({ ...job.options }) };
      if (job.kind === 'review') await this.review(job, entry, engine, transport);
      else await this.mate(job, entry, engine, transport);
      if (this.store.getSnapshot().error) break;
    }
  }
  private async review(job: BatchJob, entry: LibraryGame, engine: EngineConfig, transport: AnalysisTransport) {
    let latest: ReviewState | undefined;
    let rows = -1;
    const runner = new GameReviewRunner(transport, state => {
      latest = state;
      const terminal = ['complete', 'stopped', 'error'].includes(state.status);
      if (state.settingsKey && (state.rows.length !== rows || terminal)) {
        rows = state.rows.length;
        this.save(job, { review: { ...state, search: undefined, searchProvenance: undefined, searchStatus: undefined, status: state.status === 'complete' ? 'complete' : state.status === 'error' ? 'error' : 'stopped' }, status: terminal ? state.status === 'complete' ? 'complete' : state.status === 'error' ? 'error' : 'paused' : 'running', error: state.error ?? '' });
      }
    });
    this.current = runner;
    // Zero completed rows are safe to restart; completed pairs are never searched again.
    await runner.start(libraryRecord(entry.game), engine, job.seconds, 'forced', job.review?.settingsKey ? job.review : undefined);
    await runner.dispose();
    if (latest && !this.store.getSnapshot().error) {
      this.save(job, { status: latest.status === 'complete' ? 'complete' : latest.status === 'error' ? 'error' : 'paused', error: latest.error ?? '' });
      if (latest.settingsKey) {
        const owner = { gameId: entry.id, record: libraryRecord(entry.game) };
        if (entry.game.analysis) analysisArchiveStore.importArchive(owner, JSON.stringify(entry.game.analysis));
        analysisArchiveStore.saveReview(owner, latest);
        this.saveArchive(job, entry);
      }
    }
  }
  private async mate(job: BatchJob, entry: LibraryGame, engine: EngineConfig, transport: AnalysisTransport) {
    let finish!: (state: MateSearchState) => void;
    const result = new Promise<MateSearchState>(resolve => { finish = resolve; });
    const session = new MateSearchSession(transport, state => {
      if (['found', 'nomate', 'timeout', 'unsupported', 'error', 'stopped'].includes(state.status)) finish(state);
    });
    this.current = session;
    await session.start({ engine, rootSfen: entry.game.position, seconds: job.seconds });
    const value = await result;
    await session.dispose();
    this.save(job, { status: value.status === 'found' || value.status === 'nomate' ? 'complete' : value.status === 'stopped' ? 'paused' : 'error', mate: { status: value.status as NonNullable<BatchJob['mate']>['status'], moves: value.moves, response: value.response }, error: value.error ?? (value.status === 'timeout' ? 'Search timed out; no conclusion about mate.' : value.status === 'unsupported' ? 'Engine does not support dedicated mate search.' : '') });
    if (this.store.getSnapshot().error || !value.rootSfen || !value.searchId) return;
    const owner = { gameId: entry.id, record: libraryRecord(entry.game) };
    if (entry.game.analysis) analysisArchiveStore.importArchive(owner, JSON.stringify(entry.game.analysis));
    analysisArchiveStore.saveSearch({ id: `mate:${value.searchId}`, source: 'mate', engineName: job.engineName, startedAt: value.provenance?.requestedAt ?? Date.now(), finishedAt: Date.now(), status: value.status === 'error' || value.status === 'unsupported' ? 'error' : value.status === 'timeout' || value.status === 'stopped' ? 'stopped' : 'complete', search: { engineId: value.searchId, rootSfen: value.rootSfen, complete: value.status !== 'stopped', metrics: value.metrics, lines: value.moves ? [{ rank: 1, moves: value.moves }] : [] }, context: { ...owner, provenance: value.provenance, mateResult: { status: value.status, response: value.response, capability: value.capability } } });
    this.saveArchive(job, entry);
  }
  private saveArchive(job: BatchJob, entry: LibraryGame) {
    const snapshot = analysisArchiveStore.getSnapshot({ gameId: entry.id, record: libraryRecord(entry.game) });
    if (snapshot.blocked) { this.publish(true, 'The game archive is damaged. Batch results remain in the library queue; repair the archive before opening it.'); return; }
    try { this.store.updateJob(job.id, {}, { ...entry.game, analysis: snapshot.archive }); }
    catch (error) { this.cancelled = true; this.store.halt(error); this.publish(true, String(error)); }
  }
  async pause() { this.cancelled = true; await this.current?.stop(); await this.task; }
}
