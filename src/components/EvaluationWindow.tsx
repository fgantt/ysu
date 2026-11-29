import { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { emitTo } from '@tauri-apps/api/event';
import { EvaluationGraph } from './EvaluationGraph';
import { EVALUATION_WINDOW_CONFIG, EVALUATION_ACTION_EVENT, type EvaluationPayload } from './EvaluationHost';
import { useDynamicTheme } from '../hooks/useDynamicTheme';
import { returnSecondaryWindow, readSecondaryWindowPayload, useSecondaryWindow } from '../hooks/useSecondaryWindow';
import '../styles/themes.css';
import './UsiMonitor.css';

export function EvaluationWindow() {
  useDynamicTheme();
  const payload = useSecondaryWindow(EVALUATION_WINDOW_CONFIG, readSecondaryWindowPayload<EvaluationPayload>('points', { points: [] }));
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', localStorage.getItem('shogiVibeTheme') || 'light');
  }, []);
  return <main className="usi-monitor-window"><EvaluationGraph
    points={payload.points} workspace={payload.workspace}
    onSelectPosition={ply => void emitTo('main', EVALUATION_ACTION_EVENT, { type: 'select', ply, snapshot: payload.workspace?.key }).catch(console.error)}
    onSourceChange={source => void emitTo('main', EVALUATION_ACTION_EVENT, { type: 'source', source, snapshot: payload.workspace?.key }).catch(console.error)}
    isVisible externalWindow onDock={() => void returnSecondaryWindow(EVALUATION_WINDOW_CONFIG).catch(console.error)}
    onToggle={() => void getCurrentWindow().close()}
  /></main>;
}
