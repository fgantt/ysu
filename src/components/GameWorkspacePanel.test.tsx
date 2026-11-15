import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovableGameGroup } from './MovableGameGroup';
import { GameWorkspacePanel, GAME_LAYOUT_RESET, gamePanelKey } from './GameWorkspacePanel';

let resize: ResizeObserverCallback;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { resize = callback; }
    observe() {} disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('independent game panels', () => {
  it('renders outside transformed game content, remembers moves, and restores bounds', () => {
    const view = render(<div style={{ transform: 'scale(1.5)' }}><GameWorkspacePanel id="history" title="Move History">Moves</GameWorkspacePanel></div>);
    const panel = screen.getByRole('region', { name: 'Move History panel' });
    expect(view.container.contains(panel)).toBe(false);
    expect(panel.style.transform).toBe('');
    const start = parseFloat(panel.style.left);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move Move History' }), { key: 'ArrowRight' });
    expect(parseFloat(panel.style.left)).toBe(start + 5);
    const saved = panel.getAttribute('style');
    view.unmount();
    render(<GameWorkspacePanel id="history" title="Move History">Moves</GameWorkspacePanel>);
    expect(screen.getByRole('region', { name: 'Move History panel' }).style.left).toBe(`${start + 5}px`);
    expect(saved).toContain('width:');
  });

  it('resizes its content box without using a scaling transform', () => {
    render(<GameWorkspacePanel id="clocks" title="Clocks">Time</GameWorkspacePanel>);
    const panel = screen.getByRole('region', { name: 'Clocks panel' });
    Object.defineProperties(panel, { offsetWidth: { value: 300 }, offsetHeight: { value: 250 } });
    act(() => resize([], {} as ResizeObserver));
    expect(panel.style.width).toBe('300px');
    expect(panel.style.height).toBe('250px');
    expect(panel.style.transform).toBe('');
    expect(JSON.parse(localStorage.getItem(gamePanelKey('clocks'))!).width).toBe(300);
  });

  it('keeps the menu above a raised board and other panels while leaving modals above it', () => {
    const action = vi.fn();
    const view = render(<>
      <MovableGameGroup><div className="board">Board surface</div></MovableGameGroup>
      <GameWorkspacePanel id="menu" title="Menu"><button onClick={action}>Menu action</button></GameWorkspacePanel>
      <GameWorkspacePanel id="clocks" title="Clocks">Time</GameWorkspacePanel>
    </>);
    const down = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(down, 'button', { value: 0 });
    fireEvent(screen.getByText('Board surface'), down);
    const group = view.container.querySelector<HTMLElement>('.movable-game-group')!;
    const menu = screen.getByRole('region', { name: 'Menu panel' });
    const clocks = screen.getByRole('region', { name: 'Clocks panel' });
    expect(Number(group.style.zIndex)).toBeGreaterThan(Number(clocks.style.zIndex));
    expect(Number(menu.style.zIndex)).toBeGreaterThan(Number(group.style.zIndex));
    expect(Number(menu.style.zIndex)).toBeGreaterThan(Number(clocks.style.zIndex));
    expect(Number(menu.style.zIndex)).toBeLessThan(1000);
    fireEvent.click(screen.getByRole('button', { name: 'Menu action' }));
    expect(action).toHaveBeenCalledOnce();
  });

  it('hides without losing its position and restores the default layout on reset', async () => {
    localStorage.setItem(gamePanelKey('history'), JSON.stringify({ left: 350, top: 200, width: 400, height: 300 }));
    const hide = vi.fn();
    const view = render(<GameWorkspacePanel id="history" title="Move History" onHide={hide}>Moves</GameWorkspacePanel>);
    fireEvent.click(screen.getByRole('button', { name: 'Hide Move History' }));
    expect(hide).toHaveBeenCalledOnce();
    view.rerender(<GameWorkspacePanel id="history" title="Move History" visible={false}>Moves</GameWorkspacePanel>);
    expect(screen.queryByRole('region')).toBeNull();
    view.rerender(<GameWorkspacePanel id="history" title="Move History">Moves</GameWorkspacePanel>);
    expect(screen.getByRole('region').style.left).toBe('350px');
    act(() => window.dispatchEvent(new Event(GAME_LAYOUT_RESET)));
    await waitFor(() => expect(screen.getByRole('region').style.width).toBe('245px'));
  });
});
