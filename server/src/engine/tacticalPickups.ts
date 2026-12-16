import {
  type ArenaRuleConfig,
  type GameMode,
  type MazeDef,
  TACTICAL_PICKUP_CONSTANTS,
  type TacticalPickupKind,
  type TacticalPickupSnap,
  type TacticalPickupWarningSnap,
} from '@tank-war/shared';
import { dist, type Vec2 } from './geometry.js';
import type { MazePathfinder } from './pathfinding.js';

export interface PickupParticipantRef {
  id: string;
  teamId: number | null;
  color: string;
  x: number;
  y: number;
  alive: boolean;
  speed: number;
  captureSpeedMult: number;
  economyRankRatio: number; // 0 = lowest econ, 1 = leader
  hasPickupRadarModule: boolean;
}

export interface ActiveTacticalPickup {
  id: number;
  kind: TacticalPickupKind;
  x: number;
  y: number;
  radius: number;
  progress: number;
  capturingOwnerKey: string | null;
  capturingColor: string | null;
  contested: boolean;
}

export interface PickupCollectedResult {
  collectorId: string;
  collectorColor: string;
  kind: TacticalPickupKind;
  x: number;
  y: number;
}

const PICKUP_KINDS: readonly TacticalPickupKind[] = [
  'overload_shield',
  'emergency_resupply',
  'pulse_core',
];

/**
 * Manages the once-per-round R2+ One-Time Tactical Pickup:
 * - Fair anti-snowball placement (penalizes spawns heavily favoring the economy leader)
 * - 2.5s public warning (+3.0s extra private radar warning for Pickup Radar module)
 * - Brief contested capture (1.4s, pauses on enemy contest, grants zero permanent points)
 */
export class TacticalPickupController {
  private scheduledSpawnAt: number | null = null;
  private scheduledKind: TacticalPickupKind | null = null;
  private scheduledPos: Vec2 | null = null;
  private spawned = false;
  private spawnsDone = 0;
  private readonly maxSpawns: number;
  private readonly supplyFiesta: boolean;
  private active: ActiveTacticalPickup | null = null;
  private nextId = 1;
  private publicWarnEmitted = false;

  constructor(
    round: number,
    isGuaranteedFinalDuel: boolean,
    private readonly mode: GameMode,
    private readonly maze: MazeDef,
    private readonly arenaCfg: ArenaRuleConfig,
    private readonly pathfinder: MazePathfinder,
    options?: { supplyFiesta?: boolean },
  ) {
    this.supplyFiesta = Boolean(options?.supplyFiesta);
    this.maxSpawns = this.supplyFiesta ? 2 : 1;
    const minRound = this.supplyFiesta ? 1 : TACTICAL_PICKUP_CONSTANTS.MIN_ROUND;
    if (round >= minRound && !isGuaranteedFinalDuel) {
      if (this.supplyFiesta) {
        this.scheduledSpawnAt = 9.0 + Math.random() * 3.0;
      } else {
        const span =
          TACTICAL_PICKUP_CONSTANTS.SPAWN_MAX_SEC - TACTICAL_PICKUP_CONSTANTS.SPAWN_MIN_SEC;
        this.scheduledSpawnAt =
          TACTICAL_PICKUP_CONSTANTS.SPAWN_MIN_SEC + Math.random() * span;
      }
      this.scheduledKind = PICKUP_KINDS[Math.floor(Math.random() * PICKUP_KINDS.length)];
    }
  }

  getActivePickup(): ActiveTacticalPickup | null {
    return this.active;
  }

  getPublicWarning(elapsedSec: number): TacticalPickupWarningSnap | undefined {
    if (
      this.spawned ||
      this.scheduledSpawnAt === null ||
      !this.scheduledKind ||
      !this.scheduledPos
    ) {
      return undefined;
    }
    const rem = this.scheduledSpawnAt - elapsedSec;
    if (rem <= 0 || rem > TACTICAL_PICKUP_CONSTANTS.PUBLIC_WARNING_SEC) return undefined;
    return {
      kind: this.scheduledKind,
      x: this.scheduledPos.x,
      y: this.scheduledPos.y,
      inSec: Math.round(rem * 10) / 10,
    };
  }

  getRadarWarning(elapsedSec: number): TacticalPickupWarningSnap | undefined {
    if (
      this.spawned ||
      this.scheduledSpawnAt === null ||
      !this.scheduledKind ||
      !this.scheduledPos
    ) {
      return undefined;
    }
    const rem = this.scheduledSpawnAt - elapsedSec;
    const totalWindow =
      TACTICAL_PICKUP_CONSTANTS.PUBLIC_WARNING_SEC + TACTICAL_PICKUP_CONSTANTS.RADAR_EXTRA_SEC;
    if (rem <= 0 || rem > totalWindow) return undefined;
    return {
      kind: this.scheduledKind,
      x: this.scheduledPos.x,
      y: this.scheduledPos.y,
      inSec: Math.round(rem * 10) / 10,
    };
  }

  getSnapshot(): TacticalPickupSnap | undefined {
    if (!this.active) return undefined;
    return {
      id: this.active.id,
      kind: this.active.kind,
      x: this.active.x,
      y: this.active.y,
      radius: this.active.radius,
      progress: Math.round(this.active.progress * 100) / 100,
      capturingColor: this.active.capturingColor,
      contested: this.active.contested,
    };
  }

  private ownerKeyOf(p: PickupParticipantRef): string {
    return this.mode === 'team' && p.teamId !== null ? `team_${p.teamId}` : p.id;
  }

  /**
   * Selects a fair, contestable, safe junction that resists snowballing by the economy leader.
   */
  private pickFairAntiSnowballJunction(
    participants: readonly PickupParticipantRef[],
    occupiedPositions: readonly Vec2[],
    poison: { active: boolean; centerX: number; centerY: number; futureSafeRadius: number },
  ): Vec2 | null {
    const alive = participants.filter((p) => p.alive);
    if (alive.length < 2) return null;

    const candidates = this.maze.junctions.filter((j) => {
      if (occupiedPositions.some((o) => dist(o.x, o.y, j.x, j.y) < 76)) return false;
      if (this.arenaCfg.overloadZones.some((oz) => dist(oz.x, oz.y, j.x, j.y) < oz.radius + 32)) {
        return false;
      }
      if (this.arenaCfg.portals.some((pt) => dist(pt.exit.x, pt.exit.y, j.x, j.y) < 48)) {
        return false;
      }
      if (
        poison.active &&
        dist(j.x, j.y, poison.centerX, poison.centerY) > Math.max(72, poison.futureSafeRadius)
      ) {
        return false;
      }
      return true;
    });

    const pool = candidates.length > 0 ? candidates : this.maze.junctions;
    if (pool.length === 0) return null;

    const cx = this.maze.width / 2;
    const cy = this.maze.height / 2;

    // Sample up to 10 centrally biased candidates for fast deterministic O(1) evaluation
    const sampled = [...pool]
      .sort((a, b) => dist(a.x, a.y, cx, cy) - dist(b.x, b.y, cx, cy))
      .slice(0, Math.min(10, pool.length));

    let bestPos: Vec2 = { x: sampled[0].x, y: sampled[0].y };
    let bestScore = Infinity;

    for (const j of sampled) {
      const etaByOwner = new Map<string, { eta: number; econRatio: number }>();
      for (const t of alive) {
        const pathDist = this.pathfinder.estimatePathDistance(t.x, t.y, j.x, j.y, 1.0);
        if (!Number.isFinite(pathDist)) continue;
        const eta = pathDist / Math.max(85, t.speed);
        const ok = this.ownerKeyOf(t);
        const prev = etaByOwner.get(ok);
        if (!prev || eta < prev.eta) {
          etaByOwner.set(ok, { eta, econRatio: t.economyRankRatio });
        }
      }

      const arrivals = Array.from(etaByOwner.values()).sort((a, b) => a.eta - b.eta);
      if (arrivals.length < 2) continue;

      const fastest = arrivals[0];
      const second = arrivals[1];
      const gapSec = second.eta - fastest.eta;

      // Reject or heavily penalize uncontestable spawns (> 1.8s gap)
      let score = gapSec > 1.8 ? 8 + (gapSec - 1.8) * 6 : gapSec * 2.2;

      // Anti-snowball penalty: discourage spawns handed directly to the economy leader
      if (fastest.econRatio >= 0.82 && gapSec > 0.65) {
        score += 5.5 + gapSec * 2.5;
      } else if (fastest.econRatio <= 0.45 && gapSec <= 1.8) {
        // Gentle boost when underdog/mid-pack has a real contest window
        score -= 1.4;
      }

      // Mild centrality preference & tiny jitter
      score += (dist(j.x, j.y, cx, cy) / 260) * 0.9 + Math.random() * 0.45;

      if (score < bestScore) {
        bestScore = score;
        bestPos = { x: j.x, y: j.y };
      }
    }

    return bestPos;
  }

  /**
   * Advances scheduling, warning, spawning, and capture progression.
   */
  step(
    dt: number,
    elapsedSec: number,
    participants: readonly PickupParticipantRef[],
    occupiedPositions: readonly Vec2[],
    poison: { active: boolean; centerX: number; centerY: number; futureSafeRadius: number },
  ): {
    justWarned?: TacticalPickupWarningSnap;
    justSpawned?: ActiveTacticalPickup;
    collected?: PickupCollectedResult;
  } {
    let justWarned: TacticalPickupWarningSnap | undefined;
    let justSpawned: ActiveTacticalPickup | undefined;

    if (!this.spawned && this.scheduledSpawnAt !== null && this.scheduledKind) {
      const rem = this.scheduledSpawnAt - elapsedSec;
      const radarWindow =
        TACTICAL_PICKUP_CONSTANTS.PUBLIC_WARNING_SEC + TACTICAL_PICKUP_CONSTANTS.RADAR_EXTRA_SEC;

      // Pick position right when radar window opens so early radar and public warning share exact coordinates
      if (!this.scheduledPos && rem <= radarWindow) {
        const chosen = this.pickFairAntiSnowballJunction(participants, occupiedPositions, poison);
        if (!chosen) {
          this.scheduledSpawnAt = null;
          return {};
        }
        this.scheduledPos = chosen;
      }

      if (
        this.scheduledPos &&
        !this.publicWarnEmitted &&
        rem <= TACTICAL_PICKUP_CONSTANTS.PUBLIC_WARNING_SEC &&
        rem > 0
      ) {
        this.publicWarnEmitted = true;
        justWarned = {
          kind: this.scheduledKind,
          x: this.scheduledPos.x,
          y: this.scheduledPos.y,
          inSec: Math.round(rem * 10) / 10,
        };
      }

      if (rem <= 0 && this.scheduledPos) {
        this.spawned = true;
        this.active = {
          id: this.nextId++,
          kind: this.scheduledKind,
          x: this.scheduledPos.x,
          y: this.scheduledPos.y,
          radius: TACTICAL_PICKUP_CONSTANTS.RADIUS,
          progress: 0,
          capturingOwnerKey: null,
          capturingColor: null,
          contested: false,
        };
        justSpawned = this.active;
      }
    }

    // Progress active pickup capture
    if (this.active) {
      const inside = participants.filter(
        (p) => p.alive && dist(p.x, p.y, this.active!.x, this.active!.y) <= this.active!.radius + 8,
      );
      const ownerKeys = new Set(inside.map((p) => this.ownerKeyOf(p)));

      if (ownerKeys.size === 0) {
        this.active.contested = false;
        this.active.progress = Math.max(0, this.active.progress - dt * 0.35);
        if (this.active.progress <= 0) {
          this.active.capturingOwnerKey = null;
          this.active.capturingColor = null;
        }
      } else if (ownerKeys.size > 1) {
        // Contested by opposing factions -> pause capture cleanly
        this.active.contested = true;
      } else {
        this.active.contested = false;
        const ok = Array.from(ownerKeys)[0];
        const capturer = inside[0];
        if (this.active.capturingOwnerKey && this.active.capturingOwnerKey !== ok) {
          this.active.progress = Math.max(0, this.active.progress - dt * 0.9);
          if (this.active.progress <= 0) {
            this.active.capturingOwnerKey = ok;
            this.active.capturingColor = capturer.color;
          }
        } else {
          this.active.capturingOwnerKey = ok;
          this.active.capturingColor = capturer.color;
          const speedBoost = Math.max(...inside.map((p) => p.captureSpeedMult));
          const radarBonus = inside.some((p) => p.hasPickupRadarModule) ? 1.25 : 1.0;
          this.active.progress +=
            (dt * speedBoost * radarBonus) / TACTICAL_PICKUP_CONSTANTS.CAPTURE_TIME_SEC;
          if (this.active.progress >= 1) {
            const collected: PickupCollectedResult = {
              collectorId: capturer.id,
              collectorColor: capturer.color,
              kind: this.active.kind,
              x: this.active.x,
              y: this.active.y,
            };
            this.active = null;
            this.spawnsDone++;
            if (this.supplyFiesta && this.spawnsDone < this.maxSpawns) {
              this.spawned = false;
              this.publicWarnEmitted = false;
              this.scheduledPos = null;
              this.scheduledSpawnAt = elapsedSec + 9.0 + Math.random() * 2.5;
              this.scheduledKind = PICKUP_KINDS[Math.floor(Math.random() * PICKUP_KINDS.length)];
            }
            return { justWarned, justSpawned, collected };
          }
        }
      }
    }

    return { justWarned, justSpawned };
  }
}
