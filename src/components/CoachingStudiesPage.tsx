import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { InitialPositionSFEN } from 'tsshogi';
import { useStudyLibrary } from '../hooks/useStudyLibrary';
import { activeChapter, activeStudy, editStudyLibrary, replaceChapterTree, studyWorkspaceKey, type StudyLibraryAction } from '../utils/studyLibrary';
import { annotateVariation, commentVariation, parseVariationStudy, removeVariation, reorderVariation, saveVariation, variationPath, type VariationStudy } from '../utils/variationTree';
import { createStudyGameRecord, studyGameBranch } from '../utils/studyGame';
import { gameDataFromRecord } from '../utils/gameFormats';
import { StudyManager } from './StudyManager';
import { VariationTree, type VariationAction } from './VariationTree';
import { ContinuationBoard, type ContinuationState } from './ContinuationBoard';
import './CoachingStudiesPage.css';
export default function CoachingStudiesPage() {
  const navigate = useNavigate(); const workspace = useStudyLibrary();
  const chapter = activeChapter(workspace.library), study = activeStudy(workspace.library), key = studyWorkspaceKey(workspace.library);
  const tree = chapter.tree;
  const path = tree.selectedId ? variationPath(tree, tree.selectedId) : null;
  const selected = path?.at(-1);
  const [playback, setPlayback] = useState<{ key: string; endId: string; step: number }>();
  const [root, setRoot] = useState(''); const [moves, setMoves] = useState(''); const [error, setError] = useState(''); const [history, setHistory] = useState<VariationStudy[]>([]);
  const rememberedPath = playback?.key === key ? variationPath(tree, playback.endId) : null;
  const usePlayback = !!rememberedPath && rememberedPath[playback!.step]?.id === selected?.id;
  const fullPath = usePlayback ? rememberedPath : path;
  const continuation: ContinuationState | undefined = fullPath ? { rootSfen: fullPath[0].sfen, moves: fullPath.slice(1).map(node => node.move!), step: usePlayback ? playback!.step : fullPath.length - 1, source: 'Coaching study', pinned: true } : undefined;
  const commitTree = (next: VariationStudy, remember = true) => {
    workspace.commit(replaceChapterTree(workspace.library, next)); setPlayback(undefined);
    if (remember) setHistory(values => [...values.slice(-19), tree]);
  };
  const libraryAction = (action: StudyLibraryAction) => {
    try { const next = editStudyLibrary(workspace.library, action); workspace.commit(next, action.type === 'study-library-import');
      if (studyWorkspaceKey(next) !== key || action.type === 'study-library-import' || action.type === 'study-coaching-import') setHistory([]);
      setPlayback(undefined); setError(''); }
    catch (error) { setError(String(error)); }
  };
  const variationAction = (action: VariationAction) => {
    try {
      if (action.workspaceKey !== undefined && action.workspaceKey !== key) throw new Error('The study or chapter changed. Select it again.');
      let next = tree;
      if (action.type === 'variation-select') { if (!variationPath(tree, action.id)) throw new Error('Position no longer exists.'); next = { ...tree, selectedId: action.id }; }
      else if (action.type === 'variation-comment') next = commentVariation(tree, action.id, action.comment);
      else if (action.type === 'variation-annotate') {
        if (selected?.id !== action.id || selected.sfen !== action.sfen) throw new Error('Select the position again before annotating.');
        next = annotateVariation(tree, action.id, action.annotations);
      } else if (action.type === 'variation-remove') next = removeVariation(tree, action.id);
      else if (action.type === 'variation-reorder') next = reorderVariation(tree, action.id, action.offset);
      else if (action.type === 'variation-import') next = parseVariationStudy(action.text);
      else if (action.type === 'variation-add' && continuation) next = saveVariation(tree, continuation.rootSfen, [...continuation.moves.slice(0, continuation.step), action.move], 'Coaching branch');
      else if (action.type === 'variation-board-add' && continuation) {
        if (continuation.rootSfen !== action.rootSfen || JSON.stringify(continuation.moves.slice(0, continuation.step)) !== JSON.stringify(action.prefix)) throw new Error('The preview changed. Select your move again.');
        next = saveVariation(tree, action.rootSfen, [...action.prefix, action.move], 'Coaching board branch');
      } else if (action.type === 'variation-undo') { next = history.at(-1) ?? tree; setHistory(values => values.slice(0, -1)); }
      else if (action.type === 'variation-save' && continuation) next = saveVariation(tree, continuation.rootSfen, continuation.moves, 'Coaching preview');
      commitTree(next, action.type !== 'variation-select' && action.type !== 'variation-undo'); setError('');
    } catch (error) { setError(String(error)); }
  };
  return <main className="coaching-page"><header><button onClick={() => navigate('/')}>Home</button><h1>Shared coaching studies</h1></header>
    <p>Work on shared positions and annotations, exchange coaching files, and review returned edits. This workspace uses the same study library as Continuation Board and never launches an engine.</p>
    {(error || workspace.error) && <p role="alert">{error || workspace.error}</p>}
    <StudyManager library={workspace.library} onAction={libraryAction} />
    <details><summary>Add a starting position or legal line</summary><form onSubmit={event => { event.preventDefault(); try { commitTree(saveVariation(tree, root.trim() || InitialPositionSFEN.STANDARD, moves.trim() ? moves.trim().split(/\s+/) : [], 'Coaching line')); setError(''); } catch (error) { setError(String(error)); } }}>
      <label>Starting SFEN (blank for standard)<input value={root} onChange={event => setRoot(event.target.value)} /></label><label>Line moves (USI, optional)<textarea value={moves} onChange={event => setMoves(event.target.value)} placeholder="7g7f 3c3d" /></label><button>Save coaching line</button></form></details>
    {continuation && <div className="coaching-board"><ContinuationBoard value={continuation} onStep={step => { try { const node = fullPath?.[step]; if (node && fullPath) { commitTree({ ...tree, selectedId: node.id }, false); setPlayback({ key, endId: fullPath.at(-1)!.id, step }); setError(''); } } catch (error) { setError(String(error)); } }} onAddMove={value => variationAction({ type: 'variation-board-add', ...value })} annotationTarget={selected ? { id: selected.id, sfen: selected.sfen, marks: selected.marks ?? [] } : undefined} onAnnotate={marks => selected && variationAction({ type: 'variation-annotate', id: selected.id, sfen: selected.sfen, annotations: { marks } })} /></div>}
    <button disabled={!selected} onClick={() => { try { const branch = studyGameBranch(tree, selected!.id); const game = gameDataFromRecord(createStudyGameRecord(branch.rootSfen, branch.moves, branch.comments)); game.metadata = { ...game.metadata, name: `${study.title} / ${chapter.title}`, gameId: crypto.randomUUID() }; navigate('/game', { state: { libraryGame: game } }); } catch (error) { setError(String(error)); } }}>Open selected branch for analysis</button>
    <VariationTree study={tree} continuation={continuation} workspaceKey={key} canUndo={history.length > 0} onAction={variationAction} />
  </main>;
}
