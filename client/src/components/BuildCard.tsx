import React from 'react';
import {
  ATTR_KEYS,
  ATTRIBUTES_META,
  BADGE_BY_ID,
  type BrainStrategy,
  type RevealedBuild,
  STRATEGY_META,
} from '@tank-war/shared';
import { AttrIcon, BadgeIcon, MiniTankSvg } from './BlueprintIcons';

interface BuildCardProps {
  name: string;
  color: string;
  build: RevealedBuild;
  subtitle?: string;
  isTeamMode?: boolean;
  isSelf?: boolean;
}

function getStrategyLabel<K extends keyof BrainStrategy>(field: K, value: BrainStrategy[K]): string {
  const opt = STRATEGY_META[field].options.find((o) => o.value === value);
  return opt?.label ?? String(value);
}

export const BuildCard: React.FC<BuildCardProps> = ({
  name,
  color,
  build,
  subtitle,
  isTeamMode = false,
  isSelf = false,
}) => {
  const strat = build.strategy;

  return (
    <div
      className="build-card"
      style={{
        borderTop: `3px solid ${color}`,
        boxShadow: isSelf ? '0 0 0 1.5px rgba(217, 68, 13, 0.45)' : undefined,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <MiniTankSvg color={color} size={32} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 800,
                fontSize: 14.5,
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {name}
              </span>
              {isSelf && <span style={{ fontSize: 11, color: '#d9440d', fontWeight: 900 }}>(你)</span>}
            </div>
            {subtitle && (
              <div className="mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {subtitle}
              </div>
            )}
          </div>
        </div>
        <span className="archetype-banner" style={{ fontSize: 11.5, padding: '3px 9px', flexShrink: 0 }}>
          {build.archetypeTitle}
        </span>
      </div>

      <div className="build-attr-grid-10">
        {ATTR_KEYS.map((k) => {
          const meta = ATTRIBUTES_META[k];
          const val = build.attributes[k] ?? 0;
          return (
            <div
              key={k}
              style={{
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 4,
                padding: '4px 6px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 11.5,
              }}
            >
              <span style={{ color: 'var(--text-muted)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <AttrIcon attr={k} size={12} color={val > 0 ? meta.color : '#71717a'} />
                {meta.name}
              </span>
              <span
                className="mono-num"
                style={{
                  fontWeight: 900,
                  color: val >= 9 ? '#6d28d9' : val >= 6 ? '#18181b' : val >= 3 ? '#b45309' : '#64748b',
                }}
              >
                {val}
              </span>
            </div>
          );
        })}
      </div>

      {build.badges.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {build.badges.map((bid) => {
            const b = BADGE_BY_ID[bid];
            if (!b) return null;
            return (
              <span
                key={bid}
                className={`badge-pill unlocked ${b.tier}`}
                style={{ padding: '2px 7px 2px 4px', fontSize: 11, cursor: 'default', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                title={b.desc}
              >
                <BadgeIcon badgeId={b.id} tier={b.tier} unlocked size={15} />
                {b.name}
              </span>
            );
          })}
        </div>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>未解锁徽章</div>
      )}

      {strat && (
        <div className="build-strategy-strip" aria-label="大脑策略配置">
          <span className="build-strategy-chip">目标·{getStrategyLabel('primaryGoal', strat.primaryGoal)}</span>
          <span className="build-strategy-chip">姿态·{getStrategyLabel('engageStance', strat.engageStance)}</span>
          <span className="build-strategy-chip">选敌·{getStrategyLabel('targetPriority', strat.targetPriority)}</span>
          <span className="build-strategy-chip">残血·{getStrategyLabel('lowHpReaction', strat.lowHpReaction)}</span>
          {isTeamMode && (
            <span className="build-strategy-chip">协同·{getStrategyLabel('teamSynergy', strat.teamSynergy)}</span>
          )}
        </div>
      )}
    </div>
  );
};
