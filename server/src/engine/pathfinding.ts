import {
  BOOST_PAD_CONSTANTS,
  type BoostPadAnchor,
  type BoostPadDir,
  type MazeDef,
  PORTAL_CONSTANTS,
  type PortalPairAnchor,
} from '@tank-war/shared';
import type { Vec2 } from './geometry.js';

export interface PathSearchResult {
  reachable: boolean;
  path: Vec2[];
  cost: number; // world-pixel equivalent cost
  usesPortal?: boolean;
}

export interface PathSearchOptions {
  allowPortal?: boolean;
  portalExitPenaltyCells?: number;
}

const BOOST_DIR_CODE: Record<BoostPadDir, number> = {
  up: 0,
  down: 1,
  left: 2,
  right: 3,
};

const OPPOSITE_DIR = [1, 0, 3, 2] as const;

/**
 * Dynamic grid A* pathfinder for a MazeDef that supports real-time wall destruction
 * (e.g. Firepower 9 HoF badge: 拆墙巨炮) and unified turn + hazard edge costs.
 */
export class MazePathfinder {
  private readonly cols: number;
  private readonly rows: number;
  private readonly cellSize: number;
  private readonly totalCells: number;
  // hBlocked[r][c] = wall between (r-1, c) and (r, c)
  private readonly hBlocked: boolean[][];
  // vBlocked[r][c] = wall between (r, c-1) and (r, c)
  private readonly vBlocked: boolean[][];
  // Dynamic per-cell hazard risk map (0 = safe, >0 = hazard cost in cells)
  private readonly cellHazardCost: Float32Array;
  // Static directional boost pad grid (-1 = none, 0=up, 1=down, 2=left, 3=right)
  private readonly cellBoostDir: Int8Array;
  private hasBoostPads = false;
  private portals: readonly PortalPairAnchor[] = [];
  private _navVersion = 0;

  // Reusable scratch buffers to avoid per-call typed-array allocation in hot 30Hz ticks
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly cameFrom: Int32Array;
  private readonly dirArr: Int8Array;
  private readonly inOpen: Uint8Array;
  private readonly closed: Uint8Array;

  private static readonly TURN_PENALTY = 0.18;

  constructor(maze: MazeDef) {
    this.cols = maze.cols;
    this.rows = maze.rows;
    this.cellSize = maze.cellSize;
    this.totalCells = maze.rows * maze.cols;
    this.hBlocked = Array.from({ length: maze.rows + 1 }, () =>
      Array.from({ length: maze.cols }, () => false),
    );
    this.vBlocked = Array.from({ length: maze.rows }, () =>
      Array.from({ length: maze.cols + 1 }, () => false),
    );
    for (const w of maze.walls) {
      if (w.orientation === 'h') {
        this.hBlocked[w.row][w.col] = true;
      } else {
        this.vBlocked[w.row][w.col] = true;
      }
    }
    this.cellHazardCost = new Float32Array(this.totalCells);
    this.cellBoostDir = new Int8Array(this.totalCells);
    this.cellBoostDir.fill(-1);
    this.gScore = new Float32Array(this.totalCells);
    this.fScore = new Float32Array(this.totalCells);
    this.cameFrom = new Int32Array(this.totalCells);
    this.dirArr = new Int8Array(this.totalCells);
    this.inOpen = new Uint8Array(this.totalCells);
    this.closed = new Uint8Array(this.totalCells);
  }

  get navVersion(): number {
    return this._navVersion;
  }

  openWall(wallId: string): void {
    const parts = wallId.split('_');
    if (parts.length !== 3) return;
    const orient = parts[0];
    const r = Number(parts[1]);
    const c = Number(parts[2]);
    if (orient === 'h' && this.hBlocked[r]) {
      if (this.hBlocked[r][c]) {
        this.hBlocked[r][c] = false;
        this._navVersion++;
      }
    } else if (orient === 'v' && this.vBlocked[r]) {
      if (this.vBlocked[r][c]) {
        this.vBlocked[r][c] = false;
        this._navVersion++;
      }
    }
  }

  /**
   * Resets and updates dynamic hazard costs per grid cell (e.g. charging/warning overload zones).
   */
  clearHazardCosts(): void {
    this.cellHazardCost.fill(0);
  }

  addCellHazardCost(row: number, col: number, cost: number): void {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols || cost <= 0) return;
    const idx = row * this.cols + col;
    this.cellHazardCost[idx] += cost;
  }

  getCellHazardCost(x: number, y: number): number {
    const { r, c } = this.worldToCell(x, y);
    return this.cellHazardCost[r * this.cols + c];
  }

  worldToCell(x: number, y: number): { r: number; c: number } {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)));
    return { r, c };
  }

  cellToWorld(r: number, c: number): Vec2 {
    return {
      x: (c + 0.5) * this.cellSize,
      y: (r + 0.5) * this.cellSize,
    };
  }

  /** Number of open cardinal exits (0..4) at world position (used by Engineering & Kite AI). */
  getCellExitCount(x: number, y: number): number {
    const { r, c } = this.worldToCell(x, y);
    let exits = 0;
    if (r > 0 && !this.hBlocked[r][c]) exits++;
    if (r < this.rows - 1 && !this.hBlocked[r + 1][c]) exits++;
    if (c > 0 && !this.vBlocked[r][c]) exits++;
    if (c < this.cols - 1 && !this.vBlocked[r][c + 1]) exits++;
    return exits;
  }

  setBoostPads(pads: readonly BoostPadAnchor[]): void {
    this.cellBoostDir.fill(-1);
    this.hasBoostPads = pads.length > 0;
    for (const pad of pads) {
      const code = BOOST_DIR_CODE[pad.dir];
      for (const cell of pad.cells) {
        if (cell.row >= 0 && cell.row < this.rows && cell.col >= 0 && cell.col < this.cols) {
          this.cellBoostDir[cell.row * this.cols + cell.col] = code;
        }
      }
    }
  }

  setPortals(portals: readonly PortalPairAnchor[]): void {
    this.portals = portals;
  }

  /**
   * Shared edge cost function used identically by both estimatePathDistance() and findPathResult().
   */
  private computeEdgeCost(fromDir: number, toDir: number, nextCellIdx: number, riskWeight: number): number {
    const turnPenalty = fromDir !== -1 && fromDir !== toDir ? MazePathfinder.TURN_PENALTY : 0;
    const hazardPenalty = riskWeight > 0 ? this.cellHazardCost[nextCellIdx] * riskWeight : 0;
    let stepCost = 1;
    if (this.hasBoostPads) {
      const bDir = this.cellBoostDir[nextCellIdx];
      if (bDir === toDir) {
        stepCost = BOOST_PAD_CONSTANTS.FORWARD_EDGE_MULT;
      } else if (bDir !== -1 && bDir === OPPOSITE_DIR[toDir]) {
        stepCost = BOOST_PAD_CONSTANTS.REVERSE_EDGE_MULT;
      }
    }
    return stepCost + turnPenalty + hazardPenalty;
  }

  /**
   * Core unified A* search. Both estimatePathDistance and findPathResult execute this exact search
   * so estimated costs and actual routed paths are guaranteed consistent.
   */
  private runAStar(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    riskWeight: number,
    reconstructPath: boolean,
  ): PathSearchResult {
    const start = this.worldToCell(startX, startY);
    const goal = this.worldToCell(goalX, goalY);
    if (start.r === goal.r && start.c === goal.c) {
      const direct = Math.hypot(goalX - startX, goalY - startY);
      return {
        reachable: true,
        path: reconstructPath ? [{ x: goalX, y: goalY }] : [],
        cost: direct,
      };
    }

    const startIdx = start.r * this.cols + start.c;
    const goalIdx = goal.r * this.cols + goal.c;

    this.gScore.fill(Infinity);
    this.fScore.fill(Infinity);
    this.cameFrom.fill(-1);
    this.dirArr.fill(-1);
    this.inOpen.fill(0);
    this.closed.fill(0);

    const hScale = this.hasBoostPads ? BOOST_PAD_CONSTANTS.FORWARD_EDGE_MULT : 1;
    this.gScore[startIdx] = 0;
    this.fScore[startIdx] = (Math.abs(start.r - goal.r) + Math.abs(start.c - goal.c)) * hScale;

    const openList: number[] = [startIdx];
    this.inOpen[startIdx] = 1;

    while (openList.length > 0) {
      let bestPos = 0;
      let bestF = this.fScore[openList[0]];
      for (let i = 1; i < openList.length; i++) {
        const f = this.fScore[openList[i]];
        if (f < bestF) {
          bestF = f;
          bestPos = i;
        }
      }

      const current = openList[bestPos];
      openList[bestPos] = openList[openList.length - 1];
      openList.pop();
      this.inOpen[current] = 0;
      this.closed[current] = 1;

      if (current === goalIdx) {
        const worldCost = this.gScore[goalIdx] * this.cellSize;
        if (!reconstructPath) {
          return { reachable: true, path: [], cost: worldCost };
        }
        const path: Vec2[] = [];
        let cur = goalIdx;
        while (cur !== -1 && cur !== startIdx) {
          const r = Math.floor(cur / this.cols);
          const c = cur % this.cols;
          path.push(this.cellToWorld(r, c));
          cur = this.cameFrom[cur];
        }
        path.reverse();
        if (path.length > 0) {
          path[path.length - 1] = { x: goalX, y: goalY };
        }
        return { reachable: true, path, cost: worldCost };
      }

      const r = Math.floor(current / this.cols);
      const c = current % this.cols;
      const curDir = this.dirArr[current];

      // 4 cardinal neighbors: 0=up, 1=down, 2=left, 3=right
      if (r > 0 && !this.hBlocked[r][c]) {
        const nIdx = (r - 1) * this.cols + c;
        if (!this.closed[nIdx]) {
          const tentativeG =
            this.gScore[current] + this.computeEdgeCost(curDir, 0, nIdx, riskWeight);
          if (tentativeG < this.gScore[nIdx]) {
            this.cameFrom[nIdx] = current;
            this.gScore[nIdx] = tentativeG;
            this.dirArr[nIdx] = 0;
            this.fScore[nIdx] =
              tentativeG + (Math.abs(r - 1 - goal.r) + Math.abs(c - goal.c)) * hScale;
            if (!this.inOpen[nIdx]) {
              openList.push(nIdx);
              this.inOpen[nIdx] = 1;
            }
          }
        }
      }
      if (r < this.rows - 1 && !this.hBlocked[r + 1][c]) {
        const nIdx = (r + 1) * this.cols + c;
        if (!this.closed[nIdx]) {
          const tentativeG =
            this.gScore[current] + this.computeEdgeCost(curDir, 1, nIdx, riskWeight);
          if (tentativeG < this.gScore[nIdx]) {
            this.cameFrom[nIdx] = current;
            this.gScore[nIdx] = tentativeG;
            this.dirArr[nIdx] = 1;
            this.fScore[nIdx] =
              tentativeG + (Math.abs(r + 1 - goal.r) + Math.abs(c - goal.c)) * hScale;
            if (!this.inOpen[nIdx]) {
              openList.push(nIdx);
              this.inOpen[nIdx] = 1;
            }
          }
        }
      }
      if (c > 0 && !this.vBlocked[r][c]) {
        const nIdx = r * this.cols + (c - 1);
        if (!this.closed[nIdx]) {
          const tentativeG =
            this.gScore[current] + this.computeEdgeCost(curDir, 2, nIdx, riskWeight);
          if (tentativeG < this.gScore[nIdx]) {
            this.cameFrom[nIdx] = current;
            this.gScore[nIdx] = tentativeG;
            this.dirArr[nIdx] = 2;
            this.fScore[nIdx] =
              tentativeG + (Math.abs(r - goal.r) + Math.abs(c - 1 - goal.c)) * hScale;
            if (!this.inOpen[nIdx]) {
              openList.push(nIdx);
              this.inOpen[nIdx] = 1;
            }
          }
        }
      }
      if (c < this.cols - 1 && !this.vBlocked[r][c + 1]) {
        const nIdx = r * this.cols + (c + 1);
        if (!this.closed[nIdx]) {
          const tentativeG =
            this.gScore[current] + this.computeEdgeCost(curDir, 3, nIdx, riskWeight);
          if (tentativeG < this.gScore[nIdx]) {
            this.cameFrom[nIdx] = current;
            this.gScore[nIdx] = tentativeG;
            this.dirArr[nIdx] = 3;
            this.fScore[nIdx] =
              tentativeG + (Math.abs(r - goal.r) + Math.abs(c + 1 - goal.c)) * hScale;
            if (!this.inOpen[nIdx]) {
              openList.push(nIdx);
              this.inOpen[nIdx] = 1;
            }
          }
        }
      }
    }

    return { reachable: false, path: [], cost: Infinity };
  }

  private searchWithOptionalPortals(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    riskWeight: number,
    reconstructPath: boolean,
    opts?: PathSearchOptions,
  ): PathSearchResult {
    const direct = this.runAStar(startX, startY, goalX, goalY, riskWeight, reconstructPath);
    if (!opts?.allowPortal || this.portals.length === 0) {
      return direct;
    }

    let best: PathSearchResult = direct;
    const exitPenaltyCells = opts.portalExitPenaltyCells ?? 0;
    const hopWorldCost = (PORTAL_CONSTANTS.HOP_PATH_COST_CELLS + exitPenaltyCells) * this.cellSize;

    for (const portal of this.portals) {
      // Skip portal if already standing near its exit or goal is already very close
      if (direct.reachable && direct.cost <= this.cellSize * 2.5) continue;
      const toEntry = this.runAStar(
        startX,
        startY,
        portal.entry.x,
        portal.entry.y,
        riskWeight,
        false,
      );
      if (!toEntry.reachable) continue;
      const fromExit = this.runAStar(
        portal.exit.x,
        portal.exit.y,
        goalX,
        goalY,
        riskWeight,
        false,
      );
      if (!fromExit.reachable) continue;
      const totalViaCost = toEntry.cost + hopWorldCost + fromExit.cost;
      if (!best.reachable || totalViaCost < best.cost * 0.9) {
        if (reconstructPath) {
          const entryPathRes = this.runAStar(
            startX,
            startY,
            portal.entry.x,
            portal.entry.y,
            riskWeight,
            true,
          );
          best = {
            reachable: true,
            path: entryPathRes.path,
            cost: totalViaCost,
            usesPortal: true,
          };
        } else {
          best = {
            reachable: true,
            path: [],
            cost: totalViaCost,
            usesPortal: true,
          };
        }
      }
    }
    return best;
  }

  /**
   * Maze-aware travel cost in world pixels (turn-penalized, hazard-aware, boost & optional portal aware).
   * Returns Infinity if unreachable.
   */
  estimatePathDistance(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    riskWeight = 0,
    opts?: PathSearchOptions,
  ): number {
    return this.searchWithOptionalPortals(startX, startY, goalX, goalY, riskWeight, false, opts).cost;
  }

  /**
   * Full path search returning explicit reachability, waypoints, and exact unified cost.
   */
  findPathResult(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    riskWeight = 0,
    opts?: PathSearchOptions,
  ): PathSearchResult {
    return this.searchWithOptionalPortals(startX, startY, goalX, goalY, riskWeight, true, opts);
  }

  /**
   * Returns waypoints to goal (empty array if unreachable).
   */
  findPath(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    riskWeight = 0,
    opts?: PathSearchOptions,
  ): Vec2[] {
    return this.searchWithOptionalPortals(startX, startY, goalX, goalY, riskWeight, true, opts).path;
  }
}
