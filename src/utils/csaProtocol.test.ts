import { describe, expect, it } from 'vitest';
import { Color, Position } from 'tsshogi';
import { csaMove, networkThinkBudget, parseCsaSummary } from './csaProtocol';
import { csaOffer } from '../test/csaFixtures';
describe('CSA server summaries and clocks', () => {
  it('reconstructs legal history and charges consumed time with increment before each historical turn', () => {
    const value = parseCsaSummary(csaOffer({ history: ['+7776FU,T12', '-3334FU,T6'], time: ['Time_Unit:1sec', 'Total_Time:600', 'Increment:10', 'Delay:3'] }));
    expect(value.game.moves).toEqual(['7g7f', '3c3d']); expect(value.remaining).toEqual({ black: 598000, white: 604000 }); expect(value.toMove).toBe(Color.BLACK); expect(value.game.clockSnapshots).toHaveLength(3);
  });
  it('supports per-side units, increment, byoyomi, delay and rounding without treating them as local adjudication', () => {
    const value = parseCsaSummary(csaOffer({ local: '-', perSide: { black: ['Time_Unit:200msec', 'Total_Time:20', 'Byoyomi:5'], white: ['Total_Time:5', 'Increment:2', 'Delay:1', 'Least_Time_Per_Move:1', 'Time_Roundup:YES'] } }));
    expect(value.clocks.black).toMatchObject({ unitMs: 200, totalMs: 4000, byoyomiMs: 1000 }); expect(value.clocks.white).toMatchObject({ incrementMs: 2000, delayMs: 1000, roundup: true });
    expect(networkThinkBudget(value, { black: 4000, white: 7000 }, Color.WHITE, 10000, 500)).toBe(6500);
    expect(networkThinkBudget(value, { black: 0, white: 0 }, Color.BLACK, 5000, 500)).toBe(500);
  });
  it('caps unlimited games explicitly and preserves a one-millisecond attempt for exhausted clocks', () => {
    const unlimited = parseCsaSummary(csaOffer({ time: [] })); expect(unlimited.clocks.black.unlimited).toBe(true); expect(networkThinkBudget(unlimited, unlimited.remaining, Color.BLACK, 5000, 500)).toBe(5000);
    const finite = parseCsaSummary(csaOffer({ time: ['Total_Time:0'] })); expect(networkThinkBudget(finite, finite.remaining, Color.BLACK, 5000, 500)).toBe(1);
  });
  it('preserves a complete custom diagram, hands and starting turn', () => {
    const raw = csaOffer().map(line => line.startsWith('P2') ? line.replace('-HI', ' * ') : line === 'P+' ? 'P+00HI' : line === '+' ? '-' : line === 'To_Move:+' ? 'To_Move:-' : line);
    const value = parseCsaSummary(raw); expect(value.game.position).toContain(' w R 1'); expect(value.toMove).toBe(Color.WHITE); expect(value.game.moves).toEqual([]);
  });
  it('rejects a history beyond the retained move limit before agreement', () => {
    const cycle = ['+6968KI,T0', '-4142KI,T0', '+6869KI,T0', '-4241KI,T0'];
    expect(() => parseCsaSummary(csaOffer({ history: Array.from({ length: 4097 }, (_, index) => cycle[index % 4]) }))).toThrow('move limit');
  });
  it('rejects unsupported protocols, clocks, malformed sections and inconsistent histories', () => {
    expect(() => parseCsaSummary(csaOffer({ version: '9.0' }))).toThrow('Unsupported');
    expect(() => parseCsaSummary(csaOffer({ time: ['Total_Time:10', 'Total_Time:20'] }))).toThrow('Duplicate');
    expect(() => parseCsaSummary(csaOffer({ time: ['Time_Unit:1hour'] }))).toThrow('time unit');
    expect(() => parseCsaSummary(csaOffer({ time: ['UnknownClock:100'] }))).toThrow('unsupported clock');
    expect(() => parseCsaSummary(csaOffer().filter(line => !line.startsWith('P9')))).toThrow('nine ranks');
    expect(() => parseCsaSummary(csaOffer({ history: ['+7776FU,T1', '+7776FU,T1'] }))).toThrow();
    expect(() => parseCsaSummary(csaOffer().map(line => line === 'To_Move:+' ? 'To_Move:-' : line))).toThrow('To_Move');
  });
  it('converts legal CSA promotions and drops and rejects incorrect colors or invalid replies', () => {
    const position = Position.newBySFEN('4k4/9/2P6/9/9/9/9/9/4K4 b G 1')!;
    expect(csaMove(position, '+7372TO').usi).toBe('7c7b+'); expect(csaMove(position, '+0052KI').usi).toBe('G*5b');
    expect(() => csaMove(position, '-0052KI')).toThrow('turn'); expect(() => csaMove(position, '+9999ZZ')).toThrow();
  });
});
