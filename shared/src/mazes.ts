import type { GridPoint, MazeDef, MazeTerrainTag, SpawnPoint, WallSegment } from './types.js';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface MazeBlueprint {
  id: number;
  name: string;
  cols: number;
  rows: number;
  seed: number;
  loopRatio: number; // 0.15 ~ 0.25 per GDD
}

const MAZE_BLUEPRINTS: MazeBlueprint[] = [
  { id: 1, name: '十字回廊', cols: 12, rows: 8, seed: 1017, loopRatio: 0.20 },
  { id: 2, name: '蜂巢枢纽', cols: 13, rows: 8, seed: 2049, loopRatio: 0.22 },
  { id: 3, name: '双子堡垒', cols: 12, rows: 8, seed: 3083, loopRatio: 0.18 },
  { id: 4, name: '折光迷厅', cols: 14, rows: 9, seed: 4111, loopRatio: 0.21 },
  { id: 5, name: '风车通道', cols: 13, rows: 9, seed: 5153, loopRatio: 0.23 },
  { id: 6, name: '钢铁棋盘', cols: 12, rows: 8, seed: 6197, loopRatio: 0.19 },
  { id: 7, name: '环形要塞', cols: 14, rows: 9, seed: 7229, loopRatio: 0.24 },
  { id: 8, name: '裂谷交叉口', cols: 13, rows: 8, seed: 8263, loopRatio: 0.20 },
  { id: 9, name: '暗影回环', cols: 14, rows: 8, seed: 9311, loopRatio: 0.17 },
  { id: 10, name: '极光广场', cols: 14, rows: 9, seed: 10357, loopRatio: 0.25 },
  { id: 11, name: '方阵走廊', cols: 12, rows: 8, seed: 11399, loopRatio: 0.20 },
  { id: 12, name: '镜面迷宫', cols: 13, rows: 9, seed: 12433, loopRatio: 0.18 },
  { id: 13, name: '八方隘口', cols: 14, rows: 9, seed: 13477, loopRatio: 0.22 },
  { id: 14, name: '错层仓库', cols: 12, rows: 9, seed: 14519, loopRatio: 0.21 },
  { id: 15, name: '战壕网络', cols: 15, rows: 9, seed: 15551, loopRatio: 0.23 },
  { id: 16, name: '回旋角斗场', cols: 13, rows: 8, seed: 16589, loopRatio: 0.24 },
  { id: 17, name: '菱形密室', cols: 14, rows: 9, seed: 17623, loopRatio: 0.19 },
  { id: 18, name: '双环中枢', cols: 13, rows: 9, seed: 18671, loopRatio: 0.22 },
  { id: 19, name: '几何盲区', cols: 15, rows: 9, seed: 19709, loopRatio: 0.18 },
  { id: 20, name: '终极核心区', cols: 14, rows: 9, seed: 20747, loopRatio: 0.24 },
];

const CELL_SIZE = 64;

function generateVerifiedMaze(bp: MazeBlueprint): MazeDef {
  const { id, name, cols, rows, seed, loopRatio } = bp;
  const rng = mulberry32(seed);

  // hWalls[r][c] = wall between (r-1, c) and (r, c), r in [0..rows], c in [0..cols-1]
  // vWalls[r][c] = wall between (r, c-1) and (r, c), r in [0..rows-1], c in [0..cols]
  const hWalls: boolean[][] = Array.from({ length: rows + 1 }, () =>
    Array.from({ length: cols }, () => true),
  );
  const vWalls: boolean[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols + 1 }, () => true),
  );

  // 1. Randomized DFS spanning tree (guarantees 100% connectivity)
  const visited: boolean[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => false),
  );

  const startR = Math.floor(rng() * rows);
  const startC = Math.floor(rng() * cols);
  const stack: Array<[number, number]> = [[startR, startC]];
  visited[startR][startC] = true;

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  while (stack.length > 0) {
    const [r, c] = stack[stack.length - 1];
    const neighbors: Array<[number, number, number, number]> = [];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
        neighbors.push([nr, nc, dr, dc]);
      }
    }
    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }
    const pick = neighbors[Math.floor(rng() * neighbors.length)];
    const [nr, nc, dr, dc] = pick;
    if (dr === -1) hWalls[r][c] = false;
    else if (dr === 1) hWalls[r + 1][c] = false;
    else if (dc === -1) vWalls[r][c] = false;
    else if (dc === 1) vWalls[r][c + 1] = false;

    visited[nr][nc] = true;
    stack.push([nr, nc]);
  }

  // 2. Remove 15%~25% of remaining internal walls to create tactical loops & crossfire lanes
  const internalWalls: Array<{ type: 'h' | 'v'; r: number; c: number }> = [];
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (hWalls[r][c]) internalWalls.push({ type: 'h', r, c });
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      if (vWalls[r][c]) internalWalls.push({ type: 'v', r, c });
    }
  }

  // Fisher-Yates shuffle internal walls
  for (let i = internalWalls.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [internalWalls[i], internalWalls[j]] = [internalWalls[j], internalWalls[i]];
  }

  const removeCount = Math.max(1, Math.round(internalWalls.length * loopRatio));
  for (let i = 0; i < removeCount; i++) {
    const w = internalWalls[i];
    if (w.type === 'h') hWalls[w.r][w.c] = false;
    else vWalls[w.r][w.c] = false;
  }

  // 3. BFS connectivity verification (must visit all rows*cols cells)
  const seen = new Set<number>();
  const q: Array<[number, number]> = [[0, 0]];
  seen.add(0);
  while (q.length > 0) {
    const [r, c] = q.shift()!;
    const checks: Array<[number, number, boolean]> = [
      [r - 1, c, !hWalls[r][c]],
      [r + 1, c, !hWalls[r + 1][c]],
      [r, c - 1, !vWalls[r][c]],
      [r, c + 1, !vWalls[r][c + 1]],
    ];
    for (const [nr, nc, open] of checks) {
      if (open && nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        const key = nr * cols + nc;
        if (!seen.has(key)) {
          seen.add(key);
          q.push([nr, nc]);
        }
      }
    }
  }
  if (seen.size !== rows * cols) {
    throw new Error(`Maze ${id} failed connectivity check: ${seen.size}/${rows * cols}`);
  }

  // 4. Build WallSegment list
  const walls: WallSegment[] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!hWalls[r][c]) continue;
      const destructible = r > 0 && r < rows;
      walls.push({
        id: `h_${r}_${c}`,
        x1: c * CELL_SIZE,
        y1: r * CELL_SIZE,
        x2: (c + 1) * CELL_SIZE,
        y2: r * CELL_SIZE,
        orientation: 'h',
        row: r,
        col: c,
        destructible,
      });
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= cols; c++) {
      if (!vWalls[r][c]) continue;
      const destructible = c > 0 && c < cols;
      walls.push({
        id: `v_${r}_${c}`,
        x1: c * CELL_SIZE,
        y1: r * CELL_SIZE,
        x2: c * CELL_SIZE,
        y2: (r + 1) * CELL_SIZE,
        orientation: 'v',
        row: r,
        col: c,
        destructible,
      });
    }
  }

  const width = cols * CELL_SIZE;
  const height = rows * CELL_SIZE;

  // 5. Choose 8 fair, well-spaced spawn points using farthest-point sampling around the perimeter & inner anchors
  const candidateCells: Array<[number, number]> = [
    [0, 0],
    [0, cols - 1],
    [rows - 1, 0],
    [rows - 1, cols - 1],
    [0, Math.floor(cols / 2)],
    [rows - 1, Math.floor(cols / 2)],
    [Math.floor(rows / 2), 0],
    [Math.floor(rows / 2), cols - 1],
  ];

  const spawns: SpawnPoint[] = candidateCells.map(([r, c]) => {
    const x = (c + 0.5) * CELL_SIZE;
    const y = (r + 0.5) * CELL_SIZE;
    const angle = Math.atan2(height / 2 - y, width / 2 - x);
    return { x, y, angle };
  });

  // 6. Compute neutral junction cells (openness >= 2, preferring non-corner interior cells)
  const junctions: GridPoint[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let openCount = 0;
      if (!hWalls[r][c]) openCount++;
      if (!hWalls[r + 1][c]) openCount++;
      if (!vWalls[r][c]) openCount++;
      if (!vWalls[r][c + 1]) openCount++;
      const isCornerSpawn =
        (r === 0 || r === rows - 1) && (c === 0 || c === cols - 1);
      if (openCount >= 2 && !isCornerSpawn) {
        junctions.push({
          col: c,
          row: r,
          x: (c + 0.5) * CELL_SIZE,
          y: (r + 0.5) * CELL_SIZE,
        });
      }
    }
  }

  // 7. Compute verifiable terrain structure tag from actual wall layout
  let longCorridorCells = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Horizontal contiguous open run length
      let hLen = 1;
      for (let cc = c - 1; cc >= 0 && !vWalls[r][cc + 1]; cc--) hLen++;
      for (let cc = c + 1; cc < cols && !vWalls[r][cc]; cc++) hLen++;
      // Vertical contiguous open run length
      let vLen = 1;
      for (let rr = r - 1; rr >= 0 && !hWalls[rr + 1][c]; rr--) vLen++;
      for (let rr = r + 1; rr < rows && !hWalls[rr][c]; rr++) vLen++;
      if (hLen >= 6 || vLen >= 6) longCorridorCells++;
    }
  }
  const longCorridorRatio = longCorridorCells / (rows * cols);

  const midR = Math.floor(rows / 2);
  const midC = Math.floor(cols / 2);
  let centerHubs = 0;
  for (let r = Math.max(0, midR - 1); r <= Math.min(rows - 1, midR + 1); r++) {
    for (let c = Math.max(0, midC - 1); c <= Math.min(cols - 1, midC + 1); c++) {
      let deg = 0;
      if (!hWalls[r][c]) deg++;
      if (!hWalls[r + 1][c]) deg++;
      if (!vWalls[r][c]) deg++;
      if (!vWalls[r][c + 1]) deg++;
      if (deg >= 3) centerHubs++;
    }
  }

  let terrainTag: MazeTerrainTag = 'balanced';
  let terrainLabel = '均衡迷宫 · 攻守兼备';
  if (longCorridorRatio >= 0.37 && centerHubs <= 3) {
    terrainTag = 'corridor';
    terrainLabel = '外侧长廊 · 中路窄口';
  } else if (longCorridorRatio >= 0.37) {
    terrainTag = 'corridor';
    terrainLabel = '长廊对射 · 视野开阔';
  } else if (longCorridorRatio <= 0.25 && centerHubs <= 4) {
    terrainTag = 'ricochet';
    terrainLabel = '密集转角 · 跳弹密集';
  } else if (centerHubs >= 5) {
    terrainTag = 'hub';
    terrainLabel = '中心多岔 · 团战交火';
  }

  return {
    id,
    name,
    cols,
    rows,
    cellSize: CELL_SIZE,
    width,
    height,
    walls,
    spawns,
    junctions,
    terrainTag,
    terrainLabel,
  };
}

export const MAZES: MazeDef[] = MAZE_BLUEPRINTS.map(generateVerifiedMaze);

export const MAZE_BY_ID: Record<number, MazeDef> = Object.fromEntries(
  MAZES.map((m) => [m.id, m]),
);
