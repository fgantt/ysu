import { Square } from 'tsshogi';
export const MOVE_GLYPHS = ['', '!', '?', '!!', '??', '!?', '?!'] as const;
export const MARK_COLORS = { green: '#1a9c62', red: '#df4545', blue: '#328ce5', yellow: '#b28a00' };
export interface BoardMark { kind: 'arrow' | 'circle'; from: string; to?: string; color: keyof typeof MARK_COLORS }
export interface PositionAnnotations { bookmark?: boolean; tags?: string[]; glyph?: string; marks?: BoardMark[]; repertoireRole?: 'none' | 'preferred' | 'alternative' }
export function parseTags(raw: string): string[] {
  const tags = [...new Set(raw.split(',').map(tag => tag.trim()).filter(Boolean))];
  if (tags.length > 10 || tags.some(tag => tag.length > 40)) throw new Error('Use at most 10 tags of 40 characters each.');
  return tags;
}
export function validAnnotations(value: PositionAnnotations): boolean {
  return (value.bookmark === undefined || typeof value.bookmark === 'boolean') &&
    (value.repertoireRole === undefined || ['none', 'preferred', 'alternative'].includes(value.repertoireRole)) &&
    (value.tags === undefined || (Array.isArray(value.tags) && value.tags.length <= 10 && new Set(value.tags).size === value.tags.length && value.tags.every(tag => typeof tag === 'string' && tag.length > 0 && tag.length <= 40 && tag.trim() === tag))) &&
    (value.glyph === undefined || (MOVE_GLYPHS as readonly string[]).includes(value.glyph)) &&
    (value.marks === undefined || (Array.isArray(value.marks) && value.marks.length <= 32 && value.marks.every(mark => !!mark &&
      ['arrow', 'circle'].includes(mark.kind) && Object.hasOwn(MARK_COLORS, mark.color) && typeof mark.from === 'string' && /^[1-9][a-i]$/.test(mark.from) && !!Square.newByUSI(mark.from) &&
      (mark.kind === 'circle' ? mark.to === undefined : typeof mark.to === 'string' && /^[1-9][a-i]$/.test(mark.to) && mark.to !== mark.from))));
}
