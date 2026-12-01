import type { EngineConfig, EngineOption } from '../types/engine';

export type OptionMap = Record<string, string>;
export interface MatchupSide {
  engine: EngineConfig;
  saved: OptionMap;
  overrides: OptionMap;
  submitted: OptionMap;
  effective: OptionMap;
  optionsError?: string;
}
export interface MatchupEnvironment {
  cpuCount?: number;
  cpuSource?: string;
  memoryMiB?: number;
  memorySource?: string;
  engines?: Array<{ id: string; side: 0 | 1; executableStamp?: string; files: Array<{ option: string; path: string; status: 'file' | 'directory' | 'missing' | 'unknown' }> }>;
  error?: string;
}
export interface MatchupWarning { code: string; message: string; side?: 0 | 1 }
export interface EngineMatchup {
  version: 1; checkedAt: number; sides: [MatchupSide, MatchupSide];
  minutesPerSide: number; byoyomiInSeconds: number;
  environment: MatchupEnvironment; warnings: MatchupWarning[];
  decision?: 'as-is' | 'matched' | 'dismissed';
  launches?: Array<{ side: 0 | 1; runtimeId: string; status: 'ready' | 'failed'; messages: string[] }>;
}
export type SettingKind = 'threads' | 'hash' | 'network' | 'ponder' | 'book' | 'overhead' | 'delay';
export const settingLabels: Record<SettingKind, string> = { threads: 'Threads', hash: 'Hash (MB)', network: 'Evaluation / network', ponder: 'Pondering', book: 'Opening book', overhead: 'Move overhead (ms)', delay: 'Network delay (ms)' };
const aliases: Record<SettingKind, string[]> = {
  threads: ['Threads', 'USI_Threads'], hash: ['USI_Hash', 'Hash'], network: ['EvalFile', 'EvalDir'],
  ponder: ['USI_Ponder', 'Ponder'], book: ['USI_OwnBook', 'OwnBook', 'BookFile'],
  overhead: ['MoveOverhead'], delay: ['NetworkDelay'],
};
// Only exact known protocol names are grouped; EvalFile and EvalDir retain their distinct semantics.
export function settingOptions(side: MatchupSide, kind: SettingKind): EngineOption[] {
  return (side.engine.metadata?.options ?? []).filter(option => aliases[kind].some(name => name.toLowerCase() === option.name.toLowerCase()));
}
export function matchupSide(engine: EngineConfig, saved: OptionMap, overrides: OptionMap = {}, optionsError?: string): MatchupSide {
  const defaults = Object.fromEntries((engine.metadata?.options ?? []).flatMap(option => option.default !== undefined && option.option_type !== 'button' ? [[option.name, option.default === '<empty>' ? '' : option.default]] : []));
  const submitted = { ...saved, ...overrides };
  return JSON.parse(JSON.stringify({ engine, saved, overrides, submitted, effective: { ...defaults, ...submitted }, optionsError }));
}
export function optionSource(side: MatchupSide, name: string): string {
  if (Object.prototype.hasOwnProperty.call(side.overrides, name)) return 'per game';
  if (Object.prototype.hasOwnProperty.call(side.saved, name)) return 'saved';
  return side.effective[name] === undefined ? 'unknown' : 'advertised default';
}
function uniqueOption(side: MatchupSide, kind: SettingKind): EngineOption | undefined {
  const options = settingOptions(side, kind); return options.length === 1 ? options[0] : undefined;
}
function numeric(side: MatchupSide, kind: SettingKind): number | undefined {
  const option = uniqueOption(side, kind); const raw = option ? side.effective[option.name] : undefined;
  const value = raw !== undefined && raw.trim() !== '' ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
function checkValue(side: MatchupSide, kind: SettingKind): boolean | undefined {
  const option = uniqueOption(side, kind); if (option?.option_type !== 'check') return undefined;
  const value = side.effective[option.name]; return value === 'true' ? true : value === 'false' ? false : undefined;
}
export function matchupWarnings(sides: [MatchupSide, MatchupSide], environment: MatchupEnvironment): MatchupWarning[] {
  const warnings: MatchupWarning[] = [];
  const add = (code: string, message: string, side?: 0 | 1) => warnings.push({ code, message, ...(side === undefined ? {} : { side }) });
  sides.forEach((side, index) => {
    const which = index as 0 | 1; const name = side.engine.display_name || side.engine.name;
    if (side.optionsError) add('options-unavailable', `${name}: saved options could not be retrieved. Play as is will submit only known per-game overrides; remaining settings use engine defaults. ${side.optionsError}`, which);
    if (!side.engine.metadata?.options.length) add('metadata-unknown', `${name}: advertised options are unavailable; effective defaults and supported limits are unknown.`, which);
    if (!Object.keys(side.submitted).length) add('no-explicit-options', `${name}: no explicit options will be sent. Advertised defaults are shown where known.`, which);
    for (const [key, value] of Object.entries(side.submitted)) {
      const option = side.engine.metadata?.options.find(item => item.name === key);
      if (/[\r\n]/.test(key + value)) add('invalid-option', `${name}: ${key} contains a line break and cannot be submitted.`, which);
      else if (side.engine.metadata && !option) add('unadvertised-option', `${name}: ${key} was not advertised by this engine; acceptance is unknown.`, which);
      if (option?.option_type === 'spin' && (!Number.isInteger(Number(value)) || value.trim() === '' || (option.min !== undefined && Number(value) < Number(option.min)) || (option.max !== undefined && Number(value) > Number(option.max)))) add('option-bounds', `${name}: ${key}=${value} is outside its advertised integer limits.`, which);
    }
    for (const option of settingOptions(side, 'network')) {
      const value = side.effective[option.name];
      if (value === '' || value === '<empty>') add('empty-network', `${name}: ${option.name} is empty. External evaluation loading is unconfirmed; the engine may have embedded/default weights or a built-in fallback.`, which);
      else if (value === undefined) add('unknown-network', `${name}: ${option.name} has no known value. Evaluation loading is unconfirmed.`, which);
    }
    for (const file of environment.engines?.find(item => item.side === which)?.files ?? []) {
      if (file.status === 'missing') add('missing-evaluation', `${name}: ${file.option} points to a missing path: ${file.path}.`, which);
      if (file.status === 'unknown') add('evaluation-unavailable', `${name}: could not inspect ${file.path}; loading is unconfirmed.`, which);
      if ((file.option.toLowerCase() === 'evalfile' && file.status === 'directory') || (file.option.toLowerCase() === 'evaldir' && file.status === 'file')) add('evaluation-path-type', `${name}: ${file.option} has the wrong file/directory type: ${file.path}.`, which);
    }
  });
  for (const kind of ['threads', 'hash'] as const) {
    const a = numeric(sides[0], kind), b = numeric(sides[1], kind);
    if (a !== undefined && b !== undefined && a !== b && (Math.min(a, b) === 0 || Math.max(a, b) / Math.min(a, b) >= 2)) add(`${kind}-mismatch`, `${settingLabels[kind]} differ by at least 2× (${a} versus ${b}). This changes resource allocation; equal values do not guarantee equal strength.`);
  }
  for (const kind of ['ponder', 'book'] as const) {
    const a = checkValue(sides[0], kind), b = checkValue(sides[1], kind);
    if (a !== undefined && b !== undefined && a !== b) add(`${kind}-mismatch`, `${settingLabels[kind]} is enabled for only one engine.`);
  }
  for (const kind of ['overhead', 'delay'] as const) {
    const first = numeric(sides[0], kind), second = numeric(sides[1], kind);
    if (first !== undefined && second !== undefined && first !== second) add(`${kind}-mismatch`, `${settingLabels[kind]} differs (${first} versus ${second}); usable thinking time can differ.`);
  }
  const bookFiles = sides.map(side => settingOptions(side, 'book').filter(option => option.name.toLowerCase() === 'bookfile').map(option => side.effective[option.name] ?? 'unknown').join('|'));
  if (bookFiles[0] !== bookFiles[1]) add('book-file-mismatch', 'Opening book file configurations differ or are unknown. A configured path does not establish that a book is loaded or enabled.');
  const a = numeric(sides[0], 'threads'), b = numeric(sides[1], 'threads');
  if (a !== undefined && b !== undefined && environment.cpuCount && (a > environment.cpuCount || b > environment.cpuCount)) add('cpu-allocation', `An engine requests more threads than the reported ${environment.cpuCount} logical CPUs.`);
  // The game coordinator sends normal go commands only; enabling a Ponder option alone does not create concurrent searches.
  if (sides.some(side => checkValue(side, 'ponder') === true)) add('ponder-inactive', 'A ponder option is enabled, but this game coordinator does not send go ponder or ponderhit. Searches alternate; the sum of both thread counts does not establish CPU contention.');
  const hashes = sides.map(side => numeric(side, 'hash'));
  if (environment.memoryMiB && hashes.every(value => value !== undefined) && hashes.reduce<number>((sum, value) => sum + (value ?? 0), 0) > environment.memoryMiB / 4) add('memory-allocation', 'Combined hash allocations exceed 25% of reported physical memory. This excludes engine/evaluation overhead and is not a measure of currently free memory.');
  if (environment.error) add('environment-unavailable', environment.error);
  return warnings;
}
export interface MatchupChange { kind: 'threads' | 'hash'; value: string; names: [string, string] }
export function matchSettingsProposal(matchup: EngineMatchup): { changes: MatchupChange[]; reasons: string[] } {
  const changes: MatchupChange[] = []; const reasons: string[] = [];
  for (const kind of ['threads', 'hash'] as const) {
    const options = matchup.sides.map(side => uniqueOption(side, kind));
    if (options.some(option => !option || option.option_type !== 'spin' || option.min === undefined || option.max === undefined)) { reasons.push(`${settingLabels[kind]}: both engines must advertise a single integer option and its limits.`); continue; }
    const [a, b] = options as [EngineOption, EngineOption];
    const bounds = [a.min, b.min, a.max, b.max].map(Number);
    if (!bounds.every(Number.isSafeInteger)) { reasons.push(`${settingLabels[kind]}: invalid advertised limits.`); continue; }
    const minimum = Math.max(1, bounds[0], bounds[1]); let maximum = Math.min(bounds[2], bounds[3]);
    if (kind === 'threads' && matchup.environment.cpuCount) maximum = Math.min(maximum, matchup.environment.cpuCount);
    if (kind === 'hash' && matchup.environment.memoryMiB) maximum = Math.min(maximum, Math.floor(matchup.environment.memoryMiB / 8));
    if (minimum > maximum) { reasons.push(`${settingLabels[kind]}: no common value within both engines’ ranges and known resource limits.`); continue; }
    const current = matchup.sides.map(side => numeric(side, kind));
    const target = Math.max(minimum, Math.min(maximum, ...current.map(value => value ?? minimum)));
    if (current.some(value => value !== target)) changes.push({ kind, value: String(target), names: [a.name, b.name] });
  }
  return { changes, reasons };
}
export function applyMatchSettings(matchup: EngineMatchup): EngineMatchup {
  const proposal = matchSettingsProposal(matchup);
  const sides = matchup.sides.map((side, index) => matchupSide(side.engine, side.saved, { ...side.overrides, ...Object.fromEntries(proposal.changes.map(change => [change.names[index], change.value])) }, side.optionsError)) as [MatchupSide, MatchupSide];
  return { ...matchup, sides, warnings: matchupWarnings(sides, matchup.environment) };
}
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
}
export function matchupKey(value: EngineMatchup): string {
  const environment = { ...value.environment, engines: value.environment.engines?.map(engine => ({ ...engine, files: [...engine.files].sort((a, b) => a.option.localeCompare(b.option)) })).sort((a, b) => a.side - b.side) };
  return JSON.stringify(stable([value.sides.map(side => ({ ...side, engine: { id: side.engine.id, name: side.engine.name, path: side.engine.path, metadata: side.engine.metadata } })), value.minutesPerSide, value.byoyomiInSeconds, environment, [...value.warnings].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]));
}
export const MATCHUP_PREFERENCES_KEY = 'shogi-dismissed-matchups';
export function isMatchupDismissed(value: EngineMatchup): boolean {
  if (value.sides.some(side => side.optionsError) || value.environment.error) return false;
  try { const entries: unknown = JSON.parse(localStorage.getItem(MATCHUP_PREFERENCES_KEY) ?? '[]'); return Array.isArray(entries) && entries.includes(matchupKey(value)); } catch { return false; }
}
export function dismissMatchup(value: EngineMatchup) {
  const key = matchupKey(value); let entries: string[] = [];
  try { const parsed: unknown = JSON.parse(localStorage.getItem(MATCHUP_PREFERENCES_KEY) ?? '[]'); if (Array.isArray(parsed)) entries = parsed.filter((item): item is string => typeof item === 'string'); } catch { /* Replace only this preference. */ }
  localStorage.setItem(MATCHUP_PREFERENCES_KEY, JSON.stringify([key, ...entries.filter(item => item !== key)].slice(0, 20)));
}
export function parseMatchup(value: unknown): EngineMatchup {
  // A game record contains descriptive data only. Loading it never applies options or launches captured paths.
  const raw = JSON.stringify(value);
  if (raw.length > 2_000_000) throw new Error('Matchup settings exceed the record limit.');
  const parsed = JSON.parse(raw) as EngineMatchup;
  const map = (options: unknown) => !!options && typeof options === 'object' && !Array.isArray(options) && Object.entries(options).length <= 256 && Object.entries(options).every(([key, val]) => key.length <= 256 && typeof val === 'string' && val.length <= 4096);
  if (parsed?.version !== 1 || !Number.isFinite(parsed.checkedAt) || !Array.isArray(parsed.sides) || parsed.sides.length !== 2 || !['as-is', 'matched', 'dismissed'].includes(parsed.decision ?? '') || !Number.isFinite(parsed.minutesPerSide) || parsed.minutesPerSide <= 0 || !Number.isFinite(parsed.byoyomiInSeconds) || parsed.byoyomiInSeconds < 0 || !parsed.environment || !Array.isArray(parsed.warnings) || parsed.warnings.some(warning => !warning || typeof warning.code !== 'string' || typeof warning.message !== 'string' || (warning.side !== undefined && ![0, 1].includes(warning.side)))) throw new Error('Invalid captured engine matchup.');
  const environment = parsed.environment;
  if ([environment.cpuCount, environment.memoryMiB].some(number => number !== undefined && (typeof number !== 'number' || !Number.isFinite(number) || number <= 0)) || [environment.cpuSource, environment.memorySource, environment.error].some(message => message !== undefined && typeof message !== 'string') || (environment.engines !== undefined && (!Array.isArray(environment.engines) || environment.engines.length > 2 || environment.engines.some(engine => !engine || typeof engine.id !== 'string' || ![0, 1].includes(engine.side) || (engine.executableStamp !== undefined && engine.executableStamp !== null && typeof engine.executableStamp !== 'string') || !Array.isArray(engine.files) || engine.files.length > 16 || engine.files.some(file => !file || typeof file.option !== 'string' || typeof file.path !== 'string' || !['file', 'directory', 'missing', 'unknown'].includes(file.status)))))) throw new Error('Invalid matchup resource inspection.');
  for (const side of parsed.sides) {
    if (!side?.engine || [side.engine.id, side.engine.name, side.engine.path].some(item => typeof item !== 'string') || (side.engine.display_name !== undefined && typeof side.engine.display_name !== 'string') || !map(side.saved) || !map(side.overrides) || !map(side.submitted) || !map(side.effective) || (side.optionsError !== undefined && typeof side.optionsError !== 'string') || (side.engine.metadata && (typeof side.engine.metadata.name !== 'string' || !Array.isArray(side.engine.metadata.options) || side.engine.metadata.options.some(option => !option || typeof option.name !== 'string' || typeof option.option_type !== 'string' || (option.default !== undefined && typeof option.default !== 'string'))))) throw new Error('Invalid matchup engine settings.');
  }
  if (parsed.launches !== undefined && (!Array.isArray(parsed.launches) || parsed.launches.length > 2 || parsed.launches.some(launch => ![0, 1].includes(launch.side) || typeof launch.runtimeId !== 'string' || !['ready', 'failed'].includes(launch.status) || !Array.isArray(launch.messages) || launch.messages.length > 128 || launch.messages.some(message => typeof message !== 'string' || message.length > 4096)))) throw new Error('Invalid engine launch diagnostics.');
  return parsed;
}
