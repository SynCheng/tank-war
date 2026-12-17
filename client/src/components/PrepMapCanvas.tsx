import React, { useEffect, useRef, useState } from 'react';
import {
  MAZE_BY_ID,
  TEAM_META,
  type ArenaPreview,
  type RoomStatePayload,
} from '@tank-war/shared';
import {
  computeBoardViewport,
  drawBoardOuterRimEffects,
  drawStaticBoardBackdrop,
} from '../game/arena/boardRenderer';
import {
  drawAbsorberWallsOverlay,
  drawBoostPadsLayer,
  drawEnergyCanistersLayer,
  drawFragileWallsOverlay,
  drawOverloadZonesLayer,
  drawPortalsLayer,
} from '../game/arena/drawArenaRules';

interface PrepMapCanvasProps {
  room: RoomStatePayload;
  boardId: string;
}

/**
 * Live real-map Prep & Static Spawn Canvas (Section 2.2):
 * Renders the EXACT 16:9 board viewport, current round's real maze & arena mechanics,
 * and every alive participant's public spawn circle + static tank orientation.
 * Strictly zero opponent build / maxHp / range / badge leak!
 */
export const PrepMapCanvas: React.FC<PrepMapCanvasProps> = ({ room, boardId }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);
  const enteredAtRef = useRef<number>(performance.now());

  useEffect(() => {
    enteredAtRef.current = performance.now();
  }, [room.round, room.nextArena?.mazeId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mazeId = room.nextArena?.mazeId ?? room.currentMazeId ?? 1;
    const maze = MAZE_BY_ID[mazeId];
    if (!maze) return;

    const layout = computeBoardViewport(maze);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(layout.totalWidth * dpr);
    canvas.height = Math.round(layout.totalHeight * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const selfPlayer = room.players.find((p) => p.id === room.selfId);
    const selfTeamId = room.config.mode === 'team' ? (selfPlayer?.teamId ?? null) : null;
    const preview: ArenaPreview | undefined = room.nextArena;
    const intactCanisters = (preview?.energyCanisters ?? []).map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      radius: c.radius,
      state: 'intact' as const,
      progress: 0,
      chainDepth: 0,
    }));

    let rafId = 0;

    const render = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. 16:9 Board Backdrop + Outer Rim Theme FX
      drawStaticBoardBackdrop(ctx, maze, layout, boardId, () => setImgTick((n) => n + 1));
      drawBoardOuterRimEffects(ctx, layout, boardId, now, {
        phase: room.phase,
        winStreak: selfPlayer?.winStreak ?? 0,
      });

      // 2. Translate into centered Maze playfield coordinates
      ctx.save();
      ctx.translate(layout.offsetX, layout.offsetY);

      // Floor mechanics (Boost Pads, Portals, Overload Zones, Canisters)
      drawBoostPadsLayer(ctx, maze, now);
      drawPortalsLayer(ctx, maze, now);
      drawOverloadZonesLayer(ctx, maze, undefined, now);
      if (intactCanisters.length > 0) {
        drawEnergyCanistersLayer(ctx, intactCanisters, now);
      }

      // Intact maze walls
      ctx.save();
      ctx.strokeStyle = '#3A3D42';
      ctx.lineWidth = 6;
      ctx.lineCap = 'square';
      ctx.beginPath();
      for (const w of maze.walls) {
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
      }
      ctx.stroke();
      ctx.restore();

      // Special wall overlays (Absorber & Fragile)
      drawAbsorberWallsOverlay(ctx, maze, new Set());
      drawFragileWallsOverlay(ctx, maze, new Set());

      // 3. Public Frozen Spawn Circles & Uniform Tanks (ZERO private build info!)
      const sinceEntrySec = (now - enteredAtRef.current) / 1000;
      const spawns = room.roundSpawns ?? [];
      for (const sp of spawns) {
        const isSelf = sp.playerId === room.selfId;
        const isTeammate =
          !isSelf &&
          room.config.mode === 'team' &&
          selfTeamId !== null &&
          sp.teamId === selfTeamId;
        const accent =
          room.config.mode === 'team' && sp.teamId !== null
            ? (TEAM_META[sp.teamId]?.color ?? sp.color)
            : sp.color;
        const teamLetter =
          room.config.mode === 'team' && sp.teamId !== null
            ? String.fromCharCode(65 + sp.teamId)
            : null;

        // Spawn lock circle
        ctx.save();
        const entryPulse = isSelf && sinceEntrySec < 2.5 ? 1 + Math.sin(sinceEntrySec * 8) * 0.22 : 1;
        const ringR = (isSelf ? 24 : 20) * entryPulse;
        ctx.fillStyle = isSelf ? 'rgba(217, 68, 13, 0.18)' : `${accent}24`;
        ctx.strokeStyle = isSelf ? '#D9440D' : accent;
        ctx.lineWidth = isSelf ? 2.8 : 2;
        if (!isSelf && !isTeammate) {
          ctx.setLineDash([5, 4]);
        }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, ringR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        // Uniform static tank hull (identical silhouette for all players during prep!)
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.angle);
        ctx.fillStyle = accent;
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-12, -10, 24, 20, 4);
        ctx.fill();
        ctx.stroke();
        // Turret & barrel
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(0, -2.5, 16, 5);
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Identity label pill above spawn
        ctx.save();
        const tag = isSelf
          ? `我 · ${sp.name}`
          : teamLetter
            ? `${teamLetter} · ${sp.name}`
            : sp.name;
        ctx.font = isSelf ? '800 12px sans-serif' : '700 11px sans-serif';
        const tw = ctx.measureText(tag).width + 12;
        const lx = sp.x - tw / 2;
        const ly = sp.y - 36;
        ctx.fillStyle = isSelf ? '#D9440D' : 'rgba(15, 23, 42, 0.82)';
        ctx.beginPath();
        ctx.roundRect(lx, ly, tw, 18, 5);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, sp.x, ly + 9);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [room.nextArena, room.currentMazeId, room.roundSpawns, room.selfId, room.config.mode, room.phase, room.players, boardId, imgTick]);

  return (
    <canvas
      ref={canvasRef}
      className="arena-canvas prep-live-canvas"
      aria-label="本轮真实迷宫与出生位置"
    />
  );
};
