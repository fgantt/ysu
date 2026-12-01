import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import { Color, Position } from 'tsshogi';
import type { CommandResponse, EngineConfig } from '../types/engine';
import { PairedMatchesStore, seriesResults, standardMatchRoot, pairedRoot, pairedSchedule, type PairedSeries } from '../utils/pairedMatches';
import { prepareMatchup, inspectMatchup } from '../utils/matchupService';
import { useMatchupCheck } from '../hooks/useMatchupCheck';
import { PairedMatchRunner, type PairedRunState } from '../usi/pairedMatchRunner';
import { pairedTransport } from '../usi/pairedTransport';
import { GameLibraryStore } from '../utils/gameLibrary';
import { generateGame, type GameFormat } from '../utils/gameFormats';
import { EngineOptionsModal } from './EngineOptionsModal';
import { MatchupDetails } from './EngineMatchupCheck';
import Board from './Board';
import CapturedPieces from './CapturedPieces';
import AnalysisInstructions from './AnalysisInstructions';
import './PairedMatchesPage.css';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function PairedMatchesPage() {
  const navigate = useNavigate();
  const [store] = useState(() => new PairedMatchesStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [engines, setEngines] = useState<EngineConfig[]>([]);
  const [a, setA] = useState(''); const [b, setB] = useState('');
  const [aOptions, setAOptions] = useState<Record<string, string>>(); const [bOptions, setBOptions] = useState<Record<string, string>>();
  const [optionsSide, setOptionsSide] = useState<'A' | 'B'>();
  const [name, setName] = useState('Engine match'); const [roots, setRoots] = useState('');
  const [repetitions, setRepetitions] = useState(1); const [maxPlies, setMaxPlies] = useState(256);
  const [minutes, setMinutes] = useState(1); const [byoyomi, setByoyomi] = useState(1);
  const [selectedId, setSelectedId] = useState(snapshot.library.series[0]?.id ?? '');
  const [gameId, setGameId] = useState(''); const [page, setPage] = useState(0);
  const [state, setState] = useState<PairedRunState>({ running: false });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [format, setFormat] = useState<GameFormat>('json');
  const runner = useRef<PairedMatchRunner | null>(null);
  const mounted = useRef(true);
  const matchup = useMatchupCheck();
  const selected = snapshot.library.series.find(series => series.id === selectedId) ?? snapshot.library.series[0];
  const liveGame = selected?.games.find(game => game.id === (state.gameId ?? gameId)) ?? selected?.games.find(game => game.id === gameId) ?? selected?.games[0];
  const position = liveGame ? Position.newBySFEN(createCurrentSfen(liveGame.data)) : null;
  const locked = busy || state.running || snapshot.blocked;
  useEffect(() => {
    mounted.current = true;
    const current = new PairedMatchRunner(store, pairedTransport, update => {
      if (!mounted.current) return;
      setState(previous => ({ ...update, gameId: update.gameId ?? previous.gameId }));
      if (update.gameId) setGameId(update.gameId);
      if (update.error) setError(update.error);
    });
    runner.current = current;
    void invoke<CommandResponse<EngineConfig[]>>('get_engines').then(response => {
      if (!mounted.current) return;
      if (!response.success || !Array.isArray(response.data)) throw new Error(response.message ?? 'Engines unavailable.');
      const enabled = response.data.filter(engine => engine.enabled); setEngines(enabled); setA(enabled[0]?.id ?? ''); setB(enabled[1]?.id ?? enabled[0]?.id ?? '');
    }).catch(error => { if (mounted.current) setError(`Desktop engines unavailable: ${String(error)}. Saved matches remain available for inspection and export.`); });
    return () => { mounted.current = false; runner.current = null; void current.dispose(); };
  }, [store]);
  const act = async (action: () => void | Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (error) { if (mounted.current) setError(String(error)); }
    finally { if (mounted.current) setBusy(false); }
  };
  const run = async (series: PairedSeries) => {
    const response = await invoke<CommandResponse<EngineConfig[]>>('get_engines');
    if (!response.success || !response.data) throw new Error(response.message ?? 'Installed engines unavailable.');
    const fresh = await inspectMatchup(series.matchup.sides);
    if (!mounted.current) return;
    if (fresh.error) throw new Error(`${fresh.error} Resume after inspection is available.`);
    for (const previous of series.matchup.environment.engines ?? []) {
      const current = fresh.engines?.find(engine => engine.side === previous.side);
      if (!current || (previous.executableStamp && previous.executableStamp !== current.executableStamp) || JSON.stringify([...previous.files].sort((a, b) => a.option.localeCompare(b.option))) !== JSON.stringify([...current.files].sort((a, b) => a.option.localeCompare(b.option)))) throw new Error('An engine executable or evaluation path state changed. Keep this series as a record and create a new series with current settings.');
    }
    void runner.current?.start(series.id, response.data);
  };
  const create = async () => {
    const first = engines.find(engine => engine.id === a), second = engines.find(engine => engine.id === b);
    if (!first || !second || !Number.isFinite(minutes) || minutes <= 0 || minutes > 240 || !Number.isInteger(byoyomi) || byoyomi < 0 || byoyomi > 600) throw new Error('Choose two engines and valid clocks (up to 240 minutes and 600 seconds byoyomi).');
    const positions = roots.split(/\r?\n/).map(root => root.trim()).filter(Boolean);
    // Validate the schedule before the engine options check; malformed SFEN never starts engines.
    if (positions.length > 20) throw new Error('Use at most 20 starting positions.');
    const checked = (positions.length ? positions : [standardMatchRoot]).map(pairedRoot);
    if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 50 || checked.length > 20 || pairedSchedule(checked, repetitions).length > 100 || !Number.isInteger(maxPlies) || maxPlies < 1 || maxPlies > 1024) throw new Error('Use 1–20 roots, at most 100 games, and a 1–1024 ply limit.');
    const prepared = await prepareMatchup([first, second], { player1Type: 'ai', player2Type: 'ai', player1EngineId: a, player2EngineId: b, player1TempOptions: aOptions, player2TempOptions: bOptions, minutesPerSide: minutes, byoyomiInSeconds: byoyomi });
    const chosen = await matchup.check(prepared);
    if (!chosen || !mounted.current) return;
    const id = store.create(name, checked, repetitions, maxPlies, chosen);
    setSelectedId(id); setPage(0);
    const series = store.getSnapshot().library.series.find(series => series.id === id)!;
    await run(series);
  };
  const results = selected ? seriesResults(selected) : undefined;
  const pages = Math.max(1, Math.ceil((selected?.games.length ?? 0) / 20)); const currentPage = Math.min(page, pages - 1);
  return <main className="paired-matches-page">
    {matchup.dialog}
    <header><button disabled={state.running || busy} onClick={() => navigate('/')}>Home</button><h1>Paired engine matches</h1><button disabled={state.running} onClick={() => download('shogi-paired-matches.json', store.export())}>Export all series</button></header>
    <AnalysisInstructions guide="paired" windowControls={false} />
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {snapshot.error && <p role="alert">{snapshot.error} <button disabled={state.running} onClick={() => download('shogi-paired-stored.txt', store.raw())}>Export stored data</button>{!snapshot.blocked && <button disabled={state.running} onClick={() => void act(() => store.retrySave())}>Retry saving matches</button>}</p>}
    <section><h2>Create a series</h2><p>Each starting position is played twice per pair: A as Sente/B as Gote, then B as Sente/A as Gote. Settings follow engine A or B when colors swap.</p>
      <div className="paired-controls"><label>Series name<input disabled={locked} value={name} onChange={event => setName(event.target.value)} /></label>
        <label>Engine A<select disabled={locked} value={a} onChange={event => { setA(event.target.value); setAOptions(undefined); }}><option value="">Select engine</option>{engines.map(engine => <option key={engine.id} value={engine.id}>{engine.display_name || engine.name}</option>)}</select></label><button disabled={locked || !a} onClick={() => setOptionsSide('A')}>Engine A options</button>
        <label>Engine B<select disabled={locked} value={b} onChange={event => { setB(event.target.value); setBOptions(undefined); }}><option value="">Select engine</option>{engines.map(engine => <option key={engine.id} value={engine.id}>{engine.display_name || engine.name}</option>)}</select></label><button disabled={locked || !b} onClick={() => setOptionsSide('B')}>Engine B options</button>
        <label>Minutes per side<input type="number" min="0.01" max="240" step="0.01" disabled={locked} value={minutes} onChange={event => setMinutes(Number(event.target.value))} /></label><label>Byoyomi seconds<input type="number" min="0" max="600" disabled={locked} value={byoyomi} onChange={event => setByoyomi(Number(event.target.value))} /></label>
        <label>Pairs per starting position<input type="number" min="1" max="50" disabled={locked} value={repetitions} onChange={event => setRepetitions(Number(event.target.value))} /></label><label>Draw at ply limit<input type="number" min="1" max="1024" disabled={locked} value={maxPlies} onChange={event => setMaxPlies(Number(event.target.value))} /></label>
      </div><label>Starting positions (one SFEN per line; blank uses standard)<textarea disabled={locked} value={roots} onChange={event => setRoots(event.target.value)} /></label>
      <p>Series rules: 27-point entering-king declarations, fourfold repetition with perpetual-check loss, and the chosen ply-limit draw. Keep each engine’s declaration rule compatible. Startup and connection failures are unscored.</p>
      <button disabled={locked || !a || !b || !!snapshot.error} onClick={() => void act(create)}>Check settings and start series</button>
    </section>
    <section aria-label="Saved match series"><h2>Saved series</h2><label>Series<select disabled={state.running || busy} value={selected?.id ?? ''} onChange={event => { setSelectedId(event.target.value); setGameId(''); setState({ running: false }); setPage(0); }}><option value="">Select series</option>{snapshot.library.series.map(series => <option key={series.id} value={series.id}>{series.name}</option>)}</select></label>
      {selected && results && <>
        <p><strong>A: {selected.matchup.sides[0].engine.display_name || selected.matchup.sides[0].engine.name}</strong> — {results.aWins} wins, {results.bWins} losses, {results.draws} draws; {results.aPoints} points.</p>
        <p><strong>B: {selected.matchup.sides[1].engine.display_name || selected.matchup.sides[1].engine.name}</strong> — {results.bWins} wins, {results.aWins} losses, {results.draws} draws; {results.bPoints} points.</p>
        <p>{results.complete}/{results.total} games complete · {results.completePairs}/{results.total / 2} full pairs. Scores include completed games from incomplete pairs; full-pair completion is shown separately. Wins score 1, draws ½. Interrupted/error games are unscored.</p>
        <div className="paired-controls"><button disabled={locked || !engines.length || !!snapshot.error || results.complete === results.total} onClick={() => void act(() => run(selected))}>Run / Resume captured series</button><button disabled={!state.running} onClick={() => void runner.current?.pause()}>Pause matches</button><button disabled={locked} onClick={() => void act(() => store.removeSeries(selected.id))}>Remove series</button><button disabled={state.running} onClick={() => download('shogi-series.json', JSON.stringify({ version: 1, series: [selected] }))}>Export selected series</button></div>
        {state.running && <p role="status">{state.phase === 'pausing' ? 'Pausing and retiring owned engines…' : `${state.phase ?? 'Running'}${state.activeColor ? ` — ${state.activeColor === Color.BLACK ? 'Sente' : 'Gote'} to move` : ''}`}</p>}
        <details><summary>Frozen series settings and matchup decision</summary><MatchupDetails value={selected.matchup} /></details>
        <ol className="paired-games" start={currentPage * 20 + 1}>{selected.games.slice(currentPage * 20, currentPage * 20 + 20).map(game => <li key={game.id}><strong>Pair {game.pair}, game {game.leg + 1}: {game.leg === 0 ? 'A Sente / B Gote' : 'B Sente / A Gote'}</strong><span>{game.status} · {game.data.moves.filter(move => move !== 'resign').length} plies{game.outcome ? ` · ${game.outcome.winner === 'draw' ? 'Draw' : `${game.outcome.winner} wins`} (${game.outcome.reason})` : ''}</span>{game.error && <p>{game.error}</p>}<div className="paired-controls"><button disabled={state.running} onClick={() => { setGameId(game.id); setState(previous => previous.running ? previous : { running: false }); }}>Inspect game</button>{game.status === 'error' && <button disabled={locked} onClick={() => void act(() => store.retryGame(selected.id, game.id))}>Retry failed game</button>}</div></li>)}</ol>
        <nav aria-label="Match game pages"><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous games</button> Page {currentPage + 1} / {pages} <button disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next games</button></nav>
      </>}
    </section>
    {liveGame && position && <section aria-label="Match game inspection"><h2>{liveGame.data.metadata.name}</h2><p>{liveGame.data.metadata.player1Name} (Sente) vs {liveGame.data.metadata.player2Name} (Gote)</p><p>Saved clock checkpoint: Sente {Math.ceil(liveGame.data.clockSnapshots!.at(-1)!.blackTime / 1000)}s · Gote {Math.ceil(liveGame.data.clockSnapshots!.at(-1)!.whiteTime / 1000)}s. Clocks shown here update after moves/pause.</p>
      <div className="paired-board"><CapturedPieces player="player2" captured={position.whiteHand} /><Board position={position} selectedSquare={null} legalMoves={[]} lastMove={null} onSquareClick={() => {}} pieceThemeType="kanji" /><CapturedPieces player="player1" captured={position.blackHand} /></div>
      <p className="paired-move-list">{liveGame.data.moves.join(' ') || 'No moves yet.'}</p><div className="paired-controls"><button disabled={state.running || busy} onClick={() => navigate('/game', { state: { libraryGame: liveGame.data } })}>Open match game</button><button disabled={locked || liveGame.status !== 'complete'} onClick={() => void act(() => { const library = new GameLibraryStore(); const added = library.add([{ name: liveGame.data.metadata.name ?? 'Paired game', game: liveGame.data }]); setMessage(added ? 'Game copied to Game Library.' : 'This game is already in Game Library.'); })}>Copy game to library</button><label>Game export format<select value={format} onChange={event => setFormat(event.target.value as GameFormat)}><option value="json">JSON</option><option value="kif">KIF</option><option value="csa">CSA</option></select></label><button disabled={state.running} onClick={() => void act(() => download(`shogi-paired-game.${format}`, generateGame(liveGame.data, format)))}>Export match game</button></div>
      {liveGame.data.matchup && <details><summary>This game’s launch diagnostics</summary><MatchupDetails value={liveGame.data.matchup} /></details>}
    </section>}
    <details><summary>Restore or replace paired matches</summary><p>Restore replaces all series and games. Export a backup first. Restored games never start engines automatically.</p><label>Paired matches backup<input disabled={state.running || busy} type="file" accept=".json" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void act(async () => { if (file.size > 8 * 1024 * 1024) throw new Error('Backup exceeds 8 MB.'); store.replace(await file.text()); setSelectedId(''); setGameId(''); setState({ running: false }); }); }} /></label><button disabled={state.running || busy} onClick={() => void act(() => { store.replace('{"version":1,"series":[]}'); setSelectedId(''); setGameId(''); })}>Replace with empty match archive</button></details>
    <p>Limits: 10 series, 200 retained games, 100 games per series, 8 MB. Pause before leaving. Resuming restarts processes with captured settings and clocks; engine hash/search state is not retained. Color swaps alone do not establish equal strength.</p>
    <EngineOptionsModal isOpen={optionsSide !== undefined} engine={engines.find(engine => engine.id === (optionsSide === 'A' ? a : b)) ?? null} tempOptions={optionsSide === 'A' ? aOptions : bOptions} onClose={() => setOptionsSide(undefined)} onSave={options => { if (optionsSide === 'A') setAOptions(options); else setBOptions(options); setOptionsSide(undefined); }} />
  </main>;
}
function createCurrentSfen(game: import('../utils/gameFormats').GameData): string {
  const position = Position.newBySFEN(game.position)!;
  for (const usi of game.moves) { if (usi === 'resign') break; const move = position.createMoveByUSI(usi); if (move) position.doMove(move); }
  return position.sfen;
}
