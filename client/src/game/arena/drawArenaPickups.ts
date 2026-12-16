import {
  TACTICAL_PICKUP_CONSTANTS,
  TACTICAL_PICKUP_META,
  type TacticalPickupSnap,
  type TacticalPickupWarningSnap,
} from '@tank-war/shared';

/**
 * Renders the One-Time Tactical Pickup warning beacon, private radar beacon,
 * and active contestable supply crate on the battle canvas.
 */
export function drawTacticalPickupLayer(
  ctx: CanvasRenderingContext2D,
  pickup: TacticalPickupSnap | undefined,
  publicWarning: TacticalPickupWarningSnap | undefined,
  privateRadarHint: TacticalPickupWarningSnap | undefined,
  nowMs: number,
): void {
  // 1. Private early Pickup Radar beacon (when public warning hasn't started yet)
  if (!pickup && !publicWarning && privateRadarHint) {
    const meta = TACTICAL_PICKUP_META[privateRadarHint.kind];
    ctx.save();
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(
      privateRadarHint.x,
      privateRadarHint.y,
      TACTICAL_PICKUP_CONSTANTS.RADIUS + 3 + Math.sin(nowMs * 0.01) * 2.5,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = meta.color;
    ctx.font = '800 9.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `雷达: ${meta.name} ${privateRadarHint.inSec.toFixed(1)}s`,
      privateRadarHint.x,
      privateRadarHint.y - TACTICAL_PICKUP_CONSTANTS.RADIUS - 7,
    );
    ctx.restore();
  }

  // 2. Public 2.5s shrinking tactical pickup drop warning
  if (!pickup && publicWarning) {
    const meta = TACTICAL_PICKUP_META[publicWarning.kind];
    const frac = Math.max(
      0,
      Math.min(1, publicWarning.inSec / TACTICAL_PICKUP_CONSTANTS.PUBLIC_WARNING_SEC),
    );
    const shrinkR = TACTICAL_PICKUP_CONSTANTS.RADIUS + frac * 28;
    ctx.save();
    ctx.fillStyle = `${meta.color}22`;
    ctx.beginPath();
    ctx.arc(publicWarning.x, publicWarning.y, TACTICAL_PICKUP_CONSTANTS.RADIUS, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(publicWarning.x, publicWarning.y, shrinkR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = meta.color;
    ctx.font = '800 10.5px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `✦ ${meta.name} ${publicWarning.inSec.toFixed(1)}s`,
      publicWarning.x,
      publicWarning.y - TACTICAL_PICKUP_CONSTANTS.RADIUS - 7,
    );
    ctx.restore();
  }

  // 3. Active contestable tactical pickup crate
  if (pickup) {
    const meta = TACTICAL_PICKUP_META[pickup.kind];
    const bob = Math.sin(nowMs * 0.008) * 2;
    ctx.save();

    // Capture zone pad
    ctx.fillStyle = pickup.contested ? 'rgba(239, 68, 68, 0.16)' : `${meta.color}1F`;
    ctx.beginPath();
    ctx.arc(pickup.x, pickup.y, pickup.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = pickup.contested ? '#DC2626' : meta.color;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(pickup.x, pickup.y, pickup.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Capture progress arc
    if (pickup.progress > 0) {
      ctx.strokeStyle = pickup.contested ? '#DC2626' : pickup.capturingColor || meta.color;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        pickup.x,
        pickup.y,
        pickup.radius - 3,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * pickup.progress,
      );
      ctx.stroke();
    }

    // Center diamond supply crate
    ctx.save();
    ctx.translate(pickup.x, pickup.y + bob);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = meta.color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-8, -8, 16, 16);
    ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();

    // Crisp micro symbol inside crate
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyph =
      pickup.kind === 'overload_shield' ? 'S' : pickup.kind === 'emergency_resupply' ? 'A' : 'P';
    ctx.fillText(glyph, pickup.x, pickup.y + bob + 0.5);

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = pickup.contested ? '#B91C1C' : meta.color;
    ctx.font = '800 10px ui-monospace, monospace';
    ctx.fillText(
      pickup.contested ? '争夺暂停!' : `${meta.name} · ${meta.shortTag}`,
      pickup.x,
      pickup.y - pickup.radius - 6,
    );
    ctx.restore();
  }
}
