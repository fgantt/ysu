import { Position } from 'tsshogi';
import { parseStudyContent, studyIdentifier, type StudyContent } from './studyContent';
import { variationPath } from './variationTree';
import type { NamedStudy, StudyLibrary } from './studyLibrary';
export interface CoachingAuthor { name: string; role: 'coach' | 'student' | 'peer' }
export interface CoachingMessage { id: string; author: CoachingAuthor; text: string; createdAt: number }
export interface CoachingPosition { chapterId: string; nodeId: string; rootSfen: string; moves: string[]; sfen: string }
export interface CoachingThread { id: string; position: CoachingPosition; messages: CoachingMessage[]; resolution?: { resolved: boolean; author: CoachingAuthor; at: number } }
export interface CoachingSnapshot extends StudyContent { threads: CoachingThread[] }
export interface CoachingData { shareId: string; base: CoachingSnapshot; threads: CoachingThread[] }
export interface CoachingPackage { format: 'shogi-coaching-study'; version: 1; shareId: string; base: CoachingSnapshot; study: CoachingSnapshot }
export interface CoachingConflict { key: string; label: string; local: string; incoming: string }
export type CoachingChoices = Record<string, 'local' | 'incoming'>;
export type CoachingAction =
  { type: 'study-coaching-enable' } |
  { type: 'study-coaching-post'; nodeId: string; sfen: string; author: CoachingAuthor; text: string } |
  { type: 'study-coaching-reply'; threadId: string; author: CoachingAuthor; text: string } |
  { type: 'study-coaching-resolve'; threadId: string; author: CoachingAuthor; expected: string; resolved: boolean } |
  { type: 'study-coaching-open'; threadId: string } |
  { type: 'study-coaching-import'; text: string; mode: 'add' | 'merge'; expected: string; choices: CoachingChoices };
export const COACHING_LIMIT = 2_000_000;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
// Object property order is not part of a shared snapshot's identity.
export function coachingKey(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `[${value.map(coachingKey).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).filter(key => (value as Record<string, unknown>)[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${coachingKey((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const bounded = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;
function author(raw: CoachingAuthor): CoachingAuthor {
  if (!raw || !bounded(raw.name, 80) || raw.name.trim() !== raw.name || !['coach', 'student', 'peer'].includes(raw.role)) throw new Error('Enter a contributor name (1–80 characters) and role.');
  return { name: raw.name, role: raw.role };
}
const timestamp = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
function message(raw: CoachingMessage): CoachingMessage {
  if (!raw || !studyIdentifier(raw.id) || !bounded(raw.text, 4000) || !raw.text.trim() || !timestamp(raw.createdAt)) throw new Error('Invalid coaching message (maximum 4000 characters).');
  return { id: raw.id, author: author(raw.author), text: raw.text, createdAt: raw.createdAt };
}
function threads(raw: CoachingThread[]): CoachingThread[] {
  if (!Array.isArray(raw) || raw.length > 200) throw new Error('A coaching study supports at most 200 discussions.');
  const ids = new Set<string>();
  return raw.map(item => {
    if (!item || !studyIdentifier(item.id) || ids.has(item.id) || !Array.isArray(item.messages) || item.messages.length < 1 || item.messages.length > 50) throw new Error('Invalid coaching discussion (1–50 messages required).');
    ids.add(item.id);
    const p = item.position;
    if (!p || !studyIdentifier(p.chapterId) || !bounded(p.nodeId, 1024) || !bounded(p.rootSfen, 512) || !bounded(p.sfen, 512) || !Array.isArray(p.moves) || p.moves.length > 256) throw new Error('Invalid discussion position.');
    const position = Position.newBySFEN(p.rootSfen);
    if (!position || position.sfen !== p.rootSfen) throw new Error('Invalid discussion root.');
    for (const usi of p.moves) {
      if (typeof usi !== 'string') throw new Error('Invalid discussion move.');
      const move = position.createMoveByUSI(usi); if (!move || !position.doMove(move)) throw new Error('Illegal discussion move.');
    }
    if (position.sfen !== p.sfen) throw new Error('Discussion position does not match its moves.');
    const messages = item.messages.map(message);
    if (new Set(messages.map(value => value.id)).size !== messages.length) throw new Error('Duplicate coaching message identifier.');
    const resolution = item.resolution;
    if (resolution && (typeof resolution.resolved !== 'boolean' || !timestamp(resolution.at))) throw new Error('Invalid discussion resolution.');
    return { id: item.id, position: { chapterId: p.chapterId, nodeId: p.nodeId, rootSfen: p.rootSfen, sfen: p.sfen, moves: [...p.moves] }, messages, ...(resolution ? { resolution: { resolved: resolution.resolved, author: author(resolution.author), at: resolution.at } } : {}) };
  });
}
function snapshot(raw: unknown): CoachingSnapshot {
  const content = parseStudyContent(raw);
  // Selection is local navigation, never a shared content edit.
  content.chapters.forEach(chapter => { chapter.tree.selectedId = null; });
  return { ...content, threads: threads((raw as CoachingSnapshot).threads) };
}
export function parseCoachingData(raw: CoachingData): CoachingData {
  if (!raw || !studyIdentifier(raw.shareId) || JSON.stringify(raw).length > COACHING_LIMIT) throw new Error('Invalid or oversized coaching data.');
  return { shareId: raw.shareId, base: snapshot(raw.base), threads: threads(raw.threads) };
}
export function coachingSnapshot(study: NamedStudy): CoachingSnapshot { return snapshot({ ...study, threads: study.coaching?.threads ?? [] }); }
export function coachingPackage(study: NamedStudy): CoachingPackage {
  if (!study.coaching) throw new Error('Enable coaching for this study first.');
  const value: CoachingPackage = { format: 'shogi-coaching-study', version: 1, shareId: study.coaching.shareId, base: study.coaching.base, study: coachingSnapshot(study) };
  return parseCoachingPackage(JSON.stringify(value));
}
export function parseCoachingPackage(text: string): CoachingPackage {
  if (text.length > COACHING_LIMIT) throw new Error('Coaching package exceeds 2 MB.');
  const raw = JSON.parse(text) as CoachingPackage;
  if (raw?.format !== 'shogi-coaching-study' || raw.version !== 1 || !studyIdentifier(raw.shareId)) throw new Error('Unsupported coaching package.');
  return { format: raw.format, version: 1, shareId: raw.shareId, base: snapshot(raw.base), study: snapshot(raw.study) };
}
export function discussionNode(study: NamedStudy, thread: CoachingThread) {
  const chapter = study.chapters.find(item => item.id === thread.position.chapterId);
  const path = chapter && variationPath(chapter.tree, thread.position.nodeId);
  return path && path[0].sfen === thread.position.rootSfen && coachingKey(path.slice(1).map(node => node.move)) === coachingKey(thread.position.moves) && path.at(-1)!.sfen === thread.position.sfen ? { chapter: chapter!, node: path.at(-1)! } : undefined;
}
export function previewCoachingMerge(local: NamedStudy, incoming: CoachingPackage, choices: CoachingChoices = {}) {
  if (!local.coaching || local.coaching.shareId !== incoming.shareId) throw new Error('Open the matching coaching study before merging.');
  if (coachingKey(local.coaching.base) !== coachingKey(incoming.base)) throw new Error('These packages do not share the same starting snapshot. Restore the matching library backup before merging.');
  const base = incoming.base, ours = coachingSnapshot(local), theirs = incoming.study;
  const conflicts: CoachingConflict[] = []; const changes: string[] = [];
  const merge = <T,>(key: string, label: string, b: T, l: T, r: T): T => {
    if (coachingKey(l) === coachingKey(r) || coachingKey(b) === coachingKey(r)) return l;
    changes.push(label);
    if (coachingKey(b) === coachingKey(l)) return r;
    conflicts.push({ key, label, local: l === undefined ? '(removed)' : JSON.stringify(l, null, 2), incoming: r === undefined ? '(removed)' : JSON.stringify(r, null, 2) });
    return Object.hasOwn(choices, key) && choices[key] === 'incoming' ? r : l;
  };
  const collection = <T extends { id: string }>(key: string, label: (value: T) => string, b: T[], l: T[], r: T[], custom?: (id: string, bv: T | undefined, lv: T, rv: T) => T): T[] => {
    const keys = [...new Set([...l, ...r, ...b].map(value => value.id))];
    return keys.map(id => {
      const bv = b.find(value => value.id === id), lv = l.find(value => value.id === id), rv = r.find(value => value.id === id);
      return custom && lv && rv ? custom(id, bv, lv, rv) : merge(`${key}:${id}`, `${label(lv ?? rv ?? bv!)}${rv === undefined ? ' (removed)' : bv === undefined ? ' (added)' : ''}`, bv, lv, rv);
    }).filter((item): item is T => item !== undefined);
  };
  let chapters = collection('chapter', value => `Chapter: ${value.title}`, base.chapters, ours.chapters, theirs.chapters);
  if (!chapters.length) {
    const key = 'chapter-set'; changes.push('Chapter set');
    conflicts.push({ key, label: 'Both edits together remove every chapter', local: JSON.stringify(ours.chapters, null, 2), incoming: JSON.stringify(theirs.chapters, null, 2) });
    chapters = choices[key] === 'incoming' ? theirs.chapters : ours.chapters;
  }
  const order = merge('chapter-order', 'Chapter order', base.chapters.map(c => c.id), ours.chapters.map(c => c.id), theirs.chapters.map(c => c.id));
  const chapterOrder = [...new Set([...order, ...chapters.map(c => c.id)])];
  chapters.sort((a, b) => chapterOrder.indexOf(a.id) - chapterOrder.indexOf(b.id));
  const mergedThreads = collection('discussion', () => 'Discussion', base.threads, ours.threads, theirs.threads, (id, b, l, r) => ({
    id, position: merge(`position:${id}`, 'Discussion position', b?.position, l.position, r.position)!,
    resolution: merge(`resolution:${id}`, 'Discussion resolution', b?.resolution, l.resolution, r.resolution),
    messages: collection(`message:${id}`, value => `Message by ${value.author.name}`, b?.messages ?? [], l.messages, r.messages).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
  }));
  const merged = { title: merge('title', 'Study name', base.title, ours.title, theirs.title), tags: merge('tags', 'Study tags', base.tags, ours.tags, theirs.tags), chapters, threads: mergedThreads };
  return { merged, conflicts, changes: [...new Set(changes)], unresolved: conflicts.filter(conflict => !Object.hasOwn(choices, conflict.key) || !['local', 'incoming'].includes(choices[conflict.key])) };
}
export function applyCoachingAction(library: StudyLibrary, action: CoachingAction): StudyLibrary {
  const next = clone(library); const study = next.studies.find(item => item.id === next.activeStudyId)!;
  const chapter = study.chapters.find(item => item.id === next.activeChapterId)!;
  if (action.type === 'study-coaching-enable') {
    if (!study.coaching) study.coaching = { shareId: crypto.randomUUID(), base: coachingSnapshot(study), threads: [] };
  } else if (action.type === 'study-coaching-import') {
    if (action.expected !== coachingKey(study)) throw new Error('The study changed after the import preview. Preview the package again.');
    const incoming = parseCoachingPackage(action.text);
    if (action.mode === 'add') {
      if (next.studies.some(item => item.coaching?.shareId === incoming.shareId)) throw new Error('This shared study already exists. Open it and preview a merge.');
      const ids = new Set(next.studies.flatMap(item => [item.id, ...item.chapters.map(c => c.id)]));
      if (incoming.study.chapters.some(c => ids.has(c.id))) throw new Error('A package chapter already exists locally. Use the original coaching study or restore its matching library backup.');
      const added: NamedStudy = { id: crypto.randomUUID(), ...incoming.study, coaching: { shareId: incoming.shareId, base: incoming.base, threads: incoming.study.threads } };
      // Discussions belong to coaching metadata, not the study's ordinary content fields.
      delete (added as NamedStudy & { threads?: CoachingThread[] }).threads;
      next.studies.push(added); next.activeStudyId = added.id; next.activeChapterId = added.chapters[0].id;
    } else if (action.mode === 'merge') {
      const preview = previewCoachingMerge(study, incoming, action.choices);
      if (preview.unresolved.length) throw new Error('Choose a version for every conflicting edit before merging.');
      study.title = preview.merged.title; study.tags = preview.merged.tags;
      study.chapters = preview.merged.chapters.map(c => {
        const selected = study.chapters.find(old => old.id === c.id)?.tree.selectedId;
        return { ...c, tree: { ...c.tree, selectedId: selected && variationPath(c.tree, selected) ? selected : null } };
      });
      study.coaching!.threads = preview.merged.threads;
      if (!study.chapters.some(c => c.id === next.activeChapterId)) next.activeChapterId = study.chapters[0].id;
    } else throw new Error('Choose Add shared study or Merge into this study.');
  } else {
    if (!study.coaching) throw new Error('Enable coaching for this study first.');
    const thread = 'threadId' in action ? study.coaching.threads.find(item => item.id === action.threadId) : undefined;
    if (action.type === 'study-coaching-post') {
      const path = variationPath(chapter.tree, action.nodeId);
      if (!path || chapter.tree.selectedId !== action.nodeId || path.at(-1)!.sfen !== action.sfen) throw new Error('The selected saved position changed. Select it again before posting.');
      study.coaching.threads.push({ id: crypto.randomUUID(), position: { chapterId: chapter.id, nodeId: action.nodeId, rootSfen: path[0].sfen, moves: path.slice(1).map(node => node.move!), sfen: action.sfen }, messages: [message({ id: crypto.randomUUID(), author: action.author, text: action.text.trim(), createdAt: Date.now() })] });
    } else {
      if (!thread) throw new Error('This discussion no longer exists.');
      if (action.type === 'study-coaching-reply') thread.messages.push(message({ id: crypto.randomUUID(), author: action.author, text: action.text.trim(), createdAt: Date.now() }));
      else if (action.type === 'study-coaching-resolve') {
        if (action.expected !== coachingKey(thread.resolution)) throw new Error('The discussion status changed. Reopen it before changing its status.');
        thread.resolution = { resolved: action.resolved, author: author(action.author), at: Date.now() };
      } else if (action.type === 'study-coaching-open') {
        const target = discussionNode(study, thread); if (!target) throw new Error('The original saved position was removed or changed. The discussion and its captured line remain available.');
        next.activeChapterId = target.chapter.id; target.chapter.tree.selectedId = target.node.id;
      }
    }
  }
  return next;
}
