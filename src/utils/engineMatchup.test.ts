import { beforeEach, describe, expect, it } from 'vitest';
import type { EngineConfig, EngineOption } from '../types/engine';
import { applyMatchSettings, dismissMatchup, isMatchupDismissed, matchupKey, matchupSide, matchupWarnings, matchSettingsProposal, optionSource, parseMatchup, type EngineMatchup } from './engineMatchup';
import { InitialPositionSFEN } from 'tsshogi';
import { parseJSON } from './gameFormats';
const spin = (name: string, value: string, min = '1', max = '1024'): EngineOption => ({ name, default: value, option_type: 'spin', min, max, var: [] });
export const matchupEngine = (id: string, options: EngineOption[]): EngineConfig => ({ id, name: id, display_name: id, path: `/${id}/engine`, enabled: true, is_builtin: false, is_favorite: false, created_at: '', metadata: { name: id, options } });
export function matchupFixture(): EngineMatchup {
  const first = matchupEngine('first', [spin('Threads', '16'), spin('USI_Hash', '256'), { name: 'EvalFile', default: '', option_type: 'string', var: [] }]);
  const second = matchupEngine('second', [spin('USI_Threads', '1'), spin('Hash', '16')]);
  const sides: EngineMatchup['sides'] = [matchupSide(first, { Threads: '8' }), matchupSide(second, {})];
  const environment = { cpuCount: 8, memoryMiB: 8192, cpuSource: 'test capacity', memorySource: 'test physical memory' };
  return { version: 1, checkedAt: 1, sides, environment, minutesPerSide: 10, byoyomiInSeconds: 5, warnings: matchupWarnings(sides, environment), decision: 'as-is' };
}
beforeEach(() => localStorage.clear());
describe('effective engine matchup settings', () => {
  it('merges defaults, saved settings and overrides while distinguishing their sources', () => {
    const engine = matchupFixture().sides[0].engine;
    const side = matchupSide(engine, { Threads: '4', Other: 'retained' }, { Threads: '2' });
    expect(side.effective).toMatchObject({ Threads: '2', USI_Hash: '256', EvalFile: '' }); expect(side.submitted).toEqual({ Threads: '2', Other: 'retained' });
    expect(optionSource(side, 'Threads')).toBe('per game'); expect(optionSource(side, 'Other')).toBe('saved'); expect(optionSource(side, 'USI_Hash')).toBe('advertised default');
    expect(optionSource(side, 'missing')).toBe('unknown');
    expect(matchupSide(engine, { Threads: '4' }, {}).submitted.Threads).toBe('4');
  });
  it('flags substantial resource mismatches, empty networks and no explicit options without claiming missing embedded weights', () => {
    const value = matchupFixture();
    expect(value.warnings.map(warning => warning.code)).toEqual(expect.arrayContaining(['threads-mismatch', 'hash-mismatch', 'empty-network', 'no-explicit-options']));
    expect(value.warnings.find(warning => warning.code === 'empty-network')?.message).toContain('embedded/default weights');
    const side = matchupSide(matchupEngine('embedded', []), {});
    expect(matchupWarnings([side, side], {}).some(warning => warning.code === 'empty-network')).toBe(false);
  });
  it('distinguishes missing files, wrong path types and uninspectable paths for two configurations of the same engine', () => {
    const value = matchupFixture(); value.sides[1] = matchupSide(value.sides[0].engine, {}, { EvalFile: 'different.nnue' });
    value.environment.engines = [{ id: 'first', side: 0, files: [{ option: 'EvalFile', path: '/missing', status: 'missing' }] }, { id: 'first', side: 1, files: [{ option: 'EvalFile', path: '/directory', status: 'directory' }] }];
    const warnings = matchupWarnings(value.sides, value.environment);
    expect(warnings.find(warning => warning.code === 'missing-evaluation')?.side).toBe(0); expect(warnings.find(warning => warning.code === 'evaluation-path-type')?.side).toBe(1);
  });
  it('shows pondering as inactive for this coordinator rather than claiming concurrent CPU use from summed threads', () => {
    const value = matchupFixture();
    value.sides = value.sides.map(side => matchupSide({ ...side.engine, metadata: { name: side.engine.name, options: [...side.engine.metadata!.options, { name: 'USI_Ponder', default: 'true', option_type: 'check', var: [] }] } }, { [side.engine.metadata!.options[0].name]: '8' })) as EngineMatchup['sides'];
    const warnings = matchupWarnings(value.sides, { cpuCount: 8 });
    expect(warnings.some(warning => warning.code === 'ponder-inactive')).toBe(true); expect(warnings.some(warning => warning.code === 'cpu-allocation')).toBe(false);
  });
  it('keeps book and time differences visible and rejects out-of-range or multiline options', () => {
    const first = matchupEngine('a', [spin('Threads', '1', '1', '4'), spin('MoveOverhead', '50'), { name: 'OwnBook', default: 'true', option_type: 'check', var: [] }]);
    const second = matchupEngine('b', [spin('MoveOverhead', '100'), { name: 'USI_OwnBook', default: 'false', option_type: 'check', var: [] }]);
    expect(matchupWarnings([matchupSide(first, {}, { Threads: '99', EvalFile: 'bad\nquit' }), matchupSide(second, {})], {}).map(warning => warning.code)).toEqual(expect.arrayContaining(['option-bounds', 'invalid-option', 'book-mismatch', 'overhead-mismatch']));
  });
});
describe('reviewable resource matching and preferences', () => {
  it('proposes common values with original aliases without modifying saved engine configurations', () => {
    const value = matchupFixture(); const before = JSON.stringify(value);
    expect(matchSettingsProposal(value).changes).toEqual([{ kind: 'threads', value: '1', names: ['Threads', 'USI_Threads'] }, { kind: 'hash', value: '16', names: ['USI_Hash', 'Hash'] }]);
    const adjusted = applyMatchSettings(value); expect(adjusted.sides[0].submitted).toEqual({ Threads: '1', USI_Hash: '16' });
    expect(adjusted.warnings.some(warning => warning.code === 'empty-network')).toBe(true); expect(JSON.stringify(value)).toBe(before);
    expect(adjusted.sides[0].saved.Threads).toBe('8');
  });
  it('refuses nonoverlapping ranges, ambiguous aliases and infeasible minimum resource allocations', () => {
    const value = matchupFixture(); value.sides[0].engine.metadata!.options[0].min = '32'; value.sides[0].engine.metadata!.options[0].max = '64';
    expect(matchSettingsProposal(value).reasons.join()).toContain('no common value');
    value.sides[1].engine.metadata!.options.push(spin('Threads', '1'));
    expect(matchSettingsProposal(value).reasons.join()).toContain('single integer option');
    value.environment.memoryMiB = 4; expect(matchSettingsProposal(value).changes).toHaveLength(0);
  });
  it('remembers exact comparisons and invalidates when options, identity, clocks, capacity or file state changes', () => {
    const value = matchupFixture(); dismissMatchup(value); expect(isMatchupDismissed({ ...value, checkedAt: 100 })).toBe(true);
    for (const change of [
      (copy: EngineMatchup) => { copy.sides[0].effective.Threads = '2'; },
      (copy: EngineMatchup) => { copy.sides[0].engine.path = '/new'; },
      (copy: EngineMatchup) => { copy.minutesPerSide = 30; },
      (copy: EngineMatchup) => { copy.environment.cpuCount = 4; },
      (copy: EngineMatchup) => { copy.environment.engines = [{ id: 'first', side: 0, executableStamp: 'new', files: [] }]; },
    ]) { const copy = structuredClone(value); change(copy); expect(isMatchupDismissed(copy)).toBe(false); }
    expect(isMatchupDismissed({ ...value, environment: { ...value.environment, error: 'failed' } })).toBe(false);
  });
  it('ignores HashMap/object ordering in stable comparison keys', () => {
    const value = matchupFixture(); value.sides[0].saved = { Hash: '1', Threads: '2' }; const copy = structuredClone(value); copy.sides[0].saved = { Threads: '2', Hash: '1' };
    expect(matchupKey(value)).toBe(matchupKey(copy));
  });
  it('round-trips portable descriptive data and rejects malformed settings and resource inspections', () => {
    const value = matchupFixture();
    const game = { position: InitialPositionSFEN.STANDARD, moves: [], metadata: {}, matchup: value };
    expect(parseJSON(JSON.stringify(game)).data?.matchup).toEqual(value);
    expect(() => parseMatchup({ ...value, environment: { engines: 'bad' } })).toThrow('resource inspection');
    expect(parseJSON(JSON.stringify({ ...game, matchup: { ...value, sides: [] } })).success).toBe(false);
  });
});
