import React, { useState } from 'react';
import {
  computeInterestPoints,
  computeStreakBonus,
  GAME_CONSTANTS,
} from '@tank-war/shared';
import { StreakFireIcon, StreakIceIcon } from './BlueprintIcons';

interface GoldPointsMedallionProps {
  availablePoints: number;
  lockedInterestPoints?: number;
  pendingRoundGain?: number;
  winStreak?: number;
  lossStreak?: number;
  mode: 'prep' | 'battle';
  inline?: boolean;
}

export const GoldPointsMedallion: React.FC<GoldPointsMedallionProps> = ({
  availablePoints,
  lockedInterestPoints,
  pendingRoundGain = 0,
  winStreak = 0,
  lossStreak = 0,
  mode,
  inline = false,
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
  const maxBank = GAME_CONSTANTS.INTEREST_UNIT * GAME_CONSTANTS.INTEREST_MAX;

  const isWinStreak = winStreak >= 2;
  const isLossStreak = !isWinStreak && lossStreak >= 2;
  const activeStreak = isWinStreak ? winStreak : isLossStreak ? lossStreak : 0;
  const streakBonus = computeStreakBonus(activeStreak);

  if (inline) {
    return (
      <div
        className={`gold-medallion-inline ${mode === 'prep' ? 'in-prep' : 'in-battle'}`}
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
      >
        <div className="gold-inline-left">
          <div className="gold-coin-outer sm">
            <div className="gold-coin-inner sm">
              <span className="gold-coin-value sm mono-num">{availablePoints}</span>
            </div>
          </div>
          <div className="gold-inline-meta">
            <div className="gold-inline-top">
              <span className="gold-inline-title">
                {mode === 'battle' ? '锁息留存' : '余点经济'}
              </span>
              <span className={`gold-interest-pill ${interest > 0 ? 'lit' : ''}`}>
                利息 +{interest}
              </span>
              {activeStreak >= 2 && (
                <span className={`gold-streak-pill ${isWinStreak ? 'win' : 'loss'}`}>
                  {isWinStreak ? <StreakFireIcon size={12} /> : <StreakIceIcon size={12} />}
                  {activeStreak} +{streakBonus}
                </span>
              )}
              {mode === 'battle' && pendingRoundGain > 0 && (
                <span className="gold-pending-pill mono-num">
                  待入账 +{pendingRoundGain}
                </span>
              )}
            </div>
            <div className="gold-inline-bottom">
              <div className="gold-beads-row inline" aria-label={`利息进度 ${litBeads}/${GAME_CONSTANTS.INTEREST_MAX}`}>
                {Array.from({ length: GAME_CONSTANTS.INTEREST_MAX }, (_, idx) => (
                  <span key={idx} className={`gold-bead ${idx < litBeads ? 'lit' : ''}`} />
                ))}
              </div>
              <span className="gold-inline-hint mono-num">
                {mode === 'battle'
                  ? '已锁本轮利息'
                  : nextThreshold !== null
                    ? `再留 ${toNext} 点 → +${interest + 1}息`
                    : `已满息 (${maxBank}点封顶)`}
              </span>
            </div>
          </div>
        </div>

        {expanded && (
          <div className="gold-medallion-popover inline-pop" role="tooltip">
            <div className="gold-pop-title">
              <span>{mode === 'battle' ? '进战锁定留存点数' : '当前未分配点数'}</span>
              <strong className="mono-num">{availablePoints} 点</strong>
            </div>
            <div className="gold-pop-line">
              <span>存点利息（每 {GAME_CONSTANTS.INTEREST_UNIT} 点 +1，封顶 +{GAME_CONSTANTS.INTEREST_MAX}）</span>
              <strong className="mono-num" style={{ color: '#b45309' }}>
                +{interest} 点
              </strong>
            </div>
            {mode === 'battle' && pendingRoundGain > 0 && (
              <div className="gold-pop-line">
                <span>本局击杀/打卡待结算（不影响已锁利息）</span>
                <strong className="mono-num" style={{ color: '#047857' }}>
                  +{pendingRoundGain} 点
                </strong>
              </div>
            )}
            <div className="gold-pop-divider" />
            <div className="gold-pop-line">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {isWinStreak ? (
                  <>
                    <StreakFireIcon size={13} /> 当前 {winStreak} 连胜
                  </>
                ) : isLossStreak ? (
                  <>
                    <StreakIceIcon size={13} /> 当前 {lossStreak} 连败
                  </>
                ) : (
                  '连胜 / 连败加成'
                )}
              </span>
              <strong className="mono-num" style={{ color: streakBonus > 0 ? '#047857' : '#71717a' }}>
                {streakBonus > 0 ? `+${streakBonus} 点` : '无（2连起发）'}
              </strong>
            </div>
            <div className="gold-pop-sub">2~3 连 +1 · 4~5 连 +2 · 6+ 连 +3（独立于利息上限）</div>
          </div>
        )}
      </div>
    );
  }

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
            <span>存点利息（每 {GAME_CONSTANTS.INTEREST_UNIT} 点 +1，封顶 +{GAME_CONSTANTS.INTEREST_MAX}）</span>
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
              已吃满 {maxBank} 点最大利息（+{GAME_CONSTANTS.INTEREST_MAX} 点/回合）
            </div>
          )}
          <div className="gold-pop-divider" />
          <div className="gold-pop-line">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {isWinStreak ? (
                <>
                  <StreakFireIcon size={13} /> 当前 {winStreak} 连胜
                </>
              ) : isLossStreak ? (
                <>
                  <StreakIceIcon size={13} /> 当前 {lossStreak} 连败
                </>
              ) : (
                '连胜 / 连败加成'
              )}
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
        <div className="gold-medallion-badges">
          <span className={`gold-interest-pill ${interest > 0 ? 'lit' : ''}`}>
            利息 +{interest}
          </span>
          {activeStreak >= 2 && (
            <span className={`gold-streak-pill ${isWinStreak ? 'win' : 'loss'}`}>
              {isWinStreak ? <StreakFireIcon size={12} /> : <StreakIceIcon size={12} />}
              {activeStreak} +{streakBonus}
            </span>
          )}
        </div>

        <div className="gold-coin-outer">
          <div className="gold-coin-inner">
            <span className="gold-coin-value mono-num">{availablePoints}</span>
            <span className="gold-coin-unit">{mode === 'battle' ? '留存点' : '剩余点'}</span>
          </div>
        </div>

        <div className="gold-beads-row" aria-label={`利息进度 ${litBeads}/${GAME_CONSTANTS.INTEREST_MAX}`}>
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
