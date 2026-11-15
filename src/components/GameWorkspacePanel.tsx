import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { PANEL_FOCUS_EVENT, usePanelStacking } from '../hooks/usePanelStacking';
import './GameWorkspacePanel.css';

// Navigation stays above raised game/analysis panels, below modal dialogs (1000).
export const GAME_MENU_LAYER = 999;
export const GAME_LAYOUT_RESET = 'game-workspace:reset-layout';
export type GamePanelId = 'history' | 'clocks' | 'menu';
export interface GamePanelBounds { left: number; top: number; width: number; height: number }
export const gamePanelKey = (id: GamePanelId) => `shogi-workspace-panel:${id}`;

export function fitGamePanel(bounds: GamePanelBounds, id: GamePanelId): GamePanelBounds {
  const minimumWidth = id === 'menu' ? 150 : 220;
  const minimumHeight = id === 'history' ? 180 : id === 'clocks' ? 240 : 44;
  const width = Math.max(Math.min(minimumWidth, innerWidth - 16), Math.min(bounds.width, innerWidth - 16));
  const height = id === 'menu' ? 44 : Math.max(Math.min(minimumHeight, innerHeight - 16), Math.min(bounds.height, innerHeight - 16));
  return { width, height, left: Math.max(72, Math.min(bounds.left, innerWidth - 80)), top: Math.max(8, Math.min(bounds.top, innerHeight - 40)) };
}

function defaultBounds(id: GamePanelId): GamePanelBounds {
  const group = document.querySelector('.movable-game-group')?.getBoundingClientRect();
  const left = group && group.width > 0 ? group.left : 16;
  const right = group && group.width > 0 ? group.right : innerWidth - 16;
  const top = group && group.width > 0 ? group.top : 16;
  return fitGamePanel({
    left: id === 'history' ? left : right - 245,
    top: top + (id === 'history' ? 350 : id === 'clocks' ? 90 : 25),
    width: 245,
    height: id === 'history' ? Math.max(220, innerHeight - top - 370) : id === 'clocks' ? 240 : 44,
  }, id);
}
function savedBounds(id: GamePanelId): GamePanelBounds | null {
  try {
    const value = JSON.parse(localStorage.getItem(gamePanelKey(id)) || 'null');
    if (value && ['left', 'top', 'width', 'height'].every(key => Number.isFinite(value[key]))) return fitGamePanel(value, id);
  } catch { /* Fall back to the familiar arrangement. */ }
  return null;
}

/** Independent screen-space panel: changing the board scale never scales text. */
export function GameWorkspacePanel({ id, title, visible = true, onHide, children }: {
  id: GamePanelId; title: string; visible?: boolean; onHide?: () => void; children: ReactNode;
}) {
  const [bounds, setBounds] = useState<GamePanelBounds | null>(() => savedBounds(id));
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; bounds: GamePanelBounds } | null>(null);
  const zIndex = usePanelStacking(`game-${id}`);
  useLayoutEffect(() => { setBounds(current => current ?? defaultBounds(id)); }, [id]);
  useEffect(() => {
    if (!bounds) return;
    try { localStorage.setItem(gamePanelKey(id), JSON.stringify(bounds)); } catch { /* Session layout still works. */ }
  }, [id, bounds]);
  useEffect(() => {
    let resetFrame = 0;
    const reset = () => { drag.current = null; cancelAnimationFrame(resetFrame); resetFrame = requestAnimationFrame(() => setBounds(defaultBounds(id))); };
    const resize = () => setBounds(current => current && fitGamePanel(current, id));
    window.addEventListener(GAME_LAYOUT_RESET, reset);
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(resetFrame); window.removeEventListener(GAME_LAYOUT_RESET, reset); window.removeEventListener('resize', resize); };
  }, [id]);
  useEffect(() => {
    if (!visible || !frame.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const element = frame.current;
      if (!element || !element.offsetWidth || !element.offsetHeight) return;
      setBounds(current => {
        if (!current || current.width === element.offsetWidth && current.height === element.offsetHeight) return current;
        return fitGamePanel({ ...current, width: element.offsetWidth, height: element.offsetHeight }, id);
      });
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [id, visible]);
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !bounds) return;
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, bounds };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  return createPortal(<div ref={frame} hidden={!visible} role="region" aria-label={`${title} panel`}
    className={`game-page-compact game-workspace-panel game-workspace-${id}`} style={{ ...bounds, zIndex: id === 'menu' ? GAME_MENU_LAYER : zIndex, visibility: bounds ? undefined : 'hidden' }}
    onPointerDownCapture={() => { if (id !== 'menu') window.dispatchEvent(new CustomEvent(PANEL_FOCUS_EVENT, { detail: `game-${id}` })); }}>
    <div className="game-workspace-panel-header">
      <button type="button" className="game-workspace-panel-grip" aria-label={`Move ${title}`} title="Drag to move; use arrow keys to adjust position"
        onPointerDown={down} onPointerMove={event => {
          const start = drag.current;
          if (start?.pointer === event.pointerId) setBounds(fitGamePanel({ ...start.bounds, left: start.bounds.left + event.clientX - start.x, top: start.bounds.top + event.clientY - start.y }, id));
        }} onPointerUp={event => {
          drag.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          const step = event.shiftKey ? 20 : 5;
          setBounds(current => current && fitGamePanel({ ...current, left: current.left + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0), top: current.top + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0) }, id));
        }}><span aria-hidden="true">⠿</span>{id !== 'menu' && title}</button>
      {onHide && <button type="button" className="game-workspace-panel-hide" aria-label={`Hide ${title}`} onClick={onHide}>×</button>}
    </div>
    <div className="game-workspace-panel-content">{children}</div>
  </div>, document.body);
}
