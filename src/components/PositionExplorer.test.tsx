import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { PositionExplorer } from './PositionExplorer';
import { editStudyLibrary, newStudyLibrary, replaceChapterTree } from '../utils/studyLibrary';
import { annotateVariation, emptyStudy, saveVariation } from '../utils/variationTree';
import { reviewPositions } from '../usi/gameReview';
afterEach(cleanup);
function fixture() {
  const first = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['7g7f', '3c3d'], 'First');
  let library = newStudyLibrary(first);
  library = editStudyLibrary(library, { type: 'chapter-repertoire', side: 'sente' });
  library = editStudyLibrary(library, { type: 'chapter-create', title: 'Alternative opening' });
  let second = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['2g2f', '8c8d'], 'Second');
  second = annotateVariation(second, second.roots[0].children[0].id, { repertoireRole: 'preferred', tags: ['rook'] });
  return replaceChapterTree(library, second);
}
describe('Opening explorer controls', () => {
  it('shows authored continuations and their sources, and opens the preferred source without launching searches', () => {
    const onAction = vi.fn();
    const library = fixture();
    const view = render(<PositionExplorer library={library} targetSfen={InitialPositionSFEN.STANDARD} onAction={onAction} />);
    fireEvent.click(view.getByText('Opening and position explorer', { selector: 'summary' }));
    expect(view.getByRole('status')).toHaveTextContent('2 matching saved positions');
    expect(view.getByRole('button', { name: 'Explore 7g7f' })).toBeTruthy();
    expect(view.getByText('· Preferred')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Explore 2g2f' }));
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ type: 'explorer-open', reference: expect.objectContaining({ nodeId: library.studies[0].chapters[1].tree.roots[0].children[0].id }) }));
    expect(onAction).toHaveBeenCalledOnce();
    expect(view.getByText(/Source: your local study library/)).toBeTruthy();
  });
  it('follows changing analysis targets, allows pasted SFEN and keeps malformed queries from opening data', () => {
    const library = fixture(); const onAction = vi.fn();
    const view = render(<PositionExplorer library={library} targetSfen={InitialPositionSFEN.STANDARD} onAction={onAction} />);
    fireEvent.click(view.getByText('Opening and position explorer', { selector: 'summary' }));
    const next = reviewPositions({ initialSfen: InitialPositionSFEN.STANDARD, moves: ['7g7f'] })[1];
    view.rerender(<PositionExplorer library={library} targetSfen={next} onAction={onAction} />);
    expect(view.getByRole('button', { name: 'Explore 3c3d' })).toBeTruthy();
    fireEvent.click(view.getByLabelText('Follow analysis target'));
    fireEvent.change(view.getByLabelText('Explorer SFEN'), { target: { value: 'bad' } });
    expect(view.getByRole('alert')).toHaveTextContent('SFEN');
    expect(view.queryByRole('button', { name: /Explore / })).toBeNull();
    fireEvent.change(view.getByLabelText('Explorer SFEN'), { target: { value: InitialPositionSFEN.STANDARD.replace(/ 1$/, ' 42') } });
    expect(view.getByRole('status')).toHaveTextContent('2 matching saved positions');
    expect(onAction).not.toHaveBeenCalled();
  });
  it('filters repertoire chapters and finds tagged moves by text without an exact position', () => {
    const view = render(<PositionExplorer library={fixture()} targetSfen={InitialPositionSFEN.STANDARD} onAction={vi.fn()} />);
    fireEvent.click(view.getByText('Opening and position explorer', { selector: 'summary' }));
    fireEvent.click(view.getByLabelText('Repertoire chapters only'));
    expect(view.getByRole('status')).toHaveTextContent('1 matching saved positions');
    expect(view.queryByRole('button', { name: 'Explore 2g2f' })).toBeNull();
    fireEvent.click(view.getByLabelText('Repertoire chapters only'));
    fireEvent.click(view.getByLabelText('Match an exact position'));
    fireEvent.change(view.getByLabelText('Search saved position text'), { target: { value: 'rook alternative' } });
    expect(view.getByRole('status')).toHaveTextContent('1 matching saved positions');
    expect(view.getByRole('button', { name: /Open saved position 1: My study \/ Alternative opening/ })).toBeTruthy();
    expect(view.queryByRole('region', { name: 'Saved opening continuations' })).toBeNull();
  });
});
