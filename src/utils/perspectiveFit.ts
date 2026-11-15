/** Fit projected surface bounds, rather than their untransformed layout boxes. */
export function fitPerspectiveWidth(width: number, left: number, right: number) {
  if (width <= 0 || right <= left) return null;
  const scale = width / (right - left);
  return { scale, x: -left * scale };
}
