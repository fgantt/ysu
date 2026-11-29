import AnalysisInstructions from './AnalysisInstructions';
import { useEffect, useState } from 'react';
import type { ContinuationState } from './ContinuationBoard';
import { exportVariationKif, variationPath, type VariationNode, type VariationStudy } from '../utils/variationTree';
import './VariationTree.css';
import { studyGameBranch } from '../utils/studyGame';
import { MOVE_GLYPHS, parseTags, type PositionAnnotations } from '../utils/studyAnnotations';

export type VariationAction = { workspaceKey?: string } & ({ type: 'variation-load-game'; id: string; key: string } | { type: 'variation-comment'; id: string; comment: string } | { type: 'variation-board-add'; rootSfen: string; prefix: string[]; move: string } | { type: 'variation-undo' } | { type: 'variation-save' } | { type: 'variation-select'; id: string } | { type: 'variation-remove'; id: string } | { type: 'variation-add'; move: string } | { type: 'variation-import'; text: string } | { type: 'variation-annotate'; id: string; sfen: string; annotations: PositionAnnotations } | { type: 'variation-reorder'; id: string; offset: number });
interface Props { workspaceKey?: string; study: VariationStudy; continuation?: ContinuationState | null; error?: string; canUndo?: boolean; canLoadGame?: boolean; onAction: (action: VariationAction) => void }
export function VariationTree({ study, continuation, error, canUndo, canLoadGame, onAction, workspaceKey }: Props) {
  const selected = study.selectedId ? variationPath(study, study.selectedId)?.at(-1) : undefined;
  const send = (action: VariationAction) => onAction(workspaceKey === undefined ? action : { ...action, workspaceKey });
  const [tags, setTags] = useState('');
  const [glyph, setGlyph] = useState('');
  const [bookmark, setBookmark] = useState(false);
  const [repertoireRole, setRepertoireRole] = useState<NonNullable<PositionAnnotations['repertoireRole']>>('none');
  useEffect(() => { setRepertoireRole(selected?.repertoireRole ?? 'none'); }, [selected?.id, selected?.repertoireRole, workspaceKey]);
  useEffect(() => { setTags(selected?.tags?.join(', ') ?? ''); setGlyph(selected?.glyph ?? ''); setBookmark(selected?.bookmark ?? false); }, [selected?.id, selected?.tags?.join(', '), selected?.glyph, selected?.bookmark, workspaceKey]);
  const [comment, setComment] = useState('');
  useEffect(() => { setComment(selected?.comment ?? ''); }, [selected?.id, selected?.comment]);
  const [exportError, setExportError] = useState('');
  const [kif, setKif] = useState<{ text: string; index: number } | null>(null);
  const [move, setMove] = useState('');
  const [importText, setImportText] = useState('');
  useEffect(() => { setKif(null); }, [study]);
  const [transferVisible, setTransferVisible] = useState(false);
  const bookmarks: Array<{ node: VariationNode; label: string }> = [];
  const collect = (values: VariationNode[], prefix: string) => { for (const [index, node] of values.entries()) { const label = node.move ? `${prefix} → ${node.move}` : `Starting position ${index + 1}`; if (node.bookmark) bookmarks.push({ node, label }); collect(node.children, label); } };
  collect(study.roots, '');
  const path = selected ? variationPath(study, selected.id)! : null;
  const siblings = path && path.length > 1 ? path.at(-2)!.children : study.roots;
  const siblingIndex = siblings.findIndex(node => node.id === selected?.id);
  const nodes = (values: VariationNode[], depth: number) => <ul>{values.map((node, index) => <li key={node.id}>
    <button aria-pressed={study.selectedId === node.id} title={node.source} onClick={() => send({ type: 'variation-select', id: node.id })}>{depth === 0 ? `Starting position ${index + 1}` : `${depth}. ${node.move}`}</button>
    {node.glyph && <span aria-label={`Move glyph ${node.glyph}`}> {node.glyph}</span>}
    {node.repertoireRole && node.repertoireRole !== 'none' && <span> · {node.repertoireRole}</span>}
    {node.bookmark && <span aria-label="Bookmarked position"> ★</span>}
    {node.tags?.length ? <small> {node.tags.join(', ')}</small> : null}
    {node.comment && <span title={node.comment} aria-label="Has comment"> ✎</span>}
    {node.children.length > 0 && nodes(node.children, depth + 1)}
  </li>)}</ul>;
  return <section className="variation-tree" aria-label="Variation Tree">
    <h4>Variation Tree</h4><AnalysisInstructions guide="variation" windowControls={false} /><p>Saved branches belong to this study. Selecting or editing them does not change the game.</p>
    <div className="variation-actions"><button disabled={!canUndo} onClick={() => send({ type: 'variation-undo' })}>Undo tree edit</button><button disabled={!continuation} onClick={() => send({ type: 'variation-save' })}>Save preview line</button><button disabled={!study.selectedId} onClick={() => study.selectedId && send({ type: 'variation-remove', id: study.selectedId })}>Remove selected branch</button></div>
    {canLoadGame && <button disabled={!selected} onClick={() => {
      try {
        const branch = studyGameBranch(study, selected!.id);
        setExportError('');
        send({ type: 'variation-load-game', id: selected!.id, key: branch.key });
      } catch (error) { setExportError(error instanceof Error ? error.message : 'Could not prepare this branch.'); }
    }}>Load selected branch as game…</button>}
    {exportError && !transferVisible && <p role="alert">{exportError}</p>}
    {continuation && <form onSubmit={event => { event.preventDefault(); if (move.trim()) { send({ type: 'variation-add', move: move.trim() }); setMove(''); } }}>
      <label>Branch move (USI)<input value={move} placeholder="7g7f or P*5e" onChange={event => setMove(event.target.value)} /></label><button disabled={!move.trim()} type="submit">Add from preview position</button>
      <small>Adds a legal move at preview step {continuation.step}.</small>
    </form>}
    {selected && <form onSubmit={event => { event.preventDefault(); send({ type: 'variation-comment', id: selected.id, comment }); }}>
      <label>Selected position comment<textarea maxLength={10000} value={comment} onChange={event => setComment(event.target.value)} /></label>
      <button type="submit" disabled={comment === (selected.comment ?? '')}>Save comment</button><small>Comments are saved with the study and included in KIF export. Save before selecting another position.</small>
    </form>}
    {selected && <>
      <form onSubmit={event => { event.preventDefault(); try { send({ type: 'variation-annotate', id: selected.id, sfen: selected.sfen, annotations: { bookmark, glyph, tags: parseTags(tags), repertoireRole } }); setExportError(''); } catch (cause) { setExportError(cause instanceof Error ? cause.message : 'Invalid tags.'); } }}>
        <label><input type="checkbox" checked={bookmark} onChange={event => setBookmark(event.target.checked)} /> Bookmark selected position</label>
        <label>Move glyph<select value={glyph} onChange={event => setGlyph(event.target.value)}>{MOVE_GLYPHS.map(value => <option key={value} value={value}>{value || 'None'}</option>)}</select></label>
        <label>Repertoire move role<select disabled={selected.move === null} value={repertoireRole} onChange={event => setRepertoireRole(event.target.value as typeof repertoireRole)}><option value="none">Unspecified</option><option value="preferred">Preferred</option><option value="alternative">Alternative</option></select></label>
        <label>Position tags (comma separated)<input value={tags} maxLength={500} onChange={event => setTags(event.target.value)} /></label>
        <button type="submit">Save position annotations</button>
      </form>
      <div className="variation-actions"><button disabled={siblingIndex <= 0} onClick={() => send({ type: 'variation-reorder', id: selected.id, offset: -1 })}>Move branch earlier</button><button disabled={siblingIndex < 0 || siblingIndex >= siblings.length - 1} onClick={() => send({ type: 'variation-reorder', id: selected.id, offset: 1 })}>Move branch later</button></div>
    </>}
    {bookmarks.length > 0 && <label>Bookmarked positions<select value="" onChange={event => { if (event.target.value) send({ type: 'variation-select', id: event.target.value }); }}><option value="">Jump to a bookmark</option>{bookmarks.map(({ node, label }) => <option key={node.id} value={node.id}>{label}{node.tags?.length ? ` · ${node.tags.join(', ')}` : ''}</option>)}</select></label>}
    {error && <p role="alert">{error}</p>}
    {study.roots.length ? <nav aria-label="Saved variations">{nodes(study.roots, 0)}</nav> : <p>No saved branches yet. Select a candidate and save its line.</p>}
    <button onClick={() => setTransferVisible(value => !value)}>Import / export study</button>
    {transferVisible && <div className="variation-transfer">
      <a download="shogi-variation-study.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(study))}`}>Download study JSON</a>
      <p>Study JSON preserves this chapter, including annotations. KIF exports one starting position with branches and comments (UTF-8); bookmarks, tags, glyphs, and drawings require JSON.</p>
      {study.roots.map((root, index) => <button key={root.id} onClick={() => { try { setKif({ text: exportVariationKif(study, root.id), index: index + 1 }); setExportError(''); } catch (error) { setKif(null); setExportError(error instanceof Error ? error.message : 'Could not export KIF.'); } }}>Prepare KIF for starting position {index + 1}</button>)}
      {exportError && <p role="alert">{exportError}</p>}
      {kif && <div><a download={`shogi-study-position-${kif.index}.kif`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(kif.text)}`}>Download KIF</a><label>Exported KIF<textarea readOnly value={kif.text} /></label></div>}
      <label>Exported study JSON<textarea readOnly value={JSON.stringify(study)} /></label>
      <label>Import study JSON<textarea value={importText} onChange={event => setImportText(event.target.value)} /></label>
      <p>Import replaces only this active chapter after all positions have been validated. Copy the exported JSON to keep a backup.</p>
      <button disabled={!importText.trim()} onClick={() => send({ type: 'variation-import', text: importText })}>Import study</button>
    </div>}
  </section>;
}
