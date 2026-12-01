import { useEffect, useRef, useState } from 'react';
import { applyMatchSettings, dismissMatchup, matchSettingsProposal, optionSource, settingLabels, settingOptions, type EngineMatchup, type SettingKind } from '../utils/engineMatchup';
import AnalysisInstructions from './AnalysisInstructions';
import './EngineMatchupCheck.css';

export function MatchupDetails({ value }: { value: EngineMatchup }) {
  const settings = Object.keys(settingLabels) as SettingKind[];
  return <>
    <p>{value.minutesPerSide} minutes per side + {value.byoyomiInSeconds}s byoyomi. Logical CPUs: {value.environment.cpuCount ?? 'unknown'} ({value.environment.cpuSource ?? 'unavailable'}). Physical memory: {value.environment.memoryMiB ? `${value.environment.memoryMiB} MiB` : 'unknown'} ({value.environment.memorySource ?? 'unavailable'}).</p>
    <p>Searches alternate; this coordinator does not ponder. Equal resources do not guarantee equal strength. Configured paths and submitted options do not confirm that weights were loaded or options accepted.</p>
    <div className="matchup-table"><table><thead><tr><th>Setting</th>{value.sides.map((side, index) => <th key={index}>{index === 0 ? 'Sente' : 'Gote'}: {side.engine.display_name || side.engine.name}</th>)}</tr></thead><tbody>
      {settings.map(kind => {
        const values = value.sides.map(side => settingOptions(side, kind).map(option => side.effective[option.name] ?? 'unknown').join('|'));
        return <tr key={kind} className={values[0] !== values[1] ? 'matchup-difference' : ''}><th>{settingLabels[kind]}</th>{value.sides.map((side, index) => <td key={index}>{settingOptions(side, kind).length ? settingOptions(side, kind).map(option => <div key={option.name}><code>{option.name}</code>: {side.effective[option.name] === '' ? '(empty)' : side.effective[option.name] ?? 'unknown'} <small>({optionSource(side, option.name)})</small></div>) : 'Not advertised / unknown'}</td>)}</tr>;
      })}
    </tbody></table></div>
    {value.warnings.length > 0 && <ul className="matchup-warnings">{value.warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul>}
    {value.environment.engines?.map((engine, index) => <ul key={index}>{engine.files.map(file => <li key={file.option}>{engine.side === 0 ? 'Sente' : 'Gote'}: {file.option} → {file.path}: {file.status}; loading unconfirmed.</li>)}</ul>)}
    {value.sides.map((side, index) => <details key={index}><summary>{index === 0 ? 'Sente' : 'Gote'} identity and submitted settings</summary><p>{side.engine.metadata?.name ?? 'Reported identity unknown'} · {side.engine.metadata?.author ?? 'Author unknown'}</p><p>{side.engine.path}</p><pre>{JSON.stringify({ advertisedOptions: side.engine.metadata?.options, saved: side.saved, perGame: side.overrides, submitted: side.submitted, effectiveWithAdvertisedDefaults: side.effective }, null, 2)}</pre></details>)}
    {value.launches?.map(launch => <details key={launch.side} open={launch.status === 'failed'}><summary>{launch.side === 0 ? 'Sente' : 'Gote'} launch: {launch.status}</summary><p>Runtime: {launch.runtimeId}</p><pre>{launch.messages.join('\n') || 'No startup diagnostics were reported.'}</pre></details>)}
  </>;
}
export default function EngineMatchupCheck({ value, onChoose }: { value: EngineMatchup; onChoose: (value?: EngineMatchup) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const choose = useRef(onChoose); choose.current = onChoose;
  useEffect(() => {
    heading.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') choose.current(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);
  const [draft, setDraft] = useState(value);
  const [matched, setMatched] = useState(false);
  const [error, setError] = useState('');
  const proposal = matchSettingsProposal(draft);
  const invalid = draft.warnings.some(warning => warning.code === 'invalid-option' || warning.code === 'option-bounds');
  return <div className="settings-overlay matchup-overlay"><section role="dialog" aria-modal="true" aria-labelledby="matchup-title" className="settings-panel matchup-check">
    <h2 ref={heading} tabIndex={-1} id="matchup-title">Check engine matchup settings</h2>
    <AnalysisInstructions guide="matchup" windowControls={false} />
    <MatchupDetails value={draft} />
    <h3>Proposed resource adjustments</h3>
    {proposal.changes.length ? <ul>{proposal.changes.map(change => <li key={change.kind}>Set {change.names[0]} and {change.names[1]} to {change.value} {change.kind === 'hash' ? 'MB' : 'threads'} for this game.</li>)}</ul> : <p>No resource changes are proposed.</p>}
    {proposal.reasons.map(reason => <p key={reason}>{reason}</p>)}
    <p>Matching changes threads and hash only. Evaluation files, books, pondering and timing differences remain visible. To edit those options, cancel and use Engine Options in New Game. No compatible network file is assumed from its filename.</p>
    {error && <p role="alert">{error}</p>}
    <div className="matchup-actions">
      <button disabled={!proposal.changes.length || draft.sides.some(side => side.optionsError)} onClick={() => { setDraft(applyMatchSettings(draft)); setMatched(true); }}>Match settings</button>
      {matched && <button onClick={() => { setDraft(value); setMatched(false); }}>Undo resource adjustments</button>}
      <button disabled={invalid} onClick={() => onChoose({ ...draft, decision: matched ? 'matched' : 'as-is' })}>{matched ? 'Play with matched settings' : 'Play as is'}</button>
      <button disabled={invalid || matched || draft.sides.some(side => side.optionsError) || !!draft.environment.error} onClick={() => {
        try { dismissMatchup(draft); onChoose({ ...draft, decision: 'dismissed' }); } catch (cause) { setError(`Preference could not be saved: ${String(cause)}`); }
      }}>Don’t ask again for this pair</button>
      <button onClick={() => onChoose()}>Cancel matchup</button>
    </div>
  </section></div>;
}
