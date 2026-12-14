import React, { useEffect, useState } from 'react';
import { ATTRIBUTES_META, type BadgeDef } from '@tank-war/shared';
import { BadgePreviewCanvas } from './BadgePreviewCanvas';

interface BadgeHoverPopoverProps {
  badge: BadgeDef;
  anchorEl: HTMLElement | null;
  anchorRect: DOMRect;
  costHint?: string;
}

const POPOVER_W = 252;
const POPOVER_H_EST = 228;
const MARGIN = 12;

export const BadgeHoverPopover: React.FC<BadgeHoverPopoverProps> = ({
  badge,
  anchorEl,
  anchorRect,
  costHint,
}) => {
  const [rect, setRect] = useState<DOMRect>(anchorRect);

  useEffect(() => {
    setRect(anchorRect);
    if (!anchorEl) return;
    const sync = () => setRect(anchorEl.getBoundingClientRect());
    window.addEventListener('scroll', sync, true);
    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('scroll', sync, true);
      window.removeEventListener('resize', sync);
    };
  }, [anchorEl, anchorRect]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = rect.left + rect.width / 2 - POPOVER_W / 2;
  left = Math.max(MARGIN, Math.min(vw - POPOVER_W - MARGIN, left));

  const placeAbove = rect.top > POPOVER_H_EST + MARGIN + 8;
  const top = placeAbove
    ? Math.max(MARGIN, rect.top - POPOVER_H_EST - 10)
    : Math.min(vh - POPOVER_H_EST - MARGIN, rect.bottom + 10);

  const tierLabel =
    badge.tier === 'hof' ? '名人堂紫' : badge.tier === 'silver' ? '银徽章' : '铜徽章';

  return (
    <div
      className={`badge-popover tier-${badge.tier}`}
      style={{ left, top }}
      role="tooltip"
    >
      <div className="badge-preview-stage">
        <BadgePreviewCanvas badgeId={badge.id} />
      </div>
      <div className="badge-popover-meta">
        <div className="badge-popover-head">
          <span className="badge-popover-name">{badge.name}</span>
          <span className={`badge-popover-tier ${badge.tier}`}>
            {ATTRIBUTES_META[badge.attr].name} {badge.threshold}点 · {tierLabel}
          </span>
        </div>
        <div className="badge-popover-desc">{badge.desc}</div>
        {costHint && (
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--bp-orange)', marginTop: 2 }}>
            {costHint}
          </div>
        )}
      </div>
    </div>
  );
};
