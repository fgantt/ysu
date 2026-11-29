import { describe, expect, it } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { activeChapter, editStudyLibrary, newStudyLibrary, parseStudyLibrary, replaceChapterTree } from './studyLibrary';
import { annotateVariation, emptyStudy, parseVariationStudy, removeVariation, saveVariation, variationPath } from './variationTree';
import { canonicalPositionKey, indexStudyPositions, resolveExplorerReference, savedContinuations, searchStudyPositions } from './positionExplorer';

const lineA = ['7g7f', '3c3d', '2g2f', '8c8d'];
const lineB = ['2g2f', '8c8d', '7g7f', '3c3d'];
function fixture() {
  let first = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, [...lineA, '5g5f'], 'Opening A');
  first = annotateVariation(first, first.selectedId!, { repertoireRole: 'preferred' });
  const parent = variationPath(first, first.selectedId!)!.at(-2)!;
  first = annotateVariation(first, parent.id, { bookmark: true, tags: ['castle'] });
  const sfen = parent.sfen;
  let library = newStudyLibrary(first);
  library = editStudyLibrary(library, { type: 'chapter-rename', title: 'Sente opening' });
  library = editStudyLibrary(library, { type: 'chapter-repertoire', side: 'sente' });
  library = editStudyLibrary(library, { type: 'chapter-create', title: 'Transposition' });
  let second = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, [...lineB, '6g6f'], 'Opening B');
  second = annotateVariation(second, second.selectedId!, { repertoireRole: 'alternative' });
  library = replaceChapterTree(library, second);
  library = editStudyLibrary(library, { type: 'chapter-repertoire', side: 'gote' });
  library = editStudyLibrary(library, { type: 'chapter-create', title: 'Independent diagram' });
  library = replaceChapterTree(library, saveVariation(emptyStudy(), sfen, ['7f7e'], 'Diagram'));
  return { library, sfen, index: indexStudyPositions(library) };
}

describe('Local opening and position explorer', () => {
  it('finds transpositions and independent roots while ignoring move counters', () => {
    const f = fixture();
    const matches = searchStudyPositions(f.index, { sfen: f.sfen.replace(/ 1$/, ' 99') });
    expect(matches).toHaveLength(3);
    expect(matches.map(entry => entry.moves)).toEqual([lineA, lineB, []]);
    expect(canonicalPositionKey(`sfen ${f.sfen}`)).toBe(canonicalPositionKey(f.sfen));
  });
  it('distinguishes side to move, hands, and promoted piece identity', () => {
    const f = fixture();
    expect(searchStudyPositions(f.index, { sfen: f.sfen.replace(' b ', ' w ') })).toEqual([]);
    expect(searchStudyPositions(f.index, { sfen: f.sfen.replace(' - ', ' P ') })).toEqual([]);
    expect(canonicalPositionKey('4k4/9/2P6/9/9/9/9/9/4K4 b - 1')).not.toBe(canonicalPositionKey('4k4/9/2+P6/9/9/9/9/9/4K4 b - 1'));
  });
  it('groups authored continuations with source provenance and puts preferred choices first', () => {
    const f = fixture(); const moves = savedContinuations(searchStudyPositions(f.index, { sfen: f.sfen }));
    expect(moves.map(item => item.move)).toEqual(['5g5f', '6g6f', '7f7e']);
    expect(moves[0].sources[0]).toMatchObject({ chapterTitle: 'Sente opening', repertoireFor: 'sente', node: { repertoireRole: 'preferred' } });
    expect(moves[1].sources[0].node.repertoireRole).toBe('alternative');
    expect(moves[0]).not.toHaveProperty('winRate');
  });
  it('filters exact matches by repertoire, bookmark, metadata text and study without dropping other sources', () => {
    const f = fixture();
    expect(searchStudyPositions(f.index, { sfen: f.sfen, repertoireOnly: true })).toHaveLength(2);
    expect(searchStudyPositions(f.index, { sfen: f.sfen, bookmarkedOnly: true })).toHaveLength(1);
    expect(searchStudyPositions(f.index, { text: 'CASTLE sente' })).toHaveLength(1);
    expect(searchStudyPositions(f.index, { sfen: f.sfen, studyId: 'missing' })).toEqual([]);
    expect(searchStudyPositions(f.index, { text: 'diagram' }).length).toBe(2);
  });
  it('opens the exact original ancestry and chapter without altering its source library', () => {
    const f = fixture(); const match = searchStudyPositions(f.index, { sfen: f.sfen }).find(entry => entry.chapterTitle === 'Transposition')!;
    const before = JSON.stringify(f.library); const resolved = resolveExplorerReference(f.library, match.reference);
    expect(resolved.moves).toEqual(lineB); expect(resolved.rootSfen).toBe(InitialPositionSFEN.STANDARD);
    expect(resolved.library.activeChapterId).toBe(match.reference.chapterId);
    expect(activeChapter(resolved.library).tree.selectedId).toBe(match.reference.nodeId);
    expect(JSON.stringify(f.library)).toBe(before);
  });
  it('rejects stale or removed references before selecting another path', () => {
    const f = fixture(); const match = f.index[0];
    expect(() => resolveExplorerReference(f.library, { ...match.reference, key: 'stale' })).toThrow(/changed or was removed/);
    const library = structuredClone(f.library); const chapter = library.studies[0].chapters[0];
    chapter.tree = removeVariation(chapter.tree, match.reference.nodeId);
    expect(() => resolveExplorerReference(library, match.reference)).toThrow(/changed or was removed/);
  });
  it('round-trips repertoire metadata and rejects invalid flags and root move roles', () => {
    const f = fixture(); expect(parseStudyLibrary(JSON.stringify(f.library))).toEqual(f.library);
    const forged = structuredClone(f.library); forged.studies[0].chapters[0].repertoireFor = 'invalid' as never;
    expect(() => parseStudyLibrary(JSON.stringify(forged))).toThrow(/repertoire/);
    const tree = f.library.studies[0].chapters[0].tree;
    expect(parseVariationStudy(JSON.stringify(tree)).roots[0].children[0].children[0].children[0].children[0].children[0].repertoireRole).toBe('preferred');
    expect(() => annotateVariation(tree, tree.roots[0].id, { repertoireRole: 'preferred' })).toThrow(/requires a move/);
  });
  it.each(['bad', '', `${InitialPositionSFEN.STANDARD} trailing`, InitialPositionSFEN.STANDARD.replace(' 1', ' 0')])('rejects malformed position queries: %s', sfen => {
    expect(() => canonicalPositionKey(sfen)).toThrow();
  });
});
