import { beforeEach, describe, expect, it } from 'vitest';
import { Color, InitialPositionSFEN } from 'tsshogi';
import { matchupSide, type EngineMatchup } from './engineMatchup';
import type { EngineConfig } from '../types/engine';
import { PAIRED_MATCHES_KEY, PairedMatchesStore, matchupForLeg, pairedRoot, pairedSchedule, parsePairedLibrary, resultForWinner, seriesResults, winnerForColor } from './pairedMatches';
const engine = (id: string): EngineConfig => ({ id, name: id, display_name: id, path: `/${id}`, enabled: true, is_builtin: false, is_favorite: false, created_at: '' });
function fixture(): EngineMatchup { return { version: 1, checkedAt: 1, decision: 'as-is', sides: [matchupSide(engine('A'), { Threads: '4' }), matchupSide(engine('B'), { USI_Threads: '2' })], minutesPerSide: 1, byoyomiInSeconds: 1, environment: {}, warnings: [] }; }
beforeEach(() => localStorage.clear());
describe('paired schedules and fixed engine identities', () => {
  it('plays each opening twice per pair while preserving roots and alternating engine identities', () => {
    const roots = [InitialPositionSFEN.STANDARD, InitialPositionSFEN.HANDICAP_ROOK];
    const schedule = pairedSchedule(roots, 2);
    expect(schedule.map(game => [game.pair, game.leg, game.opening])).toEqual([[1,0,0], [1,1,0], [2,0,0], [2,1,0], [3,0,1], [3,1,1], [4,0,1], [4,1,1]]);
    expect(schedule[4].root).toBe(schedule[5].root);
    const value = fixture(); const swapped = matchupForLeg(value, 1);
    expect(swapped.sides.map(side => side.engine.id)).toEqual(['B', 'A']); expect(swapped.sides[1].submitted.Threads).toBe('4'); expect(value.sides[0].engine.id).toBe('A');
    expect(winnerForColor(1, Color.WHITE)).toBe('A'); expect(resultForWinner(1, 'A')).toBe('0-1');
  });
  it('requires playable two-king diagrams and rejects malformed or impossible setups', () => {
    expect(pairedRoot(InitialPositionSFEN.STANDARD)).toBe(InitialPositionSFEN.STANDARD);
    expect(() => pairedRoot('9/9/9/9/9/9/9/9/4K4 b - 1')).toThrow();
    expect(() => pairedRoot('invalid')).toThrow();
    expect(() => pairedRoot('4k4/9/9/9/9/9/9/4P4/4K4 w 19P 1')).toThrow();
  });
  it('keeps A/B distinct when the same configuration is used with different options', () => {
    const value = fixture(); value.sides[1] = matchupSide(value.sides[0].engine, { Threads: '1' });
    const store = new PairedMatchesStore(); const id = store.create('Experiment', [InitialPositionSFEN.STANDARD], 1, 20, value);
    const series = store.getSnapshot().library.series.find(series => series.id === id)!;
    expect(series.games[0].data.matchup?.sides.map(side => side.submitted.Threads)).toEqual(['4', '1']);
    expect(series.games[1].data.matchup?.sides.map(side => side.submitted.Threads)).toEqual(['1', '4']);
    expect(new PairedMatchesStore().getSnapshot().library).toEqual(store.getSnapshot().library);
  });
});
describe('durable match data', () => {
  it('restores running games as paused without changing completed game identities or launching work', () => {
    const store = new PairedMatchesStore(); store.create('Match', [InitialPositionSFEN.STANDARD], 1, 20, fixture());
    const series = store.getSnapshot().library.series[0]; store.updateGame(series.id, { ...series.games[0], status: 'running' });
    const restored = new PairedMatchesStore().getSnapshot().library.series[0]; expect(restored.games[0].status).toBe('paused'); expect(restored.games.map(game => game.id)).toEqual(series.games.map(game => game.id));
    expect(() => parsePairedLibrary(store.export())).not.toThrow();
  });
  it('rejects tampered schedules, settings and scored unfinished games before replacing valid data', () => {
    const store = new PairedMatchesStore(); store.create('Match', [InitialPositionSFEN.STANDARD], 1, 20, fixture()); const before = store.raw();
    const copy = JSON.parse(store.export()); copy.series[0].games.reverse(); expect(() => store.replace(JSON.stringify(copy))).toThrow('paired game'); expect(store.raw()).toBe(before);
    const changed = JSON.parse(store.export()); changed.series[0].games[0].data.matchup.sides[0].submitted.Threads = '99'; expect(() => store.replace(JSON.stringify(changed))).toThrow('frozen series');
    const unfinished = JSON.parse(store.export()); unfinished.series[0].games[0].outcome = { winner: 'A', reason: 'resignation' }; expect(() => store.replace(JSON.stringify(unfinished))).toThrow('Unfinished');
    const clocks = JSON.parse(store.export()); clocks.series[0].games[0].data.clockSnapshots[0].blackTime = -1; expect(() => store.replace(JSON.stringify(clocks))).toThrow('clock');
  });
  it('blocks damaged stored data until explicit valid replacement and retains quota-failed session data', () => {
    localStorage.setItem(PAIRED_MATCHES_KEY, '{damaged'); const store = new PairedMatchesStore(); expect(store.getSnapshot().blocked).toBe(true); expect(() => store.create('No', [InitialPositionSFEN.STANDARD], 1, 20, fixture())).toThrow(); expect(store.raw()).toBe('{damaged');
    store.replace('{"version":1,"series":[]}'); expect(store.getSnapshot().blocked).toBe(false);
    const values = new Map<string, string>(); let fail = false;
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { if (fail) throw new Error('Quota'); values.set(key, value); } };
    const other = new PairedMatchesStore(storage); other.create('First', [InitialPositionSFEN.STANDARD], 1, 20, fixture()); const before = other.raw(); fail = true;
    expect(() => other.create('Second', [InitialPositionSFEN.STANDARD], 1, 20, fixture())).toThrow('Quota'); expect(other.raw()).toBe(before); expect(JSON.parse(other.export()).series).toHaveLength(2); expect(other.getSnapshot().error).toContain('paused');
  });
  it('enforces schedule limits atomically and removes series explicitly', () => {
    const store = new PairedMatchesStore(); expect(() => store.create('Huge', [InitialPositionSFEN.STANDARD, InitialPositionSFEN.HANDICAP_ROOK], 50, 20, fixture())).toThrow('100 games'); expect(store.getSnapshot().library.series).toHaveLength(0);
    const id = store.create('Match', [InitialPositionSFEN.STANDARD], 1, 20, fixture()); expect(seriesResults(store.getSnapshot().library.series[0])).toMatchObject({ complete: 0, completePairs: 0, total: 2, aPoints: 0 }); store.removeSeries(id); expect(store.getSnapshot().library.series).toHaveLength(0);
  });
});
