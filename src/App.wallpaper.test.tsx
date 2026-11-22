import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { loadWallpaperImages } from './utils/imageLoader';

vi.mock('./hooks/useDynamicTheme', () => ({ useDynamicTheme: vi.fn() }));
vi.mock('./components/GamePage', () => ({ default: () => null }));
vi.mock('./components/StartGameModal', () => ({ default: () => null }));
vi.mock('./components/SettingsPanel', () => ({ default: ({ onSelectWallpaper, currentWallpaper }: {
  onSelectWallpaper: (path: string) => void; currentWallpaper: string;
}) => <div role="dialog"><output data-testid="current-wallpaper">{currentWallpaper}</output>
  <button onClick={() => onSelectWallpaper('/wallpapers/yggdrasil-night.svg')}>Choose world tree</button>
</div> }));
vi.mock('./utils/audio', () => ({ setSoundsEnabled: vi.fn(), setVolume: vi.fn() }));
vi.mock('./utils/imageLoader', () => ({
  loadWallpaperImages: vi.fn(), loadBoardImages: vi.fn().mockResolvedValue([]),
  getFallbackWallpaperImages: vi.fn().mockReturnValue([]),
}));
const mount = () => render(<StrictMode><MemoryRouter><App /></MemoryRouter></StrictMode>);
const photo = '/wallpapers/photo1.jpg';
const tree = '/wallpapers/yggdrasil-night.svg';

describe('wallpaper persistence across application starts', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.style.backgroundImage = '';
    vi.mocked(loadWallpaperImages).mockResolvedValue([photo, tree]);
  });

  it('uses photo1 only when no saved choice exists', async () => {
    mount();
    await waitFor(() => expect(document.body.style.backgroundImage).toContain(photo));
    expect(localStorage.getItem('shogi-wallpaper')).toBe(photo);
  });

  it('restores a Home selection on a fresh application mount and in Settings', async () => {
    localStorage.setItem('shogi-wallpaper', photo);
    const app = mount();
    fireEvent.click(await screen.findByRole('button', { name: /Settings/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose world tree' }));
    expect(localStorage.getItem('shogi-wallpaper')).toBe(tree);
    expect(document.body.style.backgroundImage).toContain(`${tree}?artwork=natural-norse-3`);
    app.unmount();
    document.body.style.backgroundImage = '';
    mount();
    await waitFor(() => expect(document.body.style.backgroundImage).toContain(tree));
    fireEvent.click(await screen.findByRole('button', { name: /Settings/ }));
    expect(screen.getByTestId('current-wallpaper').textContent).toBe(tree);
  });

  it('keeps a saved wallpaper even when discovery does not list it', async () => {
    const custom = '/wallpapers/my-custom-scene.jpg';
    localStorage.setItem('shogi-wallpaper', custom);
    mount();
    await screen.findByRole('button', { name: /Settings/ });
    expect(document.body.style.backgroundImage).toContain(custom);
    expect(localStorage.getItem('shogi-wallpaper')).toBe(custom);
  });

  it('does not overwrite a choice made while startup discovery is pending', async () => {
    let finish!: (paths: string[]) => void;
    vi.mocked(loadWallpaperImages).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    mount();
    fireEvent.click(await screen.findByRole('button', { name: /Settings/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose world tree' }));
    await act(async () => finish([photo]));
    expect(document.body.style.backgroundImage).toContain(tree);
    expect(localStorage.getItem('shogi-wallpaper')).toBe(tree);
    expect(screen.getByTestId('current-wallpaper').textContent).toBe(tree);
  });

  it('does not apply a late default after the application has unmounted', async () => {
    let finish!: (paths: string[]) => void;
    vi.mocked(loadWallpaperImages).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const app = mount();
    await screen.findByRole('button', { name: /Settings/ });
    app.unmount();
    await act(async () => finish([photo]));
    expect(document.body.style.backgroundImage).toBe('');
    expect(localStorage.getItem('shogi-wallpaper')).toBeNull();
  });
});
