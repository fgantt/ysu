import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import type { EngineConfig } from '../types/engine';
import { pairedTransport } from './pairedTransport';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
const engine: EngineConfig = { id: 'config', name: 'Engine', display_name: 'Engine', path: '/engine', enabled: true, is_builtin: false, is_favorite: false, created_at: '' };
beforeEach(() => vi.clearAllMocks());
describe('paired native transport ownership', () => {
  it('subscribes to protocol, stderr and backend timing, and releases every listener', async () => {
    const unlisten = vi.fn(); vi.mocked(listen).mockResolvedValue(unlisten);
    const timing = vi.fn(); const cleanup = await pairedTransport.listen('pair-runtime', vi.fn(), vi.fn(), timing);
    expect(vi.mocked(listen).mock.calls.map(([name]) => name)).toEqual(['usi-message::pair-runtime', 'usi-error::pair-runtime', 'usi-search-time::pair-runtime']);
    const callback = vi.mocked(listen).mock.calls[2][1]; callback({ payload: 125, event: 'usi-search-time::pair-runtime', id: 1 }); expect(timing).toHaveBeenCalledWith(125);
    cleanup(); expect(unlisten).toHaveBeenCalledTimes(3);
  });
  it('retires earlier subscriptions if timing subscription fails', async () => {
    const unlisten = vi.fn(); vi.mocked(listen).mockResolvedValueOnce(unlisten).mockResolvedValueOnce(unlisten).mockRejectedValueOnce(new Error('Timing unavailable'));
    await expect(pairedTransport.listen('runtime', vi.fn(), vi.fn(), vi.fn())).rejects.toThrow('Timing unavailable'); expect(unlisten).toHaveBeenCalledTimes(2);
  });
  it('submits the frozen option map and retains startup failure diagnostics', async () => {
    vi.mocked(invoke).mockResolvedValue({ success: true, data: { startupMessages: ['id name Actual engine'] } });
    await expect(pairedTransport.spawn('runtime', engine, { Threads: '16' })).resolves.toEqual(['id name Actual engine']);
    expect(invoke).toHaveBeenCalledWith('spawn_engine', { engineId: 'runtime', name: 'Engine', path: '/engine', tempOptions: { Threads: '16' } });
    vi.mocked(invoke).mockResolvedValue({ success: false, message: 'Startup failed', data: { startupMessages: ['NNUE file missing'] } });
    await expect(pairedTransport.spawn('other', engine, {})).rejects.toThrow('NNUE file missing');
  });
});
