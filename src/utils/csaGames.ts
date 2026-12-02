import { parseJSON, type GameData } from './gameFormats';
export const CSA_GAMES_KEY = 'shogi-csa-network-games';
export interface CsaGames { version: 1; games: GameData[] }
export interface CsaGamesSnapshot { archive: CsaGames; blocked: boolean; error?: string }
const maxBytes = 8 * 1024 * 1024;
export function parseCsaGames(raw: string): CsaGames {
  if (new Blob([raw]).size > maxBytes) throw new Error('CSA archive exceeds 8 MB.');
  const value = JSON.parse(raw) as CsaGames;
  if (value?.version !== 1 || !Array.isArray(value.games) || value.games.length > 50) throw new Error('Invalid CSA game archive.');
  const ids = new Set<string>();
  const games = value.games.map(item => {
    const parsed = parseJSON(JSON.stringify(item));
    const game = parsed.data;
    if (!parsed.success || !game?.network || !game.metadata.gameId || ids.has(game.metadata.gameId) || game.moves.length > 4096) throw new Error(parsed.error ?? 'Invalid CSA game capture.');
    ids.add(game.metadata.gameId);
    if (game.network.status === 'playing') game.network = { ...game.network, status: 'interrupted', diagnostics: [...game.network.diagnostics, 'Restored as a disconnected record; reconnection is always explicit.'].slice(-128) };
    if (game.network.status !== 'complete' && game.metadata.result && game.metadata.result !== 'ongoing') throw new Error('Unfinished CSA capture carries a scored result.');
    if (game.network.status === 'complete') {
      const outcome = game.network.result?.outcome;
      const localBlack = game.network.localColor === 'black';
      const expected = outcome === 'draw' ? '1/2-1/2' : outcome === 'win' ? localBlack ? '1-0' : '0-1' : outcome === 'lose' ? localBlack ? '0-1' : '1-0' : 'ongoing';
      if (!outcome || outcome === 'interrupted' || game.metadata.result !== expected) throw new Error('CSA result and server capture disagree.');
    }
    if (!Array.isArray(game.clockSnapshots) || game.clockSnapshots.length !== game.moves.filter(move => move !== 'resign').length + 1 || game.clockSnapshots.some(clock => !clock || [clock.blackTime, clock.whiteTime].some(time => typeof time !== 'number' || !Number.isFinite(time) || time < 0 || time > 604800000))) throw new Error('Invalid CSA clock checkpoints.');
    return game;
  });
  return { version: 1, games };
}
export class CsaGamesStore {
  private snapshot: CsaGamesSnapshot;
  private listeners = new Set<() => void>();
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    try { const raw = storage.getItem(CSA_GAMES_KEY); this.snapshot = { archive: raw ? parseCsaGames(raw) : { version: 1, games: [] }, blocked: false }; }
    catch (error) { this.snapshot = { archive: { version: 1, games: [] }, blocked: true, error: `Saved CSA games could not be read: ${String(error)}. Export stored data before replacing it.` }; }
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private publish(snapshot: CsaGamesSnapshot) { this.snapshot = snapshot; this.listeners.forEach(listener => listener()); }
  assertReady() { if (this.snapshot.blocked || this.snapshot.error || this.snapshot.archive.games.length >= 50) throw new Error('Repair storage or export/remove older games before accepting another game (limit 50).'); }
  private write(archive: CsaGames) {
    if (this.snapshot.blocked) throw new Error('Export and replace unreadable CSA storage first.');
    const raw = JSON.stringify(archive);
    if (archive.games.length > 50 || new Blob([raw]).size > maxBytes) throw new Error('CSA game archive limit reached: 50 games, 8 MB.');
    try { this.storage.setItem(CSA_GAMES_KEY, raw); this.publish({ archive, blocked: false }); }
    catch (error) { this.publish({ archive, blocked: false, error: `CSA progress could not be saved: ${String(error)}. Export session data before leaving.` }); throw error; }
  }
  save(game: GameData) { this.write({ version: 1, games: [JSON.parse(JSON.stringify(game)), ...this.snapshot.archive.games.filter(item => item.metadata.gameId !== game.metadata.gameId)] }); }
  remove(id: string) { this.write({ version: 1, games: this.snapshot.archive.games.filter(game => game.metadata.gameId !== id) }); }
  export() { return JSON.stringify(this.snapshot.archive); }
  raw() { return this.storage.getItem(CSA_GAMES_KEY) ?? ''; }
  retrySave() { this.write(this.snapshot.archive); }
  replace(raw: string) { const archive = parseCsaGames(raw); this.storage.setItem(CSA_GAMES_KEY, JSON.stringify(archive)); this.publish({ archive, blocked: false }); }
}
