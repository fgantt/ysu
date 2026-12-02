import { beforeEach, describe, expect, it } from 'vitest';
import { csaFixtureGame } from '../test/csaFixtures';
import { CSA_GAMES_KEY, CsaGamesStore, parseCsaGames } from './csaGames';
import { parseJSON } from './gameFormats';
beforeEach(() => localStorage.clear());
describe('portable CSA records and archive', () => {
  it('restores active captures as disconnected records and strips unrecognized login fields', () => {
    const store = new CsaGamesStore(); const game = csaFixtureGame(); store.save(game);
    expect(new CsaGamesStore().getSnapshot().archive.games[0].network?.status).toBe('interrupted');
    const raw = JSON.parse(JSON.stringify(game)); raw.network.password = 'not-a-stored-login'; raw.network.username = 'not-a-stored-login';
    const parsed = parseJSON(JSON.stringify(raw)); expect(parsed.success).toBe(true); expect(JSON.stringify(parsed.data)).not.toContain('not-a-stored-login');
  });
  it('validates game identity, result/capture agreement and clocks before replacing saved data', () => {
    const store = new CsaGamesStore(); const game = csaFixtureGame(); store.save(game); const before = store.raw();
    const invalid = JSON.parse(store.export()); invalid.games[0].network.status = 'complete'; invalid.games[0].network.result = { reason: '#RESIGN', outcome: 'win' };
    expect(() => store.replace(JSON.stringify(invalid))).toThrow('disagree'); expect(store.raw()).toBe(before);
    const clocks = JSON.parse(store.export()); clocks.games[0].clockSnapshots[0].blackTime = -1; expect(() => parseCsaGames(JSON.stringify(clocks))).toThrow('clock');
    game.network!.status = 'complete'; game.network!.result = { reason: '#RESIGN', outcome: 'win' }; game.metadata.result = '1-0'; store.save(game); expect(() => parseCsaGames(store.export())).not.toThrow();
  });
  it('preserves damaged original bytes and failed-write session data for export', () => {
    localStorage.setItem(CSA_GAMES_KEY, '{damaged'); const store = new CsaGamesStore(); expect(store.getSnapshot().blocked).toBe(true); expect(() => store.save(csaFixtureGame())).toThrow(); expect(store.raw()).toBe('{damaged');
    store.replace('{"version":1,"games":[]}'); expect(store.getSnapshot().blocked).toBe(false);
    let fail = false; const data = new Map<string, string>(); const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { if (fail) throw new Error('Quota'); data.set(key, value); } };
    const other = new CsaGamesStore(storage); other.save(csaFixtureGame()); const before = other.raw(); fail = true;
    expect(() => other.save(csaFixtureGame('second'))).toThrow('Quota'); expect(other.raw()).toBe(before); expect(JSON.parse(other.export()).games).toHaveLength(2); expect(other.getSnapshot().error).toContain('Export');
  });
  it('requires removing old captures at capacity and keeps restore data-only', () => {
    const store = new CsaGamesStore(); for (let i = 0; i < 50; i++) store.save(csaFixtureGame(`game-${i}`));
    expect(() => store.assertReady()).toThrow('limit 50'); store.remove('game-0'); expect(() => store.assertReady()).not.toThrow();
    const restored = new CsaGamesStore(); restored.replace(store.export()); expect(restored.getSnapshot().archive.games).toHaveLength(49);
  });
});
