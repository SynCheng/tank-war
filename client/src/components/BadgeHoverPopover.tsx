import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ATTRIBUTES_META, type BadgeDef } from '@tank-war/shared';
import { BadgePreviewCanvas } from './BadgePreviewCanvas';

interface BadgeHoverPopoverProps {
  badge: BadgeDef;
  anchorEl: HTMLElement | null;
  anchorRect: DOMRect;
  costHint?: string;
}

const POPOVER_W_FALLBACK = 252;
const POPOVER_H_FALLBACK = 248;
const MARGIN = 12;
const GAP = 10;

export const BadgeHoverPopover: React.FC<BadgeHoverPopoverProps> = ({
  badge,
  anchorEl,
  anchorRect,
  costHint,
}) => {
  const [rect, setRect] = useState<DOMRect>(anchorRect);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: POPOVER_W_FALLBACK,
    h: POPOVER_H_FALLBACK,
  });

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

  useLayoutEffect(() => {
    const el = popRef.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        setSize((prev) =>
          Math.abs(prev.w - box.width) > 1 || Math.abs(prev.h - box.height) > 1
            ? { w: box.width, h: box.height }
            : prev,
        );
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [badge.id, costHint]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  // Pick a non-overlapping placement in strict priority: above -> below -> right -> left
  const canAbove = rect.top - GAP - size.h >= MARGIN;
  const canBelow = rect.bottom + GAP + size.h <= vh - MARGIN;
  const canRight = rect.right + GAP + size.w <= vw - MARGIN;
  const canLeft = rect.left - GAP - size.w >= MARGIN;

  let left: number;
  let top: number;
  if (canAbove) {
    left = Math.max(MARGIN, Math.min(vw - size.w - MARGIN, rect.left + rect.width / 2 - size.w / 2));
    top = rect.top - size.h - GAP;
  } else if (canBelow) {
    left = Math.max(MARGIN, Math.min(vw - size.w - MARGIN, rect.left + rect.width / 2 - size.w / 2));
    top = rect.bottom + GAP;
  } else if (canRight) {
    left = rect.right + GAP;
    top = Math.max(MARGIN, Math.min(vh - size.h - MARGIN, rect.top + rect.height / 2 - size.h / 2));
  } else if (canLeft) {
    left = rect.left - size.w - GAP;
    top = Math.max(MARGIN, Math.min(vh - size.h - MARGIN, rect.top + rect.height / 2 - size.h / 2));
  } else {
    left = Math.max(MARGIN, Math.min(vw - size.w - MARGIN, rect.left + rect.width / 2 - size.w / 2));
    top = Math.max(MARGIN, Math.min(vh - size.h - MARGIN, rect.top - size.h - GAP));
  }

  const tierLabel =
    badge.tier === 'hof' ? '名人堂紫' : badge.tier === 'silver' ? '银徽章' : '铜徽章';

  return (
    <div
      ref={popRef}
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
