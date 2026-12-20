import {
  DEFAULT_BOARD_ID,
  getBoardOrDefault,
  type BoardDef,
  type MazeDef,
  type RoomPhase,
} from '@tank-war/shared';
import { safeLocalGet, safeLocalSet } from '../../storage';

export interface BoardViewportLayout {
  totalWidth: number;
  totalHeight: number;
  offsetX: number;
  offsetY: number;
  mazeWidth: number;
  mazeHeight: number;
}

const imageCache = new Map<string, HTMLImageElement>();
const imageFailed = new Set<string>();
const imageListeners = new Map<string, Set<() => void>>();

let boardPrefVersion = 0;
let cachedMotionOff: boolean | null = null;
let cachedForceClassic: boolean | null = null;
let reducedMotionQueryBound = false;

function initBoardPrefs(): void {
  if (cachedMotionOff === null) {
    const saved = safeLocalGet('tankwar_board_motion_off');
    if (saved === '1') {
      cachedMotionOff = true;
    } else if (saved === '0') {
      cachedMotionOff = false;
    } else if (typeof window !== 'undefined') {
      cachedMotionOff = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    } else {
      cachedMotionOff = false;
    }
  }
  if (cachedForceClassic === null) {
    cachedForceClassic = safeLocalGet('tankwar_force_classic_board') === '1';
  }
  if (!reducedMotionQueryBound && typeof window !== 'undefined' && window.matchMedia) {
    reducedMotionQueryBound = true;
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = (e: MediaQueryListEvent) => {
        if (safeLocalGet('tankwar_board_motion_off') === null) {
          cachedMotionOff = e.matches;
          boardPrefVersion++;
        }
      };
      mq.addEventListener?.('change', onChange);
    } catch {
      // ignore
    }
  }
}

export function getBoardPrefVersion(): number {
  initBoardPrefs();
  return boardPrefVersion;
}

export function getBoardMotionDisabled(): boolean {
  initBoardPrefs();
  return Boolean(cachedMotionOff);
}

export function setBoardMotionDisabled(off: boolean): void {
  cachedMotionOff = off;
  boardPrefVersion++;
  safeLocalSet('tankwar_board_motion_off', off ? '1' : '0');
}

export function getForceClassicBoard(): boolean {
  initBoardPrefs();
  return Boolean(cachedForceClassic);
}

export function setForceClassicBoard(on: boolean): void {
  cachedForceClassic = on;
  boardPrefVersion++;
  safeLocalSet('tankwar_force_classic_board', on ? '1' : '0');
}

/**
 * Computes a consistent 16:9 viewport wrapping the maze cleanly inside the central ~78% safe zone.
 */
export function computeBoardViewport(maze: MazeDef): BoardViewportLayout {
  const minW = maze.width / 0.78;
  const minH = maze.height / 0.78;
  const totalWidth = Math.round(Math.max(minW, minH * (16 / 9)));
  const totalHeight = Math.round(totalWidth * (9 / 16));
  const offsetX = Math.round((totalWidth - maze.width) / 2);
  const offsetY = Math.round((totalHeight - maze.height) / 2);
  return {
    totalWidth,
    totalHeight,
    offsetX,
    offsetY,
    mazeWidth: maze.width,
    mazeHeight: maze.height,
  };
}

export function requestBoardImage(
  boardId: string | undefined | null,
  onReady?: () => void,
): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const effectiveId = getForceClassicBoard() ? DEFAULT_BOARD_ID : (boardId ?? DEFAULT_BOARD_ID);
  const def = getBoardOrDefault(effectiveId);
  const url = def.imageUrl;

  if (imageFailed.has(url)) {
    if (def.id !== DEFAULT_BOARD_ID) {
      return requestBoardImage(DEFAULT_BOARD_ID, onReady);
    }
    return null;
  }

  const cached = imageCache.get(url);
  if (cached) {
    if (cached.complete && cached.naturalWidth > 0) {
      return cached;
    }
    if (onReady) {
      let set = imageListeners.get(url);
      if (!set) {
        set = new Set();
        imageListeners.set(url, set);
      }
      set.add(onReady);
    }
    return null;
  }

  const img = new Image();
  img.decoding = 'async';
  imageCache.set(url, img);
  if (onReady) {
    imageListeners.set(url, new Set([onReady]));
  }
  img.onload = () => {
    const cbs = imageListeners.get(url);
    imageListeners.delete(url);
    cbs?.forEach((fn) => fn());
  };
  img.onerror = () => {
    imageFailed.add(url);
    imageCache.delete(url);
    const cbs = imageListeners.get(url);
    imageListeners.delete(url);
    cbs?.forEach((fn) => fn());
  };
  img.src = url;
  return null;
}

/**
 * Draws the static board image + subtle playfield readability veil + grid inside the maze rectangle.
 */
export function drawStaticBoardBackdrop(
  ctx: CanvasRenderingContext2D,
  maze: MazeDef,
  layout: BoardViewportLayout,
  boardId: string | undefined | null,
  onImageReady?: () => void,
): { def: BoardDef; imageLoaded: boolean } {
  const forceClassic = getForceClassicBoard();
  const def = getBoardOrDefault(forceClassic ? DEFAULT_BOARD_ID : boardId);
  const img = requestBoardImage(def.id, onImageReady);

  // Outer fallback backdrop
  ctx.fillStyle = '#252B36';
  ctx.fillRect(0, 0, layout.totalWidth, layout.totalHeight);

  let imageLoaded = false;
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, 0, 0, layout.totalWidth, layout.totalHeight);
    imageLoaded = true;
  } else {
    // Crisp procedural classic drafting-table fallback while image loads or if missing
    ctx.fillStyle = '#1E2530';
    ctx.fillRect(0, 0, layout.totalWidth, layout.totalHeight);
    ctx.fillStyle = '#EAEAE6';
    ctx.fillRect(layout.offsetX, layout.offsetY, maze.width, maze.height);
  }

  // Subtle low-contrast tactical readability veil inside the playfield rectangle
  ctx.save();
  ctx.fillStyle = forceClassic ? 'rgba(234, 234, 230, 0.72)' : def.floorTint;
  ctx.fillRect(layout.offsetX, layout.offsetY, maze.width, maze.height);

  // Clean framing border around the maze playfield
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(layout.offsetX - 1, layout.offsetY - 1, maze.width + 2, maze.height + 2);

  // Whisper-soft cell grid inside playfield (batched in a single path)
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = maze.cellSize; x < maze.width; x += maze.cellSize) {
    ctx.moveTo(layout.offsetX + x, layout.offsetY);
    ctx.lineTo(layout.offsetX + x, layout.offsetY + maze.height);
  }
  for (let y = maze.cellSize; y < maze.height; y += maze.cellSize) {
    ctx.moveTo(layout.offsetX, layout.offsetY + y);
    ctx.lineTo(layout.offsetX + maze.width, layout.offsetY + y);
  }
  ctx.stroke();
  ctx.restore();

  return { def, imageLoaded };
}

/**
 * Draws lightweight theme-specific ambient effects STRICTLY in the outer margin frame (never cluttering combat).
 * Automatically dims during active battle and disables cleanly when motion is off.
 */
export function drawBoardOuterRimEffects(
  ctx: CanvasRenderingContext2D,
  layout: BoardViewportLayout,
  boardId: string | undefined | null,
  nowMs: number,
  opts: {
    phase: RoomPhase;
    winStreak?: number;
    justWonRound?: boolean;
  },
): void {
  if (getBoardMotionDisabled() || getForceClassicBoard()) return;
  const def = getBoardOrDefault(boardId);
  const { totalWidth: W, totalHeight: H, offsetX: ox, offsetY: oy, mazeWidth: mw, mazeHeight: mh } = layout;

  // Dim ambient brightness during active battle so projectiles & hazards always dominate
  const phaseScale =
    opts.phase === 'battle'
      ? 0.36
      : opts.justWonRound
        ? 1.0
        : opts.phase === 'round_end'
          ? 0.85
          : 0.72;
  const streak = opts.winStreak ?? 0;

  ctx.save();
  // Clip STRICTLY to the outer rim (even-odd hole excludes the inner maze playfield!)
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.rect(ox - 2, oy - 2, mw + 4, mh + 4);
  ctx.clip('evenodd');

  const t = nowMs * 0.001;

  if (def.rimStyle === 'orbital') {
    // Sequential runway nav lights along top & bottom margins
    const count = 8;
    for (let i = 0; i < count; i++) {
      const x = ox + ((i + 0.5) / count) * mw;
      const wave = 0.5 + 0.5 * Math.sin(t * 2.8 - i * 0.65);
      const alpha = (0.2 + 0.65 * wave) * phaseScale;
      ctx.fillStyle = `rgba(16, 185, 129, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, oy * 0.45, 3.2, 0, Math.PI * 2);
      ctx.arc(x, H - oy * 0.45, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (def.rimStyle === 'hangar') {
    // Warm tungsten hangar bay beacons; extra lights ignite with win streak
    const lamps = Math.min(6, 2 + Math.floor(streak / 2) + (opts.justWonRound ? 2 : 0));
    for (let i = 0; i < lamps; i++) {
      const frac = (i + 1) / (lamps + 1);
      const y = oy + frac * mh;
      const pulse = 0.65 + 0.35 * Math.sin(t * 2.1 + i * 1.1);
      const gradL = ctx.createRadialGradient(ox * 0.48, y, 2, ox * 0.48, y, 26);
      gradL.addColorStop(0, `rgba(251, 146, 60, ${(0.75 * pulse * phaseScale).toFixed(3)})`);
      gradL.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = gradL;
      ctx.fillRect(0, y - 26, ox, 52);

      const gradR = ctx.createRadialGradient(W - ox * 0.48, y, 2, W - ox * 0.48, y, 26);
      gradR.addColorStop(0, `rgba(251, 146, 60, ${(0.75 * pulse * phaseScale).toFixed(3)})`);
      gradR.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = gradR;
      ctx.fillRect(W - ox, y - 26, ox, 52);
    }
  } else if (def.rimStyle === 'observatory') {
    // Twin stars gliding along top/bottom outer arcs; converge brightly on round_end / win
    const converge = opts.phase === 'round_end' || opts.justWonRound ? 0.14 : 0.36;
    const cx = W * 0.5;
    const dx = Math.cos(t * 0.7) * (mw * converge);
    const stars = [
      { x: cx - dx, y: oy * 0.5, col: '56, 189, 248' },
      { x: cx + dx, y: oy * 0.5, col: '167, 139, 250' },
      { x: cx + dx, y: H - oy * 0.5, col: '56, 189, 248' },
      { x: cx - dx, y: H - oy * 0.5, col: '167, 139, 250' },
    ];
    for (const s of stars) {
      const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, 22);
      g.addColorStop(0, `rgba(${s.col}, ${(0.88 * phaseScale).toFixed(3)})`);
      g.addColorStop(1, `rgba(${s.col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (def.rimStyle === 'sakura') {
    // Soft drifting sakura petals strictly in the outer margin
    const petalCount = 12;
    for (let i = 0; i < petalCount; i++) {
      const side = i % 2 === 0 ? 0 : 1;
      const px =
        side === 0
          ? ((i * 37 + t * 14) % Math.max(24, ox - 8)) + 4
          : W - ox + ((i * 41 + t * 12) % Math.max(24, ox - 8)) + 4;
      const py = ((i * 83 + t * (16 + (i % 4) * 4)) % H);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 1.1 + i);
      ctx.fillStyle = `rgba(244, 114, 182, ${(0.62 * phaseScale).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (def.rimStyle === 'sonar') {
    // Gentle deep-sea sonar sweep pulse along outer trenches
    const sweep = (t * 0.35) % 1;
    const x = sweep * W;
    const g = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
    g.addColorStop(0, 'rgba(56, 189, 248, 0)');
    g.addColorStop(0.5, `rgba(56, 189, 248, ${(0.34 * phaseScale).toFixed(3)})`);
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, oy);
    ctx.fillRect(0, H - oy, W, oy);
  } else if (def.rimStyle === 'citadel' || def.rimStyle === 'foundry') {
    // Corner molten/crimson ember glow (amplified on win streak)
    const boost = Math.min(1.4, 1 + streak * 0.1);
    const pulse = (0.55 + 0.45 * Math.sin(t * 2.4)) * phaseScale * boost;
    const rgb = def.rimStyle === 'citadel' ? '220, 38, 38' : '249, 115, 22';
    const corners = [
      [ox * 0.45, oy * 0.45],
      [W - ox * 0.45, oy * 0.45],
      [ox * 0.45, H - oy * 0.45],
      [W - ox * 0.45, H - oy * 0.45],
    ];
    for (const [cx, cy] of corners) {
      const g = ctx.createRadialGradient(cx, cy, 3, cx, cy, 38);
      g.addColorStop(0, `rgba(${rgb}, ${Math.min(0.85, 0.65 * pulse).toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
