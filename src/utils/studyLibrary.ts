import { emptyStudy, parseVariationStudy, type VariationStudy } from './variationTree';
import { validAnnotations } from './studyAnnotations';

export type RepertoireSide = 'sente' | 'gote' | 'both';
export interface StudyChapter { id: string; title: string; tree: VariationStudy; repertoireFor?: RepertoireSide }
export interface NamedStudy { id: string; title: string; tags: string[]; chapters: StudyChapter[] }
export interface StudyLibrary { version: 1; studies: NamedStudy[]; activeStudyId: string; activeChapterId: string }
export const STUDY_LIBRARY_KEY = 'shogi-study-library';
export const STUDY_LIBRARY_LIMIT = 2_000_000;
export type StudyLibraryAction = { workspaceKey?: string } & (
  { type: 'study-open'; id: string } | { type: 'chapter-open'; id: string } |
  { type: 'study-create' | 'chapter-create'; title: string } | { type: 'study-rename' | 'chapter-rename'; title: string } |
  { type: 'study-tags'; tags: string[] } | { type: 'study-remove' | 'chapter-remove' } |
  { type: 'chapter-repertoire'; side: RepertoireSide | 'none' } |
  { type: 'chapter-reorder'; offset: number } | { type: 'study-library-import'; text: string }
);
const title = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 120 && value.trim() === value;
const id = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
const chapter = (name: string, tree = emptyStudy()): StudyChapter => ({ id: crypto.randomUUID(), title: name, tree });
export function newStudyLibrary(tree = emptyStudy()): StudyLibrary {
  const first = chapter('Main chapter', tree);
  const study: NamedStudy = { id: crypto.randomUUID(), title: 'My study', tags: [], chapters: [first] };
  return { version: 1, studies: [study], activeStudyId: study.id, activeChapterId: first.id };
}
export function activeStudy(library: StudyLibrary): NamedStudy { return library.studies.find(study => study.id === library.activeStudyId)!; }
export function activeChapter(library: StudyLibrary): StudyChapter { return activeStudy(library).chapters.find(value => value.id === library.activeChapterId)!; }
export function studyWorkspaceKey(library: StudyLibrary): string { return JSON.stringify([library.activeStudyId, library.activeChapterId]); }

export function parseStudyLibrary(raw: string): StudyLibrary {
  if (raw.length > STUDY_LIBRARY_LIMIT) throw new Error('Study library exceeds 2 MB.');
  const value = JSON.parse(raw) as StudyLibrary;
  if (value?.version !== 1 || !Array.isArray(value.studies) || value.studies.length < 1 || value.studies.length > 20) throw new Error('A study library must contain 1–20 studies.');
  const ids = new Set<string>(); let nodes = 0;
  const unique = (key: unknown) => { if (!id(key) || ids.has(key)) throw new Error('Invalid or duplicate study/chapter identifier.'); ids.add(key); };
  for (const study of value.studies) {
    if (!study || !title(study.title) || !Array.isArray(study.tags) || !validAnnotations({ tags: study.tags }) || !Array.isArray(study.chapters) || study.chapters.length < 1 || study.chapters.length > 20) throw new Error('Invalid study name, tags, or chapters (1–20 required).');
    unique(study.id);
    for (const item of study.chapters) {
      if (!item || !title(item.title)) throw new Error('Chapter names must contain 1–120 characters.');
      if (item.repertoireFor !== undefined && !['sente', 'gote', 'both'].includes(item.repertoireFor)) throw new Error('Invalid repertoire side.');
      unique(item.id); item.tree = parseVariationStudy(JSON.stringify(item.tree));
      const count = (values: typeof item.tree.roots) => { for (const node of values) { nodes++; count(node.children); } }; count(item.tree.roots);
    }
  }
  if (nodes > 10000) throw new Error('The study library may contain at most 10000 positions.');
  if (!activeStudy(value) || !activeChapter(value)) throw new Error('The selected study or chapter is missing.');
  return value;
}
export function replaceChapterTree(library: StudyLibrary, tree: VariationStudy): StudyLibrary {
  const next: StudyLibrary = JSON.parse(JSON.stringify(library));
  activeChapter(next).tree = tree;
  return parseStudyLibrary(JSON.stringify(next));
}
export function editStudyLibrary(library: StudyLibrary, action: StudyLibraryAction): StudyLibrary {
  if (action.workspaceKey !== undefined && action.workspaceKey !== studyWorkspaceKey(library)) throw new Error('The active study or chapter changed. Reopen its controls before editing.');
  if (action.type === 'study-library-import') return parseStudyLibrary(action.text);
  const next: StudyLibrary = JSON.parse(JSON.stringify(library));
  const study = activeStudy(next);
  if (action.type === 'study-open') {
    const selected = next.studies.find(item => item.id === action.id);
    if (!selected) throw new Error('This study no longer exists.');
    next.activeStudyId = selected.id; next.activeChapterId = selected.chapters[0].id;
  } else if (action.type === 'chapter-open') {
    if (!study.chapters.some(item => item.id === action.id)) throw new Error('This chapter no longer exists in the selected study.');
    next.activeChapterId = action.id;
  } else if (action.type === 'study-create') {
    const first = chapter('Main chapter');
    const item: NamedStudy = { id: crypto.randomUUID(), title: action.title.trim(), tags: [], chapters: [first] };
    next.studies.push(item); next.activeStudyId = item.id; next.activeChapterId = first.id;
  } else if (action.type === 'chapter-create') {
    const item = chapter(action.title.trim()); study.chapters.push(item); next.activeChapterId = item.id;
  } else if (action.type === 'study-rename') study.title = action.title.trim();
  else if (action.type === 'chapter-rename') activeChapter(next).title = action.title.trim();
  else if (action.type === 'study-tags') study.tags = [...action.tags];
  else if (action.type === 'chapter-repertoire') {
    if (!['none', 'sente', 'gote', 'both'].includes(action.side)) throw new Error('Choose a valid repertoire side.');
    if (action.side === 'none') delete activeChapter(next).repertoireFor;
    else activeChapter(next).repertoireFor = action.side;
  }
  else if (action.type === 'study-remove') {
    if (next.studies.length === 1) throw new Error('Keep at least one study. Create another study before removing this one.');
    next.studies = next.studies.filter(item => item.id !== study.id); next.activeStudyId = next.studies[0].id; next.activeChapterId = next.studies[0].chapters[0].id;
  } else if (action.type === 'chapter-remove') {
    if (study.chapters.length === 1) throw new Error('Keep at least one chapter in each study.');
    study.chapters = study.chapters.filter(item => item.id !== next.activeChapterId); next.activeChapterId = study.chapters[0].id;
  } else if (action.type === 'chapter-reorder') {
    if (![-1, 1].includes(action.offset)) throw new Error('Choose an adjacent chapter position.');
    const index = study.chapters.findIndex(item => item.id === next.activeChapterId); const target = index + action.offset;
    if (target >= 0 && target < study.chapters.length) [study.chapters[index], study.chapters[target]] = [study.chapters[target], study.chapters[index]];
  }
  return parseStudyLibrary(JSON.stringify(next));
}
