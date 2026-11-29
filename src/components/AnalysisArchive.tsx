import { useEffect, useMemo, useState } from 'react';
import type { ArchiveSnapshot } from '../utils/analysisArchive';
import { ARCHIVE_REVIEW_LIMIT, ARCHIVE_SEARCH_LIMIT } from '../utils/analysisArchive';
import type { SearchProvenance } from '../utils/analysisProvenance';
import { analysisBudgetLabel } from '../usi/analysisLimits';
import './AnalysisArchive.css';

export type ArchiveAction = { gameId: string } & (
  { type: 'archive-notes'; notes: string; expected: string } |
  { type: 'archive-search-note'; id: string; notes: string; expected: string } |
  { type: 'archive-preview'; id: string; rank: number } |
  { type: 'archive-review'; id: string } |
  { type: 'archive-remove'; id: string; kind: 'search' | 'review' } |
  { type: 'archive-import'; text: string } | { type: 'archive-recover' }
);

export function AnalysisProvenance({ value }: { value?: SearchProvenance }) {
  if (!value) return <p>Engine settings were not captured for this search.</p>;
  return <details><summary>Captured engine settings</summary>
    <dl><dt>Engine configuration</dt><dd>{value.engine.name} ({value.engine.configId})</dd>
      <dt>Reported name</dt><dd>{value.engine.reportedName ?? 'Unavailable'}</dd>
      <dt>Author</dt><dd>{value.engine.author ?? 'Unavailable'}</dd>
      <dt>Executable</dt><dd>{value.engine.path}</dd>
      <dt>Requested</dt><dd>{new Date(value.requestedAt).toLocaleString()}</dd>
      <dt>Budget</dt><dd>{analysisBudgetLabel(value.budget)} · {value.candidates} candidate(s)</dd>
      {value.mode === 'mate' && <><dt>Protocol</dt><dd>Dedicated USI mate search</dd></>}
      {value.searchMoves && <><dt>Restricted root moves</dt><dd>{value.searchMoves.join(' ')}</dd></>}
    </dl>
    {value.options ? <><p>Effective options captured for this run:</p><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(value.options, null, 2)}</pre></> : <p>Effective options were unavailable before startup ended.</p>}
  </details>;
}

export function AnalysisArchivePanel({ snapshot, error, onAction }: { snapshot: ArchiveSnapshot; error?: string; onAction: (action: ArchiveAction) => void }) {
  const { archive } = snapshot;
  const [notes, setNotes] = useState(archive.notes);
  const [searchId, setSearchId] = useState('');
  const [reviewId, setReviewId] = useState('');
  const [searchNote, setSearchNote] = useState('');
  const [importText, setImportText] = useState('');
  const selected = archive.searches.find(value => value.id === searchId) ?? archive.searches[0];
  const selectedReview = archive.reviews.find(value => value.id === reviewId) ?? archive.reviews[0];
  useEffect(() => { setNotes(archive.notes); setImportText(''); }, [archive.gameId, archive.notes]);
  useEffect(() => { setSearchNote(selected?.note ?? ''); }, [selected?.id, selected?.note]);
  const backup = useMemo(() => `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(archive, null, 2))}`, [archive]);
  const gameId = archive.gameId;
  return <details className="analysis-archive"><summary>Saved analysis for this game ({archive.searches.length} searches, {archive.reviews.length} reviews)</summary>
    <p>Finished and partial searches, captured settings, reviews, and notes stay with this game. Reopening results does not start an engine. Up to {ARCHIVE_SEARCH_LIMIT} searches and {ARCHIVE_REVIEW_LIMIT} reviews are retained, within 2 MB.</p>
    {(error || snapshot.error) && <p role="alert">{error || snapshot.error}</p>}
    {snapshot.blocked && snapshot.recoverable && <button onClick={() => onAction({ type: 'archive-recover', gameId })}>Restore previous analysis backup</button>}
    <label>Game analysis notes<textarea maxLength={10000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
    <button disabled={notes === archive.notes} onClick={() => onAction({ type: 'archive-notes', gameId, notes, expected: archive.notes })}>Save analysis notes</button>
    {selected && <>
      <label>Archived search<select value={selected.id} onChange={event => setSearchId(event.target.value)}>{archive.searches.map(value => <option key={value.id} value={value.id}>{new Date(value.startedAt).toLocaleString()} · {value.engineName} · {value.source} · {value.status}</option>)}</select></label>
      <details><summary>Archived position</summary><code>{selected.search.rootSfen}</code></details>
      <AnalysisProvenance value={selected.context?.provenance} />
      {selected.context?.mateResult && <p>Mate search outcome: {selected.context.mateResult.status}. {selected.context.mateResult.response}</p>}
      {selected.warning && <p>{selected.warning}</p>}
      {selected.search.lines.map(line => <p key={line.rank}>#{line.rank} · {line.moves.join(' ')} <button onClick={() => onAction({ type: 'archive-preview', gameId, id: selected.id, rank: line.rank })}>Preview archived candidate {line.rank}</button></p>)}
      <label>Archived search note<textarea maxLength={10000} value={searchNote} onChange={event => setSearchNote(event.target.value)} /></label>
      <button disabled={searchNote === (selected.note ?? '')} onClick={() => onAction({ type: 'archive-search-note', gameId, id: selected.id, notes: searchNote, expected: selected.note ?? '' })}>Save search note</button>
      <button onClick={() => onAction({ type: 'archive-remove', gameId, id: selected.id, kind: 'search' })}>Remove archived search</button>
    </>}
    {selectedReview && <>
      <label>Saved review<select value={selectedReview.id} onChange={event => setReviewId(event.target.value)}>{archive.reviews.map(value => <option key={value.id} value={value.id}>{new Date(value.updatedAt).toLocaleString()} · {value.state.engineName ?? 'Review'} · {value.state.record?.moves.length} moves · {value.state.status}</option>)}</select></label>
      <button onClick={() => onAction({ type: 'archive-review', gameId, id: selectedReview.id })}>Open saved review</button>
      <button onClick={() => onAction({ type: 'archive-remove', gameId, id: selectedReview.id, kind: 'review' })}>Remove saved review</button>
    </>}
    <p><a download={`shogi-analysis-${gameId}.json`} href={backup}>Download analysis backup</a>. Save Game → JSON includes the game and this archive together.</p>
    <label>Import analysis backup<textarea maxLength={2000000} value={importText} onChange={event => setImportText(event.target.value)} /></label>
    <button disabled={!importText.trim()} onClick={() => onAction({ type: 'archive-import', gameId, text: importText })}>Import analysis backup</button>
    <small>Only backups for this game are accepted. Import merges results and retains newer saved entries.</small>
  </details>;
}
