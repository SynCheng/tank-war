import React, { useState } from 'react';
import {
  computeInterestPoints,
  computeStreakBonus,
  GAME_CONSTANTS,
} from '@tank-war/shared';

interface GoldPointsMedallionProps {
  availablePoints: number;
  lockedInterestPoints?: number;
  winStreak?: number;
  lossStreak?: number;
  mode: 'prep' | 'battle';
}

export const GoldPointsMedallion: React.FC<GoldPointsMedallionProps> = ({
  availablePoints,
  lockedInterestPoints,
  winStreak = 0,
  lossStreak = 0,
  mode,
}) => {
  const [expanded, setExpanded] = useState(false);

  const interest =
    mode === 'battle' && typeof lockedInterestPoints === 'number'
      ? lockedInterestPoints
      : computeInterestPoints(availablePoints);
  const litBeads = Math.min(GAME_CONSTANTS.INTEREST_MAX, Math.max(0, interest));
  const nextThreshold =
    interest >= GAME_CONSTANTS.INTEREST_MAX
      ? null
      : (interest + 1) * GAME_CONSTANTS.INTEREST_UNIT;
  const toNext = nextThreshold !== null ? Math.max(0, nextThreshold - availablePoints) : 0;

  const isWinStreak = winStreak >= 2;
  const isLossStreak = !isWinStreak && lossStreak >= 2;
  const activeStreak = isWinStreak ? winStreak : isLossStreak ? lossStreak : 0;
  const streakBonus = computeStreakBonus(activeStreak);

  return (
    <div
      className={`gold-medallion-dock ${mode === 'prep' ? 'in-prep' : 'in-battle'}`}
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
    >
      {expanded && (
        <div className="gold-medallion-popover" role="tooltip">
          <div className="gold-pop-title">
            <span>{mode === 'battle' ? '本轮锁定留存点数' : '当前未分配点数'}</span>
            <strong className="mono-num">{availablePoints} 点</strong>
          </div>
          <div className="gold-pop-line">
            <span>存点利息（每 10 点 +1，封顶 +5）</span>
            <strong className="mono-num" style={{ color: '#b45309' }}>
              +{interest} 点
            </strong>
          </div>
          {nextThreshold !== null ? (
            <div className="gold-pop-sub">
              {mode === 'battle'
                ? '利息将于本回合结算时自动入账'
                : `再留 ${toNext} 点达到 ${nextThreshold} 点，利息升至 +${interest + 1}`}
            </div>
          ) : (
            <div className="gold-pop-sub" style={{ color: '#b45309', fontWeight: 700 }}>
              已吃满 50 点最大利息（+5 点/回合）
            </div>
          )}
          <div className="gold-pop-divider" />
          <div className="gold-pop-line">
            <span>
              {isWinStreak
                ? `🔥 当前 ${winStreak} 连胜`
                : isLossStreak
                  ? `💧 当前 ${lossStreak} 连败`
                  : '连胜 / 连败加成'}
            </span>
            <strong className="mono-num" style={{ color: streakBonus > 0 ? '#047857' : '#71717a' }}>
              {streakBonus > 0 ? `+${streakBonus} 点` : '无（2连起发）'}
            </strong>
          </div>
          <div className="gold-pop-sub">2~3 连 +1 · 4~5 连 +2 · 6+ 连 +3（独立于利息上限）</div>
        </div>
      )}

      <button
        type="button"
        className="gold-medallion-btn"
        onClick={() => setExpanded((v) => !v)}
        aria-label={`剩余 ${availablePoints} 点，预计利息 +${interest}`}
      >
        {/* Top Interest & Streak Pill */}
        <div className="gold-medallion-badges">
          <span className={`gold-interest-pill ${interest > 0 ? 'lit' : ''}`}>
            利息 +{interest}
          </span>
          {activeStreak >= 2 && (
            <span className={`gold-streak-pill ${isWinStreak ? 'win' : 'loss'}`}>
              {isWinStreak ? `🔥${winStreak}` : `💧${lossStreak}`} +{streakBonus}
            </span>
          )}
        </div>

        {/* 3D Golden Coin Disc */}
        <div className="gold-coin-outer">
          <div className="gold-coin-inner">
            <span className="gold-coin-value mono-num">{availablePoints}</span>
            <span className="gold-coin-unit">{mode === 'battle' ? '留存点' : '剩余点'}</span>
          </div>
        </div>

        {/* 5 Interest Beads (each 10 pts lights 1 bead, max 50 pts) */}
        <div className="gold-beads-row" aria-label={`利息进度 ${litBeads}/5`}>
          {Array.from({ length: GAME_CONSTANTS.INTEREST_MAX }, (_, idx) => (
            <span
              key={idx}
              className={`gold-bead ${idx < litBeads ? 'lit' : ''}`}
            />
          ))}
        </div>
      </button>
    </div>
  );
};
