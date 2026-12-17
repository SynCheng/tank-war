import React, { useState } from 'react';
import { computeInterestPoints, GAME_CONSTANTS, type RoomPhase } from '@tank-war/shared';
import { Coins } from 'lucide-react';

interface InterestBadgeProps {
  phase: RoomPhase;
  availablePoints: number;
  lockedInterestPoints: number;
  /** Optional preview when hovering/changing an attribute spend */
  previewAfterSpend?: number | null;
}

/**
 * Bottom-right interest badge (Section 3.4):
 * Prep: "余 11 点 · 预计 +1" with 2-line hover/focus/tap popover & threshold-crossing preview.
 * Battle: "已锁定 +1". Round end: "利息到账 +1".
 */
export const InterestBadge: React.FC<InterestBadgeProps> = ({
  phase,
  availablePoints,
  lockedInterestPoints,
  previewAfterSpend = null,
}) => {
  const [open, setOpen] = useState(false);

  const unit = GAME_CONSTANTS.INTEREST_UNIT;
  const maxInterest = GAME_CONSTANTS.INTEREST_MAX;
  const maxBank = unit * maxInterest;

  const expectedInterest = computeInterestPoints(availablePoints);
  const nextTierNeed =
    expectedInterest >= maxInterest ? 0 : (expectedInterest + 1) * unit - availablePoints;

  const previewInterest =
    previewAfterSpend !== null && previewAfterSpend !== availablePoints
      ? computeInterestPoints(previewAfterSpend)
      : null;
  const crossingThreshold =
    phase === 'prep' && previewInterest !== null && previewInterest !== expectedInterest;

  const mainLabel =
    phase === 'battle'
      ? `已锁定 +${lockedInterestPoints}`
      : phase === 'round_end'
        ? `利息到账 +${lockedInterestPoints}`
        : expectedInterest >= maxInterest
          ? `余 ${availablePoints} 点 · 已达上限 +${maxInterest}`
          : `余 ${availablePoints} 点 · 预计 +${expectedInterest}`;

  return (
    <div
      className={`interest-badge-wrap ${crossingThreshold ? 'crossing' : ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="interest-badge-btn mono-num"
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-expanded={open}
      >
        <Coins size={14} color="#D97706" />
        <span>{mainLabel}</span>
      </button>

      {crossingThreshold && previewAfterSpend !== null && previewInterest !== null && (
        <div className="interest-cross-hint mono-num" role="status">
          {availablePoints} → {previewAfterSpend}，利息 +{expectedInterest} → +{previewInterest}
        </div>
      )}

      {open && (
        <div className="interest-popover" role="tooltip">
          <div>
            每留 <strong>{unit} 点</strong>，结算多得 <strong>1 点</strong>，最多{' '}
            <strong>+{maxInterest}</strong>。
          </div>
          <div style={{ marginTop: 3, color: '#fbbf24', fontWeight: 700 }}>
            {phase === 'battle'
              ? '开战已锁定本轮利息，战中击杀与打卡不重算。'
              : availablePoints >= maxBank
                ? `已留满 ${maxBank} 点，吃满本轮利息上限 +${maxInterest}。`
                : `再留 ${nextTierNeed} 点，本轮就能拿 +${expectedInterest + 1}。`}
          </div>
        </div>
      )}
    </div>
  );
};
