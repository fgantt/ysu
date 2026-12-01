import { invoke } from '@tauri-apps/api/core';
import type { EngineConfig, CommandResponse } from '../types/engine';
import { matchupSide, matchupWarnings, settingOptions, type EngineMatchup, type MatchupSide, type MatchupEnvironment, type OptionMap } from './engineMatchup';
import type { GameSettings } from '../types';

export async function savedEngineOptions(engineId: string): Promise<OptionMap> {
  const response = await invoke<CommandResponse<OptionMap>>('get_engine_options', { engineId });
  if (!response.success || !response.data || typeof response.data !== 'object' || Array.isArray(response.data) || Object.values(response.data).some(value => typeof value !== 'string')) throw new Error(response.message ?? 'Saved engine options are unavailable.');
  return { ...response.data };
}
export async function inspectMatchup(sides: [MatchupSide, MatchupSide]): Promise<MatchupEnvironment> {
  try {
    const response = await invoke<CommandResponse<MatchupEnvironment>>('inspect_engine_matchup', { sides: sides.map((side, index) => ({ side: index, engineId: side.engine.id, paths: Object.fromEntries(settingOptions(side, 'network').map(option => [option.name, side.effective[option.name] ?? ''])) })) });
    if (!response.success || !response.data || Array.isArray(response.data) || !Array.isArray(response.data.engines)) throw new Error(response.message ?? 'Machine/file inspection is unavailable.');
    const data = response.data;
    return { ...data, cpuCount: typeof data.cpuCount === 'number' ? data.cpuCount : undefined, memoryMiB: typeof data.memoryMiB === 'number' ? data.memoryMiB : undefined };
  } catch (error) { return { error: `Machine capacity and evaluation file availability are unknown: ${String(error)}` }; }
}
export async function prepareMatchup(engines: [EngineConfig, EngineConfig], settings: GameSettings): Promise<EngineMatchup> {
  const sides = await Promise.all(engines.map(async (engine, index) => {
    const overrides = (index === 0 ? settings.player1TempOptions : settings.player2TempOptions) ?? {};
    try { return matchupSide(engine, await savedEngineOptions(engine.id), overrides); }
    catch (error) { return matchupSide(engine, {}, overrides, String(error)); }
  })) as [MatchupSide, MatchupSide];
  const environment = await inspectMatchup(sides);
  return { version: 1, checkedAt: Date.now(), sides, minutesPerSide: settings.minutesPerSide, byoyomiInSeconds: settings.byoyomiInSeconds, environment, warnings: matchupWarnings(sides, environment) };
}
