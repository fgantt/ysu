import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { EngineOptionsModal } from './EngineOptionsModal';
import StartGameModal from './StartGameModal';
import { saveNewGameSettings } from '../utils/persistence';
import type { EngineConfig } from '../types/engine';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const engine = (id: string, options: Array<{ name: string; value: string }>): EngineConfig => ({
  id, name: id, display_name: id, path: `/engines/${id}`, is_builtin: false, is_favorite: false, enabled: true,
  created_at: '2026-01-01T00:00:00Z',
  metadata: { name: id, author: 'test', options: options.map(({ name, value }) => ({ name, option_type: 'spin', default: value, min: '1', max: '1024', var: [] })) },
} as unknown as EngineConfig);

const standard = engine('standard-threads', [{ name: 'Threads', value: '4' }]);
const other = engine('other-engine', [{ name: 'USI_Threads', value: '16' }]);

beforeEach(() => {
  localStorage.clear();
  vi.mocked(invoke).mockImplementation(async command => ({
    success: true,
    data: command === 'get_engines' ? [standard, other] : command === 'get_engine_options' ? {} : standard,
  }));
});

describe('engine options', () => {
  it('shows only the thread option that the engine understands', async () => {
    render(<EngineOptionsModal isOpen engine={standard} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Threads')).toBeTruthy());
    expect(screen.queryByText('USI_Threads')).toBeNull();
  });

  it('drops per-game options when a different engine is chosen', async () => {
    saveNewGameSettings({
      player1Type: 'human', player2Type: 'ai', player1EngineId: null, player2EngineId: standard.id,
      minutesPerSide: 30, byoyomiInSeconds: 10, initialSfen: '', selectedCannedPosition: 'Standard',
      isInitialPositionCollapsed: true, player1TempOptions: null, player2TempOptions: { Threads: '8' },
    });
    const start = vi.fn();
    const { container } = render(<StartGameModal isOpen onClose={vi.fn()} onStartGame={start} />);
    await waitFor(() => expect(container.querySelector('select.engine-select')).toBeTruthy());
    fireEvent.change(container.querySelector('select.engine-select')!, { target: { value: other.id } });
    fireEvent.submit(container.querySelector('form')!);
    expect(start.mock.calls[0][0]).toMatchObject({ player2EngineId: other.id });
    expect(start.mock.calls[0][0].player2TempOptions).toBeUndefined();
  });
});
