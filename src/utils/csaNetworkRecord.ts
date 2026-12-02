import type { EngineConfig } from '../types/engine';
export interface CsaNetworkRecord {
  version: 1; host: string; port: number; serverGameId: string; protocol: string; localColor: 'black' | 'white';
  engine: EngineConfig; options: Record<string, string>; summary: string[];
  capMs: number; reserveMs: number; startedAt: number;
  status: 'playing' | 'complete' | 'interrupted';
  result?: { reason: string; outcome: 'win' | 'lose' | 'draw' | 'censored' | 'interrupted' };
  diagnostics: string[];
}
export function parseCsaCapture(raw: unknown): CsaNetworkRecord {
  if (!raw || JSON.stringify(raw).length > 2_000_000) throw new Error('Invalid or oversized CSA network capture.');
  const value = raw as CsaNetworkRecord;
  const text = (item: unknown, max = 4096): item is string => typeof item === 'string' && item.length <= max;
  if (value.version !== 1 || !text(value.host, 253) || !Number.isInteger(value.port) || value.port < 1 || value.port > 65535 || !text(value.serverGameId, 256) || !text(value.protocol, 16) || !['black', 'white'].includes(value.localColor) || !value.engine || ![value.engine.id, value.engine.name, value.engine.path].every(item => text(item)) || (value.engine.display_name !== undefined && !text(value.engine.display_name)) || (value.engine.metadata && (!text(value.engine.metadata.name) || (value.engine.metadata.author !== undefined && !text(value.engine.metadata.author)) || !Array.isArray(value.engine.metadata.options))) || !value.options || typeof value.options !== 'object' || Array.isArray(value.options) || Object.entries(value.options).length > 256 || Object.entries(value.options).some(([key, item]) => !text(key, 256) || !text(item)) || !Array.isArray(value.summary) || value.summary.length > 5000 || !value.summary.every(item => text(item, 8192)) || !Number.isFinite(value.startedAt) || !Number.isFinite(value.capMs) || value.capMs < 1 || value.capMs > 300000 || !Number.isFinite(value.reserveMs) || value.reserveMs < 0 || value.reserveMs > 10000 || !['playing', 'complete', 'interrupted'].includes(value.status) || !Array.isArray(value.diagnostics) || value.diagnostics.length > 128 || !value.diagnostics.every(item => text(item)) || (value.result && (!text(value.result.reason, 128) || !['win', 'lose', 'draw', 'censored', 'interrupted'].includes(value.result.outcome)))) throw new Error('Invalid CSA network provenance.');
  // Whitelist the capture; never restore login fields, sockets or pending commands from a file.
  return { version: 1, host: value.host, port: value.port, serverGameId: value.serverGameId, protocol: value.protocol, localColor: value.localColor, engine: JSON.parse(JSON.stringify(value.engine)), options: { ...value.options }, summary: [...value.summary], capMs: value.capMs, reserveMs: value.reserveMs, startedAt: value.startedAt, status: value.status, result: value.result ? { ...value.result } : undefined, diagnostics: [...value.diagnostics] };
}
