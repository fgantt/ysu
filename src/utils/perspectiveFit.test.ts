import { describe, expect, it } from 'vitest';
import { fitPerspectiveWidth } from './perspectiveFit';

describe('perspective width fitting', () => {
  it.each([[1090, 80, 1060], [635, 80, 1060], [1090, -20, 1150]])(
    'aligns both painted edges to a %spx slot', (width, left, right) => {
      const fit = fitPerspectiveWidth(width, left, right)!;
      expect(left * fit.scale + fit.x).toBeCloseTo(0);
      expect(right * fit.scale + fit.x).toBeCloseTo(width);
    },
  );
  it('ignores unmeasurable surfaces', () => {
    expect(fitPerspectiveWidth(0, 0, 100)).toBeNull();
    expect(fitPerspectiveWidth(100, 0, 0)).toBeNull();
  });
});
