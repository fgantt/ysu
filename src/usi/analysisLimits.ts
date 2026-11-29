import { searchBudgetCommand, searchBudgetLabel, validSearchBudget, type SearchBudget } from './searchBudget';

export type AnalysisBudget = SearchBudget | { kind: 'infinite'; maxSeconds: number };
export function validAnalysisBudget(budget: AnalysisBudget): boolean {
  return !!budget && (budget.kind === 'infinite' ? Number.isInteger(budget.maxSeconds) && budget.maxSeconds >= 60 && budget.maxSeconds <= 1800 : validSearchBudget(budget));
}
export function analysisBudgetCommand(budget: AnalysisBudget): string { return budget.kind === 'infinite' ? 'go infinite' : searchBudgetCommand(budget); }
export function analysisBudgetLabel(budget: AnalysisBudget): string { return budget.kind === 'infinite' ? `Continuous · safety stop after ${budget.maxSeconds / 60} minutes` : searchBudgetLabel(budget); }
