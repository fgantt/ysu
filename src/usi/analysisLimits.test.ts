import { describe, expect, it } from 'vitest';
import { analysisBudgetCommand, analysisBudgetLabel, validAnalysisBudget } from './analysisLimits';
import { validSearchBudget } from './searchBudget';
describe('Dedicated search limits', () => {
  it('formats bounded limits and continuous mode without enabling infinite comparisons', () => {
    expect(analysisBudgetCommand({ kind: 'depth', value: 20 })).toBe('go depth 20');
    expect(analysisBudgetCommand({ kind: 'nodes', value: 10000 })).toBe('go nodes 10000');
    expect(analysisBudgetCommand({ kind: 'infinite', maxSeconds: 300 })).toBe('go infinite');
    expect(analysisBudgetLabel({ kind: 'infinite', maxSeconds: 300 })).toContain('safety stop after 5 minutes');
    expect(validSearchBudget({ kind: 'infinite', maxSeconds: 300 } as never)).toBe(false);
  });
  it.each([{ kind: 'depth', value: 0 }, { kind: 'depth', value: 101 }, { kind: 'nodes', value: 1.5 }, { kind: 'nodes', value: 1000000001 }, { kind: 'infinite', maxSeconds: 59 }, { kind: 'infinite', maxSeconds: 1801 }, { kind: 'infinite', maxSeconds: Infinity }])('rejects invalid limits: %j', budget => {
    expect(validAnalysisBudget(budget as never)).toBe(false);
  });
});
