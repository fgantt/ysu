import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import type { EngineConfig } from '../types/engine';
import { prepareMatchup, savedEngineOptions } from './matchupService';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const engine: EngineConfig = { id: 'config', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, is_favorite: false, created_at: '', metadata: { name: 'Reported engine', options: [{ name: 'Threads', default: '1', option_type: 'spin', min: '1', max: '16', var: [] }] } };
const settings = { player1Type: 'ai' as const, player2Type: 'ai' as const, minutesPerSide: 30, byoyomiInSeconds: 10, player1TempOptions: { Threads: '4' } };
beforeEach(() => vi.mocked(invoke).mockImplementation(async command => ({ success: true, data: command === 'get_engine_options' ? { Threads: '8', Hash: '128' } : { cpuCount: 16, memoryMiB: 8192, engines: [] } })));
describe('engine settings preflight', () => {
  it('retrieves saved options using configuration ids and freezes saved-plus-per-game options', async () => {
    const value = await prepareMatchup([engine, engine], settings);
    expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'get_engine_options').map(([, args]) => args)).toEqual([{ engineId: 'config' }, { engineId: 'config' }]);
    expect(value.sides.map(side => side.submitted)).toEqual([{ Threads: '4', Hash: '128' }, { Threads: '8', Hash: '128' }]);
    settings.player1TempOptions.Threads = '2'; expect(value.sides[0].submitted.Threads).toBe('4'); settings.player1TempOptions.Threads = '4';
  });
  it('distinguishes retrieval failure from intentional defaults and makes unknown machine/file information explicit', async () => {
    vi.mocked(invoke).mockResolvedValue({ success: false, message: 'Unavailable' });
    await expect(savedEngineOptions(engine.id)).rejects.toThrow('Unavailable');
    const value = await prepareMatchup([engine, engine], settings);
    expect(value.sides[0].optionsError).toContain('Unavailable'); expect(value.sides[0].submitted).toEqual({ Threads: '4' });
    expect(value.environment.error).toContain('unknown'); expect(value.warnings.map(warning => warning.code)).toContain('options-unavailable');
  });
});
