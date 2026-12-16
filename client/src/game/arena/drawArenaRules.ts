import {
  GAME_CONSTANTS,
  getArenaRuleConfig,
  type MazeDef,
  type OverloadZoneSnap,
} from '@tank-war/shared';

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

  const snapById = new Map<string, OverloadZoneSnap>();
  if (zonesSnap) {
    for (const s of zonesSnap) snapById.set(s.id, s);
  }

  for (const anchor of ruleCfg.overloadZones) {
    const state = snapById.get(anchor.id);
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

  const absorberSet = new Set(ruleCfg.absorberWallIds);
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
