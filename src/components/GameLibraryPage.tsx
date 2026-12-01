import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import type { CommandResponse, EngineConfig } from '../types/engine';
import { filterLibraryGames, GameLibraryStore, type BatchKind } from '../utils/gameLibrary';
import { analysisTransport } from '../hooks/useAnalysisSession';
import { LibraryBatchRunner } from '../usi/libraryBatch';
import AnalysisInstructions from './AnalysisInstructions';
import './GameLibraryPage.css';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function GameLibraryPage() {
  const navigate = useNavigate();
  const [store] = useState(() => new GameLibraryStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { library, blocked } = snapshot;
  const [engines, setEngines] = useState<EngineConfig[]>([]);
  const [engineId, setEngineId] = useState('');
  const [seconds, setSeconds] = useState(2);
  const [kind, setKind] = useState<BatchKind>('review');
  const [query, setQuery] = useState(''); const [result, setResult] = useState(''); const [work, setWork] = useState('');
  const [selected, setSelected] = useState<string[]>([]); const [page, setPage] = useState(0);
  const [jobPage, setJobPage] = useState(0);
  const [running, setRunning] = useState(false); const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(''); const [error, setError] = useState('');
  const [recordText, setRecordText] = useState('');
  const runner = useRef<LibraryBatchRunner | null>(null);
  const visible = useMemo(() => filterLibraryGames(library.games, query, result, work, library.jobs), [library, query, result, work]);
  const pages = Math.max(1, Math.ceil(visible.length / 20));
  const currentPage = Math.min(page, pages - 1);
  const jobPages = Math.max(1, Math.ceil(library.jobs.length / 20));
  const currentJobPage = Math.min(jobPage, jobPages - 1);
  const locked = running || busy || blocked;
  useEffect(() => {
    let disposed = false;
    const coordinator = new LibraryBatchRunner(store, analysisTransport, (active, problem) => { if (!disposed) { setRunning(active); if (problem) setError(problem); } });
    runner.current = coordinator;
    void invoke<CommandResponse<EngineConfig[]>>('get_engines').then(response => {
      if (disposed) return;
      if (!response.success || !response.data) throw new Error(response.message ?? 'Engine list unavailable.');
      const enabled = response.data.filter(engine => engine.enabled); setEngines(enabled); setEngineId(enabled[0]?.id ?? '');
    }).catch(() => { if (!disposed) setError('Desktop engines are unavailable. Import, search and export remain available.'); });
    return () => { disposed = true; runner.current = null; void coordinator.pause(); };
  }, [store]);
  const act = async (action: () => void | Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (cause) { setError(String(cause)); } finally { setBusy(false); }
  };
  return <main className="game-library-page">
    <header><button disabled={running} onClick={() => navigate('/')}>Home</button><h1>Game library</h1><button disabled={running} onClick={() => download('shogi-library.json', store.export())}>Export library and queue</button></header>
    <AnalysisInstructions guide="library" windowControls={false} />
    <p>Import records, select games, and queue one engine job at a time. Mate jobs search each game’s starting position. Stop the queue before leaving this page.</p>
    {error && <p role="alert">{error}</p>}{snapshot.error && <p role="alert">{snapshot.error} <button disabled={running} onClick={() => download('shogi-library-stored.txt', store.raw())}>Export stored data</button>{!blocked && <button onClick={() => void act(() => store.retrySave())}>Retry saving</button>}</p>}{message && <p role="status">{message}</p>}
    <section aria-label="Import records" className="library-controls">
      <label>Import record files <input type="file" multiple accept=".json,.kif,.kifu,.csa,.sfen,.txt" disabled={locked} onChange={event => {
        const files = Array.from(event.target.files ?? []); event.target.value = '';
        void act(async () => { let count = 0; for (const file of files) { if (file.size > 8 * 1024 * 1024) throw new Error(`${file.name} exceeds 8 MB.`); count += store.importText(file.name, await file.text()); } setMessage(`Imported ${count} games. Existing copies were skipped.`); });
      }} /></label>
      <button disabled={locked} onClick={() => void act(() => { const count = store.importLocalSaves(); setMessage(`Imported ${count} local saves. Existing copies were skipped.`); })}>Import local saves</button>
      <details><summary>Paste a record</summary><label>Record text<textarea disabled={locked} value={recordText} onChange={event => setRecordText(event.target.value)} /></label><button disabled={locked || !recordText.trim()} onClick={() => void act(() => { const count = store.importText('Pasted record', recordText); setMessage(`Imported ${count} games.`); setRecordText(''); })}>Import pasted record</button></details>
      <details><summary>Restore or replace library</summary><p>This replaces the entire library and queue. Export a backup first. Imported jobs stay paused until you choose Run / Resume.</p><label>Library backup<input type="file" accept=".json" disabled={running || busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void act(async () => { if (file.size > 8 * 1024 * 1024) throw new Error('Backup exceeds 8 MB.'); store.replace(await file.text()); setSelected([]); setMessage('Library replaced. No engines were started.'); }); }} /></label><button disabled={running || busy} onClick={() => void act(() => { store.replace('{"version":1,"games":[],"jobs":[]}'); setSelected([]); })}>Replace with empty library</button></details>
    </section>
    <section aria-label="Find games" className="library-controls"><label>Search games<input value={query} placeholder="Name, players, date, event, opening" onChange={event => { setQuery(event.target.value); setPage(0); }} /></label><label>Result<select value={result} onChange={event => { setResult(event.target.value); setPage(0); }}><option value="">All results</option><option value="1-0">Sente win</option><option value="0-1">Gote win</option><option value="1/2-1/2">Draw</option><option value="ongoing">Unfinished / position</option></select></label><label>Batch work<select value={work} onChange={event => { setWork(event.target.value); setPage(0); }}><option value="">All games</option><option value="unreviewed">No completed review</option>{['queued', 'paused', 'complete', 'error'].map(status => <option key={status} value={status}>{status}</option>)}</select></label><button disabled={locked} onClick={() => setSelected(visible.map(game => game.id))}>Select filtered games</button><button disabled={locked} onClick={() => setSelected([])}>Clear selection</button></section>
    <p>{visible.length} of {library.games.length} games · {selected.length} selected</p>
    <ul className="library-games">{visible.slice(currentPage * 20, currentPage * 20 + 20).map(entry => <li key={entry.id}><label><input type="checkbox" aria-label={`Select ${entry.name}`} disabled={locked} checked={selected.includes(entry.id)} onChange={event => setSelected(ids => event.target.checked ? [...ids, entry.id] : ids.filter(id => id !== entry.id))} /><strong>{entry.name}</strong></label><span>{entry.game.metadata.name ? `${entry.game.metadata.name} · ` : ''}{entry.game.metadata.player1Name || 'Sente'} vs {entry.game.metadata.player2Name || 'Gote'} · {entry.game.moves.length} moves · {entry.game.metadata.result ?? 'ongoing'} · {entry.game.metadata.date}</span><div><button disabled={running || busy} onClick={() => navigate('/game', { state: { libraryGame: entry.game } })}>Open game</button><button disabled={running} onClick={() => download('shogi-game.json', JSON.stringify(entry.game, null, 2))}>Export game</button><button disabled={locked} onClick={() => void act(() => { store.removeGame(entry.id); setSelected(ids => ids.filter(id => id !== entry.id)); })}>Remove game</button></div></li>)}</ul>
    <nav aria-label="Game pages"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button> Page {currentPage + 1} / {pages} <button disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</button></nav>
    <section aria-label="Batch queue"><h2>Batch queue</h2><div className="library-controls"><label>Job<select disabled={locked} value={kind} onChange={event => setKind(event.target.value as BatchKind)}><option value="review">Review every played move</option><option value="mate">Mate search at starting position</option></select></label><label>Engine<select disabled={locked} value={engineId} onChange={event => setEngineId(event.target.value)}><option value="">Choose an engine</option>{engines.map(engine => <option key={engine.id} value={engine.id}>{engine.display_name || engine.name}</option>)}</select></label><label>Seconds per search<input type="number" min={1} max={60} disabled={locked} value={seconds} onChange={event => setSeconds(Number(event.target.value))} /></label><button disabled={locked || !engineId || !selected.length} onClick={() => void act(async () => { const engine = engines.find(item => item.id === engineId); if (!engine) return; const options = await analysisTransport.options(engine.id); const count = store.enqueue(selected, kind, engine, options, seconds); setMessage(`Queued ${count} jobs. Matching queued, interrupted, or finished jobs were skipped; resume existing work below.`); })}>Queue selected games</button></div>
      <p>Reviews run two equal-budget searches per move. Jobs retain the engine options captured when queued; changing saved options does not change this queue. Finished jobs with the same game, engine configuration, options and budget are skipped.</p>
      <div className="library-controls"><button disabled={locked || !engines.length || !!snapshot.error || !library.jobs.some(job => ['queued', 'paused'].includes(job.status))} onClick={() => { setError(''); void runner.current?.start(engines); }}>Run / Resume queue</button><button disabled={!running} onClick={() => void runner.current?.pause()}>Pause queue</button><button disabled={locked} onClick={() => void act(() => store.clearFinished())}>Remove finished jobs</button></div>
      {running && <p role="status">Processing queue… Pause stops the current search and retains completed review moves.</p>}
      <p>{library.jobs.length} jobs · {library.jobs.filter(job => job.status === 'complete').length} complete</p>
      <ol className="library-jobs" start={currentJobPage * 20 + 1}>{library.jobs.slice(currentJobPage * 20, currentJobPage * 20 + 20).map(job => <li key={job.id}><strong>{library.games.find(game => game.id === job.gameId)?.name} — {job.kind}</strong><span>{job.engineName} · {job.seconds}s · {job.status}{job.review ? ` · ${job.review.rows.length}/${job.review.record?.moves.length ?? 0} moves` : ''}{job.mate ? ` · ${job.mate.status}` : ''}</span>{job.error && <p>{job.error}</p>}<div>{job.status === 'error' && <button disabled={locked} onClick={() => void act(() => store.updateJob(job.id, { status: 'paused', error: '' }))}>Retry job</button>}<button disabled={running} onClick={() => download('shogi-batch-job.json', JSON.stringify(job, null, 2))}>Export job result</button><button disabled={locked} onClick={() => void act(() => store.removeJob(job.id))}>Remove job</button></div></li>)}</ol>
      <nav aria-label="Job pages"><button disabled={currentJobPage === 0} onClick={() => setJobPage(currentJobPage - 1)}>Previous jobs</button> Page {currentJobPage + 1} / {jobPages} <button disabled={currentJobPage + 1 >= jobPages} onClick={() => setJobPage(currentJobPage + 1)}>Next jobs</button></nav>
    </section><p>Local limits: 200 games, 1000 jobs, 4096 moves per game, 8 MB total. Export backups regularly. Removing a job allows a fresh run; archived results remain with the game.</p>
  </main>;
}
