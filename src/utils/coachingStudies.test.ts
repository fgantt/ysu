import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { activeChapter, activeStudy, editStudyLibrary, newStudyLibrary, parseStudyLibrary, replaceChapterTree, studyWorkspaceKey, type StudyLibrary } from './studyLibrary';
import { coachingKey, coachingPackage, discussionNode, parseCoachingPackage, previewCoachingMerge, type CoachingAuthor } from './coachingStudies';
import { annotateVariation, commentVariation, emptyStudy, removeVariation, saveVariation } from './variationTree';
const coach: CoachingAuthor = { name: 'Alex', role: 'coach' }, student: CoachingAuthor = { name: 'Sam', role: 'student' };
function fixture() {
  const tree = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['7g7f', '3c3d'], 'Opening');
  return editStudyLibrary(newStudyLibrary(tree), { type: 'study-coaching-enable' });
}
function post(library: StudyLibrary) { const node = activeChapter(library).tree.selectedId!; return editStudyLibrary(library, { type: 'study-coaching-post', nodeId: node, sfen: activeChapter(library).tree.roots[0].children[0].children[0].sfen, author: coach, text: 'Why this defense?' }); }
function merge(library: StudyLibrary, remote: StudyLibrary, choices = {}) {
  return editStudyLibrary(library, { type: 'study-coaching-import', text: JSON.stringify(coachingPackage(activeStudy(remote))), mode: 'merge', expected: coachingKey(activeStudy(library)), choices });
}
describe('portable shared coaching studies', () => {
  it('adds one shared study without replacing unrelated work and round-trips all chapter annotations and discussions', () => {
    let origin = post(fixture()); const tree = activeChapter(origin).tree;
    origin = replaceChapterTree(origin, annotateVariation(tree, tree.selectedId!, { tags: ['defense'], marks: [{ kind: 'circle', from: '5e', color: 'red' }] }));
    const file = coachingPackage(activeStudy(origin)); const local = newStudyLibrary(); const original = structuredClone(activeStudy(local));
    const imported = editStudyLibrary(local, { type: 'study-coaching-import', text: JSON.stringify(file), mode: 'add', expected: coachingKey(activeStudy(local)), choices: {} });
    expect(imported.studies[0]).toEqual(original); expect(imported.studies).toHaveLength(2); expect(activeStudy(imported).coaching?.threads[0].messages[0]).toMatchObject({ author: coach, text: 'Why this defense?' });
    expect(activeChapter(imported).tree.roots[0].children[0].children[0].marks).toHaveLength(1);
    expect(parseStudyLibrary(JSON.stringify(imported))).toEqual(imported); expect(coachingPackage(activeStudy(imported))).toEqual(file);
    expect(() => editStudyLibrary(imported, { type: 'study-coaching-import', text: JSON.stringify(file), mode: 'add', expected: coachingKey(activeStudy(imported)), choices: {} })).toThrow('already exists');
  });
  it('combines independent chapter edits, names and replies; repeated exchange is idempotent', () => {
    let base = fixture(); base = editStudyLibrary(base, { type: 'chapter-create', title: 'Second' });
    // The shared baseline must include the second chapter.
    delete activeStudy(base).coaching; base = postFirst(editStudyLibrary(base, { type: 'study-coaching-enable' }));
    const threadId = activeStudy(base).coaching!.threads[0].id;
    let local = editStudyLibrary(base, { type: 'study-coaching-reply', threadId, author: coach, text: 'Coach follow-up' });
    local = editStudyLibrary(local, { type: 'study-rename', title: 'Reviewed opening' });
    const first = activeStudy(local).chapters[0];
    first.tree = commentVariation(first.tree, first.tree.selectedId!, 'Independent first chapter note');
    let remote = editStudyLibrary(base, { type: 'study-coaching-reply', threadId, author: student, text: 'Student reply' });
    remote = editStudyLibrary(remote, { type: 'chapter-rename', title: 'Second chapter reviewed' });
    const result = merge(local, remote); expect(activeStudy(result).title).toBe('Reviewed opening'); expect(activeChapter(result).title).toBe('Second chapter reviewed');
    expect(activeStudy(result).chapters[0].tree.roots[0].children[0].children[0].comment).toBe('Independent first chapter note');
    expect(activeStudy(result).coaching?.threads[0].messages.map(m => m.text)).toEqual(expect.arrayContaining(['Why this defense?', 'Coach follow-up', 'Student reply']));
    expect(merge(result, remote)).toEqual(result);
  });
  it('requires explicit choices for conflicting chapter edits and preserves the rejected version in the preview', () => {
    const base = fixture(); const selected = activeChapter(base).tree.selectedId!;
    const local = replaceChapterTree(base, commentVariation(activeChapter(base).tree, selected, 'Local coaching note'));
    const remote = replaceChapterTree(base, commentVariation(activeChapter(base).tree, selected, 'Returned coaching note'));
    const preview = previewCoachingMerge(activeStudy(local), coachingPackage(activeStudy(remote)));
    expect(preview.conflicts).toHaveLength(1); expect(preview.conflicts[0].local).toContain('Local coaching note'); expect(preview.conflicts[0].incoming).toContain('Returned coaching note');
    expect(() => merge(local, remote)).toThrow('every conflicting');
    const key = preview.conflicts[0].key; expect(merge(local, remote, { [key]: 'local' })).toEqual(local);
    const accepted = merge(local, remote, { [key]: 'incoming' }); expect(activeChapter(accepted).tree.roots[0].children[0].children[0].comment).toBe('Returned coaching note');
    expect(activeChapter(local).tree.roots[0].children[0].children[0].comment).toBe('Local coaching note');
  });
  it('ignores local selection for content merging and retains orphaned discussions without retargeting', () => {
    const base = post(fixture()); const thread = activeStudy(base).coaching!.threads[0];
    const local = replaceChapterTree(base, { ...activeChapter(base).tree, selectedId: activeChapter(base).tree.roots[0].id });
    expect(previewCoachingMerge(activeStudy(local), coachingPackage(activeStudy(base))).conflicts).toEqual([]);
    const removed = replaceChapterTree(base, removeVariation(activeChapter(base).tree, thread.position.nodeId));
    expect(discussionNode(activeStudy(removed), thread)).toBeUndefined(); expect(coachingPackage(activeStudy(removed)).study.threads).toHaveLength(1);
    expect(() => editStudyLibrary(removed, { type: 'study-coaching-open', threadId: thread.id })).toThrow('removed or changed');
    const opened = editStudyLibrary(base, { type: 'study-coaching-open', threadId: thread.id }); expect(activeChapter(opened).tree.selectedId).toBe(thread.position.nodeId);
  });
  it('guards stale imports, positions, statuses and native chapter contexts', () => {
    const base = post(fixture()); const study = activeStudy(base), thread = study.coaching!.threads[0]; const text = JSON.stringify(coachingPackage(study));
    const changed = editStudyLibrary(base, { type: 'study-rename', title: 'Changed after preview' });
    expect(() => editStudyLibrary(changed, { type: 'study-coaching-import', text, mode: 'merge', expected: coachingKey(study), choices: {} })).toThrow('changed after');
    const resolved = editStudyLibrary(base, { type: 'study-coaching-resolve', threadId: thread.id, author: student, resolved: true, expected: coachingKey(undefined) });
    expect(activeStudy(resolved).coaching?.threads[0].resolution?.author).toEqual(student);
    expect(() => editStudyLibrary(resolved, { type: 'study-coaching-resolve', threadId: thread.id, author: coach, resolved: false, expected: coachingKey(undefined) })).toThrow('status changed');
    expect(() => editStudyLibrary(base, { type: 'study-coaching-post', nodeId: thread.position.nodeId, sfen: InitialPositionSFEN.STANDARD, author: coach, text: 'Wrong target' })).toThrow('position changed');
    const switched = editStudyLibrary(base, { type: 'chapter-create', title: 'Other' });
    expect(() => editStudyLibrary(switched, { type: 'study-coaching-reply', threadId: thread.id, author: coach, text: 'Stale', workspaceKey: studyWorkspaceKey(base) })).toThrow('chapter changed');
  });
  it('rejects incompatible identities, baseline changes, forged positions, oversized messages and files atomically', () => {
    const base = post(fixture()); const file = coachingPackage(activeStudy(base));
    const wrong = structuredClone(file); wrong.shareId = 'different'; expect(() => previewCoachingMerge(activeStudy(base), wrong)).toThrow('matching');
    const other = structuredClone(file); other.base.title = 'Changed baseline'; expect(() => previewCoachingMerge(activeStudy(base), other)).toThrow('starting snapshot');
    const illegal = structuredClone(file); illegal.study.threads[0].position.moves = ['7g7e']; expect(() => parseCoachingPackage(JSON.stringify(illegal))).toThrow('Illegal');
    const forged = structuredClone(file); forged.study.chapters[0].tree.roots[0].children[0].sfen = InitialPositionSFEN.STANDARD; expect(() => parseCoachingPackage(JSON.stringify(forged))).toThrow('does not match');
    expect(() => parseCoachingPackage(' '.repeat(2000001))).toThrow('2 MB');
    expect(() => editStudyLibrary(base, { type: 'study-coaching-reply', threadId: file.study.threads[0].id, author: coach, text: 'x'.repeat(4001) })).toThrow('4000');
    expect(coachingPackage(activeStudy(base))).toEqual(file);
  });
  it('reviews deletion versus editing and keeps at least one chapter when independent deletions combine', () => {
    let base = fixture(); base = editStudyLibrary(base, { type: 'chapter-create', title: 'Second' });
    delete activeStudy(base).coaching; base = editStudyLibrary(base, { type: 'study-coaching-enable' });
    const local = editStudyLibrary(base, { type: 'chapter-remove' });
    const remoteEdit = editStudyLibrary(base, { type: 'chapter-rename', title: 'Revised second' });
    const conflict = previewCoachingMerge(activeStudy(local), coachingPackage(activeStudy(remoteEdit)));
    expect(conflict.conflicts.some(c => c.local === '(removed)')).toBe(true);
    expect(activeStudy(merge(local, remoteEdit, Object.fromEntries(conflict.conflicts.map(c => [c.key, 'incoming'])))).chapters).toHaveLength(2);
    const remote = editStudyLibrary(editStudyLibrary(base, { type: 'chapter-open', id: activeStudy(base).chapters[0].id }), { type: 'chapter-remove' });
    const preview = previewCoachingMerge(activeStudy(local), coachingPackage(activeStudy(remote)));
    expect(preview.conflicts.some(c => c.key === 'chapter-set')).toBe(true);
    const accepted = merge(local, remote, Object.fromEntries(preview.conflicts.map(c => [c.key, 'local']))); expect(activeStudy(accepted).chapters).toHaveLength(1);
  });
  it('validates discussion/message limits and duplicate sharing identities in backups', () => {
    const base = post(fixture()), file = coachingPackage(activeStudy(base));
    const many = structuredClone(file); many.study.threads = Array.from({ length: 201 }, (_, index) => ({ ...structuredClone(file.study.threads[0]), id: `thread-${index}` }));
    expect(() => parseCoachingPackage(JSON.stringify(many))).toThrow('200');
    const replies = structuredClone(file); replies.study.threads[0].messages = Array.from({ length: 51 }, (_, index) => ({ ...file.study.threads[0].messages[0], id: `message-${index}` })); expect(() => parseCoachingPackage(JSON.stringify(replies))).toThrow('50');
    const duplicate = editStudyLibrary(base, { type: 'study-create', title: 'Other' }); activeStudy(duplicate).coaching = structuredClone(activeStudy(base).coaching);
    expect(() => parseStudyLibrary(JSON.stringify(duplicate))).toThrow('Duplicate coaching');
  });
});
function postFirst(library: StudyLibrary) {
  const first = editStudyLibrary(library, { type: 'chapter-open', id: activeStudy(library).chapters[0].id });
  const posted = post(first); return editStudyLibrary(posted, { type: 'chapter-open', id: activeStudy(library).chapters[1].id });
}
