import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAZE_BY_ID,
  type RoundHighlightMeta,
} from '@tank-war/shared';
import { Film, Pause, Play, Sparkles } from 'lucide-react';
import { highlightBuffer, type HighlightFrame } from '../game/arena/highlightBuffer';
import { drawEnergyCanistersLayer } from '../game/arena/drawArenaRules';

interface HighlightReplayCardProps {
  round: number;
  highlight: RoundHighlightMeta;
}

function renderHighlightFrame(
  ctx: CanvasRenderingContext2D,
  frame: HighlightFrame,
  highlight: RoundHighlightMeta,
  nowMs: number,
): void {
  const maze = MAZE_BY_ID[frame.mazeId];
  if (!maze) return;

  ctx.clearRect(0, 0, frame.width, frame.height);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, frame.width, frame.height);

  // Subtle grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = maze.cellSize; x < frame.width; x += maze.cellSize) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, frame.height);
  }
  for (let y = maze.cellSize; y < frame.height; y += maze.cellSize) {
    ctx.moveTo(0, y);
    ctx.lineTo(frame.width, y);
  }
  ctx.stroke();

  // Poison ring
  if (frame.poison.active) {
    ctx.save();
    ctx.strokeStyle = 'rgba(22, 163, 74, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(frame.poison.centerX, frame.poison.centerY, frame.poison.currentRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Energy Canisters
  drawEnergyCanistersLayer(ctx, frame.canisters, nowMs);

  // Walls
  const destroyed = new Set(frame.destroyedWallIds);
  ctx.save();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 5;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (const w of maze.walls) {
    if (destroyed.has(w.id)) continue;
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
  }
  ctx.stroke();
  ctx.restore();

  // Highlight trajectory polyline if available
  const trace = highlight.tracePoints;
  if (trace && trace.length >= 2) {
    ctx.save();
    ctx.strokeStyle = highlight.actorColor;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(trace[0].x, trace[0].y);
    for (let i = 1; i < trace.length; i++) {
      ctx.lineTo(trace[i].x, trace[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Bullets
  for (const b of frame.bullets) {
    ctx.save();
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius + 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Tanks
  for (const t of frame.tanks) {
    if (!t.alive) continue;
    const isStar = t.id === highlight.actorId;
    ctx.save();
    if (isStar) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.translate(t.x, t.y);
    ctx.rotate(t.angle);
    ctx.fillStyle = t.color;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-10, -8.5, 20, 17, 3.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.turretAngle);
    ctx.fillStyle = '#18181B';
    ctx.fillRect(0, -2.2, 15, 4.4);
    ctx.restore();

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(t.name, t.x, t.y - t.radius - 6);
  }
}

export const HighlightReplayCard: React.FC<HighlightReplayCardProps> = ({ round, highlight }) => {
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [slowMo, setSlowMo] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const clip = useMemo(
    () => highlightBuffer.extractClip(round, highlight.timestampSec),
    [round, highlight.timestampSec],
  );
  const hasClip = clip.length >= 4;
  const playerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expanded && hasClip) playerRef.current?.scrollIntoView({ block: 'center' });
  }, [expanded, hasClip]);

  useEffect(() => {
    setExpanded(false);
    setFrameIdx(0);
    setPlaying(true);
  }, [round, highlight.timestampSec]);

  useEffect(() => {
    if (!expanded || !hasClip || !playing) return;
    const stepMs = slowMo ? 132 : 66; // 15Hz normal, 0.5x slow-mo
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % clip.length);
    }, stepMs);
    return () => window.clearInterval(id);
  }, [expanded, hasClip, playing, slowMo, clip.length]);

  useEffect(() => {
    if (!expanded || !hasClip) return;
    const canvas = canvasRef.current;
    const frame = clip[frameIdx];
    if (!canvas || !frame) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
    }
    renderHighlightFrame(ctx, frame, highlight, performance.now());
  }, [expanded, hasClip, clip, frameIdx, highlight]);

  return (
    <div
      className="panel-card"
      style={{
        padding: '10px 14px',
        gap: 10,
        borderColor: `${highlight.actorColor}55`,
        background: `linear-gradient(90deg, ${highlight.actorColor}12, var(--bg-surface) 60%)`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              fontWeight: 900,
              padding: '2px 8px',
              borderRadius: 999,
              background: highlight.actorColor,
              color: '#FFFFFF',
            }}
          >
            <Sparkles size={12} /> 本轮高光 · {highlight.timestampSec.toFixed(1)}s
          </span>
          <strong style={{ fontSize: 14, color: 'var(--text-main)' }}>{highlight.title}</strong>
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{highlight.subtitle}</span>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setExpanded((prev) => !prev);
            setFrameIdx(0);
            setPlaying(true);
          }}
        >
          <Film size={14} />
          {expanded ? '收起高光' : hasClip ? '回看高光' : '查看文字战报'}
        </button>
      </div>

      {expanded && (
        <div ref={playerRef} style={{ display: 'flex', flexDirection: 'column', gap: 8, scrollMarginTop: 54 }}>
          {hasClip ? (
            <>
              <div
                style={{
                  borderRadius: 8,
                  overflow: 'hidden',
                  border: '1px solid var(--border)',
                  background: '#F8FAFC',
                  maxWidth: 560,
                  width: '100%',
                  margin: '0 auto',
                }}
              >
                <canvas
                  ref={canvasRef}
                  style={{ display: 'block', width: '100%', height: 'auto' }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                  fontSize: 12,
                }}
              >
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? <Pause size={13} /> : <Play size={13} />}
                  {playing ? '暂停' : '播放'}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${slowMo ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSlowMo((s) => !s)}
                >
                  {slowMo ? '0.5× 慢放中' : '1× 原速'}
                </button>
                <button type="button" className="btn btn-secondary btn-sm"
                  onClick={() => { setFrameIdx(0); setPlaying(true); }}>重新播放</button>
                <input type="range" aria-label="高光回放进度" min={0} max={clip.length - 1}
                  value={frameIdx} onChange={e => { setPlaying(false); setFrameIdx(e.currentTarget.valueAsNumber); }} />
                <span className="mono-num" style={{ color: 'var(--text-muted)' }}>
                  {(clip[frameIdx]?.elapsedSec ?? highlight.timestampSec).toFixed(1)}s · 第 {frameIdx + 1}/{clip.length} 帧
                </span>
              </div>
            </>
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                background: 'var(--bg-deep)',
                border: '1px solid var(--border)',
                fontSize: 12.5,
                color: 'var(--text-secondary)',
              }}
            >
              本地未缓存该时段实时帧（可能为中途重连），保留文字战报记录：{highlight.subtitle}
              {highlight.bounces && highlight.bounces >= 2 ? `（共 ${highlight.bounces} 次墙体折射）` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
