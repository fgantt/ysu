import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type CSSProperties } from 'react';
import { PANEL_FOCUS_EVENT, usePanelStacking } from '../hooks/usePanelStacking';
import './MovableGameGroup.css';
export const GAME_GROUP_SIZE_KEY = 'shogi-game-group-size';
export type GroupCorner = 'nw' | 'ne' | 'sw' | 'se';
const corners: GroupCorner[] = ['nw', 'ne', 'sw', 'se'];
const MIN_SIZE = 0.5;
export interface GroupResizeStart { width: number; height: number; size: number; outerZoom: number; offset: { x: number; y: number }; corner: GroupCorner; originInset?: { x: number; y: number } }
export function resizeGameGroup(start: GroupResizeStart, dx: number, dy: number) {
  const west = start.corner.includes('w'), north = start.corner.includes('n');
  const projection = (dx * (west ? -1 : 1) * start.width + dy * (north ? -1 : 1) * start.height) / (start.width ** 2 + start.height ** 2);
  // Keep a usable minimum, but let the user enlarge beyond the viewport.
  const ratio = Math.max(MIN_SIZE / start.size, 1 + projection);
  const size = start.size * ratio;
  return { size, offset: { x: start.offset.x + ((start.originInset?.x ?? 0) + (west ? start.width : 0)) * (1 - ratio) / start.outerZoom, y: start.offset.y + ((start.originInset?.y ?? 0) + (north ? start.height : 0)) * (1 - ratio) / start.outerZoom } };
}
function savedSize() {
  try { const size = Number(localStorage.getItem(GAME_GROUP_SIZE_KEY) ?? 1); if (Number.isFinite(size)) return Math.max(MIN_SIZE, size); } catch { /* Default scale. */ }
  return 1;
}
export const GAME_GROUP_POSITION_KEY = 'shogi-game-group-position';
interface Offset { x: number; y: number }
const headings = '.column-numbers, .captured-pieces h3';
function savedOffset(): Offset {
  try {
    const value = JSON.parse(localStorage.getItem(GAME_GROUP_POSITION_KEY) ?? 'null');
    if (value && Number.isFinite(value.x) && Number.isFinite(value.y)) return value;
  } catch { /* Use the normal position if the cache is unavailable. */ }
  return { x: 0, y: 0 };
}
/** Move the compact playing workspace without intercepting board/piece interactions. */
export function MovableGameGroup({ children }: { children: ReactNode }) {
  const zIndex = usePanelStacking('game-workspace');
  const [size, setSize] = useState(savedSize);
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [offset, setOffset] = useState(savedOffset);
  const frame = useRef<HTMLDivElement>(null);
  const [resizeBounds, setResizeBounds] = useState<{ left: number; top: number; width: number; height: number; handleScale: number } | null>(null);
  const surfaceRect = () => {
    const rects = Array.from(frame.current?.querySelectorAll('.board, .captured-pieces') ?? [])
      .map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
    if (!rects.length) return frame.current!.getBoundingClientRect();
    const left = Math.min(...rects.map(rect => rect.left)), top = Math.min(...rects.map(rect => rect.top));
    const right = Math.max(...rects.map(rect => rect.right)), bottom = Math.max(...rects.map(rect => rect.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top } as DOMRect;
  };
  // Handles follow the painted board/trays, including the perspective projection,
  // rather than the much larger layout box with reserved space for panels.
  useLayoutEffect(() => {
    const element = frame.current!;
    const rect = element.getBoundingClientRect(), surface = surfaceRect();
    if (!rect.width || !element.offsetWidth) return;
    const scale = rect.width / element.offsetWidth;
    const next = { handleScale: 1 / scale, left: (surface.left - rect.left) / scale, top: (surface.top - rect.top) / scale, width: surface.width / scale, height: surface.height / scale };
    setResizeBounds(current => current && Object.keys(next).every(key => Math.abs(current[key as keyof typeof next] - next[key as keyof typeof next]) < 0.1) ? current : next);
  });

  const drag = useRef<{ pointer: number; x: number; y: number; offset: Offset; scale: number; moved: boolean; resize?: GroupResizeStart } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number; corner?: GroupCorner } | null>(null);
  const limit = (next: Offset, current: Offset): Offset => {
    const element = frame.current;
    if (!element) return next;
    const rect = element.getBoundingClientRect();
    const scale = element.offsetWidth ? rect.width / element.offsetWidth / sizeRef.current || 1 : 1;
    const anchor = element.querySelector('.column-numbers')?.getBoundingClientRect() ?? rect;
    const left = anchor.left - current.x * scale;
    const top = anchor.top - current.y * scale;
    const right = anchor.right - current.x * scale;
    return {
      x: Math.max((80 - right) / scale, Math.min(next.x, (window.innerWidth - 80 - left) / scale)),
      y: Math.max((8 - top) / scale, Math.min(next.y, (window.innerHeight - 40 - top) / scale)),
    };
  };
  useEffect(() => {
    try { localStorage.setItem(GAME_GROUP_SIZE_KEY, String(size)); } catch { /* Scaling remains available. */ }
  }, [size]);
  useEffect(() => {
    try { localStorage.setItem(GAME_GROUP_POSITION_KEY, JSON.stringify(offset)); } catch { /* Movement remains available. */ }
  }, [offset]);
  useEffect(() => {
    const resize = () => setOffset(current => limit(current, current));
    resize();
    window.addEventListener('resize', resize);
    const observer = new ResizeObserver(resize);
    if (frame.current) observer.observe(frame.current);
    return () => { window.removeEventListener('resize', resize); observer.disconnect(); };
  }, []);
  useEffect(() => {
    const reset = () => { drag.current = null; setSize(1); setOffset({ x: 0, y: 0 }); };
    window.addEventListener('game-workspace:reset-layout', reset);
    return () => window.removeEventListener('game-workspace:reset-layout', reset);
  }, []);
  const down = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const corner = target.closest<HTMLElement>('[data-group-corner]')?.dataset.groupCorner as GroupCorner | undefined;
    if (event.button !== 0 || (!corner && (!target.closest(headings) || target.closest('button, input, textarea, select, a')))) return;
    const groupRect = frame.current!.getBoundingClientRect();
    const rect = corner ? surfaceRect() : groupRect;
    const outerZoom = frame.current!.offsetWidth ? groupRect.width / frame.current!.offsetWidth / size || 1 : 1;
    drag.current = { resize: corner ? { width: rect.width, height: rect.height, size, outerZoom, offset, corner, originInset: { x: rect.left - groupRect.left, y: rect.top - groupRect.top } } : undefined, pointer: event.pointerId, x: event.clientX, y: event.clientY, offset, moved: false, scale: outerZoom };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
    start.moved = true;
    if (start.resize) {
      const next = resizeGameGroup(start.resize, event.clientX - start.x, event.clientY - start.y);
      setSize(next.size); setOffset(next.offset); return;
    }
    const next = { x: start.offset.x + (event.clientX - start.x) / start.scale, y: start.offset.y + (event.clientY - start.y) / start.scale };
    setOffset(current => limit(next, current));
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer !== event.pointerId) return;
    const start = drag.current;
    if (event.type === 'pointerup' && !start.moved) {
      const previous = lastTap.current;
      const time = Date.now();
      if (previous && previous.corner === start.resize?.corner && time - previous.time < 500 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 8) {
        if (start.resize) setSize(1); else setOffset({ x: 0, y: 0 });
        lastTap.current = null;
      } else lastTap.current = { time, x: event.clientX, y: event.clientY, corner: start.resize?.corner };
    } else lastTap.current = null;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return <div ref={frame} className="compact-main-content movable-game-group" style={{ zIndex, transform: `translate(${offset.x}px, ${offset.y}px)${size === 1 ? '' : ` scale(${size})`}`, transformOrigin: '0 0' }} onPointerDownCapture={event => { if (event.button === 0) window.dispatchEvent(new CustomEvent(PANEL_FOCUS_EVENT, { detail: 'game-workspace' })); }} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={() => { drag.current = null; }} onDoubleClick={event => { if ((event.target as HTMLElement).closest(headings)) setOffset({ x: 0, y: 0 }); }}>{children}<div className="game-group-resize-frame" style={resizeBounds ? { left: resizeBounds.left, top: resizeBounds.top, width: resizeBounds.width, height: resizeBounds.height, '--game-handle-scale': resizeBounds.handleScale } as CSSProperties : { inset: 0 }}>{corners.map(corner => <div key={corner} data-group-corner={corner} className={`game-group-corner game-group-corner-${corner}`} role="button" tabIndex={0} aria-label={`Resize game group ${corner}`} title="Drag to resize board; arrow keys adjust size; double-click resets" onDoubleClick={event => { event.stopPropagation(); setSize(1); }} onKeyDown={event => {
    if (event.key === 'Home') { event.preventDefault(); setSize(1); }
    else if (['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) {
      event.preventDefault();
      const groupRect = frame.current!.getBoundingClientRect();
      const rect = surfaceRect();
      const outerZoom = frame.current!.offsetWidth ? groupRect.width / frame.current!.offsetWidth / size || 1 : 1;
      const change = ['ArrowUp', 'ArrowRight'].includes(event.key) ? 0.05 : -0.05;
      const ratio = change / size;
      const next = resizeGameGroup({ width: rect.width, height: rect.height, size, outerZoom, offset, corner, originInset: { x: rect.left - groupRect.left, y: rect.top - groupRect.top } }, rect.width * ratio * (corner.includes('w') ? -1 : 1), rect.height * ratio * (corner.includes('n') ? -1 : 1));
      setSize(next.size); setOffset(next.offset);
    }
  }}><span aria-hidden="true">↔</span></div>)}<span className="game-group-resize-hint" aria-hidden="true">Drag corner to resize board</span></div></div>;
}
