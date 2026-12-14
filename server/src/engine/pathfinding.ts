import type { MazeDef } from '@tank-war/shared';
import type { Vec2 } from './geometry.js';

/**
 * Dynamic grid A* pathfinder for a MazeDef that supports real-time wall destruction
 * (e.g. from Firepower 9 HoF badge: 拆墙巨炮).
 */
export class MazePathfinder {
  private readonly cols: number;
  private readonly rows: number;
  private readonly cellSize: number;
  // hBlocked[r][c] = wall between (r-1, c) and (r, c)
  private readonly hBlocked: boolean[][];
  // vBlocked[r][c] = wall between (r, c-1) and (r, c)
  private readonly vBlocked: boolean[][];

  constructor(maze: MazeDef) {
    this.cols = maze.cols;
    this.rows = maze.rows;
    this.cellSize = maze.cellSize;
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
  }

  openWall(wallId: string): void {
    const parts = wallId.split('_');
    if (parts.length !== 3) return;
    const orient = parts[0];
    const r = Number(parts[1]);
    const c = Number(parts[2]);
    if (orient === 'h' && this.hBlocked[r]) {
      this.hBlocked[r][c] = false;
    } else if (orient === 'v' && this.vBlocked[r]) {
      this.vBlocked[r][c] = false;
    }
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

  /** Number of open cardinal exits (0..4) at world position (used by Engineering AI to prefer intersections). */
  getCellExitCount(x: number, y: number): number {
    const { r, c } = this.worldToCell(x, y);
    let exits = 0;
    if (r > 0 && !this.hBlocked[r][c]) exits++;
    if (r < this.rows - 1 && !this.hBlocked[r + 1][c]) exits++;
    if (c > 0 && !this.vBlocked[r][c]) exits++;
    if (c < this.cols - 1 && !this.vBlocked[r][c + 1]) exits++;
    return exits;
  }

  /**
   * Maze-aware travel cost in world pixels (includes mild turn penalty so AI stops oscillating
   * toward targets that look close through a wall but require a long detour).
   */
  estimatePathDistance(startX: number, startY: number, goalX: number, goalY: number): number {
    const start = this.worldToCell(startX, startY);
    const goal = this.worldToCell(goalX, goalY);
    if (start.r === goal.r && start.c === goal.c) {
      return Math.hypot(goalX - startX, goalY - startY);
    }

    const total = this.rows * this.cols;
    const startIdx = start.r * this.cols + start.c;
    const goalIdx = goal.r * this.cols + goal.c;

    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const dirArr = new Int8Array(total).fill(-1);
    const inOpen = new Uint8Array(total);
    const closed = new Uint8Array(total);

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.abs(start.r - goal.r) + Math.abs(start.c - goal.c);

    const openList: number[] = [startIdx];
    inOpen[startIdx] = 1;

    while (openList.length > 0) {
      let bestPos = 0;
      let bestF = fScore[openList[0]];
      for (let i = 1; i < openList.length; i++) {
        const f = fScore[openList[i]];
        if (f < bestF) {
          bestF = f;
          bestPos = i;
        }
      }

      const current = openList[bestPos];
      openList[bestPos] = openList[openList.length - 1];
      openList.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      if (current === goalIdx) {
        return gScore[goalIdx] * this.cellSize;
      }

      const r = Math.floor(current / this.cols);
      const c = current % this.cols;
      const curDir = dirArr[current];

      const neighbors: Array<[number, number, number]> = [];
      if (r > 0 && !this.hBlocked[r][c]) neighbors.push([r - 1, c, 0]);
      if (r < this.rows - 1 && !this.hBlocked[r + 1][c]) neighbors.push([r + 1, c, 1]);
      if (c > 0 && !this.vBlocked[r][c]) neighbors.push([r, c - 1, 2]);
      if (c < this.cols - 1 && !this.vBlocked[r][c + 1]) neighbors.push([r, c + 1, 3]);

      for (let i = 0; i < neighbors.length; i++) {
        const [nr, nc, ndir] = neighbors[i];
        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;
        const turnPenalty = curDir !== -1 && curDir !== ndir ? 0.18 : 0;
        const tentativeG = gScore[current] + 1 + turnPenalty;
        if (tentativeG < gScore[nIdx]) {
          gScore[nIdx] = tentativeG;
          dirArr[nIdx] = ndir;
          fScore[nIdx] = tentativeG + Math.abs(nr - goal.r) + Math.abs(nc - goal.c);
          if (!inOpen[nIdx]) {
            openList.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    return Math.hypot(goalX - startX, goalY - startY) * 1.5;
  }

  findPath(startX: number, startY: number, goalX: number, goalY: number): Vec2[] {
    const start = this.worldToCell(startX, startY);
    const goal = this.worldToCell(goalX, goalY);
    if (start.r === goal.r && start.c === goal.c) {
      return [{ x: goalX, y: goalY }];
    }

    const total = this.rows * this.cols;
    const startIdx = start.r * this.cols + start.c;
    const goalIdx = goal.r * this.cols + goal.c;

    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const inOpen = new Uint8Array(total);
    const closed = new Uint8Array(total);

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.abs(start.r - goal.r) + Math.abs(start.c - goal.c);

    const openList: number[] = [startIdx];
    inOpen[startIdx] = 1;

    while (openList.length > 0) {
      // Pick lowest fScore in openList (grid <= 140 cells so linear scan is microseconds)
      let bestPos = 0;
      let bestF = fScore[openList[0]];
      for (let i = 1; i < openList.length; i++) {
        const f = fScore[openList[i]];
        if (f < bestF) {
          bestF = f;
          bestPos = i;
        }
      }

      const current = openList[bestPos];
      openList[bestPos] = openList[openList.length - 1];
      openList.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      if (current === goalIdx) {
        const path: Vec2[] = [];
        let cur = goalIdx;
        while (cur !== -1 && cur !== startIdx) {
          const r = Math.floor(cur / this.cols);
          const c = cur % this.cols;
          path.push(this.cellToWorld(r, c));
          cur = cameFrom[cur];
        }
        path.reverse();
        // Replace final waypoint with exact goal position
        if (path.length > 0) {
          path[path.length - 1] = { x: goalX, y: goalY };
        }
        return path;
      }

      const r = Math.floor(current / this.cols);
      const c = current % this.cols;

      // 4 cardinal neighbors
      const neighbors: Array<[number, number]> = [];
      if (r > 0 && !this.hBlocked[r][c]) neighbors.push([r - 1, c]);
      if (r < this.rows - 1 && !this.hBlocked[r + 1][c]) neighbors.push([r + 1, c]);
      if (c > 0 && !this.vBlocked[r][c]) neighbors.push([r, c - 1]);
      if (c < this.cols - 1 && !this.vBlocked[r][c + 1]) neighbors.push([r, c + 1]);

      const tentativeG = gScore[current] + 1;
      for (let i = 0; i < neighbors.length; i++) {
        const [nr, nc] = neighbors[i];
        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + Math.abs(nr - goal.r) + Math.abs(nc - goal.c);
          if (!inOpen[nIdx]) {
            openList.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    return [{ x: goalX, y: goalY }];
  }
}
