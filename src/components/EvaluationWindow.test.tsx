import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emitTo } from '@tauri-apps/api/event';
import { EvaluationWindow } from './EvaluationWindow';
import { EVALUATION_ACTION_EVENT } from './EvaluationHost';

const payload = vi.hoisted(() => ({ points: [{ ply: 1, score: 120, engineId: 'review' }], workspace: {
  key: 'captured-review', source: 'review' as const, hasReview: true, selectedPly: 1,
  record: { initialSfen: 'unused', moves: ['7g7f'] },
} }));
vi.mock('@tauri-apps/api/event', () => ({ emitTo: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ close: vi.fn() }) }));
vi.mock('../hooks/useDynamicTheme', () => ({ useDynamicTheme: () => {} }));
vi.mock('../hooks/useSecondaryWindow', () => ({ useSecondaryWindow: () => payload, readSecondaryWindowPayload: (_key: string, value: unknown) => value, returnSecondaryWindow: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

it('sends native graph navigation and source changes with the captured snapshot', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  render(<EvaluationWindow />);
  fireEvent.click(screen.getByRole('button', { name: 'Inspect position 1: 120 cp' }));
  expect(emitTo).toHaveBeenLastCalledWith('main', EVALUATION_ACTION_EVENT, { type: 'select', ply: 1, snapshot: 'captured-review' });
  fireEvent.change(screen.getByLabelText('Evaluation source'), { target: { value: 'game' } });
  expect(emitTo).toHaveBeenLastCalledWith('main', EVALUATION_ACTION_EVENT, { type: 'source', source: 'game', snapshot: 'captured-review' });
});
