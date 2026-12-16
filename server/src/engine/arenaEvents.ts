import {
  type ArenaRuleConfig,
  BOOST_PAD_CONSTANTS,
  type BoostPadDir,
  FRAGILE_WALL_CONSTANTS,
  type MazeDef,
  PORTAL_CONSTANTS,
  type PortalPairAnchor,
} from '@tank-war/shared';

export interface FragileWallHitOutcome {
  isFragile: boolean;
  broken: boolean;
  hits: number;
}

export interface PortalWarpOutcome {
  warped: boolean;
  blocked?: boolean;
  portal?: PortalPairAnchor;
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
}

export interface BoostMoveOutcome {
  onPad: boolean;
  mode: 'none' | 'forward' | 'reverse';
  effectiveSpeed: number;
}

const BOOST_DIR_VEC: Record<BoostPadDir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/**
 * Modular runtime controller for v1.3.0 arena mechanics:
 * - Fragile Walls (3-hit crumbling interior walls)
 * - One-Way Portals (tank-only directed warp with personal cooldown & exit occupancy guard)
 * - Directional Boost Pads (capped speed floor surge forward, slight drag reverse, linger decay)
 */
export class ArenaEventsController {
  private readonly fragileWallSet: Set<string>;
  private readonly fragileHits = new Map<string, number>();
  private readonly portals: readonly PortalPairAnchor[];
  private readonly portalCooldowns = new Map<string, number>();
  private readonly boostLingerTimers = new Map<string, number>();
  private readonly boostLingerTargetSpeed = new Map<string, number>();
  private readonly boostCellMap: Map<number, BoostPadDir>;
  private readonly cols: number;
  private readonly rows: number;
  private readonly cellSize: number;

  constructor(maze: MazeDef, cfg: ArenaRuleConfig) {
    this.cols = maze.cols;
    this.rows = maze.rows;
    this.cellSize = maze.cellSize;
    this.fragileWallSet = new Set(cfg.fragileWallIds);
    this.portals = cfg.portals;
    this.boostCellMap = new Map<number, BoostPadDir>();
    for (const pad of cfg.boostPads) {
      for (const cell of pad.cells) {
        if (cell.row >= 0 && cell.row < maze.rows && cell.col >= 0 && cell.col < maze.cols) {
          this.boostCellMap.set(cell.row * maze.cols + cell.col, pad.dir);
        }
      }
    }
  }

  get hasFragileWalls(): boolean {
    return this.fragileWallSet.size > 0;
  }

  get hasPortals(): boolean {
    return this.portals.length > 0;
  }

  get hasBoostPads(): boolean {
    return this.boostCellMap.size > 0;
  }

  getPortals(): readonly PortalPairAnchor[] {
    return this.portals;
  }

  stepTimers(dt: number): void {
    for (const [tankId, cd] of this.portalCooldowns) {
      const next = cd - dt;
      if (next <= 0) this.portalCooldowns.delete(tankId);
      else this.portalCooldowns.set(tankId, next);
    }
    for (const [tankId, linger] of this.boostLingerTimers) {
      const next = linger - dt;
      if (next <= 0) {
        this.boostLingerTimers.delete(tankId);
        this.boostLingerTargetSpeed.delete(tankId);
      } else {
        this.boostLingerTimers.set(tankId, next);
      }
    }
  }

  isFragileWall(wallId: string): boolean {
    return this.fragileWallSet.has(wallId);
  }

  /**
   * Registers a shell impact on a fragile wall. Returns whether the wall crumbled (>= 3 hits).
   */
  recordFragileWallHit(wallId: string, hitWeight = 1): FragileWallHitOutcome {
    if (!this.fragileWallSet.has(wallId)) {
      return { isFragile: false, broken: false, hits: 0 };
    }
    const next = (this.fragileHits.get(wallId) ?? 0) + Math.max(1, hitWeight);
    if (next >= FRAGILE_WALL_CONSTANTS.MAX_HITS) {
      this.fragileHits.delete(wallId);
      this.fragileWallSet.delete(wallId);
      return { isFragile: true, broken: true, hits: FRAGILE_WALL_CONSTANTS.MAX_HITS };
    }
    this.fragileHits.set(wallId, next);
    return { isFragile: true, broken: false, hits: next };
  }

  /** Called if a Wall Breaker destroys a fragile wall immediately. */
  clearFragileWall(wallId: string): void {
    this.fragileHits.delete(wallId);
    this.fragileWallSet.delete(wallId);
  }

  getFragileWallHitsSnap(): Record<string, number> | undefined {
    if (this.fragileHits.size === 0) return undefined;
    const out: Record<string, number> = {};
    for (const [wid, hits] of this.fragileHits) {
      out[wid] = hits;
    }
    return out;
  }

  canUsePortal(tankId: string): boolean {
    return this.portals.length > 0 && (this.portalCooldowns.get(tankId) ?? 0) <= 0;
  }

  /**
   * Checks if a tank stepped onto an active portal entry and warps it if the exit is unobstructed.
   */
  tryWarpTank(
    tank: { id: string; x: number; y: number; alive: boolean },
    otherActors: ReadonlyArray<{ id: string; x: number; y: number; alive?: boolean }>,
  ): PortalWarpOutcome {
    if (!tank.alive || this.portals.length === 0) return { warped: false };
    if ((this.portalCooldowns.get(tank.id) ?? 0) > 0) return { warped: false };

    for (const portal of this.portals) {
      const d = Math.hypot(tank.x - portal.entry.x, tank.y - portal.entry.y);
      if (d > portal.radius) continue;

      // Guard against exit overlap with another live tank or turret
      const blocked = otherActors.some((actor) => {
        if (actor.id === tank.id) return false;
        if (actor.alive === false) return false;
        return (
          Math.hypot(actor.x - portal.exit.x, actor.y - portal.exit.y) <
          PORTAL_CONSTANTS.EXIT_BLOCK_RADIUS
        );
      });
      if (blocked) {
        return { warped: false, blocked: true, portal };
      }

      const fromX = tank.x;
      const fromY = tank.y;
      tank.x = portal.exit.x;
      tank.y = portal.exit.y;
      this.portalCooldowns.set(tank.id, PORTAL_CONSTANTS.PERSONAL_COOLDOWN_SEC);
      return {
        warped: true,
        portal,
        fromX,
        fromY,
        toX: portal.exit.x,
        toY: portal.exit.y,
      };
    }
    return { warped: false };
  }

  isBoosted(tankId: string): boolean {
    return (this.boostLingerTimers.get(tankId) ?? 0) > 0;
  }

  /**
   * Computes capped corridor speed adjustment on Boost Pads.
   * Heavy/slow tanks get a strong speed floor boost while already-fast Mobility tanks are capped.
   */
  evaluateBoostMove(
    tankId: string,
    x: number,
    y: number,
    moveDirX: number,
    moveDirY: number,
    baseSpeed: number,
    hasStabilizerModule = false,
  ): BoostMoveOutcome {
    if (this.boostCellMap.size === 0) {
      return { onPad: false, mode: 'none', effectiveSpeed: baseSpeed };
    }
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)));
    const padDir = this.boostCellMap.get(r * this.cols + c);

    if (padDir) {
      const vec = BOOST_DIR_VEC[padDir];
      const dot = moveDirX * vec.dx + moveDirY * vec.dy;
      if (dot > 0.42) {
        const surgeSpeed = Math.min(
          BOOST_PAD_CONSTANTS.FORWARD_CAP_SPEED,
          Math.max(baseSpeed + BOOST_PAD_CONSTANTS.FORWARD_ADD_SPEED, BOOST_PAD_CONSTANTS.FORWARD_FLOOR_SPEED),
        );
        const lingerSec = BOOST_PAD_CONSTANTS.LINGER_SEC + (hasStabilizerModule ? 0.5 : 0);
        this.boostLingerTimers.set(tankId, lingerSec);
        this.boostLingerTargetSpeed.set(tankId, surgeSpeed);
        return { onPad: true, mode: 'forward', effectiveSpeed: Math.max(baseSpeed, surgeSpeed) };
      }
      if (dot < -0.42) {
        if (hasStabilizerModule) {
          return { onPad: true, mode: 'none', effectiveSpeed: baseSpeed };
        }
        return {
          onPad: true,
          mode: 'reverse',
          effectiveSpeed: baseSpeed * BOOST_PAD_CONSTANTS.REVERSE_SPEED_MULT,
        };
      }
      return { onPad: true, mode: 'none', effectiveSpeed: baseSpeed };
    }

    // Smooth non-stacking linger decay right after exiting a forward boost pad
    const linger = this.boostLingerTimers.get(tankId) ?? 0;
    if (linger > 0) {
      const target = this.boostLingerTargetSpeed.get(tankId) ?? baseSpeed;
      const maxLinger = BOOST_PAD_CONSTANTS.LINGER_SEC + (hasStabilizerModule ? 0.5 : 0);
      const frac = Math.max(0, Math.min(1, linger / maxLinger));
      const blended = baseSpeed + Math.max(0, target - baseSpeed) * frac;
      return { onPad: false, mode: 'forward', effectiveSpeed: blended };
    }

    return { onPad: false, mode: 'none', effectiveSpeed: baseSpeed };
  }
}
