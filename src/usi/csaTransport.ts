import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { CommandResponse } from '../types/engine';
export interface CsaCredentials { host: string; port: number; username: string; password: string }
export interface CsaSocketEvent { kind: 'connected' | 'line' | 'error' | 'disconnected'; line?: string; message?: string }
export interface CsaTransport {
  listen(id: string, callback: (event: CsaSocketEvent) => void): Promise<() => void>;
  connect(id: string, request: CsaCredentials): Promise<void>;
  send(id: string, line: string): Promise<void>;
  disconnect(id: string): Promise<void>;
}
async function command(name: string, args: Record<string, unknown>) {
  const response = await invoke<CommandResponse>(name, args);
  if (!response.success) throw new Error(response.message ?? 'CSA connection command failed.');
}
export const csaTransport: CsaTransport = {
  listen: async (id, callback) => listen<CsaSocketEvent>(`csa-network::${id}`, event => callback(event.payload)),
  connect: async (connectionId, request) => command('csa_connect', { request: { connectionId, ...request } }),
  send: async (connectionId, line) => command('csa_send', { connectionId, line }),
  disconnect: async connectionId => command('csa_disconnect', { connectionId }),
};
