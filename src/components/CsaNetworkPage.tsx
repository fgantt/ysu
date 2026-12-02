import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import { Position } from 'tsshogi';
import type { CommandResponse, EngineConfig } from '../types/engine';
import { CsaSession, type CsaState } from '../usi/csaSession';
import { csaTransport } from '../usi/csaTransport';
import { pairedTransport } from '../usi/pairedTransport';
import { CsaGamesStore } from '../utils/csaGames';
import { savedEngineOptions } from '../utils/matchupService';
import { createGameRecord, generateGame, type GameFormat } from '../utils/gameFormats';
import { GameLibraryStore } from '../utils/gameLibrary';
import { EngineOptionsModal } from './EngineOptionsModal';
import Board from './Board';
import CapturedPieces from './CapturedPieces';
import AnalysisInstructions from './AnalysisInstructions';
import './CsaNetworkPage.css';
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function CsaNetworkPage() {
  const navigate = useNavigate(); const [store] = useState(() => new CsaGamesStore());
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [state, setState] = useState<CsaState>({ phase: 'disconnected', log: [] });
  const [host, setHost] = useState('localhost'); const [port, setPort] = useState(4081); const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [engines, setEngines] = useState<EngineConfig[]>([]); const [engineId, setEngineId] = useState(''); const [overrides, setOverrides] = useState<Record<string, string>>(); const [optionsOpen, setOptionsOpen] = useState(false);
  const [cap, setCap] = useState(5); const [reserve, setReserve] = useState(500); const [selectedId, setSelectedId] = useState(''); const [format, setFormat] = useState<GameFormat>('json');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const session = useRef<CsaSession | null>(null); const mounted = useRef(true);
  const connected = !['disconnected', 'error'].includes(state.phase);
  const locked = busy || snapshot.blocked;
  const activeGame = state.summary && state.phase === 'offered' ? state.summary.game : connected && state.game ? state.game : snapshot.archive.games.find(game => game.metadata.gameId === selectedId) ?? state.game ?? snapshot.archive.games[0];
  const position: Position | undefined = activeGame ? createGameRecord(activeGame).position.clone() : undefined;
  useEffect(() => {
    mounted.current = true;
    const current = new CsaSession(csaTransport, pairedTransport, store, value => { if (mounted.current) setState(value); }); session.current = current;
    void invoke<CommandResponse<EngineConfig[]>>('get_engines').then(response => {
      if (!mounted.current) return;
      if (!response.success || !Array.isArray(response.data)) throw new Error(response.message ?? 'Engine list unavailable.');
      const enabled = response.data.filter(engine => engine.enabled); setEngines(enabled); setEngineId(enabled[0]?.id ?? '');
    }).catch(() => { if (mounted.current) setError('Desktop engine access is unavailable. Saved records can still be inspected and exported.'); });
    return () => { mounted.current = false; session.current = null; void current.dispose(); };
  }, [store]);
  const act = async (action: () => void | Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (error) { if (mounted.current) setError(String(error)); }
    finally { if (mounted.current) setBusy(false); }
  };
  return <main className="csa-network-page">
    <header><button disabled={connected || busy} onClick={() => navigate('/')}>Home</button><h1>CSA network play</h1><button onClick={() => download('shogi-csa-games.json', store.export())}>Export CSA game archive</button></header>
    <AnalysisInstructions guide="csa" windowControls={false} />
    <p>Connect to a CSA server with an account provided for that server. Standard CSA uses unencrypted TCP; credentials are sent to the chosen server. Passwords are never saved in app storage or protocol logs. No connection starts automatically.</p>
    {error && <p role="alert">{error}</p>}{state.error && <p role="alert">{state.error}</p>}{message && <p role="status">{message}</p>}
    {snapshot.error && <p role="alert">{snapshot.error} <button disabled={connected} onClick={() => download('shogi-csa-stored.txt', store.raw())}>Export stored data</button>{!snapshot.blocked && <button disabled={connected} onClick={() => void act(() => store.retrySave())}>Retry saving CSA games</button>}</p>}
    <section><h2>Server connection</h2><div className="csa-controls">
      <label>Server host<input disabled={connected || busy} value={host} onChange={event => setHost(event.target.value)} /></label><label>Port<input disabled={connected || busy} type="number" min="1" max="65535" value={port} onChange={event => setPort(Number(event.target.value))} /></label>
      <label>Username<input disabled={connected || busy} autoComplete="off" value={username} onChange={event => setUsername(event.target.value)} /></label><label>Password<input disabled={connected || busy} type="password" autoComplete="off" value={password} onChange={event => setPassword(event.target.value)} /></label>
      <button disabled={connected || locked || !username || !password || !!snapshot.error} onClick={() => { const credentials = { host, port, username, password }; setPassword(''); void act(async () => { await session.current?.connect(credentials); }); }}>Connect and log in</button>
      <button disabled={!connected || busy} onClick={() => void act(async () => { await session.current?.disconnect(); })}>Disconnect</button>
    </div><p role="status">Connection: {state.phase}. Disconnecting during a game may forfeit it on the server; this app preserves a partial record without assuming the server’s result.</p></section>
    <section><h2>Local engine</h2><div className="csa-controls"><label>Playing engine<select disabled={busy || !['waiting', 'offered', 'disconnected', 'error'].includes(state.phase)} value={engineId} onChange={event => { setEngineId(event.target.value); setOverrides(undefined); }}><option value="">Select an installed engine</option>{engines.map(engine => <option key={engine.id} value={engine.id}>{engine.display_name || engine.name}</option>)}</select></label>
      <button disabled={busy || !engineId || !['waiting', 'offered', 'disconnected', 'error'].includes(state.phase)} onClick={() => setOptionsOpen(true)}>Local engine options</button>
      <label>Thinking cap per move (seconds)<input disabled={!['waiting', 'offered', 'disconnected', 'error'].includes(state.phase)} type="number" min="0.001" max="300" step="0.001" value={cap} onChange={event => setCap(Number(event.target.value))} /></label><label>Delivery reserve (milliseconds)<input disabled={!['waiting', 'offered', 'disconnected', 'error'].includes(state.phase)} type="number" min="0" max="10000" value={reserve} onChange={event => setReserve(Number(event.target.value))} /></label>
    </div><p>Searches use the smaller of your cap and the server allowance after reserve/rounding. This is bounded per-move analysis, with no pondering. Saved engine settings and your overrides are captured before agreement; the remote engine’s options are unknown.</p></section>
    {state.summary && <section aria-label="CSA game offer"><h2>Server game conditions</h2><p>{state.summary.gameId || '(no server game ID)'} · protocol {state.summary.version} · {state.summary.names.black} (Sente) vs {state.summary.names.white} (Gote)</p><p>You play {state.summary.localColor === 'black' ? 'Sente' : 'Gote'}; {state.summary.toMove === 'black' ? 'Sente' : 'Gote'} moves next. Declaration: {state.summary.declaration ?? 'not specified'}; move limit: {state.summary.maxMoves ?? 'not specified'}.</p>
      {(['black', 'white'] as const).map(side => { const clock = state.summary!.clocks[side]; return <p key={side}>{side === 'black' ? 'Sente' : 'Gote'} clock: {clock.unlimited ? 'unlimited' : `remaining ${state.summary!.remaining[side] / 1000}s, byoyomi ${clock.byoyomiMs / 1000}s, increment ${clock.incrementMs / 1000}s before each turn, delay ${clock.delayMs / 1000}s`}; unit {clock.unitMs}ms, minimum charge {clock.leastMs}ms, round up {clock.roundup ? 'yes' : 'no'}.</p>; })}
      <div className="csa-controls"><button disabled={locked || state.phase !== 'offered' || !engineId || !!snapshot.error} onClick={() => void act(async () => { const engine = engines.find(engine => engine.id === engineId); if (!engine) return; const options = { ...await savedEngineOptions(engine.id), ...overrides }; await session.current?.accept(engine, options, Math.round(cap * 1000), reserve); })}>Initialize engine and agree</button><button disabled={busy || state.phase !== 'offered'} onClick={() => void act(async () => { await session.current?.reject(); })}>Reject game offer</button></div>
    </section>}
    {connected && <p>{state.thinking ? 'Local engine is thinking.' : state.pending ? `Waiting for server confirmation: ${state.pending}` : 'Waiting for the server or opponent.'}</p>}
    <button disabled={busy || state.phase !== 'playing' || state.pending !== undefined || state.game?.network?.localColor !== position?.color} onClick={() => void act(async () => { await session.current?.resign(); })}>Resign on my turn</button>
    {activeGame && position && <section aria-label="CSA game inspection"><h2>{activeGame.metadata.name ?? 'Offered position'}</h2><p>Record result: {activeGame.metadata.result ?? 'ongoing'}{activeGame.network?.result ? ` · Server: ${activeGame.network.result.reason} / ${activeGame.network.result.outcome}` : ''}</p>
      {activeGame.clockSnapshots?.at(-1) && <p>Confirmed main-time checkpoint: Sente {(activeGame.clockSnapshots.at(-1)!.blackTime / 1000).toFixed(3)}s · Gote {(activeGame.clockSnapshots.at(-1)!.whiteTime / 1000).toFixed(3)}s. The server measures time and adjudicates expiry.</p>}
      <div className="csa-board"><CapturedPieces player="player2" captured={position.whiteHand} /><Board position={position} selectedSquare={null} legalMoves={[]} lastMove={null} onSquareClick={() => {}} pieceThemeType="kanji" /><CapturedPieces player="player1" captured={position.blackHand} /></div><p className="csa-moves">{activeGame.moves.join(' ') || 'No confirmed moves.'}</p>
      <div className="csa-controls"><button disabled={connected || busy} onClick={() => navigate('/game', { state: { libraryGame: activeGame } })}>Open CSA game for analysis</button><button disabled={locked || activeGame.network?.status !== 'complete'} onClick={() => void act(() => { const added = new GameLibraryStore().add([{ name: activeGame.metadata.name ?? 'CSA game', game: activeGame }]); setMessage(added ? 'CSA game copied to Game Library.' : 'This game is already in Game Library.'); })}>Copy completed game to library</button>
        <label>Record format<select value={format} onChange={event => setFormat(event.target.value as GameFormat)}><option value="json">JSON</option><option value="kif">KIF</option><option value="csa">CSA</option></select></label><button onClick={() => void act(() => download(`shogi-csa-game.${format}`, generateGame(activeGame, format)))}>Export current record</button></div>
      {activeGame.network && <details><summary>Captured server conditions and local engine settings</summary><pre>{JSON.stringify(activeGame.network, null, 2)}</pre></details>}
    </section>}
    <section><h2>Saved CSA games</h2><ul>{snapshot.archive.games.map(game => <li key={game.metadata.gameId}><strong>{game.metadata.name}</strong> · {game.network?.status} · {game.metadata.result}<button disabled={connected} onClick={() => setSelectedId(game.metadata.gameId!)}>Inspect saved CSA game</button><button disabled={connected || busy} onClick={() => void act(() => store.remove(game.metadata.gameId!))}>Remove saved CSA game</button></li>)}</ul></section>
    <details><summary>CSA protocol diagnostics</summary><p>Bounded session-only protocol log. Login commands and passwords are omitted.</p><pre>{state.log.join('\n') || 'No protocol messages.'}</pre></details>
    <details><summary>Restore or replace CSA game archive</summary><p>Restore replaces all saved CSA games. Export a backup first. Files never restore a connection or credentials.</p><label>CSA archive backup<input type="file" accept=".json" disabled={connected || busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void act(async () => { if (file.size > 8 * 1024 * 1024) throw new Error('Backup exceeds 8 MB.'); store.replace(await file.text()); setSelectedId(''); }); }} /></label><button disabled={connected || busy} onClick={() => void act(() => store.replace('{"version":1,"games":[]}'))}>Replace with empty CSA archive</button></details>
    <p>Standard CSA server protocol 1.1/1.2, with explicit offers and no automatic rematch or reconnect. Unsupported summaries are rejected. Limits: 50 games, 4096 moves per game, 8 MB. Keep external backups; disconnect before leaving.</p>
    <EngineOptionsModal isOpen={optionsOpen} engine={engines.find(engine => engine.id === engineId) ?? null} tempOptions={overrides} onClose={() => setOptionsOpen(false)} onSave={options => { setOverrides(options); setOptionsOpen(false); }} />
  </main>;
}
