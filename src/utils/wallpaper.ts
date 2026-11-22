import { backgroundImageUrl } from '../data/backgroundArtwork';
import { getFallbackWallpaperImages, loadWallpaperImages } from './imageLoader';

const WALLPAPER_KEY = 'shogi-wallpaper';

export function getInitialWallpaper(paths: string[]): string | undefined {
  // Native discovery may be incomplete; keep a saved path even if not listed.
  const saved = localStorage.getItem(WALLPAPER_KEY);
  if (saved) return saved;
  const defaultPath = '/wallpapers/photo1.jpg';
  return paths.includes(defaultPath) ? defaultPath : paths[0];
}

export function applyWallpaper(path: string): void {
  document.body.style.backgroundImage = `url('${backgroundImageUrl(path)}')`;
  document.body.style.backgroundSize = 'cover';
  document.body.style.backgroundRepeat = 'no-repeat';
  document.body.style.backgroundPosition = 'center center';
  document.body.style.backgroundAttachment = 'fixed';
}

export function selectWallpaper(path: string): void {
  localStorage.setItem(WALLPAPER_KEY, path);
  applyWallpaper(path);
}

export async function restoreWallpaper(isCancelled = () => false): Promise<void> {
  // Restore synchronously to avoid showing the default while discovery runs.
  const saved = localStorage.getItem(WALLPAPER_KEY);
  if (saved) {
    if (!isCancelled()) applyWallpaper(saved);
    return;
  }
  const discovered = await loadWallpaperImages();
  if (isCancelled()) return;
  // Re-read storage after discovery: the user may have selected a wallpaper.
  const path = getInitialWallpaper(discovered.length ? discovered : getFallbackWallpaperImages());
  if (path) selectWallpaper(path);
}
