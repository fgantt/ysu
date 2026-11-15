import type { PieceType } from 'tsshogi';

/** Type 2 measurements, mm: https://www.shogi.cloud/en/shogi-piece-dimensions/
 * 81° is the plan-view base angle; 85° is the thickness-section base angle.
 * Interpret the latter as a symmetric section: included wedge = 2 * (90 - 85).
 * The thin-end thickness is derived, not separately measured in the source.
 * 70px squares represent 330mm / 9 files; all three axes use the same scale.
 */
export const KOMA_PIXELS_PER_MM = 70 / (330 / 9);
export const KOMA_WEDGE_DEGREES = 2 * (90 - 85);
const dimensions = {
  king: { length: 31.5, width: 28, thickness: 9.5 },
  rook: { length: 30.5, width: 27, thickness: 9 },
  bishop: { length: 30.5, width: 27, thickness: 9 },
  gold: { length: 29.5, width: 26, thickness: 8.75 },
  silver: { length: 29.5, width: 26, thickness: 8.75 },
  knight: { length: 28.5, width: 25, thickness: 8.25 },
  lance: { length: 28, width: 23, thickness: 8 },
  pawn: { length: 27, width: 22.5, thickness: 7.75 },
};

export function komaProfile(type: PieceType) {
  const base = type === 'promPawn' ? 'pawn' : type === 'promLance' ? 'lance'
    : type === 'promKnight' ? 'knight' : type === 'promSilver' ? 'silver'
    : type === 'horse' ? 'bishop' : type === 'dragon' ? 'rook' : type;
  const mm = dimensions[base];
  const frontMm = mm.thickness - mm.length * Math.tan(KOMA_WEDGE_DEGREES * Math.PI / 180);
  return {
    front: frontMm * KOMA_PIXELS_PER_MM,
    back: mm.thickness * KOMA_PIXELS_PER_MM,
    width: mm.width * KOMA_PIXELS_PER_MM,
    height: mm.length * KOMA_PIXELS_PER_MM,
  };
}

export function komaLayerClip(layer: number, front: number, back: number, reversed: boolean) {
  const cut = Math.max(0, Math.min(100, (layer - front) / (back - front) * 100));
  return `inset(${reversed ? 0 : cut}% 0 ${reversed ? cut : 0}% 0)`;
}
