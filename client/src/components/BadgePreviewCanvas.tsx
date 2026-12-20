import React, { useEffect, useRef } from 'react';
import type { BadgeId } from '@tank-war/shared';

interface BadgePreviewCanvasProps {
  badgeId: BadgeId;
}

const W = 226;
const H = 116;
const LOOP_MS = 2600;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOut(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c);
}

function drawArenaBg(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#EAEAE6';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(58, 61, 66, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 22; x < W; x += 24) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = 20; y < H; y += 24) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
}

function drawWall(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#3A3D42';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

interface MiniTankOpts {
  alpha?: number;
  scale?: number;
  hitFlash?: boolean;
  hpRatio?: number;
  hpBonusLoss?: number;
  ringColor?: string;
  ringDashed?: boolean;
}

function drawMiniTank(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bodyAngle: number,
  turretAngle: number,
  color: string,
  opts: MiniTankOpts = {},
) {
  const {
    alpha = 1,
    scale = 1,
    hitFlash = false,
    hpRatio,
    hpBonusLoss = 0,
    ringColor,
    ringDashed = false,
  } = opts;

  ctx.save();
  ctx.globalAlpha = alpha;

  if (ringColor) {
    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2;
    if (ringDashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(x, y, 15 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(bodyAngle);

  // Treads
  ctx.fillStyle = '#26292E';
  ctx.beginPath();
  ctx.roundRect(-10, -10, 20, 4, 1.5);
  ctx.roundRect(-10, 6, 20, 4, 1.5);
  ctx.fill();

  // Body
  ctx.fillStyle = hitFlash ? '#FFFFFF' : color;
  ctx.strokeStyle = '#1E2126';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-8.5, -7.2, 17, 14.4, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Turret
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(turretAngle);
  ctx.fillStyle = '#26292E';
  ctx.fillRect(1, -2.5, 13, 5);
  ctx.fillStyle = hitFlash ? '#FFFFFF' : color;
  ctx.fillRect(2, -1.4, 10.5, 2.8);
  ctx.beginPath();
  ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1E2126';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // Optional HP bar
  if (typeof hpRatio === 'number') {
    const bw = 28;
    const bh = 4;
    const bx = x - bw / 2;
    const by = y - 18 * scale;
    ctx.fillStyle = 'rgba(30, 36, 43, 0.8)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    const clamped = clamp01(hpRatio);
    ctx.fillStyle = clamped > 0.45 ? '#10B981' : clamped > 0.2 ? '#F59E0B' : '#EF4444';
    ctx.fillRect(bx, by, bw * clamped, bh);
    if (hpBonusLoss > 0) {
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(bx + bw * clamped, by, bw * clamp01(hpBonusLoss), bh);
    }
  }

  ctx.restore();
}

function drawBullet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r = 3.8,
  color = '#1F2937',
  glow?: string,
) {
  ctx.save();
  if (glow) {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r + 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.font = 'bold 10.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(234, 234, 230, 0.94)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number,
  fillAlpha = 0,
) {
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  if (fillAlpha > 0) {
    ctx.fillStyle = color;
    ctx.globalAlpha = clamp01(alpha * fillAlpha);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = clamp01(alpha);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBadgeScene(ctx: CanvasRenderingContext2D, badgeId: BadgeId, t: number) {
  drawArenaBg(ctx);

  switch (badgeId) {
    // 1. Firepower
    case 'armor_piercing': {
      const hitT = 0.5;
      const sx = 46;
      const tx = 172;
      const cy = 62;
      const hit = t >= hitT;
      const after = clamp01((t - hitT) / 0.42);
      drawMiniTank(ctx, sx, cy, 0, 0, '#EF4444');
      drawMiniTank(ctx, tx, cy, Math.PI, Math.PI, '#2563EB', {
        scale: 1.12,
        hitFlash: hit && t < hitT + 0.1,
        hpRatio: hit ? 0.54 : 0.92,
        hpBonusLoss: hit ? 0.16 * (1 - after) : 0,
      });
      if (!hit) {
        const bx = lerp(sx + 16, tx - 12, t / hitT);
        drawBullet(ctx, bx, cy, 4.4, '#DC2626', 'rgba(239,68,68,0.28)');
      } else {
        drawRing(ctx, tx, cy, lerp(8, 26, after), '#DC2626', 1 - after);
        drawTag(ctx, tx, cy - 26 - after * 10, '穿甲 +5%', '#DC2626', 1 - after * 0.6);
      }
      break;
    }

    case 'he_splash': {
      drawWall(ctx, 132, 18, 132, 68);
      const sx = 44;
      const sy = 80;
      const impactX = 132;
      const impactY = 66;
      const ex = 166;
      const ey = 46;
      const hitT = 0.48;
      const hit = t >= hitT;
      const after = clamp01((t - hitT) / 0.44);

      drawMiniTank(ctx, sx, sy, -0.15, -0.15, '#EF4444');
      drawMiniTank(ctx, ex, ey, Math.PI, Math.PI, '#475569', {
        hitFlash: hit && t < hitT + 0.14,
        hpRatio: hit ? 0.62 : 0.9,
      });

      if (!hit) {
        const p = t / hitT;
        drawBullet(ctx, lerp(sx + 14, impactX, p), lerp(sy - 2, impactY, p), 4.2, '#EA580C', 'rgba(249,115,22,0.28)');
      } else {
        drawRing(ctx, impactX, impactY, lerp(6, 44, easeOut(after)), '#F97316', 1 - after, 0.22);
        drawTag(ctx, ex, ey - 24 - after * 8, '隔角溅射!', '#EA580C', 1 - after * 0.5);
      }
      break;
    }

    case 'wall_breaker': {
      const wx = 128;
      const sx = 46;
      const cy = 62;
      const breakT = 0.66;
      const broken = t >= breakT;
      drawMiniTank(ctx, sx, cy, 0, 0, '#EF4444');
      drawMiniTank(ctx, 186, cy, Math.PI, Math.PI, '#475569', { hpRatio: 0.85 });

      if (!broken) {
        drawWall(ctx, wx, 20, wx, 102);
      } else {
        // Shattered gap in middle
        drawWall(ctx, wx, 20, wx, 34);
        drawWall(ctx, wx, 88, wx, 102);
        const after = clamp01((t - breakT) / 0.34);
        drawRing(ctx, wx, cy, lerp(6, 30, after), '#F97316', 1 - after, 0.25);
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 + 0.3;
          const d = lerp(4, 28, easeOut(after));
          ctx.fillStyle = i % 2 === 0 ? '#3A3D42' : '#F97316';
          ctx.globalAlpha = 1 - after;
          ctx.fillRect(wx + Math.cos(ang) * d - 2, cy + Math.sin(ang) * d - 2, 4, 4);
          ctx.globalAlpha = 1;
        }
        drawTag(ctx, wx, cy - 22 - after * 8, '拆墙破路!', '#EA580C', 1 - after * 0.4);
      }

      // 3 shots: 1st, 2nd normal, 3rd fiery wall-breaker
      if (t < 0.22) {
        const p = t / 0.22;
        drawBullet(ctx, lerp(sx + 14, wx - 4, p), cy, 3.3, '#1F2937');
        drawTag(ctx, sx, cy - 22, '第1发', '#64748B', 0.9);
      } else if (t < 0.44) {
        const p = (t - 0.22) / 0.22;
        drawBullet(ctx, lerp(sx + 14, wx - 4, p), cy, 3.3, '#1F2937');
        drawTag(ctx, sx, cy - 22, '第2发', '#64748B', 0.9);
      } else if (t < breakT) {
        const p = (t - 0.44) / (breakT - 0.44);
        drawBullet(ctx, lerp(sx + 14, wx - 3, p), cy, 5.0, '#EA580C', 'rgba(249,115,22,0.38)');
        drawTag(ctx, sx, cy - 22, '第3发 破墙弹!', '#DC2626', 1);
      }
      break;
    }

    // 2. Ballistics
    case 'geometry_master': {
      drawWall(ctx, 18, 16, 208, 16);
      drawWall(ctx, 112, 54, 112, 102);
      const p0 = { x: 46, y: 80 };
      const p1 = { x: 112, y: 19 };
      const p2 = { x: 180, y: 80 };

      // Dashed geometric prediction line
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();

      const aimAng = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      drawMiniTank(ctx, p0.x, p0.y, 0, aimAng, '#D97706');
      const hitT = 0.72;
      drawMiniTank(ctx, p2.x, p2.y, Math.PI, Math.PI, '#475569', {
        hitFlash: t >= hitT && t < hitT + 0.14,
        hpRatio: t >= hitT ? 0.55 : 0.9,
      });

      if (t >= 0.16 && t < hitT) {
        const prog = (t - 0.16) / (hitT - 0.16);
        let bx: number;
        let by: number;
        if (prog < 0.5) {
          const u = prog * 2;
          bx = lerp(p0.x, p1.x, u);
          by = lerp(p0.y, p1.y, u);
        } else {
          const u = (prog - 0.5) * 2;
          bx = lerp(p1.x, p2.x, u);
          by = lerp(p1.y, p2.y, u);
        }
        drawBullet(ctx, bx, by, 3.8, '#B45309', 'rgba(245,158,11,0.3)');
        if (prog >= 0.48 && prog <= 0.65) {
          drawRing(ctx, p1.x, p1.y, (prog - 0.48) * 70, '#F59E0B', 1 - (prog - 0.48) * 5);
        }
      }
      drawTag(ctx, 112, 34, '折射预判盲射', '#B45309', 0.95);
      break;
    }

    case 'ricochet_amp': {
      drawWall(ctx, 16, 16, 210, 16);
      drawWall(ctx, 16, 100, 210, 100);
      const pts = [
        { x: 34, y: 60 },
        { x: 76, y: 20 },
        { x: 118, y: 96 },
        { x: 160, y: 20 },
        { x: 194, y: 66 },
      ];
      drawMiniTank(ctx, 26, 60, 0, -0.7, '#D97706');
      const hitT = 0.82;
      drawMiniTank(ctx, pts[4].x, pts[4].y, Math.PI, Math.PI, '#475569', {
        hitFlash: t >= hitT,
        hpRatio: t >= hitT ? 0.3 : 0.95,
      });

      if (t < hitT) {
        const segFloat = (t / hitT) * 4;
        const idx = Math.min(3, Math.floor(segFloat));
        const u = segFloat - idx;
        const bx = lerp(pts[idx].x, pts[idx + 1].x, u);
        const by = lerp(pts[idx].y, pts[idx + 1].y, u);
        const bounces = idx;
        const r = 3.2 + bounces * 0.9;
        const colors = ['#1F2937', '#D97706', '#EA580C', '#DC2626'];
        drawBullet(ctx, bx, by, r, colors[bounces], `rgba(234,88,12,${0.12 + bounces * 0.1})`);
        if (bounces >= 1) {
          drawTag(ctx, bx, by - 12, `+${bounces * 25}%`, colors[bounces], 1);
        }
      } else {
        const after = (t - hitT) / (1 - hitT);
        drawRing(ctx, pts[4].x, pts[4].y, lerp(8, 28, after), '#DC2626', 1 - after);
        drawTag(ctx, pts[4].x - 10, pts[4].y - 24, '+75% 弹射增伤!', '#DC2626', 1);
      }
      break;
    }

    case 'magnetic_curve': {
      drawWall(ctx, 18, 16, 208, 16);
      const sx = 40;
      const sy = 78;
      const b1x = 96;
      const b1y = 20;
      const ex = 166;
      const ey = 78;
      const hitT = 0.78;
      drawMiniTank(ctx, sx, sy, 0, -0.8, '#D97706');
      drawMiniTank(ctx, ex, ey, Math.PI, Math.PI, '#475569', {
        hitFlash: t >= hitT && t < hitT + 0.14,
        hpRatio: t >= hitT ? 0.55 : 0.9,
      });

      if (t < hitT) {
        const prog = t / hitT;
        if (prog < 0.36) {
          const u = prog / 0.36;
          drawBullet(ctx, lerp(sx + 10, b1x, u), lerp(sy - 8, b1y, u), 3.6, '#1F2937');
        } else {
          // Quadratic Bezier curving from straight bounce line sharply into enemy
          const u = (prog - 0.36) / 0.64;
          const cx = 165;
          const cy = 28;
          const bx = (1 - u) * (1 - u) * b1x + 2 * (1 - u) * u * cx + u * u * ex;
          const by = (1 - u) * (1 - u) * b1y + 2 * (1 - u) * u * cy + u * u * ey;

          // Purple magnetic tether arc
          ctx.save();
          ctx.strokeStyle = 'rgba(124, 58, 237, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.restore();

          drawBullet(ctx, bx, by, 4.3, '#7C3AED', 'rgba(124,58,237,0.32)');
          drawTag(ctx, 134, 42, '磁吸拐弯', '#7C3AED', 0.95);
        }
      } else {
        const after = (t - hitT) / (1 - hitT);
        drawRing(ctx, ex, ey, lerp(6, 26, after), '#7C3AED', 1 - after);
      }
      break;
    }

    // 3. Fire Rate
    case 'double_burst': {
      const sx = 46;
      const cy = 62;
      drawMiniTank(ctx, sx, cy, 0, 0, '#EC4899');
      drawMiniTank(ctx, 186, cy, Math.PI, Math.PI, '#475569', {
        hpRatio: t > 0.7 ? 0.5 : 0.88,
        hitFlash: (t > 0.68 && t < 0.74) || (t > 0.78 && t < 0.84),
      });

      const shots = [
        { start: 0.04, end: 0.32, label: '1' },
        { start: 0.32, end: 0.56, label: '2' },
        { start: 0.54, end: 0.74, burst: true },
        { start: 0.61, end: 0.81, burst: true },
      ];
      for (const sh of shots) {
        if (t >= sh.start && t <= sh.end) {
          const u = (t - sh.start) / (sh.end - sh.start);
          drawBullet(
            ctx,
            lerp(sx + 15, 176, u),
            cy,
            sh.burst ? 4.1 : 3.4,
            sh.burst ? '#DB2777' : '#1F2937',
            sh.burst ? 'rgba(236,72,153,0.28)' : undefined,
          );
        }
      }
      if (t >= 0.52) {
        drawTag(ctx, sx + 48, cy - 22, '双联 2 连发!', '#DB2777', 1);
      }
      break;
    }

    case 'fan_barrage': {
      const sx = 44;
      const cy = 62;
      drawMiniTank(ctx, sx, cy, 0, 0, '#EC4899');
      const cycle = (t * 2) % 1;
      const angles = [-0.16, 0, 0.16];
      for (const a of angles) {
        const d = lerp(14, 150, cycle);
        const bx = sx + Math.cos(a) * d;
        const by = cy + Math.sin(a) * d;
        if (bx < W - 8) {
          drawBullet(ctx, bx, by, 3.6, '#DB2777', 'rgba(236,72,153,0.22)');
        }
      }
      drawTag(ctx, 134, 24, '3发扇形(单发46%)', '#DB2777', 0.95);
      break;
    }

    case 'frenzy_reaper': {
      const sx = 46;
      const cy = 62;
      const killT = 0.34;
      const killed = t >= killT;

      drawMiniTank(ctx, sx, cy, 0, 0, '#EC4899', {
        ringColor: killed ? '#EC4899' : undefined,
      });

      // Ammo pips above player (Fire Rate 9 has 6 max ammo)
      const ammoCount = killed ? 6 : 1;
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i < ammoCount ? '#EC4899' : '#CBD5E1';
        ctx.fillRect(sx - 18 + i * 6, cy - 23, 4.5, 4);
      }

      if (!killed) {
        drawMiniTank(ctx, 126, cy, Math.PI, Math.PI, '#64748B', { hpRatio: 0.14 });
        drawBullet(ctx, lerp(sx + 14, 116, t / killT), cy, 3.8, '#DB2777');
      } else {
        const after = clamp01((t - killT) / 0.25);
        if (after < 1) {
          drawRing(ctx, 126, cy, lerp(6, 28, after), '#EF4444', 1 - after);
        }
        drawMiniTank(ctx, 186, cy, Math.PI, Math.PI, '#475569', {
          hpRatio: Math.max(0.25, 0.95 - (t - killT) * 1.1),
          hitFlash: Math.floor(t * 24) % 2 === 0,
        });
        // Rapid stream of bullets
        for (let i = 0; i < 4; i++) {
          const p = ((t - killT) * 3.4 + i * 0.25) % 1;
          drawBullet(ctx, lerp(sx + 15, 176, p), cy, 3.5, '#DB2777', 'rgba(236,72,153,0.24)');
        }
        drawTag(ctx, 114, 24, '满弹匣 + 射速翻倍!', '#DB2777', 1);
      }
      break;
    }

    // 4. Mobility
    case 'nimble_evade': {
      const bx = lerp(24, 206, t);
      const by = 64;
      const evadeP = clamp01((t - 0.24) / 0.26);
      const ty = lerp(64, 34, easeOut(evadeP));
      drawMiniTank(ctx, 140, ty, -Math.PI / 2, Math.PI, '#10B981');
      drawBullet(ctx, bx, by, 4.2, '#EF4444', 'rgba(239,68,68,0.25)');
      if (t > 0.18 && t < 0.55) {
        drawTag(ctx, 140, ty - 18, '! 侧移闪避', '#059669', 1);
      }
      break;
    }

    case 'tactical_dash': {
      const dashStart = 0.32;
      const dashEnd = 0.56;
      const u = easeOut(clamp01((t - dashStart) / (dashEnd - dashStart)));
      const tx = lerp(74, 158, u);
      const ty = 64;

      // Incoming vertical enemy shell aiming at old position (74, 64)
      const by = lerp(10, 108, t);
      drawBullet(ctx, 74, by, 4.2, '#EF4444', 'rgba(239,68,68,0.22)');

      if (t >= dashStart && t < 0.78) {
        for (let i = 1; i <= 3; i++) {
          const ghostX = lerp(74, tx, 1 - i * 0.26);
          drawMiniTank(ctx, ghostX, ty, 0, 0, '#06B6D4', { alpha: 0.22 * (4 - i) / 3 });
        }
        drawRing(ctx, 74, ty, lerp(8, 26, clamp01((t - dashStart) / 0.3)), '#06B6D4', 1 - clamp01((t - dashStart) / 0.3));
      }
      drawMiniTank(ctx, tx, ty, 0, 0, '#10B981');
      if (t >= dashStart) {
        drawTag(ctx, tx, ty - 22, '战术冲刺!', '#0891B2', 1);
      }
      break;
    }

    case 'phantom_step': {
      const tx = lerp(34, 192, t);
      const ty = 64;
      // Ghost trails
      drawMiniTank(ctx, tx - 14, ty, 0, 0, '#10B981', { alpha: 0.22, scale: 0.84 });
      drawMiniTank(ctx, tx - 26, ty, 0, 0, '#10B981', { alpha: 0.1, scale: 0.84 });
      drawMiniTank(ctx, tx, ty, 0, 0, '#10B981', { scale: 0.84, ringColor: 'rgba(6,182,212,0.55)', ringDashed: true });

      // Crossing bullet hits at t = 0.48
      const bx = 112;
      const by = lerp(12, 108, t);
      drawBullet(ctx, bx, by, 4.0, '#EF4444');
      if (t >= 0.46 && t < 0.85) {
        const after = (t - 0.46) / 0.39;
        drawRing(ctx, 112, 64, lerp(8, 30, after), '#06B6D4', 1 - after);
        drawTag(ctx, 112, 34 - after * 6, '残影免疫直击!', '#0891B2', 1 - after * 0.4);
      }
      break;
    }

    // 5. Armor
    case 'blast_liner': {
      const wx = 170;
      drawWall(ctx, wx, 18, wx, 100);
      const sx = 66;
      const cy = 62;
      const bounceT = 0.36;
      const returnT = 0.72;
      drawMiniTank(ctx, sx, cy, 0, 0, '#2563EB', {
        hpRatio: 1,
        ringColor: t >= returnT ? '#10B981' : undefined,
      });

      if (t < bounceT) {
        drawBullet(ctx, lerp(sx + 14, wx - 4, t / bounceT), cy, 3.8, '#2563EB');
      } else if (t < returnT) {
        const u = (t - bounceT) / (returnT - bounceT);
        drawBullet(ctx, lerp(wx - 4, sx + 10, u), cy, 3.8, '#2563EB');
      } else {
        const after = (t - returnT) / (1 - returnT);
        drawRing(ctx, sx, cy, lerp(12, 28, after), '#10B981', 1 - after, 0.18);
        drawTag(ctx, sx + 26, cy - 24, '免疫自身反弹!', '#059669', 1);
      }
      break;
    }

    case 'regen_shield': {
      const cx = 113;
      const cy = 66;
      const regenStart = 0.25;
      const prog = clamp01((t - regenStart) / 0.68);
      const hp = lerp(0.36, 0.94, prog);
      drawMiniTank(ctx, cx, cy, 0, 0, '#2563EB', {
        hpRatio: hp,
        ringColor: t >= regenStart ? '#10B981' : undefined,
        ringDashed: true,
      });
      if (t >= regenStart) {
        const tickY = cy - 22 - ((t * 3) % 1) * 14;
        drawTag(ctx, cx + 26, tickY, '+6 HP', '#059669', 1 - ((t * 3) % 1) * 0.6);
        drawTag(ctx, cx, 22, '脱战自动回血', '#059669', 0.95);
      }
      break;
    }

    case 'unyielding_bastion': {
      const cx = 113;
      const cy = 64;
      const popT = 0.36;
      const popped = t >= popT;
      const after = clamp01((t - popT) / 0.56);

      drawMiniTank(ctx, cx, cy, 0, 0, '#2563EB', {
        hpRatio: popped ? 0.06 : 0.16,
        ringColor: popped ? '#2563EB' : undefined,
      });

      const bAngles = [0, 2.2, 4.1];
      for (const a of bAngles) {
        if (!popped) {
          const d = lerp(78, 18, t / popT);
          drawBullet(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 3.8, '#EF4444');
        } else if (after < 0.5) {
          // Enemy bullets vaporized inside 95px barrier
          const fade = 1 - after * 2;
          const bx = cx + Math.cos(a) * 26;
          const by = cy + Math.sin(a) * 26;
          drawRing(ctx, bx, by, lerp(3, 12, after * 2), '#3B82F6', fade);
        }
      }

      if (popped) {
        drawRing(ctx, cx, cy, lerp(14, 54, easeOut(after)), '#2563EB', 1 - after * 0.7, 0.18);
        drawTag(ctx, cx, 22, '锁 1 HP 无敌清弹!', '#1D4ED8', 1);
      }
      break;
    }

    // 6. Tactics
    case 'fast_hack': {
      const cx = 113;
      const cy = 66;
      const r = 24;

      // Tank stays in circle (0..0.38), steps out (0.38..0.62 — progress holds!), steps back (0.62..1)
      let tx = cx;
      let prog = 0;
      let status = '极速读条 +25%';
      if (t < 0.38) {
        prog = lerp(0.05, 0.62, t / 0.38);
      } else if (t < 0.62) {
        const u = Math.sin(((t - 0.38) / 0.24) * Math.PI);
        tx = cx + u * 44;
        prog = 0.62;
        status = '离圈 2s 不归零!';
      } else {
        prog = lerp(0.62, 1.0, (t - 0.62) / 0.32);
        status = prog >= 0.99 ? '打卡完成 +1点!' : '继续读满!';
      }

      // Checkpoint ring
      ctx.save();
      ctx.fillStyle = 'rgba(139, 92, 246, 0.1)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#7C3AED';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(prog));
      ctx.stroke();
      ctx.restore();

      drawMiniTank(ctx, tx, cy, 0, 0, '#7C3AED');
      drawTag(ctx, cx, 22, status, '#6D28D9', 1);
      break;
    }

    case 'optical_camo': {
      const cx = 74;
      const cy = 66;
      // Checkpoint
      ctx.save();
      ctx.fillStyle = 'rgba(139, 92, 246, 0.1)';
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Cloaked violet tank
      drawMiniTank(ctx, cx, cy, 0, 0, '#7C3AED', {
        alpha: 0.32 + Math.sin(t * Math.PI * 4) * 0.08,
        ringColor: 'rgba(124,58,237,0.4)',
        ringDashed: true,
      });

      // Patrolling enemy tank passing by with shrunken detection radius ring
      const ex = lerp(196, 134, Math.sin(t * Math.PI));
      const ey = 54;
      ctx.save();
      // Normal vision ring (outer dashed)
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(ex, ey, 56, 0, Math.PI * 2);
      ctx.stroke();
      // Cloaked effective detection ring (-55%)
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.1)';
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.beginPath();
      ctx.arc(ex, ey, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawMiniTank(ctx, ex, ey, Math.PI, Math.PI, '#EF4444');
      drawTag(ctx, 114, 20, '半隐身 · 被侦测距离约 -55%', '#6D28D9', 0.95);
      break;
    }

    case 'prophet_bounty': {
      const targetX = 162;
      const targetY = 64;
      const spawnT = 0.56;
      const spawned = t >= spawnT;
      const moveP = easeOut(clamp01(t / spawnT));
      const tx = lerp(46, targetX, moveP);

      // Early 3s prophecy preview ring -> solidifies into checkpoint
      ctx.save();
      if (!spawned) {
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(targetX, targetY, 22, 0, Math.PI * 2);
        ctx.stroke();
        drawTag(ctx, targetX, targetY - 26, '提前 3s 预知', '#B45309', 1);
      } else {
        const after = clamp01((t - spawnT) / 0.4);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(targetX, targetY, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawRing(ctx, targetX, targetY, lerp(22, 42, after), '#F59E0B', 1 - after);
        drawTag(ctx, targetX, targetY - 28 - after * 8, '打卡额外 +1 点!', '#059669', 1);
      }
      ctx.restore();

      drawMiniTank(ctx, tx, targetY, 0, 0, '#7C3AED');
      break;
    }

    // 7. Precision
    case 'steady_aim': {
      const ty = 62 + Math.sin(t * Math.PI * 2) * 22;
      const aimAng = Math.atan2(62 - ty, 182 - 54);
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(54, ty);
      ctx.lineTo(182, 62);
      ctx.stroke();
      ctx.restore();
      drawMiniTank(ctx, 54, ty, Math.cos(t * Math.PI * 2) >= 0 ? Math.PI / 2 : -Math.PI / 2, aimAng, '#D97706');
      drawMiniTank(ctx, 182, 62, Math.PI, Math.PI, '#475569', {
        hpRatio: 0.72,
        hitFlash: (t * 2) % 1 > 0.85,
      });
      const p = (t * 2) % 1;
      drawBullet(ctx, lerp(66, 174, p), lerp(ty, 62, p), 3.6, '#D97706', 'rgba(245,158,11,0.28)');
      drawTag(ctx, 114, 22, '移动稳射零散射', '#B45309', 1);
      break;
    }

    case 'weakpoint_crit': {
      const hitT = 0.48;
      const hit = t >= hitT;
      const after = clamp01((t - hitT) / 0.44);
      drawMiniTank(ctx, 44, 64, 0, 0, '#D97706');
      drawMiniTank(ctx, 172, 64, Math.PI, Math.PI, '#475569', {
        hpRatio: hit ? 0.35 : 0.92,
        hpBonusLoss: hit ? 0.25 * (1 - after) : 0,
        hitFlash: hit && t < hitT + 0.14,
      });
      if (!hit) {
        drawBullet(ctx, lerp(58, 160, t / hitT), 64, 4.2, '#D97706', 'rgba(245,158,11,0.35)');
      } else {
        drawRing(ctx, 172, 64, lerp(8, 32, after), '#F59E0B', 1 - after);
        drawTag(ctx, 168, 34 - after * 10, '1.6x 弱点暴击!', '#B45309', 1);
      }
      break;
    }

    case 'piercing_sniper': {
      const fireT = 0.28;
      const fired = t >= fireT;
      const after = clamp01((t - fireT) / 0.55);
      drawMiniTank(ctx, 36, 62, 0, 0, '#D97706');
      drawMiniTank(ctx, 120, 62, Math.PI, Math.PI, '#475569', {
        hpRatio: fired ? 0.5 : 0.9,
        hitFlash: fired && after < 0.25,
      });
      drawMiniTank(ctx, 186, 62, Math.PI, Math.PI, '#2563EB', {
        hpRatio: fired && after > 0.16 ? 0.5 : 0.9,
        hitFlash: fired && after > 0.16 && after < 0.4,
      });
      if (fired) {
        ctx.save();
        ctx.globalAlpha = 1 - after * 0.85;
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 6 * (1 - after * 0.5);
        ctx.beginPath();
        ctx.moveTo(50, 62);
        ctx.lineTo(212, 62);
        ctx.stroke();
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(50, 62);
        ctx.lineTo(212, 62);
        ctx.stroke();
        ctx.restore();
        drawTag(ctx, 126, 24, '第4发 穿透狙击光束!', '#B45309', 1);
      } else {
        drawTag(ctx, 114, 24, '充能穿透弹...', '#B45309', 0.85);
      }
      break;
    }

    // 8. EMP
    case 'disrupt_shock': {
      const hitT = 0.45;
      const hit = t >= hitT;
      const prog = hit ? lerp(0.75, 0.5, clamp01((t - hitT) / 0.22)) : lerp(0.45, 0.75, t / hitT);
      // Checkpoint
      ctx.save();
      ctx.strokeStyle = '#0891B2';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(166, 64, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
      ctx.restore();
      drawMiniTank(ctx, 44, 64, 0, 0, '#0891B2');
      drawMiniTank(ctx, 166, 64, Math.PI, Math.PI, '#475569', {
        hitFlash: hit && t < hitT + 0.12,
      });
      if (!hit) {
        drawBullet(ctx, lerp(58, 152, t / hitT), 64, 4, '#06B6D4', 'rgba(6,182,212,0.32)');
      } else {
        const after = clamp01((t - hitT) / 0.45);
        drawRing(ctx, 166, 64, lerp(8, 30, after), '#06B6D4', 1 - after);
        drawTag(ctx, 154, 24, '打卡倒退 -25%!', '#0E7490', 1);
      }
      break;
    }

    case 'emp_field': {
      const cx = 104;
      const cy = 64;
      ctx.save();
      ctx.fillStyle = 'rgba(6, 182, 212, 0.12)';
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawMiniTank(ctx, cx, cy, 0, 0, '#0891B2');
      const ex = lerp(196, 134, Math.sin(t * Math.PI));
      drawMiniTank(ctx, ex, cy, Math.PI, Math.PI, '#EF4444', {
        ringColor: ex < cx + 48 ? '#06B6D4' : undefined,
        ringDashed: true,
      });
      drawTag(ctx, 114, 18, '近身力场 移速/转向 -20%', '#0E7490', 1);
      break;
    }

    case 'overload_pulse': {
      const cx = 113;
      const cy = 64;
      const popT = 0.36;
      const popped = t >= popT;
      const after = clamp01((t - popT) / 0.55);
      drawMiniTank(ctx, cx, cy, 0, 0, '#0891B2');
      drawMiniTank(ctx, 178, cy, Math.PI, Math.PI, '#EF4444', {
        ringColor: popped ? '#06B6D4' : undefined,
      });
      if (!popped) {
        drawBullet(ctx, lerp(164, 132, t / popT), cy - 8, 3.8, '#EF4444');
        drawBullet(ctx, lerp(164, 132, t / popT), cy + 8, 3.8, '#EF4444');
      } else {
        drawRing(ctx, cx, cy, lerp(12, 72, easeOut(after)), '#06B6D4', 1 - after * 0.75, 0.16);
        drawTag(ctx, 178, 34, '⚡哑火 0.8s', '#0E7490', 1);
        drawTag(ctx, 102, 22, 'EMP 清弹!', '#0891B2', 1);
      }
      break;
    }

    // 9. Engineering
    case 'proximity_mine': {
      const mx = 118;
      const my = 64;
      const boomT = 0.56;
      const boom = t >= boomT;
      drawMiniTank(ctx, 44, 64, 0, 0, '#EA580C');
      const ex = boom ? mx + 8 : lerp(196, mx + 12, t / boomT);
      drawMiniTank(ctx, ex, my, Math.PI, Math.PI, '#475569', {
        hpRatio: boom ? 0.5 : 0.9,
        hitFlash: boom && t < boomT + 0.14,
      });
      if (!boom) {
        ctx.save();
        ctx.strokeStyle = 'rgba(234, 88, 12, 0.5)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(mx, my, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#27272A';
        ctx.beginPath();
        ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = Math.floor(t * 14) % 2 === 0 ? '#EF4444' : '#F97316';
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const after = clamp01((t - boomT) / 0.4);
        drawRing(ctx, mx, my, lerp(6, 36, easeOut(after)), '#EA580C', 1 - after, 0.24);
        drawTag(ctx, mx, 24, '感应地雷 爆破减速!', '#C2410C', 1);
      }
      break;
    }

    case 'orbit_shield': {
      const cx = 138;
      const cy = 64;
      const blockT = 0.5;
      const blocked = t >= blockT;
      drawMiniTank(ctx, cx, cy, 0, Math.PI, '#EA580C');
      if (!blocked) {
        const ang = Math.PI + Math.sin(t * Math.PI * 2) * 0.4;
        ctx.save();
        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, 19, ang - 0.8, ang + 0.8);
        ctx.stroke();
        ctx.restore();
        drawBullet(ctx, lerp(36, cx - 20, t / blockT), cy, 4, '#EF4444');
      } else {
        const after = clamp01((t - blockT) / 0.42);
        drawRing(ctx, cx - 16, cy, lerp(6, 26, after), '#EA580C', 1 - after);
        drawTag(ctx, 114, 22, '旋转能量盾 格挡!', '#C2410C', 1);
      }
      break;
    }

    case 'mini_turret': {
      const tx = 96;
      const ty = 66;
      drawMiniTank(ctx, 42, 74, 0, 0, '#EA580C');
      drawMiniTank(ctx, 184, 56, Math.PI, Math.PI, '#475569', {
        hpRatio: 0.72 - ((t * 2) % 1) * 0.12,
        hitFlash: (t * 2) % 1 > 0.85,
      });
      // Mini turret
      ctx.save();
      ctx.translate(tx, ty);
      ctx.fillStyle = '#27272A';
      ctx.strokeStyle = '#EA580C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(-0.12);
      ctx.fillStyle = '#EA580C';
      ctx.fillRect(2, -2, 11, 4);
      ctx.restore();
      const p = (t * 2) % 1;
      drawBullet(ctx, lerp(tx + 12, 174, p), lerp(ty - 1, 56, p), 3.3, '#EA580C');
      drawTag(ctx, 114, 22, '自动迷你哨戒炮封路!', '#C2410C', 1);
      break;
    }

    // 10. Sustain
    case 'blood_harvest': {
      const killT = 0.42;
      const killed = t >= killT;
      const after = clamp01((t - killT) / 0.5);
      drawMiniTank(ctx, 56, 64, 0, 0, '#16A34A', {
        hpRatio: killed ? lerp(0.45, 0.78, easeOut(after)) : 0.45,
        ringColor: killed ? '#16A34A' : undefined,
      });
      if (!killed) {
        drawMiniTank(ctx, 168, 64, Math.PI, Math.PI, '#64748B', { hpRatio: 0.14 });
        drawBullet(ctx, lerp(70, 156, t / killT), 64, 3.8, '#16A34A');
      } else {
        if (after < 0.45) drawRing(ctx, 168, 64, lerp(6, 26, after / 0.45), '#EF4444', 1 - after / 0.45);
        drawTag(ctx, 64, 32 - after * 10, '击杀回血 +20%!', '#15803D', 1);
      }
      break;
    }

    case 'overheal_siphon': {
      const hitT = 0.44;
      const hit = t >= hitT;
      const after = clamp01((t - hitT) / 0.5);
      drawMiniTank(ctx, 56, 64, 0, 0, '#16A34A', {
        hpRatio: 1,
        ringColor: hit ? '#34D399' : undefined,
      });
      drawMiniTank(ctx, 172, 64, Math.PI, Math.PI, '#475569', {
        hpRatio: hit ? 0.65 : 0.9,
        hitFlash: hit && after < 0.2,
      });
      if (!hit) {
        drawBullet(ctx, lerp(70, 160, t / hitT), 64, 3.8, '#16A34A');
      } else {
        drawRing(ctx, 56, 64, lerp(14, 24, easeOut(after)), '#34D399', 0.9 - after * 0.4);
        drawTag(ctx, 114, 22, '满血溢出 → 临时过量护盾', '#059669', 1);
      }
      break;
    }

    case 'blood_surge': {
      const p = (t * 2) % 1;
      drawMiniTank(ctx, 54, 64, 0, 0, '#16A34A', {
        hpRatio: 0.28 + Math.sin(t * Math.PI * 2) * 0.08,
        ringColor: '#DC2626',
        ringDashed: true,
      });
      drawMiniTank(ctx, 174, 64, Math.PI, Math.PI, '#475569', {
        hpRatio: 0.72,
        hitFlash: p > 0.85,
      });
      drawBullet(ctx, lerp(68, 164, p), 64, 4, '#DC2626', 'rgba(220,38,38,0.28)');
      drawTag(ctx, 114, 22, '<40%血 吸血翻倍 + 加速装填', '#B91C1C', 1);
      break;
    }
  }
}

export const BadgePreviewCanvas: React.FC<BadgePreviewCanvasProps> = ({ badgeId }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reducedMotion = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );
    if (reducedMotion) {
      ctx.clearRect(0, 0, W, H);
      drawBadgeScene(ctx, badgeId, 0.55);
      return;
    }

    let rafId = 0;
    const startMs = performance.now();

    const frame = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const t = ((now - startMs) % LOOP_MS) / LOOP_MS;
      ctx.clearRect(0, 0, W, H);
      drawBadgeScene(ctx, badgeId, t);
      rafId = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (!document.hidden) {
      rafId = requestAnimationFrame(frame);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [badgeId]);

  return <canvas ref={canvasRef} className="badge-preview-canvas" />;
};
