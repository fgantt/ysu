import { useMemo, useState } from 'react';
import type { StudyLibrary } from '../utils/studyLibrary';
import { indexStudyPositions, savedContinuations, searchStudyPositions, type ExplorerAction, type IndexedPosition } from '../utils/positionExplorer';
import { analysisMoveLabels } from '../utils/analysisNotation';
import AnalysisInstructions from './AnalysisInstructions';
import './PositionExplorer.css';

export function PositionExplorer({ library, targetSfen, error, onAction }: { library: StudyLibrary; targetSfen: string; error?: string; onAction: (action: ExplorerAction) => void }) {
  const index = useMemo(() => indexStudyPositions(library), [library]);
  const [exact, setExact] = useState(true);
  const [follow, setFollow] = useState(true);
  const [sfen, setSfen] = useState(targetSfen);
  const [text, setText] = useState('');
  const [studyId, setStudyId] = useState('');
  const [repertoireOnly, setRepertoireOnly] = useState(false);
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const selectedStudy = library.studies.some(study => study.id === studyId) ? studyId : '';
  const querySfen = follow ? targetSfen : sfen;
  const result = useMemo(() => {
    try { return { matches: searchStudyPositions(index, { sfen: exact ? querySfen : undefined, text, studyId: selectedStudy, repertoireOnly, bookmarkedOnly }), error: '' }; }
    catch (cause) { return { matches: [], error: cause instanceof Error ? cause.message : 'Could not search this position.' }; }
  }, [index, exact, querySfen, text, selectedStudy, repertoireOnly, bookmarkedOnly]);
  const continuations = useMemo(() => exact && !result.error ? savedContinuations(result.matches) : [], [exact, result]);
  const open = (entry: IndexedPosition) => onAction({ type: 'explorer-open', reference: entry.reference });
  const source = (entry: IndexedPosition) => `${entry.studyTitle} / ${entry.chapterTitle}${entry.repertoireFor ? ` · repertoire for ${entry.repertoireFor === 'both' ? 'both sides' : entry.repertoireFor === 'sente' ? 'Sente' : 'Gote'}` : ''}`;
  const label = (move: string) => {
    try { return analysisMoveLabels(querySfen.trim().replace(/^sfen\s+/, ''), [move])[0] ?? move; } catch { return move; }
  };
  return <details className="position-explorer"><summary>Opening and position explorer</summary>
    <AnalysisInstructions guide="explorer" windowControls={false} />
    <p>Source: your local study library ({index.length} saved positions). Move choices show saved lines and their sources; no game-result statistics are available.</p>
    <div className="explorer-fields">
      <label><input type="checkbox" checked={exact} onChange={event => setExact(event.target.checked)} /> Match an exact position</label>
      {exact && <>
        <label><input type="checkbox" checked={follow} onChange={event => { setFollow(event.target.checked); if (!event.target.checked) setSfen(targetSfen); }} /> Follow analysis target</label>
        <label>Explorer SFEN<textarea readOnly={follow} value={querySfen} maxLength={4096} onChange={event => setSfen(event.target.value)} /></label>
        <small>Board, side to move, and hands must match. Move numbers are ignored. Turn off Follow analysis target to search a pasted SFEN.</small>
      </>}
      <label>Search saved position text<input value={text} maxLength={500} onChange={event => setText(event.target.value)} placeholder="Study, chapter, tag, comment, source, or USI move" /></label>
      <label>Search study<select value={selectedStudy} onChange={event => setStudyId(event.target.value)}><option value="">All studies</option>{library.studies.map(study => <option key={study.id} value={study.id}>{study.title}</option>)}</select></label>
      <label><input type="checkbox" checked={repertoireOnly} onChange={event => setRepertoireOnly(event.target.checked)} /> Repertoire chapters only</label>
      <label><input type="checkbox" checked={bookmarkedOnly} onChange={event => setBookmarkedOnly(event.target.checked)} /> Bookmarked positions only</label>
    </div>
    {(error || result.error) && <p role="alert">{error || result.error}</p>}
    <p role="status">{result.matches.length} matching saved positions{result.matches.length > 100 ? ' · showing the first 100; narrow the filters for more specific results' : ''}.</p>
    {exact && !result.error && <section aria-label="Saved opening continuations"><h4>Saved continuations</h4>
      {continuations.length ? <><p>{continuations.length} distinct saved moves{continuations.length > 50 ? ' · showing the first 50' : ''}.</p><ul>{continuations.slice(0, 50).map(item => {
        const preferred = item.sources.find(entry => entry.node.repertoireRole === 'preferred') ?? item.sources[0];
        return <li key={item.move}><button onClick={() => open(preferred)}>Explore {item.move}</button> <span>{label(item.move)}</span>
          {item.sources.some(entry => entry.node.repertoireRole === 'preferred') && <strong> · Preferred</strong>}
          <details><summary>{item.sources.length} saved source{item.sources.length === 1 ? '' : 's'} for {item.move}</summary>{item.sources.length > 50 && <p>Showing the first 50 sources. Narrow the study or text filters for others.</p>}<ul>{item.sources.slice(0, 50).map(entry => <li key={JSON.stringify(entry.reference)}><button onClick={() => open(entry)}>{source(entry)} · ply {entry.moves.length}</button>{entry.node.repertoireRole && entry.node.repertoireRole !== 'none' && <span> · {entry.node.repertoireRole}</span>}<p><code>{entry.moves.join(' ')}</code></p>{entry.node.comment && <p>{entry.node.comment.slice(0, 200)}</p>}</li>)}</ul></details>
        </li>;
      })}</ul></> : <p>No saved continuations match these filters. Add legal lines to a study or repertoire chapter to explore them here.</p>}
    </section>}
    <section aria-label="Matching saved positions"><h4>Matching positions</h4><ol>{result.matches.slice(0, 100).map((entry, index) => <li key={JSON.stringify(entry.reference)}>
      <button aria-label={`Open saved position ${index + 1}: ${source(entry)}`} onClick={() => open(entry)}>{source(entry)} · ply {entry.moves.length}{entry.node.move ? ` · ${entry.node.move}` : ' · starting position'}</button>
      {entry.node.bookmark && <span> ★</span>}{entry.node.glyph && <span> {entry.node.glyph}</span>}{entry.node.tags?.length ? <small> · {entry.node.tags.join(', ')}</small> : null}
      {entry.node.comment && <p>{entry.node.comment.slice(0, 200)}</p>}
    </li>)}</ol></section>
    <p>Opening a result selects its original chapter/path for independent analysis. Explore a saved continuation to advance one move; Use live game position returns analysis to play. Repertoire chapters and move roles are edited in Studies and chapters and Variation Tree, and retained in library/chapter JSON.</p>
  </details>;
}
