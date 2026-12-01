import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { CommandResponse } from '../types/engine';
import { analysisTransport } from '../hooks/useAnalysisSession';
import type { PairedTransport } from './pairedMatchRunner';

export const pairedTransport: PairedTransport = {
  send: analysisTransport.send,
  terminate: analysisTransport.terminate,
  listen: async (id, message, error, time) => {
    const messages = await analysisTransport.listen(id, message, error);
    try { const timing = await listen<number>(`usi-search-time::${id}`, event => time(event.payload)); return () => { timing(); messages(); }; }
    catch (error) { messages(); throw error; }
  },
  spawn: async (engineId, engine, tempOptions) => {
    const response = await invoke<CommandResponse<{ startupMessages?: string[] }>>('spawn_engine', { engineId, name: engine.name, path: engine.path, tempOptions });
    if (!response.success) throw new Error([response.message ?? 'Engine startup failed.', ...(response.data?.startupMessages ?? [])].join('\n'));
    return response.data?.startupMessages ?? [];
  },
};
