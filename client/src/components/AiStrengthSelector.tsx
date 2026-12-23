import React from 'react';
import {
  AI_DIFFICULTY_META,
  AI_DIFFICULTY_ORDER,
  normalizeAiDifficulty,
  type AiDifficulty,
} from '@tank-war/shared';
import clsx from 'clsx';

interface AiStrengthSelectorProps {
  value: AiDifficulty;
  disabled?: boolean;
  onChange: (next: AiDifficulty) => void;
}

const BAR_HEIGHTS = [10, 14, 18, 22, 26];

/**
 * 5-bar ascending thinking-strength selector (Section 5):
 * Uses interruptible CSS transitions (no DOM remounting) so rapid clicks retarget smoothly.
 */
export const AiStrengthSelector: React.FC<AiStrengthSelectorProps> = ({
  value,
  disabled = false,
  onChange,
}) => {
  const current = normalizeAiDifficulty(value);
  const activeIdx = AI_DIFFICULTY_ORDER.indexOf(current);

  const selectTier = (next: AiDifficulty) => {
    if (disabled || next === current) return;
    onChange(next);
  };

  return (
    <div className="ai-strength-selector" role="radiogroup" aria-label="电脑思考强度">
      <div className="ai-strength-tiers">
        {AI_DIFFICULTY_ORDER.map((tier, idx) => {
          const selected = tier === current;
          const lit = idx <= activeIdx;
          return (
            <button
              key={tier}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              className={clsx('ai-tier-btn', `tier-${tier}`, { selected, lit })}
              onClick={() => selectTier(tier)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  selectTier(AI_DIFFICULTY_ORDER[Math.min(AI_DIFFICULTY_ORDER.length - 1, idx + 1)]);
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  selectTier(AI_DIFFICULTY_ORDER[Math.max(0, idx - 1)]);
                }
              }}
            >
              <span className="ai-bar-stage" aria-hidden="true">
                <span
                  className={clsx('ai-signal-bar', { lit })}
                  style={{
                    height: BAR_HEIGHTS[idx],
                    transitionDelay: lit ? `${idx * 24}ms` : '0ms',
                  }}
                />
              </span>
              <span className="ai-tier-label mono-num">{tier}</span>
            </button>
          );
        })}
      </div>

      <div className="ai-strength-desc">
        <strong className="mono-num" style={{ color: current === 'ultra' ? '#d9440d' : 'var(--text-main)' }}>
          {current}
        </strong>
        <span>：{AI_DIFFICULTY_META[current].desc}</span>
      </div>
    </div>
  );
};
