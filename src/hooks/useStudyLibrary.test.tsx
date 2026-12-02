import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InitialPositionSFEN } from 'tsshogi';
import { useStudyLibrary } from './useStudyLibrary';
import { activeChapter, editStudyLibrary, newStudyLibrary, STUDY_LIBRARY_KEY } from '../utils/studyLibrary';
import { emptyStudy, saveVariation, VARIATION_STORAGE_KEY } from '../utils/variationTree';
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
describe('Study library persistence', () => {
  it('migrates the legacy chapter on the first deliberate edit and restores the whole library', () => {
    const legacy = saveVariation(emptyStudy(), InitialPositionSFEN.STANDARD, ['7g7f'], 'Legacy');
    localStorage.setItem(VARIATION_STORAGE_KEY, JSON.stringify(legacy));
    const view = renderHook(useStudyLibrary);
    expect(activeChapter(view.result.current.library).tree).toEqual(legacy);
    expect(localStorage.getItem(STUDY_LIBRARY_KEY)).toBeNull();
    act(() => view.result.current.commit(editStudyLibrary(view.result.current.library, { type: 'chapter-create', title: 'Next' })));
    const saved = view.result.current.library; view.unmount();
    const restored = renderHook(useStudyLibrary); expect(restored.result.current.library).toEqual(saved);
    expect(saved.studies[0].chapters[0].tree).toEqual(legacy);
  });
  it('retains damaged data and repairs only through explicit validated library import', () => {
    localStorage.setItem(STUDY_LIBRARY_KEY, '{bad');
    const view = renderHook(useStudyLibrary); const replacement = newStudyLibrary();
    act(() => view.result.current.commit(replacement));
    expect(localStorage.getItem(STUDY_LIBRARY_KEY)).toBe('{bad'); expect(view.result.current.error).toContain('retained');
    act(() => view.result.current.commit(replacement, true));
    expect(localStorage.getItem(STUDY_LIBRARY_KEY + ':damaged')).toBe('{bad');
    expect(view.result.current.error).toBe('');
  });
  it('keeps the whole valid library exportable when local storage is full', () => {
    const view = renderHook(useStudyLibrary);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
    const next = editStudyLibrary(view.result.current.library, { type: 'study-create', title: 'Session study' });
    act(() => view.result.current.commit(next));
    expect(view.result.current.library.studies).toHaveLength(2); expect(view.result.current.error).toContain('download');
  });
  it('preserves valid edits made in another window and keeps this session exportable', () => {
    const original = newStudyLibrary(); localStorage.setItem(STUDY_LIBRARY_KEY, JSON.stringify(original));
    const view = renderHook(useStudyLibrary);
    const remote = editStudyLibrary(original, { type: 'study-rename', title: 'Other window' });
    localStorage.setItem(STUDY_LIBRARY_KEY, JSON.stringify(remote));
    const next = editStudyLibrary(original, { type: 'study-rename', title: 'Unsaved coaching session' });
    act(() => view.result.current.commit(next));
    expect(localStorage.getItem(STUDY_LIBRARY_KEY)).toBe(JSON.stringify(remote));
    expect(view.result.current.library).toEqual(next); expect(view.result.current.error).toContain('another window');
  });
});
