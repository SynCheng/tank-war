import React, { useMemo } from 'react';
import {
  ARENA_RULE_META,
  type ArenaPreview,
  MAZE_BY_ID,
} from '@tank-war/shared';
import { FastForward, Flame, Hammer, Map as MapIcon, Orbit, ShieldOff, Zap } from 'lucide-react';

interface ArenaPreviewCardProps {
  arena: ArenaPreview;
  compact?: boolean;
  labelPrefix?: string;
}

/**
 * Public pre-battle arena preview card:
 * Reveals maze geometry, terrain tag, special arena rule, and hazard/absorber anchors,
 * while strictly keeping spawns, checkpoints, and opponent builds hidden.
 */
export const ArenaPreviewCard: React.FC<ArenaPreviewCardProps> = React.memo(
  ({ arena, compact = false, labelPrefix }) => {
    const maze = MAZE_BY_ID[arena.mazeId];
    const meta = ARENA_RULE_META[arena.ruleId];
    const absorberSet = useMemo(() => new Set(arena.absorberWallIds), [arena.absorberWallIds]);
    const fragileSet = useMemo(() => new Set(arena.fragileWallIds ?? []), [arena.fragileWallIds]);

    if (!maze) return null;

    const isSpecial = arena.ruleId !== 'classic';
    const badgeBg =
      arena.ruleId === 'absorber_walls'
        ? 'rgba(99, 102, 241, 0.14)'
        : arena.ruleId === 'overload_zones'
          ? 'rgba(234, 88, 12, 0.14)'
          : arena.ruleId === 'fragile_walls'
            ? 'rgba(180, 83, 9, 0.14)'
            : arena.ruleId === 'one_way_portals'
              ? 'rgba(8, 145, 178, 0.14)'
              : arena.ruleId === 'boost_pads'
                ? 'rgba(5, 150, 105, 0.14)'
                : arena.ruleId === 'energy_canisters'
                  ? 'rgba(225, 29, 72, 0.14)'
                  : 'rgba(100, 116, 139, 0.12)';
    const badgeBorder =
      arena.ruleId === 'absorber_walls'
        ? 'rgba(99, 102, 241, 0.45)'
        : arena.ruleId === 'overload_zones'
          ? 'rgba(234, 88, 12, 0.45)'
          : arena.ruleId === 'fragile_walls'
            ? 'rgba(180, 83, 9, 0.45)'
            : arena.ruleId === 'one_way_portals'
              ? 'rgba(8, 145, 178, 0.45)'
              : arena.ruleId === 'boost_pads'
                ? 'rgba(5, 150, 105, 0.45)'
                : arena.ruleId === 'energy_canisters'
                  ? 'rgba(225, 29, 72, 0.48)'
                  : 'rgba(100, 116, 139, 0.28)';

    const svgWidth = compact ? 132 : 176;
    const svgHeight = Math.round((svgWidth * maze.height) / maze.width);

    return (
      <div
        className={`arena-preview-card ${compact ? 'compact' : ''}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: compact ? 12 : 16,
          padding: compact ? '10px 14px' : '12px 16px',
          borderRadius: 10,
          background: 'var(--bg-surface)',
          border: `1.5px solid ${isSpecial ? badgeBorder : 'var(--border)'}`,
          boxShadow: isSpecial ? `0 2px 10px ${badgeBg}` : undefined,
          flexWrap: 'wrap',
        }}
      >
        {/* Blueprint SVG Minimap (walls + special rule anchors only; NO spawns/checkpoints) */}
        <div
          style={{
            flexShrink: 0,
            background: '#F4F5F7',
            borderRadius: 6,
            border: '1px solid rgba(58, 61, 66, 0.2)',
            padding: 4,
            lineHeight: 0,
          }}
        >
          <svg
            width={svgWidth}
            height={svgHeight}
            viewBox={`-10 -10 ${maze.width + 20} ${maze.height + 20}`}
            aria-label={`地图预告 #${maze.id} ${maze.name}`}
          >
            {/* Subtle background grid */}
            <rect
              x={0}
              y={0}
              width={maze.width}
              height={maze.height}
              fill="#FFFFFF"
              rx={4}
            />

            {/* Boost Pads */}
            {(arena.boostPads ?? []).map((bp) => (
              <rect
                key={bp.id}
                x={bp.x}
                y={bp.y}
                width={bp.width}
                height={bp.height}
                rx={10}
                fill="rgba(16, 185, 129, 0.28)"
                stroke="#059669"
                strokeWidth={5}
              />
            ))}

            {/* One-Way Portals */}
            {(arena.portals ?? []).map((pt) => (
              <g key={pt.id}>
                <line
                  x1={pt.entry.x}
                  y1={pt.entry.y}
                  x2={pt.exit.x}
                  y2={pt.exit.y}
                  stroke="#0891B2"
                  strokeWidth={6}
                  strokeDasharray="14 10"
                  opacity={0.55}
                />
                <circle
                  cx={pt.entry.x}
                  cy={pt.entry.y}
                  r={pt.radius + 6}
                  fill="rgba(6, 182, 212, 0.28)"
                  stroke="#0891B2"
                  strokeWidth={7}
                />
                <circle
                  cx={pt.exit.x}
                  cy={pt.exit.y}
                  r={pt.radius + 6}
                  fill="rgba(245, 158, 11, 0.24)"
                  stroke="#D97706"
                  strokeWidth={7}
                  strokeDasharray="10 8"
                />
              </g>
            ))}

            {/* Overload Zones */}
            {arena.overloadZones.map((oz) => (
              <g key={oz.id}>
                <circle
                  cx={oz.x}
                  cy={oz.y}
                  r={oz.radius}
                  fill="rgba(234, 88, 12, 0.2)"
                  stroke="#EA580C"
                  strokeWidth={6}
                  strokeDasharray="12 8"
                />
                <circle cx={oz.x} cy={oz.y} r={10} fill="#EA580C" />
              </g>
            ))}

            {/* Energy Canisters */}
            {(arena.energyCanisters ?? []).map((can) => (
              <g key={can.id}>
                <circle
                  cx={can.x}
                  cy={can.y}
                  r={38}
                  fill="rgba(225, 29, 72, 0.12)"
                  stroke="#E11D48"
                  strokeWidth={4}
                  strokeDasharray="10 8"
                />
                <circle cx={can.x} cy={can.y} r={16} fill="#1E293B" stroke="#F43F5E" strokeWidth={5} />
                <circle cx={can.x} cy={can.y} r={6} fill="#FB7185" />
              </g>
            ))}

            {/* Classic walls */}
            <g stroke="#475569" strokeWidth={10} strokeLinecap="square">
              {maze.walls.map((w) =>
                absorberSet.has(w.id) || fragileSet.has(w.id) ? null : (
                  <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />
                ),
              )}
            </g>

            {/* Absorber walls */}
            {arena.absorberWallIds.length > 0 && (
              <g stroke="#4F46E5" strokeWidth={15} strokeLinecap="square">
                {maze.walls.map((w) =>
                  absorberSet.has(w.id) ? (
                    <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />
                  ) : null,
                )}
              </g>
            )}

            {/* Fragile walls */}
            {fragileSet.size > 0 && (
              <g stroke="#D97706" strokeWidth={15} strokeDasharray="16 10" strokeLinecap="square">
                {maze.walls.map((w) =>
                  fragileSet.has(w.id) ? (
                    <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} />
                  ) : null,
                )}
              </g>
            )}
          </svg>
        </div>

        {/* Textual Rule Briefing */}
        <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11.5,
                fontWeight: 800,
                color: 'var(--text-muted)',
                letterSpacing: '0.04em',
              }}
            >
              <MapIcon size={13} color={meta.accentColor} />
              {labelPrefix ?? `R${arena.announcedForRound} 战场预告`}
            </span>
            <strong style={{ fontSize: compact ? 14 : 15.5, color: 'var(--text-main)' }}>
              #{arena.mazeId} {arena.mazeName}
            </strong>
            {arena.terrainLabel && (
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                {arena.terrainLabel}
              </span>
            )}
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11.5,
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: 999,
                background: badgeBg,
                border: `1px solid ${badgeBorder}`,
                color: meta.accentColor,
              }}
            >
              {arena.ruleId === 'absorber_walls' && <ShieldOff size={12} />}
              {arena.ruleId === 'overload_zones' && <Zap size={12} />}
              {arena.ruleId === 'fragile_walls' && <Hammer size={12} />}
              {arena.ruleId === 'one_way_portals' && <Orbit size={12} />}
              {arena.ruleId === 'boost_pads' && <FastForward size={12} />}
              {arena.ruleId === 'energy_canisters' && <Flame size={12} />}
              {arena.ruleName}
            </span>
          </div>

          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            {arena.ruleSummary}
          </div>

          {!compact && (
            <div style={{ fontSize: 11.5, color: isSpecial ? meta.accentColor : 'var(--text-muted)', fontWeight: 700 }}>
              策略提示：{arena.tacticalTip}
              {isSpecial && (
                <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginLeft: 8 }}>
                  （整备阶段公开出生点，打卡点开战后刷新）
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
);
