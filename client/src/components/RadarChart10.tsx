import React from 'react';
import {
  ATTR_KEYS,
  ATTRIBUTES_META,
  type Attributes,
  GAME_CONSTANTS,
} from '@tank-war/shared';

interface RadarChart10Props {
  attributes: Attributes;
  previewAttributes?: Attributes | null;
  archetypeTitle?: string;
  unlockedBadgesCount?: number;
}

const SIZE = 264;
const CX = SIZE / 2;
const CY = SIZE / 2;
const MAX_R = 88;
const RINGS = [3, 6, 9] as const;

function polarPoint(index: number, total: number, value: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / total;
  const r = (Math.max(0, Math.min(GAME_CONSTANTS.MAX_ATTR_LEVEL, value)) / GAME_CONSTANTS.MAX_ATTR_LEVEL) * MAX_R;
  return {
    x: CX + Math.cos(angle) * r,
    y: CY + Math.sin(angle) * r,
  };
}

function buildPolygonPoints(attrs: Attributes): string {
  const n = ATTR_KEYS.length;
  return ATTR_KEYS.map((k, idx) => {
    const pt = polarPoint(idx, n, attrs[k] ?? 0);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

function buildRingPoints(level: number): string {
  const n = ATTR_KEYS.length;
  return ATTR_KEYS.map((_, idx) => {
    const pt = polarPoint(idx, n, level);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

export const RadarChart10: React.FC<RadarChart10Props> = ({
  attributes,
  previewAttributes,
  archetypeTitle,
  unlockedBadgesCount = 0,
}) => {
  const n = ATTR_KEYS.length;
  const valuePoints = buildPolygonPoints(attributes);
  const previewPoints = previewAttributes ? buildPolygonPoints(previewAttributes) : null;

  return (
    <div className="radar-card-wrap">
      <div className="radar-header-row">
        <span className="radar-title">十维构筑雷达</span>
        {archetypeTitle && (
          <span className="radar-arch-pill">
            {archetypeTitle} · {unlockedBadgesCount}章
          </span>
        )}
      </div>

      <svg
        className="radar-svg"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label="十维属性雷达图"
      >
        {/* Outer max-10 frame */}
        <polygon
          points={buildRingPoints(10)}
          fill="rgba(24, 24, 27, 0.025)"
          stroke="rgba(24, 24, 27, 0.14)"
          strokeWidth="1"
        />

        {/* 3 / 6 / 9 badge threshold rings */}
        {RINGS.map((lvl) => {
          const stroke =
            lvl === 9
              ? 'rgba(124, 58, 237, 0.42)'
              : lvl === 6
                ? 'rgba(71, 85, 105, 0.36)'
                : 'rgba(180, 83, 9, 0.34)';
          return (
            <polygon
              key={lvl}
              points={buildRingPoints(lvl)}
              fill="none"
              stroke={stroke}
              strokeWidth={lvl === 9 ? 1.15 : 1}
              strokeDasharray="3 3"
            />
          );
        })}

        {/* 10 radial axes */}
        {ATTR_KEYS.map((k, idx) => {
          const outer = polarPoint(idx, n, 10);
          return (
            <line
              key={k}
              x1={CX}
              y1={CY}
              x2={outer.x}
              y2={outer.y}
              stroke="rgba(24, 24, 27, 0.1)"
              strokeWidth="1"
            />
          );
        })}

        {/* Threshold scale labels along top-right axis */}
        {RINGS.map((lvl) => {
          const pt = polarPoint(0, n, lvl);
          return (
            <text
              key={`lbl-${lvl}`}
              x={pt.x + 5}
              y={pt.y + 3}
              fontSize="8.5"
              fontWeight="700"
              fontFamily="var(--bp-mono)"
              fill={lvl === 9 ? '#6d28d9' : lvl === 6 ? '#475569' : '#b45309'}
            >
              {lvl}
            </text>
          );
        })}

        {/* Hover preview polygon */}
        {previewPoints && (
          <polygon
            points={previewPoints}
            fill="rgba(217, 68, 13, 0.1)"
            stroke="#d9440d"
            strokeWidth="1.4"
            strokeDasharray="3 2"
          />
        )}

        {/* Active attributes polygon (and radial bars when sparse <=2 non-zero dims) */}
        {ATTR_KEYS.filter((k) => (attributes[k] ?? 0) > 0).length <= 2 ? (
          <g>
            {ATTR_KEYS.map((k, idx) => {
              const val = attributes[k] ?? 0;
              if (val <= 0) return null;
              const pt = polarPoint(idx, n, val);
              const meta = ATTRIBUTES_META[k];
              return (
                <line
                  key={`spoke-${k}`}
                  x1={CX}
                  y1={CY}
                  x2={pt.x}
                  y2={pt.y}
                  stroke={val >= 9 ? '#7c3aed' : meta.color}
                  strokeWidth={val >= 9 ? 5.5 : 4.2}
                  strokeLinecap="round"
                  opacity={0.82}
                  style={{ transition: 'opacity 180ms ease, stroke 180ms ease' }}
                />
              );
            })}
          </g>
        ) : (
          <polygon
            points={valuePoints}
            fill="rgba(217, 68, 13, 0.22)"
            stroke="#d9440d"
            strokeWidth="2"
            strokeLinejoin="round"
            style={{ transition: 'opacity 180ms ease, stroke 180ms ease' }}
          />
        )}

        {/* Vertex dots + Axis labels */}
        {ATTR_KEYS.map((k, idx) => {
          const meta = ATTRIBUTES_META[k];
          const val = attributes[k] ?? 0;
          const pt = polarPoint(idx, n, val);
          const angle = -Math.PI / 2 + (idx * Math.PI * 2) / n;
          const lblR = MAX_R + 22;
          const lx = CX + Math.cos(angle) * lblR;
          const ly = CY + Math.sin(angle) * lblR;
          const textAnchor =
            Math.abs(Math.cos(angle)) < 0.18
              ? 'middle'
              : Math.cos(angle) > 0
                ? 'start'
                : 'end';

          return (
            <g key={`v-${k}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={val >= 9 ? 3.8 : val >= 3 ? 3.1 : 2.2}
                fill={val >= 9 ? '#7c3aed' : val > 0 ? meta.color : '#a1a1aa'}
                stroke="#ffffff"
                strokeWidth="1"
              />
              <text
                x={lx}
                y={ly - 2}
                textAnchor={textAnchor}
                dominantBaseline="central"
                fontSize="10.5"
                fontWeight="800"
                fill={val > 0 ? meta.color : '#52525b'}
              >
                {meta.name}
                <tspan
                  dx="2.5"
                  fontSize="9.5"
                  fontFamily="var(--bp-mono)"
                  fill={val >= 9 ? '#6d28d9' : val > 0 ? '#18181b' : '#71717a'}
                >
                  {val}
                </tspan>
              </text>
            </g>
          );
        })}
      </svg>

      <div className="radar-legend-row">
        <span><i style={{ background: '#b45309' }} />3 铜</span>
        <span><i style={{ background: '#475569' }} />6 银</span>
        <span><i style={{ background: '#7c3aed' }} />9 紫</span>
      </div>
    </div>
  );
};
