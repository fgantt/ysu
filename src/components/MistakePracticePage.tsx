import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import type { CommandResponse, EngineConfig } from '../types/engine';
import { useMistakeTraining } from '../hooks/useMistakeTraining';
import { MistakePractice } from './MistakePractice';

export default function MistakePracticePage() {
  const navigate = useNavigate();
  const [engines, setEngines] = useState<EngineConfig[]>([]);
  const [error, setError] = useState('');
  const training = useMistakeTraining(engines);
  useEffect(() => {
    let disposed = false;
    void invoke<CommandResponse<EngineConfig[]>>('get_engines').then(response => {
      if (disposed) return;
      if (response.success && Array.isArray(response.data)) setEngines(response.data);
      else setError(response.message ?? 'Engine configurations could not be loaded. Saved solutions remain available offline.');
    }).catch(() => { if (!disposed) setError('Desktop engines are unavailable. Saved solutions remain available offline.'); });
    return () => { disposed = true; };
  }, []);
  return <main className="mistake-practice-page"><button onClick={() => navigate('/practice')}>Back to Practice</button><h1>Mistake retries</h1>{error && <p>{error}</p>}<MistakePractice payload={{ state: training.state, library: training.library, error: training.error, engines }} onAction={training.onAction} returnLabel="Back to saved exercises" /></main>;
}
