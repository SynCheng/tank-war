import type { WallSegment } from '@tank-war/shared';

export interface Vec2 {
  x: number;
  y: number;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function angleDiff(from: number, to: number): number {
  return normalizeAngle(to - from);
}

export function distSq(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

export function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

/**
 * Closest point on segment (x1,y1)-(x2,y2) to point (px,py).
 */
export function closestPointOnSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Vec2 {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return { x: x1, y: y1 };
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return { x: x1 + t * dx, y: y1 + t * dy };
}

/**
 * Resolves circle vs active wall segments iteratively so tanks slide smoothly without snagging.
 */
export function resolveCircleWalls(
  pos: Vec2,
  radius: number,
  wallHalfThickness: number,
  walls: WallSegment[],
  destroyedWalls: Set<string>,
  width: number,
  height: number,
): void {
  const minDist = radius + wallHalfThickness;
  const minDistSq = minDist * minDist;

  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (destroyedWalls.has(w.id)) continue;

      // Fast AABB reject
      const minX = (w.x1 < w.x2 ? w.x1 : w.x2) - minDist;
      const maxX = (w.x1 > w.x2 ? w.x1 : w.x2) + minDist;
      const minY = (w.y1 < w.y2 ? w.y1 : w.y2) - minDist;
      const maxY = (w.y1 > w.y2 ? w.y1 : w.y2) + minDist;
      if (pos.x < minX || pos.x > maxX || pos.y < minY || pos.y > maxY) continue;

      const cp = closestPointOnSegment(pos.x, pos.y, w.x1, w.y1, w.x2, w.y2);
      const dx = pos.x - cp.x;
      const dy = pos.y - cp.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < minDistSq) {
        const d = Math.sqrt(dSq);
        if (d > 0.0001) {
          const push = minDist - d;
          pos.x += (dx / d) * push;
          pos.y += (dy / d) * push;
        } else {
          // Exact center overlap fallback: push perpendicular to wall
          if (w.orientation === 'h') {
            pos.y += minDist;
          } else {
            pos.x += minDist;
          }
        }
        moved = true;
      }
    }
    if (!moved) break;
  }

  // Clamp strictly inside outer arena bounds
  const pad = radius + wallHalfThickness;
  pos.x = clamp(pos.x, pad, width - pad);
  pos.y = clamp(pos.y, pad, height - pad);
}

export interface RayHit {
  t: number; // 0..1 along displacement (dx, dy)
  x: number;
  y: number;
  nx: number;
  ny: number;
  wall: WallSegment;
}

/**
 * Exact ray vs expanded axis-aligned wall segment intersection for bullet sweeps.
 */
export function sweepBulletAgainstWalls(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  radius: number,
  wallHalfThickness: number,
  walls: WallSegment[],
  destroyedWalls: Set<string>,
): RayHit | null {
  const expand = radius + wallHalfThickness;
  let best: RayHit | null = null;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (destroyedWalls.has(w.id)) continue;

    // Axis-aligned slab for this wall segment expanded by bullet radius + half thickness
    const minX = Math.min(w.x1, w.x2) - expand;
    const maxX = Math.max(w.x1, w.x2) + expand;
    const minY = Math.min(w.y1, w.y2) - expand;
    const maxY = Math.max(w.y1, w.y2) + expand;

    let tMin = 0;
    let tMax = 1;
    let hitNx = 0;
    let hitNy = 0;

    // X slab
    if (Math.abs(dx) < 1e-8) {
      if (x0 < minX || x0 > maxX) continue;
    } else {
      const invDx = 1 / dx;
      let t1 = (minX - x0) * invDx;
      let t2 = (maxX - x0) * invDx;
      let nx = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nx = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = nx;
        hitNy = 0;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    // Y slab
    if (Math.abs(dy) < 1e-8) {
      if (y0 < minY || y0 > maxY) continue;
    } else {
      const invDy = 1 / dy;
      let t1 = (minY - y0) * invDy;
      let t2 = (maxY - y0) * invDy;
      let ny = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        ny = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        hitNx = 0;
        hitNy = ny;
      }
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) continue;
    }

    // Ignore hits right at t=0 where bullet is already moving away
    if (tMin < 0 || tMin > 1) continue;
    if (hitNx === 0 && hitNy === 0) {
      // Started inside expanded box; pick normal from shallowest penetration edge
      const dLeft = x0 - minX;
      const dRight = maxX - x0;
      const dTop = y0 - minY;
      const dBottom = maxY - y0;
      const minD = Math.min(dLeft, dRight, dTop, dBottom);
      if (minD === dLeft) hitNx = -1;
      else if (minD === dRight) hitNx = 1;
      else if (minD === dTop) hitNy = -1;
      else hitNy = 1;
    }
    // Only collide if moving into the surface
    if (dx * hitNx + dy * hitNy >= 0) continue;

    if (!best || tMin < best.t) {
      best = {
        t: tMin,
        x: x0 + dx * tMin,
        y: y0 + dy * tMin,
        nx: hitNx,
        ny: hitNy,
        wall: w,
      };
    }
  }

  return best;
}

/**
 * Checks if straight segment from (x1,y1) to (x2,y2) is clear of all active walls.
 */
export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  walls: WallSegment[],
  destroyedWalls: Set<string>,
  wallHalfThickness = 3,
): boolean {
  const hit = sweepBulletAgainstWalls(
    x1,
    y1,
    x2 - x1,
    y2 - y1,
    1.5,
    wallHalfThickness,
    walls,
    destroyedWalls,
  );
  return hit === null;
}

export interface RicochetTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
  isEnemy: boolean;
  isSelf: boolean;
}

export interface RicochetShotResult {
  hitsEnemyId: string | null;
  hitsSelf: boolean;
  bouncesUsed: number;
  totalDist: number;
  absorbed?: boolean;
}

/**
 * Simulates a ray from (startX, startY) along angle for up to maxBounces.
 * Used by AI to find direct and multi-bounce bank shots while avoiding self-damage!
 */
/**
 * Exact earliest entry time t in [0, 1] for a moving point (x1, y1) -> (x1 + dx, y1 + dy)
 * intersecting a circle at (cx, cy) with radius r. Returns 0 if already overlapping at start.
 */
export function intersectSegmentCircle(
  x1: number,
  y1: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number,
): number | null {
  const fx = x1 - cx;
  const fy = y1 - cy;
  const rSq = r * r;
  const c = fx * fx + fy * fy - rSq;
  if (c <= 0) return 0;

  const a = dx * dx + dy * dy;
  if (a <= 1e-9) return null;

  const b = fx * dx + fy * dy;
  if (b > 0) return null; // moving away from circle while starting outside

  const disc = b * b - a * c;
  if (disc < 0) return null;

  const t = (-b - Math.sqrt(disc)) / a;
  if (t >= 0 && t <= 1) return t;
  return null;
}

export function traceRicochetShot(
  startX: number,
  startY: number,
  angle: number,
  maxBounces: number,
  maxRange: number,
  bulletRadius: number,
  wallHalfThickness: number,
  walls: WallSegment[],
  destroyedWalls: Set<string>,
  targets: RicochetTarget[],
  immuneToSelf: boolean,
  absorberWalls?: ReadonlySet<string>,
): RicochetShotResult {
  let x = startX;
  let y = startY;
  let vx = Math.cos(angle);
  let vy = Math.sin(angle);
  let remaining = maxRange;
  let totalDist = 0;

  for (let b = 0; b <= maxBounces && remaining > 5; b++) {
    const dx = vx * remaining;
    const dy = vy * remaining;
    const wallHit = sweepBulletAgainstWalls(
      x,
      y,
      dx,
      dy,
      bulletRadius,
      wallHalfThickness,
      walls,
      destroyedWalls,
    );
    const segLen = wallHit ? wallHit.t * remaining : remaining;

    // Check target intersections along this segment (earliest entry distance wins)
    let bestTargetDist = Infinity;
    let bestTarget: RicochetTarget | null = null;
    const segDx = vx * segLen;
    const segDy = vy * segLen;

    for (let i = 0; i < targets.length; i++) {
      const tgt = targets[i];
      // Self can only be hit after >= 1 bounce (unless immune)
      if (tgt.isSelf && (b === 0 || immuneToSelf)) continue;
      if (!tgt.isEnemy && !tgt.isSelf) continue; // Allies pass through

      const hitR = tgt.radius + bulletRadius;
      const tEnter = intersectSegmentCircle(x, y, segDx, segDy, tgt.x, tgt.y, hitR);
      if (tEnter === null) continue;
      const enterDist = tEnter * segLen;
      if (
        enterDist < bestTargetDist - 1e-6 ||
        (Math.abs(enterDist - bestTargetDist) <= 1e-6 &&
          bestTarget !== null &&
          tgt.id < bestTarget.id)
      ) {
        bestTargetDist = enterDist;
        bestTarget = tgt;
      }
    }

    if (bestTarget) {
      return {
        hitsEnemyId: bestTarget.isEnemy ? bestTarget.id : null,
        hitsSelf: bestTarget.isSelf,
        bouncesUsed: b,
        totalDist: totalDist + bestTargetDist,
      };
    }

    if (!wallHit) {
      break;
    }

    totalDist += segLen;
    remaining -= segLen;

    // Absorber walls swallow the shot immediately without reflecting
    if (absorberWalls && absorberWalls.has(wallHit.wall.id)) {
      return {
        hitsEnemyId: null,
        hitsSelf: false,
        bouncesUsed: b,
        totalDist,
        absorbed: true,
      };
    }

    x = wallHit.x + wallHit.nx * 0.5;
    y = wallHit.y + wallHit.ny * 0.5;

    // Reflect velocity vector
    const dot = vx * wallHit.nx + vy * wallHit.ny;
    vx = vx - 2 * dot * wallHit.nx;
    vy = vy - 2 * dot * wallHit.ny;
  }

  return {
    hitsEnemyId: null,
    hitsSelf: false,
    bouncesUsed: maxBounces,
    totalDist,
  };
}

/**
 * Mirror point (px, py) across an axis-aligned wall segment's supporting line.
 */
function mirrorAcrossWall(px: number, py: number, w: WallSegment): Vec2 {
  if (w.orientation === 'h') {
    return { x: px, y: 2 * w.y1 - py };
  }
  return { x: 2 * w.x1 - px, y: py };
}

/**
 * Checks whether segment (x1,y1)->(x2,y2) intersects the span of axis-aligned wall w.
 */
function segmentCrossesWallSpan(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: WallSegment,
): boolean {
  if (w.orientation === 'h') {
    const wy = w.y1;
    const dy = y2 - y1;
    if (Math.abs(dy) < 1e-6) return false;
    const t = (wy - y1) / dy;
    if (t <= 0.02 || t >= 0.98) return false;
    const ix = x1 + (x2 - x1) * t;
    const minX = Math.min(w.x1, w.x2) - 4;
    const maxX = Math.max(w.x1, w.x2) + 4;
    return ix >= minX && ix <= maxX;
  } else {
    const wx = w.x1;
    const dx = x2 - x1;
    if (Math.abs(dx) < 1e-6) return false;
    const t = (wx - x1) / dx;
    if (t <= 0.02 || t >= 0.98) return false;
    const iy = y1 + (y2 - y1) * t;
    const minY = Math.min(w.y1, w.y2) - 4;
    const maxY = Math.max(w.y1, w.y2) + 4;
    return iy >= minY && iy <= maxY;
  }
}

/**
 * Analytically computes candidate 1-bounce (and optionally 2-bounce) bank-shot angles
 * from (sx, sy) to (tx, ty) using mirror-image reflection across nearby maze walls.
 */
export function findAnalyticalRicochetAngles(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  maxRange: number,
  walls: WallSegment[],
  destroyedWalls: Set<string>,
  allowDoubleBounce: boolean,
  absorberWalls?: ReadonlySet<string>,
): number[] {
  const pad = 210;
  const minX = Math.min(sx, tx) - pad;
  const maxX = Math.max(sx, tx) + pad;
  const minY = Math.min(sy, ty) - pad;
  const maxY = Math.max(sy, ty) + pad;

  const nearby: WallSegment[] = [];
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (destroyedWalls.has(w.id)) continue;
    if (absorberWalls && absorberWalls.has(w.id)) continue;
    const wxMin = Math.min(w.x1, w.x2);
    const wxMax = Math.max(w.x1, w.x2);
    const wyMin = Math.min(w.y1, w.y2);
    const wyMax = Math.max(w.y1, w.y2);
    if (wxMax < minX || wxMin > maxX || wyMax < minY || wyMin > maxY) continue;
    nearby.push(w);
  }

  const angles: number[] = [];
  const pushUnique = (ang: number) => {
    const norm = normalizeAngle(ang);
    for (let i = 0; i < angles.length; i++) {
      if (Math.abs(angleDiff(angles[i], norm)) < 0.022) return;
    }
    angles.push(norm);
  };

  const maxRangeSq = maxRange * maxRange;

  // 1-bounce exact mirror images
  for (let i = 0; i < nearby.length; i++) {
    const w = nearby[i];
    const m = mirrorAcrossWall(tx, ty, w);
    const dSq = distSq(sx, sy, m.x, m.y);
    if (dSq > maxRangeSq || dSq < 100) continue;
    if (segmentCrossesWallSpan(sx, sy, m.x, m.y, w)) {
      pushUnique(Math.atan2(m.y - sy, m.x - sx));
    }
  }

  // 2-bounce corner mirror images (Geometry Master)
  if (allowDoubleBounce && nearby.length > 1) {
    const midX = (sx + tx) * 0.5;
    const midY = (sy + ty) * 0.5;
    const closestWalls = [...nearby]
      .sort(
        (a, b) =>
          distSq((a.x1 + a.x2) * 0.5, (a.y1 + a.y2) * 0.5, midX, midY) -
          distSq((b.x1 + b.x2) * 0.5, (b.y1 + b.y2) * 0.5, midX, midY),
      )
      .slice(0, 12);

    for (let i = 0; i < closestWalls.length && angles.length < 28; i++) {
      const w1 = closestWalls[i];
      const m1 = mirrorAcrossWall(tx, ty, w1);
      for (let j = 0; j < closestWalls.length && angles.length < 28; j++) {
        if (i === j) continue;
        const w2 = closestWalls[j];
        if (w1.orientation === w2.orientation) continue; // perpendicular pairs form best corner banks
        const m2 = mirrorAcrossWall(m1.x, m1.y, w2);
        const dSq = distSq(sx, sy, m2.x, m2.y);
        if (dSq > maxRangeSq || dSq < 200) continue;
        if (segmentCrossesWallSpan(sx, sy, m2.x, m2.y, w2)) {
          pushUnique(Math.atan2(m2.y - sy, m2.x - sx));
        }
      }
    }
  }

  return angles;
}
