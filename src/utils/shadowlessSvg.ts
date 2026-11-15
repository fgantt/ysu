/** Theme SVGs can carry their own drop shadows, independent of the UI's CSS. */
export function removeSvgShadows(source: string): string {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (document.querySelector('parsererror')) throw new Error('Invalid piece SVG');
  document.querySelectorAll('filter').forEach(element => element.remove());
  document.querySelectorAll('*').forEach(element => {
    element.removeAttribute('filter');
    const style = element.getAttribute('style');
    if (style) element.setAttribute('style', style.replace(/(?:^|;)\s*filter\s*:[^;]*/gi, ''));
  });
  return new XMLSerializer().serializeToString(document.documentElement);
}

const cache = new Map<string, Promise<string>>();
export function shadowlessPieceUrl(path: string): Promise<string> {
  let request = cache.get(path);
  if (!request) {
    request = fetch(path).then(response => {
      if (!response.ok) throw new Error('Cannot load piece artwork');
      return response.text();
    }).then(source => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(removeSvgShadows(source))}`);
    cache.set(path, request);
    void request.catch(() => cache.delete(path));
  }
  return request;
}
