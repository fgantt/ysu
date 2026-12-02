import { useEffect, useState } from 'react';
import { activeChapter, activeStudy, studyWorkspaceKey, type StudyLibrary, type StudyLibraryAction } from '../utils/studyLibrary';
import { parseTags } from '../utils/studyAnnotations';
import './StudyManager.css';
import AnalysisInstructions from './AnalysisInstructions';
import { CoachingStudies } from './CoachingStudies';

export function StudyManager({ library, onAction }: { library: StudyLibrary; onAction: (action: StudyLibraryAction) => void }) {
  const study = activeStudy(library); const chapter = activeChapter(library);
  const [studyTitle, setStudyTitle] = useState(study.title);
  const [chapterTitle, setChapterTitle] = useState(chapter.title);
  const [tags, setTags] = useState(study.tags.join(', '));
  const [newStudy, setNewStudy] = useState(''); const [newChapter, setNewChapter] = useState('');
  const [filter, setFilter] = useState(''); const [text, setText] = useState(''); const [error, setError] = useState('');
  useEffect(() => { setStudyTitle(study.title); setTags(study.tags.join(', ')); setError(''); }, [study.id, study.title, study.tags.join(', ')]);
  useEffect(() => { setChapterTitle(chapter.title); }, [chapter.id, chapter.title]);
  const send = (action: StudyLibraryAction) => onAction({ ...action, workspaceKey: studyWorkspaceKey(library) });
  const index = study.chapters.findIndex(item => item.id === chapter.id);
  const matching = library.studies.filter(item => item.id === study.id || `${item.title} ${item.tags.join(' ')}`.toLowerCase().includes(filter.toLowerCase()));
  return <section className="study-manager" aria-label="Study library">
    <h4>Studies and chapters</h4><AnalysisInstructions guide="studies" windowControls={false} /><p>Edits apply to <strong>{study.title} / {chapter.title}</strong>. Switching chapters changes only the study preview, not the game.</p>
    <label>Find study by name or tag<input value={filter} onChange={event => setFilter(event.target.value)} /></label>
    <label>Active study<select value={study.id} onChange={event => send({ type: 'study-open', id: event.target.value })}>{matching.map(item => <option key={item.id} value={item.id}>{item.title}{item.tags.length ? ` · ${item.tags.join(', ')}` : ''}</option>)}</select></label>
    <label>Active chapter<select value={chapter.id} onChange={event => send({ type: 'chapter-open', id: event.target.value })}>{study.chapters.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
    <label>Chapter repertoire<select value={chapter.repertoireFor ?? 'none'} onChange={event => send({ type: 'chapter-repertoire', side: event.target.value as 'none' | 'sente' | 'gote' | 'both' })}><option value="none">Ordinary study chapter</option><option value="sente">Repertoire for Sente</option><option value="gote">Repertoire for Gote</option><option value="both">Repertoire for both sides</option></select></label>
    <small>Repertoire chapters label your saved opening lines for exploration. Set preferred or alternative moves in Variation Tree; this does not change a playing engine's opening book.</small>
    <div className="study-manager-actions"><button disabled={index === 0} onClick={() => send({ type: 'chapter-reorder', offset: -1 })}>Move chapter earlier</button><button disabled={index === study.chapters.length - 1} onClick={() => send({ type: 'chapter-reorder', offset: 1 })}>Move chapter later</button></div>
    <details><summary>Manage studies and chapters</summary>
      <form onSubmit={event => { event.preventDefault(); send({ type: 'study-create', title: newStudy.trim() }); setNewStudy(''); }}><label>New study name<input maxLength={120} value={newStudy} onChange={event => setNewStudy(event.target.value)} /></label><button disabled={!newStudy.trim() || library.studies.length >= 20}>Create study</button></form>
      <form onSubmit={event => { event.preventDefault(); send({ type: 'chapter-create', title: newChapter.trim() }); setNewChapter(''); }}><label>New chapter name<input maxLength={120} value={newChapter} onChange={event => setNewChapter(event.target.value)} /></label><button disabled={!newChapter.trim() || study.chapters.length >= 20}>Create chapter</button></form>
      <form onSubmit={event => { event.preventDefault(); send({ type: 'study-rename', title: studyTitle.trim() }); }}><label>Study name<input maxLength={120} value={studyTitle} onChange={event => setStudyTitle(event.target.value)} /></label><button disabled={!studyTitle.trim() || studyTitle.trim() === study.title}>Rename study</button></form>
      <form onSubmit={event => { event.preventDefault(); send({ type: 'chapter-rename', title: chapterTitle.trim() }); }}><label>Chapter name<input maxLength={120} value={chapterTitle} onChange={event => setChapterTitle(event.target.value)} /></label><button disabled={!chapterTitle.trim() || chapterTitle.trim() === chapter.title}>Rename chapter</button></form>
      <form onSubmit={event => { event.preventDefault(); try { send({ type: 'study-tags', tags: parseTags(tags) }); setError(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Invalid tags.'); } }}><label>Study tags (comma separated)<input value={tags} maxLength={500} onChange={event => setTags(event.target.value)} /></label><button>Save study tags</button></form>
      <details><summary>Remove a study or chapter</summary><p>Removing a chapter deletes its entire tree. Removing a study deletes all of its chapters. Download a library backup first. Keep at least one study and one chapter per study.</p><button disabled={study.chapters.length === 1} onClick={() => send({ type: 'chapter-remove' })}>Delete current chapter</button><button disabled={library.studies.length === 1} onClick={() => send({ type: 'study-remove' })}>Delete current study</button></details>
    </details>
    <CoachingStudies library={library} onAction={send} />
    <details><summary>Library backup and restore</summary><p>Library JSON preserves all named studies, chapters, branch order, comments, bookmarks, tags, glyphs, arrows, circles and shared coaching metadata/discussions. Import replaces the entire library after validation. Download a backup before replacing it.</p>
      <a download="shogi-study-library.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(library))}`}>Download study library JSON</a>
      <label>Import study library JSON<textarea value={text} maxLength={2000000} onChange={event => setText(event.target.value)} /></label><button disabled={!text.trim()} onClick={() => send({ type: 'study-library-import', text })}>Replace library from JSON</button>
      <small>Up to 20 studies, 20 chapters per study, 10000 positions and 2 MB for the library. Each chapter retains its existing 2000-position and 256-move branch limits. Chapter study JSON and per-root KIF remain available below.</small>
    </details>
    {error && <p role="alert">{error}</p>}
  </section>;
}
