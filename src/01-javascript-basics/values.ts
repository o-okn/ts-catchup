export type Point = { x: number; y: number };

export function moveBy(p: Point, dx: number): void {
  p.x += dx;
}

export function resetLocal(p: Point): Point {
  let local = p;
  local = { x: 0, y: 0 };
  return local;
}

export function shout(s: string): string {
  return s.toUpperCase();
}
