import { useRef, useState } from 'react';
import { activeChapter, newStudyLibrary, parseStudyLibrary, STUDY_LIBRARY_KEY, type StudyLibrary } from '../utils/studyLibrary';
import { parseVariationStudy, VARIATION_STORAGE_KEY } from '../utils/variationTree';

export function useStudyLibrary() {
  const [initial] = useState(() => {
    let stored: string | null | undefined;
    try {
      const raw = localStorage.getItem(STUDY_LIBRARY_KEY); stored = raw;
      if (raw) {
        try { return { stored, library: parseStudyLibrary(raw), error: '', blocked: false }; }
        catch { return { stored, library: newStudyLibrary(), error: 'The saved study library is damaged and has been retained. Import a valid library backup to repair it. New work remains in this session.', blocked: true }; }
      }
      const legacy = localStorage.getItem(VARIATION_STORAGE_KEY);
      return { stored, library: newStudyLibrary(legacy ? parseVariationStudy(legacy) : undefined), error: '', blocked: false };
    } catch { return { stored, library: newStudyLibrary(), error: 'The saved study could not be read. It has not been overwritten; import a valid backup or save a new line to start again.', blocked: false }; }
  });
  const [library, setLibrary] = useState(initial.library);
  const [error, setError] = useState(initial.error);
  const blocked = useRef(initial.blocked);
  const lastStored = useRef(initial.stored);
  const commit = (next: StudyLibrary, repair = false) => {
    const raw = JSON.stringify(next); parseStudyLibrary(raw);
    setLibrary(next);
    try {
      if (blocked.current && !repair) throw new Error('Damaged study library has been retained. Import a valid library backup to repair it.');
      const previous = localStorage.getItem(STUDY_LIBRARY_KEY);
      if (!repair && previous !== lastStored.current) throw new Error('The stored study library changed in another window. Download this session library, then reload and review a coaching merge or explicitly restore a library backup.');
      if (previous) {
        try { parseStudyLibrary(previous); }
        catch {
          if (!repair) { blocked.current = true; throw new Error('The stored study library changed or is damaged. Import a valid backup to repair it.'); }
          localStorage.setItem(STUDY_LIBRARY_KEY + ':damaged', previous);
        }
      }
      localStorage.setItem(STUDY_LIBRARY_KEY, raw); lastStored.current = raw; blocked.current = false;
      // Keep a version-one snapshot of the active chapter for older installations.
      try { localStorage.setItem(VARIATION_STORAGE_KEY, JSON.stringify(activeChapter(next).tree)); setError(''); }
      catch { setError('The library was saved, but its legacy chapter snapshot could not be updated. Download a library backup.'); }
    } catch (cause) { setError(`${cause instanceof Error ? cause.message : 'The library could not be saved.'} The library remains in this session; download its JSON backup to keep it.`); }
  };
  return { library, error, commit };
}
