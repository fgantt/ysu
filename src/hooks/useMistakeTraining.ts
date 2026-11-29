import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { EngineConfig } from '../types/engine';
import { MistakeTrainingSession, emptyTraining, type TrainingAction } from '../usi/mistakeTraining';
import { trainingLibraryStore, type TrainingExercise } from '../utils/mistakeTraining';
import { analysisTransport } from './useAnalysisSession';

export function useMistakeTraining(engines: EngineConfig[]) {
  const library = useSyncExternalStore(trainingLibraryStore.subscribe, trainingLibraryStore.getSnapshot);
  const [state, setState] = useState(emptyTraining);
  const latest = useRef(state); latest.current = state;
  const [error, setError] = useState('');
  const session = useRef<MistakeTrainingSession | null>(null);
  useEffect(() => {
    const current = new MistakeTrainingSession(analysisTransport, (next, completed) => {
      latest.current = next; setState(next);
      if (completed && next.exercise && trainingLibraryStore.getSnapshot().library.exercises.some(item => item.id === next.exercise!.id)) {
        try { trainingLibraryStore.save(next.exercise); } catch (cause) { setError(String(cause)); }
      }
    });
    session.current = current;
    return () => { session.current = null; void current.dispose(); };
  }, []);
  const open = (exercise: TrainingExercise) => { setError(''); session.current?.open(exercise); };
  const onAction = (action: TrainingAction) => {
    try {
      setError('');
      if (action.type === 'training-import') trainingLibraryStore.import(action.text);
      else if (action.type === 'training-remove') trainingLibraryStore.remove(action.id);
      else if (action.type === 'training-open') {
        const exercise = trainingLibraryStore.getSnapshot().library.exercises.find(item => item.id === action.id);
        if (!exercise) throw new Error('This training position is no longer saved.');
        open(exercise);
      } else if (action.type === 'training-save') {
        if (action.key === latest.current.key && latest.current.exercise) trainingLibraryStore.save(latest.current.exercise);
      } else session.current?.act(action, engines);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update training positions.'); }
  };
  return { state, library, error, open, onAction };
}
