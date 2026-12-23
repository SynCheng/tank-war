import React from 'react';
import { ATTRIBUTES_META, type BadgeDef } from '@tank-war/shared';
import { BadgePreviewCanvas } from './BadgePreviewCanvas';

interface BadgeTooltipCardProps {
  badge: BadgeDef;
  costHint?: string;
}

/**
 * Rich badge preview content rendered inside Base UI Tooltip.Popup
 * (positioning, viewport collision flip, var(--transform-origin), initial delay,
 * and data-instant adjacent switching are handled natively by @base-ui/react/tooltip).
 */
export const BadgeTooltipCard: React.FC<BadgeTooltipCardProps> = ({ badge, costHint }) => {
  const tierLabel =
    badge.tier === 'hof' ? '名人堂紫' : badge.tier === 'silver' ? '银徽章' : '铜徽章';

  return (
    <>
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
    </>
  );
};
