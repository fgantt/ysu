import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { activeChapter, activeStudy, editStudyLibrary, newStudyLibrary, parseStudyLibrary, replaceChapterTree, studyWorkspaceKey } from './studyLibrary';
import { annotateVariation, emptyStudy, parseVariationStudy, reorderVariation, saveVariation } from './variationTree';

const tree = () => saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['7g7f', '3c3d'], 'Legacy');
describe('Named studies and annotations', () => {
  it('wraps a legacy tree without losing comments, selection, or branches, and keeps identical-root chapters independent', () => {
    const original = tree(); let library = newStudyLibrary(original);
    const first = library.activeChapterId;
    library = editStudyLibrary(library, { type: 'chapter-create', title: 'Another opening' });
    expect(activeChapter(library).tree.roots).toEqual([]);
    library = replaceChapterTree(library, saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['2g2f'], 'Second'));
    library = editStudyLibrary(library, { type: 'chapter-open', id: first });
    expect(activeChapter(library).tree).toEqual(original);
    expect(parseStudyLibrary(JSON.stringify(library))).toEqual(library);
  });
  it('creates, names, tags, reorders and deletes studies and chapters with bounds', () => {
    const originalTree = tree(); let library = newStudyLibrary(originalTree); const originalId = library.activeStudyId;
    library = editStudyLibrary(library, { type: 'study-create', title: 'Ranging rook' });
    library = editStudyLibrary(library, { type: 'study-tags', tags: ['opening', 'rook'] });
    library = editStudyLibrary(library, { type: 'chapter-create', title: 'Main line' });
    library = editStudyLibrary(library, { type: 'chapter-reorder', offset: -1 });
    expect(activeStudy(library).chapters[0].title).toBe('Main line');
    library = editStudyLibrary(library, { type: 'chapter-rename', title: 'Alternative line' });
    library = editStudyLibrary(library, { type: 'chapter-remove' });
    expect(activeStudy(library).chapters).toHaveLength(1);
    expect(() => editStudyLibrary(library, { type: 'chapter-remove' })).toThrow(/at least one/);
    library = editStudyLibrary(library, { type: 'study-remove' });
    expect(library.activeStudyId).toBe(originalId); expect(activeChapter(library).tree).toEqual(originalTree);
    expect(() => editStudyLibrary(library, { type: 'study-remove' })).toThrow(/at least one/);
    expect(() => editStudyLibrary(library, { type: 'study-rename', title: ' ' })).toThrow();
  });
  it('rejects stale chapter actions and malformed library imports atomically', () => {
    const library = newStudyLibrary(tree()); const key = studyWorkspaceKey(library);
    const next = editStudyLibrary(library, { type: 'chapter-create', title: 'New' });
    expect(() => editStudyLibrary(next, { type: 'study-rename', title: 'Wrong', workspaceKey: key })).toThrow(/changed/);
    const forged = structuredClone(library); forged.studies[0].chapters[0].tree.roots[0].children[0].sfen = InitialPositionSFEN.STANDARD;
    expect(() => parseStudyLibrary(JSON.stringify(forged))).toThrow(/does not match/);
    expect(() => parseStudyLibrary(' '.repeat(2000001))).toThrow(/2 MB/);
    expect(activeStudy(library).title).toBe('My study');
  });
  it('round-trips per-position bookmarks, tags, glyphs and drawings and preserves sibling order', () => {
    let study = saveVariation(tree(), InitialPositionSFEN.STANDARD, ['2g2f'], 'Other');
    const id = study.selectedId!;
    study = annotateVariation(study, id, { bookmark: true, tags: ['attack'], glyph: '!?', marks: [{ kind: 'arrow', from: '7g', to: '7f', color: 'green' }, { kind: 'circle', from: '5e', color: 'red' }] });
    study = reorderVariation(study, id, -1);
    expect(study.roots[0].children[0]).toMatchObject({ id, move: '2g2f', bookmark: true, glyph: '!?', tags: ['attack'] });
    expect(parseVariationStudy(JSON.stringify(study))).toEqual(study);
    expect(parseStudyLibrary(JSON.stringify(newStudyLibrary(study))).studies[0].chapters[0].tree).toEqual(study);
  });
  it('rejects malformed annotations instead of silently discarding them', () => {
    const study = tree();
    for (const annotations of [{ glyph: 'bogus' }, { tags: ['same', 'same'] }, { marks: [{ kind: 'circle', from: '0a', color: 'red' }] }, { marks: [{ kind: 'arrow', from: '5e', to: '5e', color: 'green' }] }]) {
      expect(() => annotateVariation(study, study.selectedId!, annotations as never)).toThrow(/annotations/);
    }
    expect(study.roots[0].children[0].children[0].marks).toBeUndefined();
  });
});
