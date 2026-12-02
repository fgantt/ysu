import { parseVariationStudy, type VariationStudy } from './variationTree';
import { validAnnotations } from './studyAnnotations';
export type RepertoireSide = 'sente' | 'gote' | 'both';
export interface StudyChapter { id: string; title: string; tree: VariationStudy; repertoireFor?: RepertoireSide }
export interface StudyContent { title: string; tags: string[]; chapters: StudyChapter[] }
export const studyIdentifier = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
export const studyTitle = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 120 && value.trim() === value;
export function parseStudyContent(raw: unknown): StudyContent {
  const value = raw as StudyContent;
  if (!value || !studyTitle(value.title) || !Array.isArray(value.tags) || !validAnnotations({ tags: value.tags }) || !Array.isArray(value.chapters) || value.chapters.length < 1 || value.chapters.length > 20) throw new Error('Invalid study name, tags, or chapters (1–20 required).');
  const ids = new Set<string>(); let nodes = 0;
  const chapters = value.chapters.map(item => {
    if (!item || !studyTitle(item.title) || !studyIdentifier(item.id) || ids.has(item.id)) throw new Error('Invalid or duplicate chapter identifier/name.');
    ids.add(item.id);
    if (item.repertoireFor !== undefined && !['sente', 'gote', 'both'].includes(item.repertoireFor)) throw new Error('Invalid repertoire side.');
    const tree = parseVariationStudy(JSON.stringify(item.tree));
    const count = (values: typeof tree.roots) => { for (const node of values) { nodes++; count(node.children); } }; count(tree.roots);
    return { id: item.id, title: item.title, tree, ...(item.repertoireFor ? { repertoireFor: item.repertoireFor } : {}) };
  });
  if (nodes > 10000) throw new Error('A study may contain at most 10000 positions.');
  return { title: value.title, tags: [...value.tags], chapters };
}
