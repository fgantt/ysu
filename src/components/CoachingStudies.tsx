import { useEffect, useMemo, useState } from 'react';
import { activeChapter, activeStudy, type StudyLibrary, type StudyLibraryAction } from '../utils/studyLibrary';
import { coachingKey, coachingPackage, discussionNode, parseCoachingPackage, previewCoachingMerge, type CoachingAuthor, type CoachingChoices, type CoachingPackage, type CoachingThread } from '../utils/coachingStudies';
import { variationPath } from '../utils/variationTree';
import AnalysisInstructions from './AnalysisInstructions';
import './CoachingStudies.css';
function Discussion({ thread, canOpen, author, send }: { thread: CoachingThread; canOpen: boolean; author: CoachingAuthor; send: (action: StudyLibraryAction) => void }) {
  const [reply, setReply] = useState('');
  return <article className="coaching-discussion" aria-label={`Discussion by ${thread.messages[0].author.name}`}>
    <p><strong>{thread.resolution?.resolved ? 'Resolved' : 'Open'}</strong> · {thread.position.moves.length ? thread.position.moves.join(' ') : 'Starting position'}{thread.resolution && ` · status by ${thread.resolution.author.name} (${thread.resolution.author.role})`}</p>
    <button disabled={!canOpen} onClick={() => send({ type: 'study-coaching-open', threadId: thread.id })}>Open discussion position</button>
    {!canOpen && <p>The original saved position was removed or changed. This discussion retains its original SFEN and move path.</p>}
    <details><summary>Captured discussion position</summary><p>{thread.position.rootSfen}</p><p>{thread.position.sfen}</p></details>
    <ol>{thread.messages.map(message => <li key={message.id}><strong>{message.author.name} ({message.author.role})</strong> · <time>{new Date(message.createdAt).toISOString()}</time><p className="coaching-message">{message.text}</p></li>)}</ol>
    <form onSubmit={event => { event.preventDefault(); send({ type: 'study-coaching-reply', threadId: thread.id, author, text: reply }); setReply(''); }}><label>Reply to {thread.messages[0].author.name}<textarea maxLength={4000} value={reply} onChange={event => setReply(event.target.value)} /></label><button disabled={!author.name.trim() || !reply.trim() || thread.messages.length >= 50}>Post reply</button></form>
    <button disabled={!author.name.trim()} onClick={() => send({ type: 'study-coaching-resolve', threadId: thread.id, author, resolved: !thread.resolution?.resolved, expected: coachingKey(thread.resolution) })}>{thread.resolution?.resolved ? 'Reopen discussion' : 'Resolve discussion'}</button>
  </article>;
}
export function CoachingStudies({ library, onAction }: { library: StudyLibrary; onAction: (action: StudyLibraryAction) => void }) {
  const study = activeStudy(library), chapter = activeChapter(library);
  const selected = chapter.tree.selectedId ? variationPath(chapter.tree, chapter.tree.selectedId)?.at(-1) : undefined;
  const [name, setName] = useState(''); const [role, setRole] = useState<CoachingAuthor['role']>('coach'); const [body, setBody] = useState(''); const [openOnly, setOpenOnly] = useState(false);
  const [text, setText] = useState(''); const [error, setError] = useState('');
  const [review, setReview] = useState<{ file: CoachingPackage; text: string; expected: string }>();
  const [choices, setChoices] = useState<CoachingChoices>({});
  useEffect(() => { setBody(''); }, [study.id, chapter.id, selected?.id]);
  useEffect(() => { setReview(undefined); setText(''); setError(''); setChoices({}); }, [study.id]);
  const author: CoachingAuthor = { name: name.trim(), role };
  const send = (action: StudyLibraryAction) => { onAction(action); };
  const { exported, exportError } = useMemo(() => {
    try { return { exported: study.coaching ? JSON.stringify(coachingPackage(study)) : '', exportError: '' }; }
    catch (error) { return { exported: '', exportError: String(error) }; }
  }, [study]);
  const matching = review && library.studies.find(item => item.coaching?.shareId === review.file.shareId);
  const { merge, mergeError } = useMemo(() => {
    try { return { merge: review && matching?.id === study.id ? previewCoachingMerge(study, review.file, choices) : undefined, mergeError: '' }; }
    catch (error) { return { merge: undefined, mergeError: String(error) }; }
  }, [review, matching?.id, study, choices]);
  const stale = useMemo(() => !!review && review.expected !== coachingKey(study), [review, study]);
  return <details className="coaching-studies"><summary>Shared coaching study</summary><AnalysisInstructions guide="coaching" windowControls={false} />
    <p>Exchange coaching JSON files to discuss saved positions and review edits. Names and roles are self-reported labels; there are no accounts, access controls or live synchronization. Send files through your own sharing service.</p>
    {!study.coaching ? <button onClick={() => send({ type: 'study-coaching-enable' })}>Enable coaching for this study</button> : <>
      <p>Sharing ID: {study.coaching.shareId}. {study.coaching.threads.length} discussions.</p>
      <div className="coaching-identity"><label>Your contributor name<input maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label><label>Your coaching role<select value={role} onChange={event => setRole(event.target.value as CoachingAuthor['role'])}><option value="coach">Coach</option><option value="student">Student</option><option value="peer">Peer</option></select></label></div>
      <form onSubmit={event => { event.preventDefault(); if (selected) send({ type: 'study-coaching-post', nodeId: selected.id, sfen: selected.sfen, author, text: body }); setBody(''); }}>
        <p>{selected ? `Discussion target: ${chapter.title} · ${selected.move ?? 'starting position'}` : 'Select a saved position in Variation Tree before starting a discussion.'}</p>
        <label>New position discussion<textarea maxLength={4000} value={body} onChange={event => setBody(event.target.value)} /></label><button disabled={!selected || !name.trim() || !body.trim() || study.coaching.threads.length >= 200}>Post position discussion</button>
      </form>
      <label className="coaching-filter"><input type="checkbox" checked={openOnly} onChange={event => setOpenOnly(event.target.checked)} /> Show only open discussions</label>
      {study.coaching.threads.filter(thread => !openOnly || !thread.resolution?.resolved).map(thread => <Discussion key={`${study.id}:${thread.id}`} thread={thread} canOpen={!!discussionNode(study, thread)} author={author} send={send} />)}
      <p>Coaching files include all chapters, annotations, discussions and their original starting snapshot, including content removed later. Inspect the file before sharing. The original snapshot remains fixed so returned edits can be compared safely.</p>
      {exported && <a download="shogi-coaching-study.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(exported)}`}>Download coaching study JSON</a>}{exportError && <p role="alert">{exportError}</p>}
    </>}
    <details><summary>Import a coaching study or review returned edits</summary><p>Import adds one shared study or merges into the matching active study. Other studies remain unchanged. Download your study library backup first. Conflicting chapter edits require a whole-chapter choice; separate chapters and discussion replies can combine.</p>
      <label>Coaching JSON file<input type="file" accept=".json" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) { if (file.size > 2000000) { setError('Coaching package exceeds 2 MB.'); return; } void file.text().then(value => { setText(value); setReview(undefined); setError(''); }).catch(error => setError(String(error))); } }} /></label>
      <label>Coaching package JSON<textarea maxLength={2000000} value={text} onChange={event => { setText(event.target.value); setReview(undefined); }} /></label>
      <button disabled={!text.trim()} onClick={() => { try { setReview({ file: parseCoachingPackage(text), text, expected: coachingKey(study) }); setChoices({}); setError(''); } catch (error) { setError(String(error)); setReview(undefined); } }}>Preview coaching import</button>
      {error && <p role="alert">{error}</p>}
      {review && <section aria-label="Coaching import preview"><h5>Incoming: {review.file.study.title}</h5><p>{review.file.study.chapters.length} chapters · {review.file.study.threads.length} discussions. Preview only; nothing has been saved.</p>
        {review.file.study.chapters.map(c => <p key={c.id}>{c.title}: {c.tree.roots.length} starting positions</p>)}
        <details><summary>Inspect incoming content</summary><pre>{JSON.stringify(review.file.study, null, 2)}</pre></details>
        {stale && <p role="alert">The study changed after this preview. Preview the package again.</p>}
        {matching && matching.id !== study.id && <button onClick={() => send({ type: 'study-open', id: matching.id })}>Open matching coaching study</button>}
        {!matching && <button disabled={!!stale || library.studies.length >= 20} onClick={() => send({ type: 'study-coaching-import', text: review.text, mode: 'add', expected: review.expected, choices: {} })}>Add shared study</button>}
        {mergeError && <p role="alert">{mergeError}</p>}
        {merge && <><p>{merge.changes.length} incoming change groups · {merge.conflicts.length} conflicts · {merge.unresolved.length} unresolved.</p><ul>{merge.changes.map(label => <li key={label}>{label}</li>)}</ul>
          {merge.conflicts.map((conflict, index) => <div key={conflict.key}><label>Conflict {index + 1}: {conflict.label}<select value={choices[conflict.key] ?? ''} onChange={event => setChoices(previous => ({ ...previous, [conflict.key]: event.target.value as 'local' | 'incoming' }))}><option value="">Choose explicitly</option><option value="local">Keep local version</option><option value="incoming">Use incoming version</option></select></label><details><summary>Compare versions for conflict {index + 1}</summary><h6>Local</h6><pre>{conflict.local}</pre><h6>Incoming</h6><pre>{conflict.incoming}</pre></details></div>)}
          <button disabled={!!stale || merge.unresolved.length > 0} onClick={() => send({ type: 'study-coaching-import', text: review.text, mode: 'merge', expected: review.expected, choices })}>Apply reviewed coaching merge</button>
        </>}
        <button onClick={() => setReview(undefined)}>Cancel coaching import</button>
      </section>}
    </details>
    <small>Up to 200 discussions per study, 50 messages per discussion, 4000 characters per message. Coaching data and its starting snapshot share the existing 2 MB study-library limit. Full library backups retain coaching; chapter JSON and KIF do not include discussions.</small>
  </details>;
}
