import {
  type EnergyCanisterSnap,
  ENERGY_CANISTER_CONSTANTS,
  GAME_CONSTANTS,
  getArenaRuleConfig,
  type MazeDef,
  type OverloadZoneSnap,
} from '@tank-war/shared';

const overloadSnapScratch = new Map<string, OverloadZoneSnap>();
const absorberSetCache = new Map<number, ReadonlySet<string>>();
const fragileSetCache = new Map<number, ReadonlySet<string>>();

function getAbsorberSet(mazeId: number, ids: readonly string[]): ReadonlySet<string> {
  let set = absorberSetCache.get(mazeId);
  if (!set) {
    set = new Set(ids);
    absorberSetCache.set(mazeId, set);
  }
  return set;
}

function getFragileSet(mazeId: number, ids: readonly string[]): ReadonlySet<string> {
  let set = fragileSetCache.get(mazeId);
  if (!set) {
    set = new Set(ids);
    fragileSetCache.set(mazeId, set);
  }
  return set;
}

/**
 * Draws Overload Floor zones on the arena floor layer (above grid, below checkpoints/tanks).
 * Visual design prioritizes instant readability on mobile without flooding the screen with glow.
 */
export function drawOverloadZonesLayer(
  ctx: CanvasRenderingContext2D,
  maze: MazeDef,
  zonesSnap: OverloadZoneSnap[] | undefined,
  nowMs: number,
): void {
  const ruleCfg = getArenaRuleConfig(maze.id);
  if (ruleCfg.overloadZones.length === 0) return;

  overloadSnapScratch.clear();
  if (zonesSnap) {
    for (const s of zonesSnap) overloadSnapScratch.set(s.id, s);
  }

  for (const anchor of ruleCfg.overloadZones) {
    const state = overloadSnapScratch.get(anchor.id);
    const phase = state?.phase ?? 'idle';
    const progress = state?.progress ?? 0;
    const { x, y, radius } = anchor;

    ctx.save();
    ctx.translate(x, y);

    // 1. Subtle base pad fill (distinct by phase)
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    if (phase === 'warning') {
      const pulse = 0.24 + 0.14 * Math.sin(nowMs * 0.025);
      ctx.fillStyle = `rgba(234, 88, 12, ${pulse.toFixed(3)})`;
    } else if (phase === 'charging') {
      ctx.fillStyle = `rgba(245, 158, 11, ${(0.1 + progress * 0.14).toFixed(3)})`;
    } else if (phase === 'cooldown') {
      ctx.fillStyle = 'rgba(100, 116, 139, 0.08)';
    } else {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.07)';
    }
    ctx.fill();

    // 2. Crisp hazard border ring
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    if (phase === 'warning') {
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([]);
    } else if (phase === 'charging') {
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.78)';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([6, 4]);
    } else if (phase === 'cooldown') {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 5]);
    } else {
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.48)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Progress / countdown radial arc
    if (phase === 'charging' && progress > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, radius - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    } else if (phase === 'warning') {
      // Contracting inner ring + remaining countdown arc
      const shrinkR = Math.max(6, radius * (1 - progress));
      ctx.beginPath();
      ctx.arc(0, 0, shrinkR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, radius - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - progress));
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    } else if (phase === 'cooldown') {
      ctx.beginPath();
      ctx.arc(0, 0, radius - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    // 4. Center lightning bolt glyph & terse phase label
    ctx.beginPath();
    ctx.moveTo(2, -9);
    ctx.lineTo(-5, 1);
    ctx.lineTo(0, 1);
    ctx.lineTo(-2, 9);
    ctx.lineTo(5, -1);
    ctx.lineTo(0, -1);
    ctx.closePath();
    ctx.fillStyle =
      phase === 'warning'
        ? '#DC2626'
        : phase === 'cooldown'
          ? 'rgba(100, 116, 139, 0.55)'
          : 'rgba(234, 88, 12, 0.78)';
    ctx.fill();

    if (phase === 'warning') {
      ctx.fillStyle = '#B91C1C';
      ctx.font = '800 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('即将过载!', 0, -radius - 5);
    } else if (phase === 'charging') {
      ctx.fillStyle = '#C2410C';
      ctx.font = '700 9.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`充能 ${Math.round(progress * 100)}%`, 0, -radius - 5);
    }

    ctx.restore();
  }
}

/**
 * Draws high-contrast Absorber Wall segments over the base wall layer so players
 * can immediately distinguish non-reflecting walls from classic ricochet walls.
 */
export function drawAbsorberWallsOverlay(
  ctx: CanvasRenderingContext2D,
  maze: MazeDef,
  destroyedSet: ReadonlySet<string>,
): void {
  const ruleCfg = getArenaRuleConfig(maze.id);
  if (ruleCfg.absorberWallIds.length === 0) return;

  const absorberSet = getAbsorberSet(maze.id, ruleCfg.absorberWallIds);
  const thick = GAME_CONSTANTS.WALL_THICKNESS;

  ctx.save();
  // Outer indigo absorption armor casing
  ctx.lineCap = 'square';
  ctx.strokeStyle = '#312E81';
  ctx.lineWidth = thick + 2;
  ctx.beginPath();
  for (const w of maze.walls) {
    if (!absorberSet.has(w.id) || destroyedSet.has(w.id)) continue;
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
  }
  ctx.stroke();

  // Inner luminous dampening core strip (dashed nodes for instant visual readability)
  ctx.strokeStyle = '#818CF8';
  ctx.lineWidth = Math.max(2.5, thick * 0.42);
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  for (const w of maze.walls) {
    if (!absorberSet.has(w.id) || destroyedSet.has(w.id)) continue;
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // End-cap anchors so adjacent absorber segments look intentionally engineered
  ctx.fillStyle = '#C7D2FE';
  for (const w of maze.walls) {
    if (!absorberSet.has(w.id) || destroyedSet.has(w.id)) continue;
    const mx = (w.x1 + w.x2) * 0.5;
    const my = (w.y1 + w.y2) * 0.5;
    ctx.beginPath();
    ctx.arc(mx, my, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws Fragile Wall segments with clear 3-stage crack progression (0 / 1 / 2 hits).
 */
export function drawFragileWallsOverlay(
  ctx: CanvasRenderingContext2D,
  maze: MazeDef,
  destroyedSet: ReadonlySet<string>,
  fragileWallHits?: Record<string, number>,
): void {
  const ruleCfg = getArenaRuleConfig(maze.id);
  if (ruleCfg.fragileWallIds.length === 0) return;

  const fragileSet = getFragileSet(maze.id, ruleCfg.fragileWallIds);
  const thick = GAME_CONSTANTS.WALL_THICKNESS;

  ctx.save();
  ctx.lineCap = 'square';
  for (const w of maze.walls) {
    if (!fragileSet.has(w.id) || destroyedSet.has(w.id)) continue;
    const hits = fragileWallHits?.[w.id] ?? 0;

    // Warm masonry base tint
    ctx.strokeStyle = hits >= 2 ? '#9A3412' : hits === 1 ? '#B45309' : '#78350F';
    ctx.lineWidth = thick + 1.5;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();

    // Inner amber structural mortar / crack dash
    ctx.strokeStyle = hits >= 2 ? '#FDE047' : hits === 1 ? '#FBBF24' : '#D97706';
    ctx.lineWidth = hits >= 2 ? 2.8 : 2.0;
    ctx.setLineDash(hits >= 2 ? [4, 4] : hits === 1 ? [6, 5] : [10, 6]);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crack fracture ticks when damaged
    if (hits > 0) {
      const mx = (w.x1 + w.x2) * 0.5;
      const my = (w.y1 + w.y2) * 0.5;
      const isHoriz = w.orientation === 'h';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.6;
      const offsets = hits >= 2 ? [-14, 0, 14] : [0];
      for (const off of offsets) {
        const cx = isHoriz ? mx + off : mx;
        const cy = isHoriz ? my : my + off;
        ctx.beginPath();
        ctx.moveTo(cx - 4, cy - 3.5);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + 4, cy + 3.5);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Draws One-Way Portal entry/exit pads on the floor layer with crisp directional distinction.
 */
export function drawPortalsLayer(
  ctx: CanvasRenderingContext2D,
  maze: MazeDef,
  nowMs: number,
): void {
  const ruleCfg = getArenaRuleConfig(maze.id);
  if (ruleCfg.portals.length === 0) return;

  for (const portal of ruleCfg.portals) {
    const { entry, exit, radius } = portal;

    ctx.save();
    // Subtle dotted link line so players can visually read entry -> exit pairing
    ctx.strokeStyle = 'rgba(8, 145, 178, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(entry.x, entry.y);
    ctx.lineTo(exit.x, exit.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Entry Portal (Cyan rotating vortex)
    ctx.save();
    ctx.translate(entry.x, entry.y);
    ctx.fillStyle = 'rgba(6, 182, 212, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(nowMs * 0.0024);
    ctx.strokeStyle = '#0891B2';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, radius - 1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(-nowMs * 0.0044);
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.fillStyle = '#0E7490';
    ctx.font = '800 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('入口 IN', entry.x, entry.y - radius - 4);

    // Exit Portal (Amber-Teal receiver pad)
    ctx.save();
    ctx.translate(exit.x, exit.y);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, radius - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#0891B2';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#B45309';
    ctx.font = '800 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('出口 OUT', exit.x, exit.y - radius - 4);
    ctx.restore();
  }
}

/**
 * Draws Directional Boost Pads on the floor layer with scrolling chevron strips.
 */
export function drawBoostPadsLayer(
  ctx: CanvasRenderingContext2D,
  maze: MazeDef,
  nowMs: number,
): void {
  const ruleCfg = getArenaRuleConfig(maze.id);
  if (ruleCfg.boostPads.length === 0) return;

  for (const pad of ruleCfg.boostPads) {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
    ctx.strokeStyle = 'rgba(5, 150, 105, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(pad.x, pad.y, pad.width, pad.height, 6);
    ctx.fill();
    ctx.stroke();

    // Clip animated directional chevrons inside the boost lane
    ctx.clip();
    const cx = pad.x + pad.width / 2;
    const cy = pad.y + pad.height / 2;
    ctx.translate(cx, cy);
    const rot =
      pad.dir === 'right'
        ? 0
        : pad.dir === 'down'
          ? Math.PI / 2
          : pad.dir === 'left'
            ? Math.PI
            : -Math.PI / 2;
    ctx.rotate(rot);

    const span = pad.dir === 'left' || pad.dir === 'right' ? pad.width : pad.height;
    const halfSpan = span / 2;
    const spacing = 22;
    const shift = (nowMs * 0.045) % spacing;

    ctx.strokeStyle = 'rgba(5, 150, 105, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let x = -halfSpan - spacing + shift; x <= halfSpan + spacing; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x - 6, -10);
      ctx.lineTo(x + 4, 0);
      ctx.lineTo(x - 6, 10);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Draws Chain Energy Canisters (intact metallic crimson cylinders + primed blast telegraph rings).
 */
export function drawEnergyCanistersLayer(
  ctx: CanvasRenderingContext2D,
  canisters: EnergyCanisterSnap[] | undefined,
  nowMs: number,
): void {
  if (!canisters || canisters.length === 0) return;

  for (const c of canisters) {
    ctx.save();
    ctx.translate(c.x, c.y);

    if (c.state === 'primed') {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.032);
      const blastR = ENERGY_CANISTER_CONSTANTS.BLAST_RADIUS;
      // Clear blast danger boundary (low-opacity fill, crisp dashed ring)
      ctx.fillStyle = `rgba(225, 29, 72, ${(0.08 + 0.09 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, blastR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, blastR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Contracting detonation ring
      const innerR = Math.max(c.radius, blastR * (1 - c.progress));
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Canister body (octagonal/round hazard barrel)
    ctx.fillStyle = c.state === 'primed' ? '#BE123C' : '#1E293B';
    ctx.strokeStyle = c.state === 'primed' ? '#FDA4AF' : '#F43F5E';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner glowing energy core
    ctx.fillStyle = c.state === 'primed' ? '#FEF08A' : '#FB7185';
    ctx.beginPath();
    ctx.arc(0, 0, c.radius * 0.44, 0, Math.PI * 2);
    ctx.fill();

    // Terse countdown tag when primed
    if (c.state === 'primed') {
      ctx.fillStyle = '#BE123C';
      ctx.font = '800 9.5px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(c.chainDepth > 0 ? `连锁×${c.chainDepth + 1}!` : '即将引爆!', 0, -c.radius - 5);
    }

    ctx.restore();
  }
}
