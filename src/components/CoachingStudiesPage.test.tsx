import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { InitialPositionSFEN } from 'tsshogi';
import { activeChapter, activeStudy, editStudyLibrary, newStudyLibrary, replaceChapterTree, STUDY_LIBRARY_KEY } from '../utils/studyLibrary';
import { coachingPackage } from '../utils/coachingStudies';
import { commentVariation, emptyStudy, saveVariation } from '../utils/variationTree';
import CoachingStudiesPage from './CoachingStudiesPage';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('./Board', () => ({ default: ({ position }: { position: { sfen: string } }) => <p data-testid="coaching-board">{position.sfen}</p> }));
vi.mock('./CapturedPieces', () => ({ default: () => null }));
const mount = () => render(<MemoryRouter><CoachingStudiesPage /></MemoryRouter>);
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function seed() {
  const tree = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['7g7f'], 'Opening');
  const library = editStudyLibrary(newStudyLibrary(tree), { type: 'study-coaching-enable' });
  localStorage.setItem(STUDY_LIBRARY_KEY, JSON.stringify(library)); return library;
}
describe('shared coaching workspace', () => {
  it('creates a line and attributed discussion, replies, resolves/reopens and restores it without engines', async () => {
    const view = mount(); fireEvent.change(screen.getByLabelText('Line moves (USI, optional)'), { target: { value: '7g7f 3c3d' } }); fireEvent.click(screen.getByRole('button', { name: 'Save coaching line' }));
    const end = screen.getByTestId('coaching-board').textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Previous' })); expect(screen.getByTestId('coaching-board').textContent).not.toBe(end);
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); expect(screen.getByTestId('coaching-board').textContent).toBe(end);
    fireEvent.click(screen.getByRole('button', { name: 'Enable coaching for this study' })); fireEvent.change(screen.getByLabelText('Your contributor name'), { target: { value: 'Alex' } });
    fireEvent.change(screen.getByLabelText('New position discussion'), { target: { value: 'Explain this defense.' } }); fireEvent.click(screen.getByRole('button', { name: 'Post position discussion' }));
    expect(screen.getByText('Alex (coach)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your contributor name'), { target: { value: 'Sam' } }); fireEvent.change(screen.getByLabelText('Your coaching role'), { target: { value: 'student' } });
    fireEvent.change(screen.getByLabelText('Reply to Alex'), { target: { value: 'I was defending the pawn.' } }); fireEvent.click(screen.getByRole('button', { name: 'Post reply' })); expect(screen.getByText('Sam (student)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resolve discussion' })); expect(screen.getByText('Resolved')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Show only open discussions')); expect(screen.queryByText('Explain this defense.')).toBeNull(); fireEvent.click(screen.getByLabelText('Show only open discussions'));
    fireEvent.click(screen.getByRole('button', { name: 'Reopen discussion' })); fireEvent.click(screen.getByRole('button', { name: 'Open discussion position' }));
    const link = screen.getByRole('link', { name: 'Download coaching study JSON' }); const file = JSON.parse(decodeURIComponent(link.getAttribute('href')!.split(',').slice(1).join(','))); expect(file.study.threads[0].messages).toHaveLength(2);
    view.unmount(); mount(); await screen.findByText('Explain this defense.'); expect(screen.getByText('I was defending the pawn.')).toBeTruthy(); expect(invoke).not.toHaveBeenCalled();
  });
  it('previews conflicts, requires an explicit chapter choice, then applies returned edits', () => {
    const base = seed(), id = activeChapter(base).tree.selectedId!;
    const local = replaceChapterTree(base, commentVariation(activeChapter(base).tree, id, 'Local note')); localStorage.setItem(STUDY_LIBRARY_KEY, JSON.stringify(local));
    const remote = replaceChapterTree(base, commentVariation(activeChapter(base).tree, id, 'Returned note')); mount();
    fireEvent.change(screen.getByLabelText('Coaching package JSON'), { target: { value: JSON.stringify(coachingPackage(activeStudy(remote))) } }); fireEvent.click(screen.getByRole('button', { name: 'Preview coaching import' }));
    expect(screen.getByText(/1 conflicts · 1 unresolved/)).toBeTruthy(); expect(screen.getByRole('button', { name: 'Apply reviewed coaching merge' })).toBeDisabled();
    expect(JSON.parse(localStorage.getItem(STUDY_LIBRARY_KEY)!).studies[0].chapters[0].tree.roots[0].children[0].comment).toBe('Local note');
    fireEvent.change(screen.getByLabelText('Conflict 1: Chapter: Main chapter'), { target: { value: 'incoming' } }); fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed coaching merge' }));
    expect(JSON.parse(localStorage.getItem(STUDY_LIBRARY_KEY)!).studies[0].chapters[0].tree.roots[0].children[0].comment).toBe('Returned note'); expect(invoke).not.toHaveBeenCalled();
  });
  it('cancels safely, invalidates changed previews and rejects malformed input', () => {
    const base = seed(); const before = localStorage.getItem(STUDY_LIBRARY_KEY); mount();
    fireEvent.change(screen.getByLabelText('Coaching package JSON'), { target: { value: JSON.stringify(coachingPackage(activeStudy(base))) } }); fireEvent.click(screen.getByRole('button', { name: 'Preview coaching import' })); fireEvent.click(screen.getByRole('button', { name: 'Cancel coaching import' })); expect(localStorage.getItem(STUDY_LIBRARY_KEY)).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'Preview coaching import' })); fireEvent.click(screen.getByRole('button', { name: 'Starting position 1' }));
    expect(screen.getByText('The study changed after this preview. Preview the package again.')).toBeTruthy(); expect(screen.getByRole('button', { name: 'Apply reviewed coaching merge' })).toBeDisabled();
    const afterSelection = localStorage.getItem(STUDY_LIBRARY_KEY); fireEvent.change(screen.getByLabelText('Coaching package JSON'), { target: { value: '{damaged' } }); fireEvent.click(screen.getByRole('button', { name: 'Preview coaching import' })); expect(screen.getByRole('alert')).toBeTruthy(); expect(localStorage.getItem(STUDY_LIBRARY_KEY)).toBe(afterSelection);
  });
  it('retains downloadable coaching work when storage fails', async () => {
    seed(); mount(); const before = localStorage.getItem(STUDY_LIBRARY_KEY);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    fireEvent.change(screen.getByLabelText('Your contributor name'), { target: { value: 'Coach' } }); fireEvent.change(screen.getByLabelText('New position discussion'), { target: { value: 'Keep this offline note.' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Post position discussion' })); });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Quota'));
    expect(localStorage.getItem(STUDY_LIBRARY_KEY)).toBe(before); expect(decodeURIComponent(screen.getByRole('link', { name: 'Download coaching study JSON' }).getAttribute('href')!)).toContain('Keep this offline note.');
  });
});
