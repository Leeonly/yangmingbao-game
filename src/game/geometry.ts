import type { Rect, Vec2 } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

export function angleDiff(from: number, to: number): number {
  return normalizeAngle(to - from);
}

export function lerpAngle(current: number, target: number, maxStep: number): number {
  const diff = angleDiff(current, target);
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function circleIntersectsRect(cx: number, cy: number, radius: number, r: Rect): boolean {
  const nearestX = clamp(cx, r.x, r.x + r.w);
  const nearestY = clamp(cy, r.y, r.y + r.h);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

export function resolveCircleRect(pos: Vec2, radius: number, r: Rect): boolean {
  const nearestX = clamp(pos.x, r.x, r.x + r.w);
  const nearestY = clamp(pos.y, r.y, r.y + r.h);
  const dx = pos.x - nearestX;
  const dy = pos.y - nearestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) return false;

  if (distSq > 0.0001) {
    const d = Math.sqrt(distSq);
    const push = radius - d;
    pos.x += (dx / d) * push;
    pos.y += (dy / d) * push;
  } else {
    // Inside rect center fallback: push out along shortest axis
    const left = pos.x - r.x;
    const right = r.x + r.w - pos.x;
    const top = pos.y - r.y;
    const bottom = r.y + r.h - pos.y;
    const minEdge = Math.min(left, right, top, bottom);
    if (minEdge === left) pos.x = r.x - radius;
    else if (minEdge === right) pos.x = r.x + r.w + radius;
    else if (minEdge === top) pos.y = r.y - radius;
    else pos.y = r.y + r.h + radius;
  }
  return true;
}

// Liang-Barsky ray/segment vs AABB intersection. Returns t in [0, 1] or null.
export function rayRectIntersectT(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: Rect
): number | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const checks: Array<[number, number]> = [
    [-dx, x1 - r.x],
    [dx, r.x + r.w - x1],
    [-dy, y1 - r.y],
    [dy, r.y + r.h - y1],
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return null;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return null;
        if (t < t1) t1 = t;
      }
    }
  }

  return t0 <= t1 ? t0 : null;
}

export function hasLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  blockers: Rect[]
): boolean {
  for (let i = 0; i < blockers.length; i++) {
    const t = rayRectIntersectT(ax, ay, bx, by, blockers[i]);
    if (t !== null && t > 0.001 && t < 0.999) {
      return false;
    }
  }
  return true;
}

export function buildVisionPolygon(
  ox: number,
  oy: number,
  angle: number,
  fov: number,
  range: number,
  blockers: Rect[],
  rayCount = 28
): Vec2[] {
  const pts: Vec2[] = [{ x: ox, y: oy }];
  const startAngle = angle - fov * 0.5;
  for (let i = 0; i <= rayCount; i++) {
    const a = startAngle + (fov * i) / rayCount;
    const ex = ox + Math.cos(a) * range;
    const ey = oy + Math.sin(a) * range;
    let bestT = 1;
    for (let j = 0; j < blockers.length; j++) {
      const t = rayRectIntersectT(ox, oy, ex, ey, blockers[j]);
      if (t !== null && t < bestT) {
        bestT = t;
      }
    }
    pts.push({
      x: ox + (ex - ox) * bestT,
      y: oy + (ey - oy) * bestT,
    });
  }
  return pts;
}

export function distPointToRect(px: number, py: number, r: Rect): number {
  const nx = clamp(px, r.x, r.x + r.w);
  const ny = clamp(py, r.y, r.y + r.h);
  return Math.hypot(px - nx, py - ny);
}
