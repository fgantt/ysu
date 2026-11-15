import { describe, expect, it } from 'vitest';
import { removeSvgShadows } from './shadowlessSvg';

describe('shadowless piece artwork', () => {
  it('removes embedded filters while preserving face artwork and other styles', () => {
    const svg = removeSvgShadows('<svg xmlns="http://www.w3.org/2000/svg"><defs><filter id="shadow"><feDropShadow/></filter></defs><path filter="url(#shadow)" style="fill:gold;filter:url(#shadow);stroke:black" d="M0 0L1 1"/></svg>');
    expect(svg).not.toContain('filter');
    expect(svg).toContain('fill:gold');
    expect(svg).toContain('stroke:black');
    expect(svg).toContain('M0 0L1 1');
  });
});
