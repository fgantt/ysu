import { useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import { EvaluationGraph, type EvaluationPoint, type EvaluationWorkspace } from './EvaluationGraph';
import { SecondaryPanelFrame } from './SecondaryPanelFrame';
import { useSecondaryWindowHost, type SecondaryWindowConfig } from '../hooks/useSecondaryWindow';

export const EVALUATION_WINDOW_LABEL = 'evaluation-monitor';
export const EVALUATION_WINDOW_BOUNDS_KEY = 'shogi-evaluation-window-bounds';
export const EVALUATION_WINDOW_CONFIG: SecondaryWindowConfig = {
  label: EVALUATION_WINDOW_LABEL, panelId: 'evaluation', route: '/monitor/evaluation', queryKey: 'points',
  updateEvent: 'evaluation-monitor:points', closeEvent: 'evaluation-monitor:closed',
  boundsKey: EVALUATION_WINDOW_BOUNDS_KEY, title: 'Evaluation', errorNoun: 'evaluation',
  defaultWidth: 560, defaultHeight: 320, minWidth: 360, minHeight: 256,
};

export const EVALUATION_ACTION_EVENT = 'evaluation-monitor:action';
export interface EvaluationPayload { points: EvaluationPoint[]; workspace?: EvaluationWorkspace }
export type EvaluationAction = { type: 'select'; ply: number; snapshot: string } | { type: 'source'; source: 'game' | 'review'; snapshot: string };
interface Props { points: EvaluationPoint[]; workspace?: EvaluationWorkspace; onSelectPosition?: (ply: number) => void; onSourceChange?: (source: 'game' | 'review') => void; isVisible: boolean; onToggle: () => void; onDismiss: () => void; }

export function EvaluationHost({ points, workspace, onSelectPosition, onSourceChange, isVisible, onToggle, onDismiss }: Props) {
  const handler = useRef<(action: EvaluationAction) => void>(() => {});
  handler.current = action => {
    if (!workspace || action.snapshot !== workspace.key) return;
    if (action.type === 'select' && points.some(point => point.ply === action.ply)) onSelectPosition?.(action.ply);
    else if (action.type === 'source' && (action.source === 'game' || (action.source === 'review' && workspace.hasReview))) onSourceChange?.(action.source);
  };
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen<EvaluationAction>(EVALUATION_ACTION_EVENT, event => handler.current(event.payload)).then(fn => { if (disposed) fn(); else unlisten = fn; }).catch(console.error);
    return () => { disposed = true; unlisten?.(); };
  }, []);
  const { poppedOut, error, popOut } = useSecondaryWindowHost(EVALUATION_WINDOW_CONFIG, { points, workspace }, onDismiss, () => { if (!isVisible) onToggle(); }, { visible: isVisible, onShow: onToggle });

  return <section hidden={poppedOut || !isVisible} className="secondary-panel-dock" aria-label="Evaluation panel">
      <SecondaryPanelFrame id="evaluation" active={isVisible && !poppedOut}>
        {(floating, dock) => <EvaluationGraph points={points} workspace={workspace} onSelectPosition={onSelectPosition} onSourceChange={onSourceChange} isVisible onToggle={onToggle} onPopOut={() => void popOut()} onDock={floating ? dock : undefined} />}
      </SecondaryPanelFrame>
    {error && <p role="alert">{error}</p>}
  </section>;
}
