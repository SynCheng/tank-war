import React, { useEffect, useRef } from 'react';

interface HomeSimCanvasProps {
  consoleRef: React.RefObject<HTMLElement | null>;
  heroRef?: React.RefObject<HTMLElement | null>;
  simSeed: number;
  paused: boolean;
}

interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  isConsole?: boolean;
}

interface TankPalette {
  stroke: string;
  fill: string;
  accent: string;
}

interface DemoTank {
  id: number;
  code: string;
  x: number;
  y: number;
  bodyAngle: number;
  turretAngle: number;
  speed: number;
  palette: TankPalette;
  alive: boolean;
  respawnTimer: number;
  invulnTimer: number;
  fireCooldown: number;
  wanderAngle: number;
  wanderTimer: number;
  recoil: number;
  lastCheckX: number;
  lastCheckY: number;
  stuckTimer: number;
}

interface DemoBullet {
  id: number;
  ownerId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bouncesLeft: number;
  age: number;
  maxLife: number;
  color: string;
  trail: Array<{ x: number; y: number }>;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RingVfx {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  dashed?: boolean;
}

interface ConsoleHitGlow {
  side: 'top' | 'bottom' | 'left' | 'right';
  impactX: number;
  impactY: number;
  life: number;
  maxLife: number;
}

const TANK_RADIUS = 13;
const BULLET_RADIUS = 3;
const BULLET_SPEED = 295;
const WALL_THICKNESS = 4;
const ARENA_PAD = 12;
// Safety margins around central console (> 1.5x tank body length ~26px)
const CONSOLE_WALL_MARGIN = 48;
const CONSOLE_SPAWN_MARGIN = 54;
const CONSOLE_STEER_PAD = 14;

const TANK_PALETTES: TankPalette[] = [
  { stroke: '#C2410C', fill: 'rgba(255, 90, 31, 0.16)', accent: '#FF5A1F' },
  { stroke: '#1D4ED8', fill: 'rgba(37, 99, 235, 0.15)', accent: '#2563EB' },
  { stroke: '#27272A', fill: 'rgba(24, 24, 27, 0.13)', accent: '#3F3F46' },
  { stroke: '#475569', fill: 'rgba(71, 85, 105, 0.13)', accent: '#64748B' },
  { stroke: '#1E3A8A', fill: 'rgba(30, 58, 138, 0.13)', accent: '#2563EB' },
  { stroke: '#9A3412', fill: 'rgba(234, 88, 12, 0.13)', accent: '#FF5A1F' },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function approachAngle(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return normalizeAngle(current + Math.sign(diff) * maxStep);
}

function expandAABB(box: AABB, pad: number): AABB {
  return {
    minX: box.minX - pad,
    minY: box.minY - pad,
    maxX: box.maxX + pad,
    maxY: box.maxY + pad,
    isConsole: box.isConsole,
  };
}

function aabbIntersects(a: AABB, b: AABB): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

function circleIntersectsAABB(cx: number, cy: number, r: number, box: AABB): boolean {
  const qx = clamp(cx, box.minX, box.maxX);
  const qy = clamp(cy, box.minY, box.maxY);
  const dx = cx - qx;
  const dy = cy - qy;
  return dx * dx + dy * dy < r * r;
}

function resolveCircleAABB(
  cx: number,
  cy: number,
  r: number,
  box: AABB,
): { x: number; y: number; hit: boolean } {
  const qx = clamp(cx, box.minX, box.maxX);
  const qy = clamp(cy, box.minY, box.maxY);
  const dx = cx - qx;
  const dy = cy - qy;
  const distSq = dx * dx + dy * dy;

  if (distSq >= r * r) {
    return { x: cx, y: cy, hit: false };
  }

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    return {
      x: cx + (dx / dist) * push,
      y: cy + (dy / dist) * push,
      hit: true,
    };
  }

  // Center is inside the box — push out through the nearest face
  const dl = Math.abs(cx - box.minX);
  const dr = Math.abs(box.maxX - cx);
  const dt = Math.abs(cy - box.minY);
  const db = Math.abs(box.maxY - cy);
  const m = Math.min(dl, dr, dt, db);
  if (m === dl) return { x: box.minX - r, y: cy, hit: true };
  if (m === dr) return { x: box.maxX + r, y: cy, hit: true };
  if (m === dt) return { x: cx, y: box.minY - r, hit: true };
  return { x: cx, y: box.maxY + r, hit: true };
}

function rayAABBHitDist(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  box: AABB,
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - ox) * invD;
    let t2 = (box.maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < box.minY || oy > box.maxY) return null;
  } else {
    const invD = 1 / dy;
    let t1 = (box.minY - oy) * invD;
    let t2 = (box.maxY - oy) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

function raycastObstacles(
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
  obstacles: AABB[],
  vw: number,
  vh: number,
): number {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = maxDist;

  // Viewport boundaries
  if (dx < -1e-6) best = Math.min(best, (ARENA_PAD - ox) / dx);
  if (dx > 1e-6) best = Math.min(best, (vw - ARENA_PAD - ox) / dx);
  if (dy < -1e-6) best = Math.min(best, (ARENA_PAD - oy) / dy);
  if (dy > 1e-6) best = Math.min(best, (vh - ARENA_PAD - oy) / dy);

  for (let i = 0; i < obstacles.length; i++) {
    const d = rayAABBHitDist(ox, oy, dx, dy, best, obstacles[i]);
    if (d !== null && d < best) {
      best = d;
    }
  }
  return Math.max(0, best);
}

function getLayoutConfig(vw: number) {
  if (vw < 640) {
    return { tankCount: 3, cellSize: 96, wallChance: 0.24 };
  }
  if (vw < 1024) {
    return { tankCount: 4, cellSize: 112, wallChance: 0.29 };
  }
  return {
    tankCount: vw >= 1440 ? 6 : 5,
    cellSize: 120,
    wallChance: 0.32,
  };
}

function generateSparseMaze(
  vw: number,
  vh: number,
  consoleBox: AABB | null,
  heroBox: AABB | null,
): AABB[] {
  const { cellSize, wallChance } = getLayoutConfig(vw);
  const cols = Math.max(4, Math.floor((vw - ARENA_PAD * 2) / cellSize));
  const rows = Math.max(4, Math.floor((vh - ARENA_PAD * 2) / cellSize));

  const gridW = cols * cellSize;
  const gridH = rows * cellSize;
  const offsetX = Math.round((vw - gridW) / 2);
  const offsetY = Math.round((vh - gridH) / 2);

  const exclConsole = consoleBox ? expandAABB(consoleBox, CONSOLE_WALL_MARGIN) : null;
  const exclHero = heroBox ? expandAABB(heroBox, 18) : null;
  // Keep bottom corner HUD pills clear
  const bottomLeftExclusion: AABB = { minX: 0, minY: vh - 76, maxX: 240, maxY: vh };
  const bottomRightExclusion: AABB = { minX: vw - 170, minY: vh - 76, maxX: vw, maxY: vh };

  // Track wall count per cell so no cell becomes a sealed pocket (max 2 walls per cell)
  const cellWallCount = new Uint8Array(cols * rows);
  const halfT = WALL_THICKNESS / 2;

  type Candidate = {
    aabb: AABB;
    c1: number;
    r1: number;
    c2: number;
    r2: number;
  };
  const candidates: Candidate[] = [];

  // Internal vertical walls
  for (let r = 0; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      const x = offsetX + c * cellSize;
      const y1 = offsetY + r * cellSize;
      const y2 = y1 + cellSize;
      candidates.push({
        aabb: { minX: x - halfT, minY: y1 - halfT, maxX: x + halfT, maxY: y2 + halfT },
        c1: c - 1,
        r1: r,
        c2: c,
        r2: r,
      });
    }
  }

  // Internal horizontal walls
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x1 = offsetX + c * cellSize;
      const x2 = x1 + cellSize;
      const y = offsetY + r * cellSize;
      candidates.push({
        aabb: { minX: x1 - halfT, minY: y - halfT, maxX: x2 + halfT, maxY: y + halfT },
        c1: c,
        r1: r - 1,
        c2: c,
        r2: r,
      });
    }
  }

  // Shuffle candidates for organic sparse architectural layout
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const walls: AABB[] = [];
  for (const cand of candidates) {
    if (Math.random() > wallChance) continue;
    if (exclConsole && aabbIntersects(cand.aabb, exclConsole)) continue;
    if (exclHero && aabbIntersects(cand.aabb, exclHero)) continue;
    if (aabbIntersects(cand.aabb, bottomLeftExclusion)) continue;
    if (aabbIntersects(cand.aabb, bottomRightExclusion)) continue;

    const idx1 = cand.r1 * cols + cand.c1;
    const idx2 = cand.r2 * cols + cand.c2;
    if (cellWallCount[idx1] >= 2 || cellWallCount[idx2] >= 2) continue;

    cellWallCount[idx1]++;
    cellWallCount[idx2]++;
    walls.push(cand.aabb);
  }

  return walls;
}

export const HomeSimCanvas: React.FC<HomeSimCanvasProps> = ({ consoleRef, heroRef, simSeed, paused }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  const refresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
    refresh.current?.();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let isDisposed = false;
    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let nextBulletId = 1;

    let consoleBox: AABB | null = null;
    let walls: AABB[] = [];
    let tanks: DemoTank[] = [];
    let bullets: DemoBullet[] = [];
    let sparks: Spark[] = [];
    let rings: RingVfx[] = [];
    let consoleGlows: ConsoleHitGlow[] = [];

    const readElementRect = (el: HTMLElement | null, isConsole = false): AABB | null => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 20) return null;
      return {
        minX: r.left,
        minY: r.top,
        maxX: r.right,
        maxY: r.bottom,
        isConsole,
      };
    };

    const readConsoleRect = (): AABB | null => readElementRect(consoleRef.current, true);
    const readHeroRect = (): AABB | null => readElementRect(heroRef?.current ?? null, false);

    let wallsCacheCanvas: HTMLCanvasElement | null = null;
    let cachedObstacles: AABB[] = [];
    let cachedSteerObstacles: AABB[] = [];

    const rebuildObstacleCaches = () => {
      cachedObstacles = consoleBox ? [...walls, consoleBox] : walls;
      cachedSteerObstacles = walls.map((w) => expandAABB(w, 6));
      if (consoleBox) {
        cachedSteerObstacles.push(expandAABB(consoleBox, CONSOLE_STEER_PAD));
      }
    };

    const rebuildWallsCache = () => {
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.floor(vw * dpr));
      off.height = Math.max(1, Math.floor(vh * dpr));
      const octx = off.getContext('2d');
      if (octx) {
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
        octx.strokeStyle = 'rgba(24, 24, 27, 0.08)';
        octx.lineWidth = 1;
        octx.setLineDash([6, 6]);
        octx.strokeRect(ARENA_PAD, ARENA_PAD, vw - ARENA_PAD * 2, vh - ARENA_PAD * 2);
        octx.setLineDash([]);

        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          const ww = w.maxX - w.minX;
          const wh = w.maxY - w.minY;

          octx.fillStyle = 'rgba(130, 127, 118, 0.34)';
          octx.fillRect(w.minX, w.minY, ww, wh);

          octx.strokeStyle = 'rgba(24, 24, 27, 0.22)';
          octx.lineWidth = 1;
          octx.strokeRect(w.minX + 0.5, w.minY + 0.5, Math.max(0, ww - 1), Math.max(0, wh - 1));

          octx.fillStyle = 'rgba(24, 24, 27, 0.24)';
          if (ww > wh) {
            octx.fillRect(w.minX - 1, w.minY - 1, 2, wh + 2);
            octx.fillRect(w.maxX - 1, w.minY - 1, 2, wh + 2);
          } else {
            octx.fillRect(w.minX - 1, w.minY - 1, ww + 2, 2);
            octx.fillRect(w.minX - 1, w.maxY - 1, ww + 2, 2);
          }
        }
      }
      wallsCacheCanvas = off;
    };

    const syncCanvasSize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      // Decorative background canvas capped at DPR 1 (saves 75% GPU fill on HiDPI screens)
      dpr = 1;
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildWallsCache();
    };

    const getAllObstacles = (): AABB[] => cachedObstacles;

    const findSafeSpawnPoint = (existingTanks: DemoTank[], skipTankId?: number): { x: number; y: number } => {
      const exclConsole = consoleBox ? expandAABB(consoleBox, CONSOLE_SPAWN_MARGIN) : null;
      const pad = ARENA_PAD + TANK_RADIUS + 18;
      let best = { x: pad + 30, y: pad + 30 };
      let bestScore = -Infinity;

      for (let attempt = 0; attempt < 48; attempt++) {
        const x = pad + Math.random() * Math.max(20, vw - pad * 2);
        const y = pad + Math.random() * Math.max(20, vh - pad * 2);

        if (exclConsole && x > exclConsole.minX && x < exclConsole.maxX && y > exclConsole.minY && y < exclConsole.maxY) {
          continue;
        }

        let blocked = false;
        for (let i = 0; i < walls.length; i++) {
          if (circleIntersectsAABB(x, y, TANK_RADIUS + 12, walls[i])) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        let minTankDist = Infinity;
        for (const t of existingTanks) {
          if (!t.alive || t.id === skipTankId) continue;
          const d = Math.hypot(t.x - x, t.y - y);
          if (d < minTankDist) minTankDist = d;
        }

        const edgeDist = Math.min(x - pad, vw - pad - x, y - pad, vh - pad - y);
        const score = Math.min(minTankDist, 240) + Math.min(edgeDist, 90) * 0.4;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }

      return best;
    };

    const pushTanksOutOfConsole = () => {
      if (!consoleBox) return;
      const paddedConsole = expandAABB(consoleBox, TANK_RADIUS + 8);
      for (const t of tanks) {
        if (!t.alive) continue;
        if (
          t.x > paddedConsole.minX &&
          t.x < paddedConsole.maxX &&
          t.y > paddedConsole.minY &&
          t.y < paddedConsole.maxY
        ) {
          const res = resolveCircleAABB(t.x, t.y, TANK_RADIUS + 10, consoleBox);
          t.x = clamp(res.x, ARENA_PAD + TANK_RADIUS, vw - ARENA_PAD - TANK_RADIUS);
          t.y = clamp(res.y, ARENA_PAD + TANK_RADIUS, vh - ARENA_PAD - TANK_RADIUS);
        }
      }
    };

    const pruneWallsNearConsole = () => {
      if (!consoleBox) return;
      const excl = expandAABB(consoleBox, CONSOLE_WALL_MARGIN);
      walls = walls.filter((w) => !aabbIntersects(w, excl));
    };

    const spawnSparks = (
      x: number,
      y: number,
      count: number,
      normalX: number,
      normalY: number,
      color = '#FF5A1F',
      speedScale = 1,
    ) => {
      const hasNormal = Math.abs(normalX) > 0.01 || Math.abs(normalY) > 0.01;
      const baseAngle = hasNormal ? Math.atan2(normalY, normalX) : 0;
      for (let i = 0; i < count; i++) {
        const angle = hasNormal
          ? baseAngle + (Math.random() - 0.5) * Math.PI * 1.15
          : Math.random() * Math.PI * 2;
        const spd = (55 + Math.random() * 125) * speedScale;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          len: 3 + Math.random() * 4.5,
          color,
          life: 0.22 + Math.random() * 0.22,
          maxLife: 0.44,
        });
      }
    };

    const spawnRing = (x: number, y: number, maxRadius: number, color = '#FF5A1F', maxLife = 0.34, dashed = false) => {
      rings.push({ x, y, maxRadius, color, life: maxLife, maxLife, dashed });
    };

    const resetWorld = () => {
      consoleBox = readConsoleRect();
      walls = generateSparseMaze(vw, vh, consoleBox, readHeroRect());
      rebuildObstacleCaches();
      rebuildWallsCache();
      bullets = [];
      sparks = [];
      rings = [];
      consoleGlows = [];

      const { tankCount } = getLayoutConfig(vw);
      tanks = [];
      for (let i = 0; i < tankCount; i++) {
        const pt = findSafeSpawnPoint(tanks);
        const angle = Math.random() * Math.PI * 2;
        tanks.push({
          id: i + 1,
          code: `T-0${i + 1}`,
          x: pt.x,
          y: pt.y,
          bodyAngle: angle,
          turretAngle: angle,
          speed: 68 + (i % 3) * 8,
          palette: TANK_PALETTES[i % TANK_PALETTES.length],
          alive: true,
          respawnTimer: 0,
          invulnTimer: 0.8,
          fireCooldown: 0.9 + Math.random() * 1.6,
          wanderAngle: angle,
          wanderTimer: 1.5 + Math.random() * 2.5,
          recoil: 0,
          lastCheckX: pt.x,
          lastCheckY: pt.y,
          stuckTimer: 0,
        });
      }
    };

    syncCanvasSize();
    resetWorld();

    // Sync console AABB on layout/tab changes & window resize
    let lastGenW = vw;
    let lastGenH = vh;

    let scrollRaf = 0;
    const handleConsoleUpdate = () => {
      consoleBox = readConsoleRect();
      pruneWallsNearConsole();
      rebuildObstacleCaches();
      rebuildWallsCache();
      pushTanksOutOfConsole();
      if (pausedRef.current) refresh.current?.();
    };

    const handleScrollThrottled = () => {
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0;
        if (isDisposed) return;
        consoleBox = readConsoleRect();
        rebuildObstacleCaches();
        pushTanksOutOfConsole();
      });
    };

    const handleResize = () => {
      syncCanvasSize();
      consoleBox = readConsoleRect();
      if (Math.abs(vw - lastGenW) > 70 || Math.abs(vh - lastGenH) > 90) {
        lastGenW = vw;
        lastGenH = vh;
        resetWorld();
      } else {
        pruneWallsNearConsole();
        rebuildObstacleCaches();
        rebuildWallsCache();
        pushTanksOutOfConsole();
      }
      if (pausedRef.current) refresh.current?.();
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && consoleRef.current) {
      resizeObserver = new ResizeObserver(() => {
        handleConsoleUpdate();
      });
      resizeObserver.observe(consoleRef.current);
    }

    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScrollThrottled, { passive: true });

    // Helper: pick an aim angle (direct LOS, or 1-bounce off central console/bounds!)
    const computeAimAngle = (tank: DemoTank, obstacles: AABB[]): { angle: number; readyToShoot: boolean } => {
      let bestTarget: DemoTank | null = null;
      let bestDist = Infinity;

      for (const other of tanks) {
        if (!other.alive || other.id === tank.id) continue;
        const d = Math.hypot(other.x - tank.x, other.y - tank.y);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = other;
        }
      }

      if (!bestTarget) {
        return { angle: tank.bodyAngle, readyToShoot: false };
      }

      // 1. Check direct line of sight
      const directAngle = Math.atan2(bestTarget.y - tank.y, bestTarget.x - tank.x);
      const directRayDist = raycastObstacles(tank.x, tank.y, directAngle, bestDist, obstacles, vw, vh);
      if (directRayDist >= bestDist - TANK_RADIUS - 4) {
        return { angle: directAngle, readyToShoot: bestDist < 680 };
      }

      // 2. Try 1-bounce ricochet off the central console faces (showcases DOM collision!)
      if (consoleBox) {
        const mirrors = [
          { x: 2 * consoleBox.minX - bestTarget.x, y: bestTarget.y },
          { x: 2 * consoleBox.maxX - bestTarget.x, y: bestTarget.y },
          { x: bestTarget.x, y: 2 * consoleBox.minY - bestTarget.y },
          { x: bestTarget.x, y: 2 * consoleBox.maxY - bestTarget.y },
        ];
        for (const m of mirrors) {
          const ang = Math.atan2(m.y - tank.y, m.x - tank.x);
          const dConsole = rayAABBHitDist(tank.x, tank.y, Math.cos(ang), Math.sin(ang), 520, consoleBox);
          if (dConsole !== null && dConsole > 36) {
            const firstWall = raycastObstacles(tank.x, tank.y, ang, dConsole - 1, walls, vw, vh);
            if (firstWall >= dConsole - 2) {
              return { angle: ang, readyToShoot: true };
            }
          }
        }
      }

      // 3. Fallback: aim generally toward target or open corridor to produce lively ricochets
      const aheadClear = raycastObstacles(tank.x, tank.y, directAngle, 90, obstacles, vw, vh);
      if (aheadClear > 55) {
        return { angle: directAngle, readyToShoot: true };
      }
      return { angle: tank.bodyAngle, readyToShoot: false };
    };

    const updateSimulation = (dt: number) => {
      const obstacles = cachedObstacles;
      const steerObstacles = cachedSteerObstacles;

      // 1. Update Tanks
      for (const tank of tanks) {
        if (!tank.alive) {
          tank.respawnTimer -= dt;
          if (tank.respawnTimer <= 0) {
            const pt = findSafeSpawnPoint(tanks, tank.id);
            tank.x = pt.x;
            tank.y = pt.y;
            tank.bodyAngle = Math.random() * Math.PI * 2;
            tank.turretAngle = tank.bodyAngle;
            tank.wanderAngle = tank.bodyAngle;
            tank.alive = true;
            tank.invulnTimer = 1.35;
            tank.fireCooldown = 1.0 + Math.random() * 1.1;
            tank.lastCheckX = pt.x;
            tank.lastCheckY = pt.y;
            tank.stuckTimer = 0;
            spawnRing(pt.x, pt.y, 26, tank.palette.accent, 0.45, true);
          }
          continue;
        }

        if (tank.invulnTimer > 0) tank.invulnTimer = Math.max(0, tank.invulnTimer - dt);
        if (tank.recoil > 0) tank.recoil = Math.max(0, tank.recoil - dt * 18);

        // Periodic wander update
        tank.wanderTimer -= dt;
        if (tank.wanderTimer <= 0) {
          tank.wanderTimer = 1.8 + Math.random() * 2.4;
          tank.wanderAngle = normalizeAngle(tank.bodyAngle + (Math.random() - 0.5) * 1.6);
        }

        // Whisker obstacle avoidance
        const whiskerAngles = [-1.0, -0.45, 0, 0.45, 1.0];
        const whiskerLen = 64;
        let steerX = Math.cos(tank.wanderAngle) * 0.85;
        let steerY = Math.sin(tank.wanderAngle) * 0.85;

        for (let i = 0; i < whiskerAngles.length; i++) {
          const wa = tank.bodyAngle + whiskerAngles[i];
          const hitD = raycastObstacles(tank.x, tank.y, wa, whiskerLen, steerObstacles, vw, vh);
          if (hitD < whiskerLen) {
            const weight = ((whiskerLen - hitD) / whiskerLen) * (i === 2 ? 2.2 : 1.35);
            // Push away from hit ray + slight tangential bias to glide cleanly around corners
            steerX -= Math.cos(wa) * weight;
            steerY -= Math.sin(wa) * weight;
            if (i === 2) {
              const turnSign = tank.id % 2 === 0 ? 1 : -1;
              steerX += Math.cos(wa + turnSign * 1.3) * weight * 0.7;
              steerY += Math.sin(wa + turnSign * 1.3) * weight * 0.7;
            }
          }
        }

        // Gentle repulsion from other living tanks
        for (const other of tanks) {
          if (!other.alive || other.id === tank.id) continue;
          const dx = tank.x - other.x;
          const dy = tank.y - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 82) {
            const f = ((82 - dist) / 82) * 1.4;
            steerX += (dx / dist) * f;
            steerY += (dy / dist) * f;
          }
        }

        if (steerX * steerX + steerY * steerY > 1e-4) {
          const desiredHeading = Math.atan2(steerY, steerX);
          tank.bodyAngle = approachAngle(tank.bodyAngle, desiredHeading, dt * 3.1);
        }

        // Advance forward
        tank.x += Math.cos(tank.bodyAngle) * tank.speed * dt;
        tank.y += Math.sin(tank.bodyAngle) * tank.speed * dt;

        // Clamp to viewport bounds
        tank.x = clamp(tank.x, ARENA_PAD + TANK_RADIUS, vw - ARENA_PAD - TANK_RADIUS);
        tank.y = clamp(tank.y, ARENA_PAD + TANK_RADIUS, vh - ARENA_PAD - TANK_RADIUS);

        // Resolve tank vs walls + console AABB
        for (let i = 0; i < obstacles.length; i++) {
          const res = resolveCircleAABB(tank.x, tank.y, TANK_RADIUS, obstacles[i]);
          if (res.hit) {
            tank.x = res.x;
            tank.y = res.y;
          }
        }

        // Stuck detection
        tank.stuckTimer += dt;
        if (tank.stuckTimer >= 1.1) {
          const moved = Math.hypot(tank.x - tank.lastCheckX, tank.y - tank.lastCheckY);
          if (moved < 18) {
            tank.wanderAngle = normalizeAngle(tank.bodyAngle + Math.PI * (0.7 + Math.random() * 0.6));
          }
          tank.lastCheckX = tank.x;
          tank.lastCheckY = tank.y;
          tank.stuckTimer = 0;
        }

        // Turret aiming & firing
        const aim = computeAimAngle(tank, obstacles);
        tank.turretAngle = approachAngle(tank.turretAngle, aim.angle, dt * 4.2);

        tank.fireCooldown -= dt;
        const aimErr = Math.abs(normalizeAngle(aim.angle - tank.turretAngle));
        if (tank.fireCooldown <= 0 && aim.readyToShoot && aimErr < 0.22 && bullets.length < 18) {
          const muzzleDist = TANK_RADIUS + 8;
          const mx = tank.x + Math.cos(tank.turretAngle) * muzzleDist;
          const my = tank.y + Math.sin(tank.turretAngle) * muzzleDist;

          // Ensure muzzle isn't embedded in a wall or console
          let muzzleBlocked =
            mx < ARENA_PAD + 2 || mx > vw - ARENA_PAD - 2 || my < ARENA_PAD + 2 || my > vh - ARENA_PAD - 2;
          if (!muzzleBlocked) {
            for (let i = 0; i < obstacles.length; i++) {
              if (circleIntersectsAABB(mx, my, BULLET_RADIUS + 2, obstacles[i])) {
                muzzleBlocked = true;
                break;
              }
            }
          }

          if (!muzzleBlocked) {
            const spread = (Math.random() - 0.5) * 0.06;
            const shotAngle = tank.turretAngle + spread;
            bullets.push({
              id: nextBulletId++,
              ownerId: tank.id,
              x: mx,
              y: my,
              vx: Math.cos(shotAngle) * BULLET_SPEED,
              vy: Math.sin(shotAngle) * BULLET_SPEED,
              bouncesLeft: 2 + (Math.random() < 0.55 ? 1 : 0),
              age: 0,
              maxLife: 4.4,
              color: tank.palette.accent === '#2563EB' ? '#2563EB' : '#FF5A1F',
              trail: [{ x: mx, y: my }],
            });
            tank.recoil = 3.5;
            tank.fireCooldown = 1.9 + Math.random() * 1.5;
            spawnSparks(mx, my, 4, Math.cos(shotAngle), Math.sin(shotAngle), '#FF5A1F', 0.65);
          } else {
            tank.fireCooldown = 0.45;
          }
        }
      }

      // Resolve tank-vs-tank overlaps
      for (let i = 0; i < tanks.length; i++) {
        const a = tanks[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < tanks.length; j++) {
          const b = tanks[j];
          if (!b.alive) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = TANK_RADIUS * 2.15;
          if (dist > 0.01 && dist < minDist) {
            const push = (minDist - dist) * 0.5;
            const nx = dx / dist;
            const ny = dy / dist;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
          }
        }
      }

      // 2. Update Bullets (substepped for crisp bounce against thin walls & console AABB)
      const nextBullets: DemoBullet[] = [];
      for (const b of bullets) {
        b.age += dt;
        if (b.age >= b.maxLife) continue;

        const totalMove = Math.hypot(b.vx * dt, b.vy * dt);
        const steps = Math.max(1, Math.ceil(totalMove / 4));
        const subDt = dt / steps;
        let destroyed = false;

        for (let s = 0; s < steps; s++) {
          const prevX = b.x;
          const prevY = b.y;
          b.x += b.vx * subDt;
          b.y += b.vy * subDt;

          // Viewport bounds reflection
          let bounced = false;
          let hitNx = 0;
          let hitNy = 0;

          if (b.x - BULLET_RADIUS < ARENA_PAD) {
            b.x = ARENA_PAD + BULLET_RADIUS;
            b.vx = Math.abs(b.vx);
            bounced = true;
            hitNx = 1;
          } else if (b.x + BULLET_RADIUS > vw - ARENA_PAD) {
            b.x = vw - ARENA_PAD - BULLET_RADIUS;
            b.vx = -Math.abs(b.vx);
            bounced = true;
            hitNx = -1;
          }

          if (b.y - BULLET_RADIUS < ARENA_PAD) {
            b.y = ARENA_PAD + BULLET_RADIUS;
            b.vy = Math.abs(b.vy);
            bounced = true;
            hitNy = 1;
          } else if (b.y + BULLET_RADIUS > vh - ARENA_PAD) {
            b.y = vh - ARENA_PAD - BULLET_RADIUS;
            b.vy = -Math.abs(b.vy);
            bounced = true;
            hitNy = -1;
          }

          if (bounced) {
            if (b.bouncesLeft > 0) {
              b.bouncesLeft--;
              spawnSparks(b.x, b.y, 5, hitNx, hitNy, '#FF5A1F', 0.75);
              spawnRing(b.x, b.y, 12, '#FF5A1F', 0.24);
            } else {
              spawnSparks(b.x, b.y, 5, hitNx, hitNy, '#FF5A1F', 0.7);
              destroyed = true;
              break;
            }
          }

          // Obstacle & Central Console AABB reflection
          for (let i = 0; i < obstacles.length; i++) {
            const box = obstacles[i];
            if (!circleIntersectsAABB(b.x, b.y, BULLET_RADIUS, box)) continue;

            // Determine reflection side using previous position against expanded box
            const wasLeft = prevX <= box.minX - BULLET_RADIUS + 0.5;
            const wasRight = prevX >= box.maxX + BULLET_RADIUS - 0.5;
            const wasAbove = prevY <= box.minY - BULLET_RADIUS + 0.5;
            const wasBelow = prevY >= box.maxY + BULLET_RADIUS - 0.5;

            let nx = 0;
            let ny = 0;
            let hitSide: 'top' | 'bottom' | 'left' | 'right' = 'top';

            if (wasLeft && !wasAbove && !wasBelow) {
              b.vx = -Math.abs(b.vx);
              b.x = box.minX - BULLET_RADIUS - 0.5;
              nx = -1;
              hitSide = 'left';
            } else if (wasRight && !wasAbove && !wasBelow) {
              b.vx = Math.abs(b.vx);
              b.x = box.maxX + BULLET_RADIUS + 0.5;
              nx = 1;
              hitSide = 'right';
            } else if (wasAbove && !wasLeft && !wasRight) {
              b.vy = -Math.abs(b.vy);
              b.y = box.minY - BULLET_RADIUS - 0.5;
              ny = -1;
              hitSide = 'top';
            } else if (wasBelow && !wasLeft && !wasRight) {
              b.vy = Math.abs(b.vy);
              b.y = box.maxY + BULLET_RADIUS + 0.5;
              ny = 1;
              hitSide = 'bottom';
            } else {
              // Corner or edge case — resolve via minimum penetration
              const penL = Math.abs(b.x - box.minX);
              const penR = Math.abs(box.maxX - b.x);
              const penT = Math.abs(b.y - box.minY);
              const penB = Math.abs(box.maxY - b.y);
              const minPen = Math.min(penL, penR, penT, penB);
              if (minPen === penL) {
                b.vx = -Math.abs(b.vx);
                b.x = box.minX - BULLET_RADIUS - 0.5;
                nx = -1;
                hitSide = 'left';
              } else if (minPen === penR) {
                b.vx = Math.abs(b.vx);
                b.x = box.maxX + BULLET_RADIUS + 0.5;
                nx = 1;
                hitSide = 'right';
              } else if (minPen === penT) {
                b.vy = -Math.abs(b.vy);
                b.y = box.minY - BULLET_RADIUS - 0.5;
                ny = -1;
                hitSide = 'top';
              } else {
                b.vy = Math.abs(b.vy);
                b.y = box.maxY + BULLET_RADIUS + 0.5;
                ny = 1;
                hitSide = 'bottom';
              }
            }

            if (box.isConsole) {
              // Real bounce off the foreground central console + crisp edge glow!
              spawnSparks(b.x, b.y, 9, nx, ny, '#FF5A1F', 1.05);
              spawnRing(b.x, b.y, 20, '#FF5A1F', 0.34);
              consoleGlows.push({
                side: hitSide,
                impactX: clamp(b.x, box.minX, box.maxX),
                impactY: clamp(b.y, box.minY, box.maxY),
                life: 0.45,
                maxLife: 0.45,
              });
            } else {
              spawnSparks(b.x, b.y, 6, nx, ny, '#FF5A1F', 0.8);
              spawnRing(b.x, b.y, 13, '#FF5A1F', 0.25);
            }

            if (b.bouncesLeft > 0) {
              b.bouncesLeft--;
            } else {
              destroyed = true;
            }
            break;
          }

          if (destroyed) break;

          // Bullet vs Tanks
          for (const t of tanks) {
            if (!t.alive || t.invulnTimer > 0) continue;
            if (t.id === b.ownerId && b.age < 0.28) continue;
            const d = Math.hypot(t.x - b.x, t.y - b.y);
            if (d < TANK_RADIUS + BULLET_RADIUS) {
              t.alive = false;
              t.respawnTimer = 2.0 + Math.random() * 1.1;
              spawnSparks(t.x, t.y, 14, 0, 0, '#FF5A1F', 1.15);
              spawnRing(t.x, t.y, 34, '#FF5A1F', 0.42);
              spawnRing(t.x, t.y, 20, '#18181B', 0.32, true);
              destroyed = true;
              break;
            }
          }

          if (destroyed) break;
        }

        if (!destroyed) {
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 11) b.trail.shift();
          nextBullets.push(b);
        }
      }
      bullets = nextBullets;

      // 3. Update Sparks, Rings, Console Glows
      sparks = sparks.filter((s) => {
        s.life -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.93;
        s.vy *= 0.93;
        return s.life > 0;
      });

      rings = rings.filter((r) => {
        r.life -= dt;
        return r.life > 0;
      });

      consoleGlows = consoleGlows.filter((g) => {
        g.life -= dt;
        return g.life > 0;
      });
    };

    const drawBlueprintWalls = () => {
      if (wallsCacheCanvas) {
        ctx.drawImage(wallsCacheCanvas, 0, 0, vw, vh);
      }
    };

    const drawConsolePerimeterHints = () => {
      if (!consoleBox) return;
      ctx.save();

      // Subtle collision-hit glowing pulse along the exact console edge hit by bullets
      for (const g of consoleGlows) {
        const alpha = clamp(g.life / g.maxLife, 0, 1);
        const span = 56 + (1 - alpha) * 44;

        ctx.lineWidth = 2.5;
        ctx.lineCap = 'square';

        if (g.side === 'top' || g.side === 'bottom') {
          const y = g.side === 'top' ? consoleBox.minY : consoleBox.maxY;
          const x1 = Math.max(consoleBox.minX + 12, g.impactX - span);
          const x2 = Math.min(consoleBox.maxX - 12, g.impactX + span);
          if (x2 > x1) {
            const grad = ctx.createLinearGradient(x1, y, x2, y);
            grad.addColorStop(0, 'rgba(255, 90, 31, 0)');
            grad.addColorStop(0.5, `rgba(255, 90, 31, ${0.78 * alpha})`);
            grad.addColorStop(1, 'rgba(255, 90, 31, 0)');
            ctx.strokeStyle = grad;
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x2, y);
            ctx.stroke();
          }
        } else {
          const x = g.side === 'left' ? consoleBox.minX : consoleBox.maxX;
          const y1 = Math.max(consoleBox.minY + 12, g.impactY - span);
          const y2 = Math.min(consoleBox.maxY - 12, g.impactY + span);
          if (y2 > y1) {
            const grad = ctx.createLinearGradient(x, y1, x, y2);
            grad.addColorStop(0, 'rgba(255, 90, 31, 0)');
            grad.addColorStop(0.5, `rgba(255, 90, 31, ${0.78 * alpha})`);
            grad.addColorStop(1, 'rgba(255, 90, 31, 0)');
            ctx.strokeStyle = grad;
            ctx.beginPath();
            ctx.moveTo(x, y1);
            ctx.lineTo(x, y2);
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    };

    const drawTanks = (nowSec: number) => {
      for (const t of tanks) {
        if (!t.alive) continue;

        const isBlinking = t.invulnTimer > 0;
        const blinkAlpha = isBlinking && !pausedRef.current ? (Math.sin(nowSec * 24) > 0 ? 0.72 : 0.25) : 0.88;

        ctx.save();
        ctx.globalAlpha = blinkAlpha;
        ctx.translate(t.x, t.y);

        // Respawn blueprint radar ring
        if (isBlinking) {
          ctx.save();
          ctx.strokeStyle = t.palette.accent;
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(0, 0, TANK_RADIUS + 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Hull (engineering wireframe + muted tint fill)
        ctx.save();
        ctx.rotate(t.bodyAngle);

        const hw = 13;
        const hh = 10;
        const ch = 3;

        // Tracks (top & bottom)
        ctx.fillStyle = 'rgba(24, 24, 27, 0.14)';
        ctx.fillRect(-hw + 1, -hh - 2.5, hw * 2 - 2, 2.5);
        ctx.fillRect(-hw + 1, hh, hw * 2 - 2, 2.5);

        // Chamfered hull polygon
        ctx.beginPath();
        ctx.moveTo(-hw + ch, -hh);
        ctx.lineTo(hw - ch, -hh);
        ctx.lineTo(hw, -hh + ch);
        ctx.lineTo(hw, hh - ch);
        ctx.lineTo(hw - ch, hh);
        ctx.lineTo(-hw + ch, hh);
        ctx.lineTo(-hw, hh - ch);
        ctx.lineTo(-hw, -hh + ch);
        ctx.closePath();

        ctx.fillStyle = t.palette.fill;
        ctx.fill();
        ctx.strokeStyle = t.palette.stroke;
        ctx.lineWidth = 1.35;
        ctx.stroke();

        // Directional nose chevron
        ctx.beginPath();
        ctx.moveTo(hw - 4.5, -3);
        ctx.lineTo(hw - 1.5, 0);
        ctx.lineTo(hw - 4.5, 3);
        ctx.strokeStyle = t.palette.accent;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();

        // Turret & Barrel
        ctx.save();
        ctx.rotate(t.turretAngle);
        const barrelLen = 17 - t.recoil;
        ctx.strokeStyle = t.palette.stroke;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(barrelLen, 0);
        ctx.stroke();

        // Muzzle tip accent
        ctx.strokeStyle = t.palette.accent;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(Math.max(5, barrelLen - 3), 0);
        ctx.lineTo(barrelLen, 0);
        ctx.stroke();

        // Turret ring
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = '#F4F3EE';
        ctx.fill();
        ctx.strokeStyle = t.palette.stroke;
        ctx.lineWidth = 1.35;
        ctx.stroke();

        // Center dot
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = t.palette.accent;
        ctx.fill();
        ctx.restore();

        // Subtle unit code tag
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = 'rgba(24, 24, 27, 0.34)';
        ctx.textAlign = 'center';
        ctx.fillText(t.code, 0, TANK_RADIUS + 12);

        ctx.restore();
      }
    };

    const drawBullets = () => {
      for (const b of bullets) {
        // Dashed / fading tactical wake trail
        if (b.trail.length > 1) {
          ctx.save();
          ctx.lineCap = 'round';
          for (let i = 1; i < b.trail.length; i++) {
            const p0 = b.trail[i - 1];
            const p1 = b.trail[i];
            const ratio = i / b.trail.length;
            ctx.strokeStyle =
              b.color === '#2563EB'
                ? `rgba(37, 99, 235, ${ratio * 0.45})`
                : `rgba(255, 90, 31, ${ratio * 0.52})`;
            ctx.lineWidth = 1 + ratio * 1.4;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Bullet core
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.x, b.y, BULLET_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.fill();
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawEffects = () => {
      // Expanding rings
      for (const r of rings) {
        const progress = 1 - r.life / r.maxLife;
        const radius = 3 + progress * r.maxRadius;
        const alpha = clamp(r.life / r.maxLife, 0, 1) * 0.65;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 1.4;
        if (r.dashed) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Crisp geometric spark streaks
      for (const s of sparks) {
        const alpha = clamp(s.life / s.maxLife, 0, 1);
        const spd = Math.hypot(s.vx, s.vy) || 1;
        const ux = s.vx / spd;
        const uy = s.vy / spd;

        ctx.save();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - ux * s.len, s.y - uy * s.len);
        ctx.stroke();
        ctx.restore();
      }
    };

    let lastTime = performance.now();

    const frame = (now: number) => {
      if (isDisposed) return;
      if (document.hidden) {
        rafId = 0;
        return;
      }
      rafId = pausedRef.current ? 0 : window.requestAnimationFrame(frame);

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      if (!pausedRef.current && rawDt > 0) updateSimulation(Math.min(rawDt, 0.05));

      ctx.clearRect(0, 0, vw, vh);
      drawBlueprintWalls();
      drawBullets();
      drawTanks(now / 1000);
      drawEffects();
      drawConsolePerimeterHints();
    };

    const handleVisibilityChange = () => {
      if (isDisposed) return;
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    refresh.current = handleVisibilityChange;

    if (!document.hidden) {
      rafId = window.requestAnimationFrame(frame);
    }

    return () => {
      isDisposed = true;
      refresh.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScrollThrottled);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [consoleRef, heroRef, simSeed]);

  return <canvas ref={canvasRef} className="home-sim-canvas" aria-hidden="true" />;
};
