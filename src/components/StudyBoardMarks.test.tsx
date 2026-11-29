import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { StudyBoardMarks } from './StudyBoardMarks';
afterEach(cleanup);
it('aligns saved arrows and circles to the existing board coordinates without intercepting play', () => {
  const view = render(<StudyBoardMarks marks={[{ kind: 'arrow', from: '7g', to: '7f', color: 'green' }, { kind: 'circle', from: '5e', color: 'red' }]} />);
  const arrow = view.getByLabelText('green arrow 7g to 7f').querySelector('line')!;
  expect(arrow).toHaveAttribute('x1', '175'); expect(arrow).toHaveAttribute('y1', '494'); expect(arrow).toHaveAttribute('y2', '418');
  expect(view.getByLabelText('red circle 5e').querySelector('circle')).toHaveAttribute('cx', '315');
  expect(view.getByLabelText('Saved study drawings')).toHaveStyle({ pointerEvents: 'none' });
});
