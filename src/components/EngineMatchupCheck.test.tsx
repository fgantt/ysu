import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineConfig } from '../types/engine';
import { isMatchupDismissed, matchupSide, matchupWarnings, type EngineMatchup } from '../utils/engineMatchup';
import EngineMatchupCheck from './EngineMatchupCheck';
function fixture(): EngineMatchup {
  const engine = (id: string, threads: string, name: string): EngineConfig => ({ id, name: id, display_name: id, path: `/${id}`, enabled: true, is_builtin: false, is_favorite: false, created_at: '', metadata: { name: id, options: [{ name, option_type: 'spin', default: threads, min: '1', max: '64', var: [] }] } });
  const sides: EngineMatchup['sides'] = [matchupSide(engine('First', '16', 'Threads'), {}), matchupSide(engine('Second', '1', 'USI_Threads'), {})];
  return { version: 1, checkedAt: 1, sides, environment: { cpuCount: 16 }, minutesPerSide: 30, byoyomiInSeconds: 10, warnings: matchupWarnings(sides, {}) };
}
afterEach(() => { cleanup(); localStorage.clear(); });
describe('pre-game matchup choices', () => {
  it('shows aliases and proposed values, stages matching, and only starts after the explicit play choice', () => {
    const onChoose = vi.fn(); render(<EngineMatchupCheck value={fixture()} onChoose={onChoose} />);
    expect(screen.getByText(/Set Threads and USI_Threads to 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Match settings' })); expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Play with matched settings' }));
    expect(onChoose.mock.calls[0][0].sides[0].submitted).toEqual({ Threads: '1' }); expect(onChoose.mock.calls[0][0].decision).toBe('matched');
  });
  it('keeps play-as-is, cancellation and remembered choices distinct', () => {
    const onChoose = vi.fn(); const value = fixture(); const view = render(<EngineMatchupCheck value={value} onChoose={onChoose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play as is' })); expect(onChoose.mock.calls[0][0].sides[0].submitted).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Cancel matchup' })); expect(onChoose).toHaveBeenLastCalledWith();
    fireEvent.click(screen.getByRole('button', { name: 'Don’t ask again for this pair' })); expect(isMatchupDismissed(value)).toBe(true);
    view.unmount();
  });
  it('keeps failed option retrieval visible and prevents suppressing an incomplete comparison', () => {
    const value = fixture(); value.sides[0].optionsError = 'Storage unavailable'; value.warnings = matchupWarnings(value.sides, {});
    render(<EngineMatchupCheck value={value} onChoose={vi.fn()} />);
    expect(screen.getByText(/saved options could not be retrieved/)).toBeTruthy(); expect(screen.getByRole('button', { name: 'Don’t ask again for this pair' })).toBeDisabled(); expect(screen.getByRole('button', { name: 'Match settings' })).toBeDisabled();
  });
});
