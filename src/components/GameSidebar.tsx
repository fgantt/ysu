import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { gameMenuShortcut, type GameMenuCommand } from '../hooks/useGameMenuShortcuts';
import { SecondaryViewMenu, SECONDARY_VIEW_OPEN_EVENT } from './SecondaryViewMenu';
import './GameSidebar.css';

export interface GameSidebarProps {
  workspaceViews?: { id: string; label: string; visible: boolean; onToggle: () => void }[];
  onResetLayout?: () => void;
  isometricView?: boolean;
  onToggleIsometricView?: () => void;
  secondaryUsiAvailable?: boolean;
  secondaryAnalysisAvailable?: boolean;
  secondaryEngineViewsAvailable?: boolean;
  onExitGame: () => void;
  onNewGame: () => void;
  onOpenSettings: () => void;
  onOpenSaveModal: () => void;
  onOpenLoadModal: () => void;
  onExportGif: () => void;
  onCyclePieceTheme: () => void;
  onCycleBoardBackground: () => void;
  onToggleRecommendations?: () => void;
  recommendationsEnabled?: boolean;
  hasHumanPlayer?: boolean;
}

export const SIDEBAR_EXPANDED_KEY = 'shogi-sidebar-expanded';
export interface GameSidebarHandle { toggle: () => void; close: () => void }
const paths = {
  newGame: 'M12 5v14M5 12h14',
  save: 'M5 3h12l4 4v14H3V3h2M7 3v6h10V3M7 21v-8h10v8',
  load: 'M3 7V4h6l3 3h9v13H3V7Z',
  exportGif: 'M3 4h18v16H3ZM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4',
  history: 'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1',
  clocks: 'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  pieces: 'M12 3l7 5 2 13H3L5 8l7-5ZM9 11h6M12 8v9',
  board: 'M3 3h18v18H3ZM3 9h18M3 15h18M9 3v18M15 3v18',
  isometric: 'm12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5M12 13v9',
  hints: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0l-1 2H9l-1-2Z',
  reset: 'M3 10a9 9 0 1 1 1 8M3 3v7h7',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  exit: 'M10 3H3v18h7M8 12h13M16 7l5 5-5 5',
};
type IconName = keyof typeof paths;
function Icon({ name }: { name: IconName }) {
  return <svg className="game-sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
function Action({ label, icon, command, onClick, pressed, checked }: {
  label: string; icon: IconName; command?: GameMenuCommand; onClick: () => void; pressed?: boolean; checked?: boolean;
}) {
  const shortcut = command ? gameMenuShortcut(command) : null;
  return <button type="button" aria-label={label} title={`${label}${shortcut ? ` (${shortcut.label})` : ''}`}
    aria-keyshortcuts={shortcut?.aria} aria-pressed={pressed} role={checked !== undefined ? 'switch' : undefined} aria-checked={checked}
    onClick={onClick} className={pressed || checked ? 'is-active' : undefined}>
    <Icon name={icon} /><span className="game-sidebar-label">{label}</span>
    {shortcut && <kbd className="game-sidebar-shortcut" aria-hidden="true">{shortcut.label}</kbd>}
  </button>;
}

/** Fixed navigation; expansion changes only its overlay width, never scene layout. */
export const GameSidebar = forwardRef<GameSidebarHandle, GameSidebarProps>((props, ref) => {
  const [expanded, setExpanded] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_EXPANDED_KEY) === 'true'; } catch { return false; }
  });
  const trigger = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => ({ toggle: () => setExpanded(value => !value), close: () => setExpanded(false) }), []);
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_EXPANDED_KEY, String(expanded)); } catch { /* Keep the session preference. */ }
  }, [expanded]);
  const section = (label: string, children: ReactNode) => <div className="game-sidebar-section" role="group" aria-label={label}>{children}</div>;
  return createPortal(<nav aria-label="Game navigation" className={`game-sidebar${expanded ? ' is-expanded' : ''}`} onKeyDown={event => {
    if (event.key === 'Escape' && !event.defaultPrevented && expanded) { event.preventDefault(); setExpanded(false); trigger.current?.focus(); }
  }}>
    <div className="game-sidebar-header">
      <button ref={trigger} type="button" aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'} title={`${expanded ? 'Collapse' : 'Expand'} navigation (${gameMenuShortcut('menu').label})`}
        aria-expanded={expanded} aria-controls="game-sidebar-actions" aria-keyshortcuts={gameMenuShortcut('menu').aria} onClick={event => { if (event.detail <= 1) setExpanded(value => !value); }}>
        <svg className="game-sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={expanded ? 'm14 6-6 6 6 6' : 'm10 6 6 6-6 6'} /></svg>
        <span className="game-sidebar-label">Navigation</span>
      </button>
    </div>
    <div className="game-sidebar-actions" id="game-sidebar-actions">
      {section('Game', <>
        <Action label="New Game" icon="newGame" command="newGame" onClick={props.onNewGame} />
        <Action label="Save Game" icon="save" command="save" onClick={props.onOpenSaveModal} />
        <Action label="Load Game" icon="load" command="load" onClick={props.onOpenLoadModal} />
        <Action label="Export GIF" icon="exportGif" command="exportGif" onClick={props.onExportGif} />
      </>)}
      {section('Workspace', <>
        {props.workspaceViews?.map(view => <Action key={view.id} label={view.label} icon={view.id === 'history' ? 'history' : 'clocks'} pressed={view.visible} onClick={view.onToggle} />)}
        <SecondaryViewMenu sidebar handleShortcuts={false} available={view => view === 'usi' ? Boolean(props.secondaryUsiAvailable) : view === 'evaluation' ? Boolean(props.secondaryEngineViewsAvailable) : Boolean(props.secondaryAnalysisAvailable)} onOpen={view => window.dispatchEvent(new CustomEvent(SECONDARY_VIEW_OPEN_EVENT, { detail: view }))} />
        {props.onToggleIsometricView && <Action label="Isometric view" icon="isometric" checked={Boolean(props.isometricView)} onClick={props.onToggleIsometricView} />}
        {props.hasHumanPlayer && props.onToggleRecommendations && <Action label="Hints" icon="hints" command="hints" pressed={Boolean(props.recommendationsEnabled)} onClick={props.onToggleRecommendations} />}
        <Action label="Pieces" icon="pieces" command="pieces" onClick={props.onCyclePieceTheme} />
        <Action label="Board" icon="board" command="board" onClick={props.onCycleBoardBackground} />
        {props.onResetLayout && <Action label="Reset layout" icon="reset" onClick={props.onResetLayout} />}
      </>)}
    </div>
    <div className="game-sidebar-footer">
      <Action label="Settings" icon="settings" command="settings" onClick={props.onOpenSettings} />
      <Action label="Exit" icon="exit" command="exit" onClick={props.onExitGame} />
    </div>
  </nav>, document.body);
});
