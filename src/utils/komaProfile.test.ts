import { describe, expect, it } from 'vitest';
import { PieceType } from 'tsshogi';
import { KOMA_PIXELS_PER_MM, komaLayerClip, komaProfile } from './komaProfile';

describe('physical koma profiles', () => {
  it('uses a thinner tip and sizes thickness by piece rank, retaining it on promotion', () => {
    const pawn = komaProfile(PieceType.PAWN);
    expect(pawn.front).toBeLessThan(pawn.back);
    expect(pawn.back).toBeLessThan(komaProfile(PieceType.KING).back);
    expect(komaProfile(PieceType.PROM_PAWN)).toEqual(pawn);
    expect(komaProfile(PieceType.DRAGON)).toEqual(komaProfile(PieceType.ROOK));
  });
  it('uses the complete Type 2 dimensions at one scale for all three axes', () => {
    const pawn = komaProfile(PieceType.PAWN);
    const king = komaProfile(PieceType.KING);
    expect(pawn.width / KOMA_PIXELS_PER_MM).toBeCloseTo(22.5);
    expect(pawn.height / KOMA_PIXELS_PER_MM).toBeCloseTo(27);
    expect(pawn.back / KOMA_PIXELS_PER_MM).toBeCloseTo(7.75);
    expect(king.width / KOMA_PIXELS_PER_MM).toBeCloseTo(28);
    expect(king.height / KOMA_PIXELS_PER_MM).toBeCloseTo(31.5);
    expect(king.back / KOMA_PIXELS_PER_MM).toBeCloseTo(9.5);
    // Symmetric 85° section gives a 10° included wedge. Tip is derived.
    expect(pawn.front / KOMA_PIXELS_PER_MM).toBeCloseTo(2.98917, 4);
    expect(Math.atan((king.back - king.front) / king.height) * 180 / Math.PI).toBeCloseTo(10);
  });

  it('leaves lower layers intact and trims the tip from upper layers in either orientation', () => {
    expect(komaLayerClip(2, 3, 8, false)).toBe('inset(0% 0 0% 0)');
    expect(komaLayerClip(6, 3, 8, false)).toBe('inset(60% 0 0% 0)');
    expect(komaLayerClip(6, 3, 8, true)).toBe('inset(0% 0 60% 0)');
  });
});
