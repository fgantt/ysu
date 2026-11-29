import { Position } from 'tsshogi';
import type { StudyLibrary, RepertoireSide } from './studyLibrary';
import { variationPath, type VariationNode } from './variationTree';

export interface PositionReference { studyId: string; chapterId: string; nodeId: string; key: string }
export type ExplorerAction = { type: 'explorer-open'; reference: PositionReference };
export interface IndexedPosition {
  reference: PositionReference; studyTitle: string; chapterTitle: string; repertoireFor?: RepertoireSide;
  rootSfen: string; sfen: string; positionKey: string; moves: string[]; node: VariationNode;
  text: string; children: IndexedPosition[];
}
export interface PositionQuery { sfen?: string; text?: string; studyId?: string; repertoireOnly?: boolean; bookmarkedOnly?: boolean }
export interface ExplorerContinuation { move: string; sources: IndexedPosition[] }

/** An exact shogi position includes turn and hands; move counters do not affect transpositions. */
export function canonicalPositionKey(raw: string): string {
  if (typeof raw !== 'string' || raw.length > 4096) throw new Error('Enter a valid SFEN position.');
  const fields = raw.trim().replace(/^sfen\s+/, '').split(/\s+/);
  if (fields.length !== 4 || !/^[1-9]\d{0,5}$/.test(fields[3])) throw new Error('Enter SFEN with board, side to move, hands, and a positive move number up to 999999.');
  const position = Position.newBySFEN(fields.join(' '));
  if (!position) throw new Error('The search position is not valid SFEN.');
  return position.sfen.split(' ').slice(0, 3).join(' ');
}
function referenceKey(path: VariationNode[]): string {
  return JSON.stringify([path[0].id, path[0].sfen, path.at(-1)!.id, path.at(-1)!.sfen, path.slice(1).map(node => node.move)]);
}

/** Derived solely from the validated local study library. No engine or external database is consulted. */
export function indexStudyPositions(library: StudyLibrary): IndexedPosition[] {
  const entries: IndexedPosition[] = [];
  for (const study of library.studies) for (const chapter of study.chapters) {
    const visit = (node: VariationNode, path: VariationNode[]): IndexedPosition => {
      const entry: IndexedPosition = { reference: { studyId: study.id, chapterId: chapter.id, nodeId: node.id, key: referenceKey(path) },
        studyTitle: study.title, chapterTitle: chapter.title, repertoireFor: chapter.repertoireFor, rootSfen: path[0].sfen, sfen: node.sfen,
        positionKey: canonicalPositionKey(node.sfen), moves: path.slice(1).map(item => item.move!), node,
        text: [study.title, ...study.tags, chapter.title, node.comment, node.source, node.move, ...(node.tags ?? [])].filter(Boolean).join(' ').toLowerCase(), children: [] };
      entries.push(entry);
      entry.children = node.children.map(child => visit(child, [...path, child]));
      return entry;
    };
    for (const root of chapter.tree.roots) visit(root, [root]);
  }
  return entries;
}
export function searchStudyPositions(index: IndexedPosition[], query: PositionQuery): IndexedPosition[] {
  const key = query.sfen === undefined ? undefined : canonicalPositionKey(query.sfen);
  const words = (query.text ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return index.filter(entry => (key === undefined || entry.positionKey === key) && (!query.studyId || entry.reference.studyId === query.studyId) &&
    (!query.repertoireOnly || entry.repertoireFor !== undefined) && (!query.bookmarkedOnly || entry.node.bookmark) && words.every(word => entry.text.includes(word)));
}
export function savedContinuations(matches: IndexedPosition[]): ExplorerContinuation[] {
  const moves = new Map<string, IndexedPosition[]>();
  for (const entry of matches) for (const child of entry.children) {
    const move = child.node.move!;
    const sources = moves.get(move) ?? []; sources.push(child); moves.set(move, sources);
  }
  return [...moves].map(([move, sources]) => ({ move, sources })).sort((a, b) => {
    const preferred = (entry: ExplorerContinuation) => entry.sources.some(source => source.node.repertoireRole === 'preferred') ? 0 : 1;
    return preferred(a) - preferred(b) || a.move.localeCompare(b.move);
  });
}

/** Re-resolve a result in authoritative data so deleted/replaced sources cannot navigate to another line. */
export function resolveExplorerReference(library: StudyLibrary, reference: PositionReference) {
  const study = library.studies.find(item => item.id === reference.studyId);
  const chapter = study?.chapters.find(item => item.id === reference.chapterId);
  const path = chapter ? variationPath(chapter.tree, reference.nodeId) : null;
  if (!study || !chapter || !path || referenceKey(path) !== reference.key) throw new Error('This saved position changed or was removed. Search again before opening it.');
  const next: StudyLibrary = { ...library, activeStudyId: study.id, activeChapterId: chapter.id,
    studies: library.studies.map(item => item.id !== study.id ? item : { ...item, chapters: item.chapters.map(value => value.id !== chapter.id ? value : { ...value, tree: { ...value.tree, selectedId: reference.nodeId } }) }) };
  return { library: next, rootSfen: path[0].sfen, moves: path.slice(1).map(node => node.move!), source: `${study.title} / ${chapter.title}` };
}
