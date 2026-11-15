import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSidebar, SIDEBAR_EXPANDED_KEY, type GameSidebarHandle } from './GameSidebar';
import type { GameSidebarProps } from './GameSidebar';
import { usePanelStacking } from '../hooks/usePanelStacking';
const props = (): GameSidebarProps => ({
  onExitGame: vi.fn(), onNewGame: vi.fn(), onOpenSettings: vi.fn(), onOpenSaveModal: vi.fn(), onOpenLoadModal: vi.fn(),
  onExportGif: vi.fn(), onCyclePieceTheme: vi.fn(), onCycleBoardBackground: vi.fn(), onToggleIsometricView: vi.fn(),
  workspaceViews: [{ id: 'history', label: 'Move History', visible: true, onToggle: vi.fn() }, { id: 'clocks', label: 'Clocks', visible: true, onToggle: vi.fn() }],
  onResetLayout: vi.fn(), secondaryAnalysisAvailable: true,
});
beforeEach(() => localStorage.clear());
afterEach(() => cleanup());
describe('fixed game sidebar', () => {
  it('keeps all icon actions available while collapsed, outside the scaled workspace', () => {
    const actions = props();
    const view = render(<div style={{ transform: 'scale(2)' }}><GameSidebar {...actions} /></div>);
    const nav = screen.getByRole('navigation', { name: 'Game navigation' });
    expect(view.container.contains(nav)).toBe(false);
    expect(screen.getByRole('button', { name: 'Expand navigation' }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Save Game' }));
    expect(actions.onOpenSaveModal).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Save Game' }).title).toContain('Save Game (');
    fireEvent.click(screen.getByRole('switch', { name: 'Isometric view' }));
    expect(actions.onToggleIsometricView).toHaveBeenCalledOnce();
  });
  it('expands locally without re-rendering the scene or its stacking subscriber and remembers the preference', () => {
    const renderScene = vi.fn();
    function Scene() { usePanelStacking('sidebar-test-scene'); renderScene(); return <div>Board</div>; }
    const actions = props();
    const view = render(<><Scene /><GameSidebar {...actions} /></>);
    const count = renderScene.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Expand navigation' }));
    expect(screen.getByRole('navigation').classList.contains('is-expanded')).toBe(true);
    expect(renderScene).toHaveBeenCalledTimes(count);
    expect(localStorage.getItem(SIDEBAR_EXPANDED_KEY)).toBe('true');
    view.unmount();
    render(<GameSidebar {...actions} />);
    expect(screen.getByRole('button', { name: 'Collapse navigation' }).getAttribute('aria-expanded')).toBe('true');
  });
  it('supports shortcut expansion, Escape collapse, and repeated click protection without hiding actions', () => {
    const ref = createRef<GameSidebarHandle>();
    render(<GameSidebar ref={ref} {...props()} />);
    act(() => ref.current!.toggle());
    const trigger = screen.getByRole('button', { name: 'Collapse navigation' });
    fireEvent.click(trigger, { detail: 2 });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Expand navigation' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeVisible();
  });
  it('lets Escape dismiss the analysis flyout before collapsing navigation', () => {
    render(<GameSidebar {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand navigation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Analysis views' }));
    fireEvent.keyDown(screen.getByRole('menuitem', { name: /Candidate Moves/ }), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('button', { name: 'Collapse navigation' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('does not collapse navigation when Escape closes a flyout with no enabled engines', () => {
    render(<GameSidebar {...props()} secondaryAnalysisAvailable={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Expand navigation' }));
    const analysis = screen.getByRole('button', { name: 'Analysis views' });
    fireEvent.click(analysis);
    fireEvent.keyDown(analysis, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('button', { name: 'Collapse navigation' })).toBeVisible();
  });

  it('offers panel visibility, reset and analysis controls directly from the rail', () => {
    const actions = props();
    render(<GameSidebar {...actions} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clocks' }));
    expect(actions.workspaceViews![1].onToggle).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Reset layout' }));
    expect(actions.onResetLayout).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Analysis views' }));
    expect(screen.getByRole('menuitem', { name: /Candidate Moves/ })).toBeEnabled();
  });
});
