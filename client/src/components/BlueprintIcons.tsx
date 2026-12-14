import React from 'react';
import type { AttrKey, BadgeId, BadgeTier, BrainStrategy } from '@tank-war/shared';

interface IconProps {
  size?: number;
  color?: string;
  className?: string;
}

/**
 * 10-Attribute Blueprint Primary Glyphs (crisp at 16px & 24px).
 */
export const AttrIcon: React.FC<IconProps & { attr: AttrKey }> = React.memo(
  ({ attr, size = 16, color = 'currentColor', className }) => {
    const common = {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'square' as const,
      strokeLinejoin: 'miter' as const,
      className,
      'aria-hidden': true,
    };

    switch (attr) {
      case 'firepower': // Cannon muzzle + blast flare
        return (
          <svg {...common}>
            <rect x="3" y="9" width="11" height="6" />
            <path d="M14 10h4v4h-4" />
            <path d="M19 6l2 2M20 12h2M19 18l2-2" />
          </svg>
        );
      case 'ballistics': // Ricochet polyline off wall
        return (
          <svg {...common}>
            <line x1="3" y1="5" x2="21" y2="5" strokeWidth="2.4" />
            <polyline points="4,18 12,7 20,16" />
            <polyline points="17,16 20,16 20,13" />
          </svg>
        );
      case 'fireRate': // Triple stacked shells / magazine
        return (
          <svg {...common}>
            <path d="M5 19v-8l2-3 2 3v8H5z" />
            <path d="M10 17V9l2-3 2 3v8h-4z" />
            <path d="M15 19v-8l2-3 2 3v8h-4z" />
          </svg>
        );
      case 'mobility': // Tank treads + forward chevron
        return (
          <svg {...common}>
            <rect x="3" y="6" width="18" height="4" rx="1.5" />
            <rect x="3" y="14" width="18" height="4" rx="1.5" />
            <polyline points="10,11 13,12 10,13" />
            <line x1="7" y1="6" x2="7" y2="10" />
            <line x1="12" y1="6" x2="12" y2="10" />
            <line x1="17" y1="6" x2="17" y2="10" />
            <line x1="7" y1="14" x2="7" y2="18" />
            <line x1="12" y1="14" x2="12" y2="18" />
            <line x1="17" y1="14" x2="17" y2="18" />
          </svg>
        );
      case 'armor': // Chamfered armor plate with center bolt
        return (
          <svg {...common}>
            <polygon points="12,3 20,6.5 19,15 12,21 5,15 4,6.5" />
            <line x1="12" y1="7" x2="12" y2="16" />
            <line x1="8.5" y1="11" x2="15.5" y2="11" />
          </svg>
        );
      case 'tactics': // Tactical checkpoint pennant flag
        return (
          <svg {...common}>
            <line x1="6" y1="4" x2="6" y2="20" />
            <polygon points="6,5 19,8.5 6,13" fill={color} fillOpacity="0.18" />
            <line x1="3" y1="20" x2="11" y2="20" />
          </svg>
        );
      case 'precision': // Crosshair reticle
        return (
          <svg {...common}>
            <circle cx="12" cy="12" r="6.5" />
            <line x1="12" y1="2.5" x2="12" y2="6.5" />
            <line x1="12" y1="17.5" x2="12" y2="21.5" />
            <line x1="2.5" y1="12" x2="6.5" y2="12" />
            <line x1="17.5" y1="12" x2="21.5" y2="12" />
            <circle cx="12" cy="12" r="1.5" fill={color} stroke="none" />
          </svg>
        );
      case 'emp': // Electromagnetic coil + surge bolt
        return (
          <svg {...common}>
            <circle cx="12" cy="12" r="8" strokeDasharray="4 2.5" />
            <polyline points="13,6.5 9.5,12.5 13,12.5 11,17.5" />
          </svg>
        );
      case 'engineering': // Hex nut / riveted engineering turret node
        return (
          <svg {...common}>
            <polygon points="12,3 19.5,7.5 19.5,16.5 12,21 4.5,16.5 4.5,7.5" />
            <circle cx="12" cy="12" r="3" />
            <line x1="12" y1="3" x2="12" y2="6" />
            <line x1="12" y1="18" x2="12" y2="21" />
          </svg>
        );
      case 'sustain': // Recovery droplet with inner cross
        return (
          <svg {...common}>
            <path d="M12 3.5C12 3.5 6 10.2 6 14.5a6 6 0 0 0 12 0C18 10.2 12 3.5 12 3.5z" fill={color} fillOpacity="0.16" />
            <line x1="12" y1="11.5" x2="12" y2="17" />
            <line x1="9.2" y1="14.2" x2="14.8" y2="14.2" />
          </svg>
        );
    }
  },
);

/**
 * Distinct geometric silhouette for each of the 30 Badges, framed by Tier geometry:
 * - bronze: single chamfered octagonal frame
 * - silver: double-bevel frame
 * - hof: crowned purple prestige crest
 */
export const BadgeIcon: React.FC<{
  badgeId: BadgeId;
  tier: BadgeTier;
  unlocked?: boolean;
  size?: number;
  className?: string;
}> = React.memo(({ badgeId, tier, unlocked = true, size = 18, className }) => {
  const palette = unlocked
    ? tier === 'hof'
      ? { stroke: '#6d28d9', bg: 'rgba(124, 58, 237, 0.14)', fg: '#5b21b6' }
      : tier === 'silver'
        ? { stroke: '#334155', bg: 'rgba(71, 85, 105, 0.12)', fg: '#1e293b' }
        : { stroke: '#b45309', bg: 'rgba(180, 83, 9, 0.13)', fg: '#92400e' }
    : { stroke: '#a1a1aa', bg: 'rgba(161, 161, 170, 0.08)', fg: '#71717a' };

  const renderGlyph = () => {
    const s = palette.fg;
    switch (badgeId) {
      // 1. Firepower
      case 'armor_piercing': // Wedge shell piercing plate
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <line x1="14.5" y1="6.5" x2="14.5" y2="17.5" strokeWidth="2.2" />
            <polygon points="6.5,12 12,9 12,15" fill={s} />
            <line x1="12" y1="12" x2="18.5" y2="12" />
          </g>
        );
      case 'he_splash': // Blast core + flying fragments
        return (
          <g stroke={s} strokeWidth="1.7" fill="none">
            <circle cx="12" cy="12" r="2.6" fill={s} />
            <path d="M12 6.5v2.2M12 15.3v2.2M6.5 12h2.2M15.3 12h2.2M8 8l1.6 1.6M14.4 14.4L16 16M16 8l-1.6 1.6M8 16l1.6-1.6" />
          </g>
        );
      case 'wall_breaker': // Shattered wall + arrow through gap
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <line x1="12" y1="6" x2="12" y2="9.2" strokeWidth="2.4" />
            <line x1="12" y1="14.8" x2="12" y2="18" strokeWidth="2.4" />
            <line x1="6" y1="12" x2="17.5" y2="12" />
            <polyline points="14.8,9.5 17.8,12 14.8,14.5" />
          </g>
        );

      // 2. Ballistics
      case 'geometry_master': // Mirror wall + exact incidence/reflection
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <line x1="6.5" y1="7.5" x2="17.5" y2="7.5" strokeWidth="2.2" />
            <polyline points="7,16.5 12,8.5 17,16.5" />
            <line x1="12" y1="8.5" x2="12" y2="14.5" strokeDasharray="1.8 1.8" strokeWidth="1.2" />
          </g>
        );
      case 'ricochet_amp': // 3-segment escalating bounce polyline
        return (
          <g stroke={s} fill="none">
            <line x1="6.5" y1="16" x2="10" y2="8.5" strokeWidth="1.3" />
            <line x1="10" y1="8.5" x2="13.8" y2="15.5" strokeWidth="2.0" />
            <line x1="13.8" y1="15.5" x2="17.8" y2="8" strokeWidth="2.8" />
          </g>
        );
      case 'magnetic_curve': // U-magnet + curved trail
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <path d="M14.5 7.5v4.2a2.5 2.5 0 0 1-5 0V7.5" />
            <path d="M6.5 16.5c2.5 0 4.5-1.4 5.5-3.4" strokeDasharray="2 1.5" />
            <circle cx="12" cy="14" r="1.4" fill={s} stroke="none" />
          </g>
        );

      // 3. Fire Rate
      case 'double_burst': // Twin tandem shells
        return (
          <g stroke={s} strokeWidth="1.7" fill="none">
            <rect x="6.5" y="9" width="5.5" height="2.6" rx="1.2" fill={s} />
            <rect x="12" y="13" width="5.5" height="2.6" rx="1.2" fill={s} />
          </g>
        );
      case 'fan_barrage': // 3-way fan spread
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <line x1="7" y1="12" x2="17.5" y2="12" />
            <line x1="7" y1="12" x2="16.5" y2="7.5" />
            <line x1="7" y1="12" x2="16.5" y2="16.5" />
            <circle cx="7" cy="12" r="1.4" fill={s} stroke="none" />
          </g>
        );
      case 'frenzy_reaper': // Full clip + flame crest
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <path d="M12 6.2c2.2 2.2 3.8 4.2 3.8 6.5a3.8 3.8 0 0 1-7.6 0c0-1.6 1-3 2-4.2 0 1.4.8 2 1.3 2 .4-1.5.5-2.8.5-4.3z" fill={s} fillOpacity="0.22" />
            <line x1="8" y1="17.5" x2="16" y2="17.5" strokeWidth="2.1" />
          </g>
        );

      // 4. Mobility
      case 'nimble_evade': // Sidestep arrow dodging shell
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <circle cx="8" cy="15.5" r="1.8" fill={s} stroke="none" />
            <path d="M8.5 11.5c1.5-2.5 4.2-3.5 8-3.5" />
            <polyline points="14.2,6.2 16.8,8 14.2,9.8" />
          </g>
        );
      case 'tactical_dash': // Dual forward dash chevrons
        return (
          <g stroke={s} strokeWidth="2" fill="none">
            <polyline points="7.5,8 11.5,12 7.5,16" />
            <polyline points="12.5,8 16.5,12 12.5,16" />
          </g>
        );
      case 'phantom_step': // Offset ghost silhouette
        return (
          <g stroke={s} strokeWidth="1.65" fill="none">
            <rect x="6.5" y="9" width="6.5" height="6" strokeDasharray="2 1.5" opacity="0.55" />
            <rect x="11" y="9" width="6.5" height="6" fill={s} fillOpacity="0.18" />
          </g>
        );

      // 5. Armor
      case 'blast_liner': // Rebound shell blocked by curved liner
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <path d="M14.5 7a5.5 5.5 0 0 0 0 10" />
            <polyline points="7,9.5 11,12 7,14.5" />
          </g>
        );
      case 'regen_shield': // Shield + repair cross
        return (
          <g stroke={s} strokeWidth="1.7" fill="none">
            <path d="M12 6.2l5 2v4.3c0 2.6-2 4.3-5 5.3-3-1-5-2.7-5-5.3V8.2l5-2z" />
            <line x1="12" y1="9.5" x2="12" y2="14.5" />
            <line x1="9.5" y1="12" x2="14.5" y2="12" />
          </g>
        );
      case 'unyielding_bastion': // Cracked shield with bold "1" core
        return (
          <g stroke={s} strokeWidth="1.6" fill="none">
            <path d="M12 6l5.2 2.2v4.3c0 2.8-2.1 4.6-5.2 5.7-3.1-1.1-5.2-2.9-5.2-5.7V8.2L12 6z" />
            <path d="M11 10.2l1.2-1v5.6M10.5 14.8h3" strokeWidth="1.9" />
          </g>
        );

      // 6. Tactics
      case 'fast_hack': // Accelerating progress ring + fast ticks
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <path d="M12 6.8a5.2 5.2 0 1 1-4.8 7.2" />
            <polyline points="10.5,10 13.5,12 10.5,14" />
          </g>
        );
      case 'optical_camo': // Half-dashed stealth hull
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <path d="M7.5 15.5V8.5h4.5v7H7.5z" fill={s} fillOpacity="0.22" />
            <path d="M12 8.5h4.5v7H12" strokeDasharray="2 1.8" />
          </g>
        );
      case 'prophet_bounty': // Eye + diamond star
        return (
          <g stroke={s} strokeWidth="1.7" fill="none">
            <path d="M6.2 12c1.6-2.8 3.6-4 5.8-4s4.2 1.2 5.8 4c-1.6 2.8-3.6 4-5.8 4s-4.2-1.2-5.8-4z" />
            <polygon points="12,10 13.8,12 12,14 10.2,12" fill={s} stroke="none" />
          </g>
        );

      // 7. Precision
      case 'steady_aim': // Level horizon + locked dot
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <line x1="6" y1="12" x2="18" y2="12" />
            <line x1="12" y1="7.5" x2="12" y2="16.5" />
            <circle cx="12" cy="12" r="2.2" fill={s} stroke="none" />
          </g>
        );
      case 'weakpoint_crit': // Bullseye with crit crack
        return (
          <g stroke={s} strokeWidth="1.7" fill="none">
            <circle cx="12" cy="12" r="4.8" />
            <polyline points="9.5,14.5 11.8,11.5 13.5,13 16,8.5" strokeWidth="1.9" />
          </g>
        );
      case 'piercing_sniper': // Beam piercing dual targets
        return (
          <g stroke={s} strokeWidth="1.7" fill="none">
            <circle cx="9.8" cy="12" r="2.5" />
            <circle cx="14.8" cy="12" r="2.5" />
            <line x1="5.5" y1="12" x2="19" y2="12" strokeWidth="2.1" />
          </g>
        );

      // 8. EMP
      case 'disrupt_shock': // Broken progress ring + spark
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <path d="M12 6.8a5.2 5.2 0 0 1 5.2 5.2" />
            <path d="M12 17.2a5.2 5.2 0 0 1-5.2-5.2" />
            <polyline points="12.5,9.5 10.5,12.2 13,12.2 11.2,14.8" />
          </g>
        );
      case 'emp_field': // Concentric field rings
        return (
          <g stroke={s} strokeWidth="1.6" fill="none">
            <circle cx="12" cy="12" r="5.5" strokeDasharray="3 2" />
            <circle cx="12" cy="12" r="2.6" />
          </g>
        );
      case 'overload_pulse': // Silenced muzzle + radial EMP burst
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <circle cx="12" cy="12" r="4.8" />
            <line x1="8.2" y1="8.2" x2="15.8" y2="15.8" />
            <line x1="12" y1="5.8" x2="12" y2="7.2" />
            <line x1="12" y1="16.8" x2="12" y2="18.2" />
          </g>
        );

      // 9. Engineering
      case 'proximity_mine': // 3-prong landmine
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <circle cx="12" cy="12.5" r="3.4" fill={s} fillOpacity="0.2" />
            <line x1="12" y1="6.5" x2="12" y2="9.1" />
            <line x1="7" y1="15.5" x2="9.2" y2="14.1" />
            <line x1="17" y1="15.5" x2="14.8" y2="14.1" />
          </g>
        );
      case 'orbit_shield': // Orbiting curved shield segment
        return (
          <g stroke={s} strokeWidth="1.8" fill="none">
            <circle cx="12" cy="12" r="2" fill={s} stroke="none" />
            <path d="M7.5 8.5a6 6 0 0 1 9 0" strokeWidth="2.3" />
            <circle cx="12" cy="12" r="5.5" strokeDasharray="2 2.5" strokeWidth="1.2" opacity="0.6" />
          </g>
        );
      case 'mini_turret': // Tripod sentry turret
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <rect x="8.5" y="7.5" width="5.5" height="4.5" />
            <line x1="14" y1="9.7" x2="18" y2="9.7" strokeWidth="2.1" />
            <line x1="11.2" y1="12" x2="8" y2="17" />
            <line x1="11.2" y1="12" x2="14.5" y2="17" />
          </g>
        );

      // 10. Sustain
      case 'blood_harvest': // Recovery droplet + return arrow
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <path d="M12 6.8C12 6.8 8 11 8 13.8a4 4 0 0 0 8 0C16 11 12 6.8 12 6.8z" fill={s} fillOpacity="0.22" />
            <line x1="12" y1="11.2" x2="12" y2="15.2" />
            <line x1="10" y1="13.2" x2="14" y2="13.2" />
          </g>
        );
      case 'overheal_siphon': // Overflowing shield rim
        return (
          <g stroke={s} strokeWidth="1.75" fill="none">
            <path d="M12 7l4.6 1.8v3.6c0 2.3-1.8 3.9-4.6 4.8-2.8-.9-4.6-2.5-4.6-4.8V8.8L12 7z" />
            <path d="M8.5 11.8h7" />
            <path d="M9.5 14h5" strokeWidth="1.3" />
          </g>
        );
      case 'blood_surge': // ECG heartbeat surge
        return (
          <g stroke={s} strokeWidth="1.85" fill="none">
            <polyline points="6,12.5 9,12.5 10.6,8.2 13,16 14.8,11 18,11" />
          </g>
        );
    }
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {/* Tier Frame Geometry */}
      {tier === 'bronze' && (
        <polygon
          points="5,2 19,2 22,5 22,19 19,22 5,22 2,19 2,5"
          fill={palette.bg}
          stroke={palette.stroke}
          strokeWidth="1.6"
        />
      )}
      {tier === 'silver' && (
        <>
          <polygon
            points="5.5,1.8 18.5,1.8 22.2,5.5 22.2,18.5 18.5,22.2 5.5,22.2 1.8,18.5 1.8,5.5"
            fill={palette.bg}
            stroke={palette.stroke}
            strokeWidth="1.6"
          />
          <polygon
            points="7,4 17,4 20,7 20,17 17,20 7,20 4,17 4,7"
            fill="none"
            stroke={palette.stroke}
            strokeWidth="0.9"
            opacity="0.55"
          />
        </>
      )}
      {tier === 'hof' && (
        <>
          <polygon
            points="8,1.5 12,3.4 16,1.5 21.5,5.5 22.2,16.5 12,22.5 1.8,16.5 2.5,5.5"
            fill={palette.bg}
            stroke={palette.stroke}
            strokeWidth="1.75"
          />
          {unlocked && (
            <line
              x1="7"
              y1="4.8"
              x2="17"
              y2="4.8"
              stroke="#a855f7"
              strokeWidth="1.1"
              opacity="0.7"
            />
          )}
        </>
      )}
      {renderGlyph()}
    </svg>
  );
});

/**
 * 5 Brain Strategy Group Icons.
 */
export const StrategyIcon: React.FC<IconProps & { field: keyof BrainStrategy }> = React.memo(
  ({ field, size = 14, color = 'currentColor', className }) => {
    const common = {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'square' as const,
      strokeLinejoin: 'miter' as const,
      className,
      'aria-hidden': true,
    };

    switch (field) {
      case 'primaryGoal':
        return (
          <svg {...common}>
            <line x1="6" y1="4" x2="6" y2="20" />
            <polygon points="6,5 19,8.5 6,13" />
          </svg>
        );
      case 'engageStance':
        return (
          <svg {...common}>
            <rect x="3" y="6" width="18" height="3.5" rx="1" />
            <rect x="3" y="14.5" width="18" height="3.5" rx="1" />
            <line x1="8" y1="12" x2="16" y2="12" />
          </svg>
        );
      case 'targetPriority':
        return (
          <svg {...common}>
            <circle cx="12" cy="12" r="6" />
            <line x1="12" y1="3" x2="12" y2="7" />
            <line x1="12" y1="17" x2="12" y2="21" />
            <line x1="3" y1="12" x2="7" y2="12" />
            <line x1="17" y1="12" x2="21" y2="12" />
          </svg>
        );
      case 'lowHpReaction':
        return (
          <svg {...common}>
            <polyline points="3,13 7.5,13 10,6.5 13.5,17.5 16,11.5 21,11.5" />
          </svg>
        );
      case 'teamSynergy':
        return (
          <svg {...common}>
            <polygon points="12,5 19,17 5,17" />
            <circle cx="12" cy="13" r="1.5" fill={color} stroke="none" />
          </svg>
        );
    }
  },
);

export const StreakFireIcon: React.FC<IconProps> = React.memo(({ size = 14, color = '#ea580c', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 2.5C15.5 6.4 18 9.2 18 13.4a6 6 0 0 1-12 0c0-2.5 1.4-4.7 3.1-6.5.2 2 1.2 3 2.1 3.1.5-2.2.8-4.4.8-7.5z"
      fill={color}
      fillOpacity="0.22"
      stroke={color}
      strokeWidth="2"
      strokeLinejoin="miter"
    />
    <path d="M12 11.5c1.3 1.4 2 2.5 2 3.8a2 2 0 1 1-4 0c0-1.3.7-2.4 2-3.8z" fill={color} />
  </svg>
));

export const StreakIceIcon: React.FC<IconProps> = React.memo(({ size = 14, color = '#2563eb', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <polygon
      points="12,2.5 18.5,8.5 16,20.5 8,20.5 5.5,8.5"
      fill={color}
      fillOpacity="0.16"
      stroke={color}
      strokeWidth="2"
    />
    <polyline points="12,6 10.5,11.5 13.5,14 11.5,18" stroke={color} strokeWidth="1.6" />
  </svg>
));

export const RespecTicketIcon: React.FC<IconProps> = React.memo(({ size = 15, color = '#6d28d9', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4V7z"
      fill={color}
      fillOpacity="0.14"
      stroke={color}
      strokeWidth="1.9"
    />
    <line x1="9" y1="7" x2="9" y2="17" stroke={color} strokeWidth="1.4" strokeDasharray="2 2" />
    <path d="M13 10.2a2.6 2.6 0 1 1-.6 3.5" stroke={color} strokeWidth="1.7" />
    <polyline points="12.2,9.2 13.4,10.2 12.1,11.2" stroke={color} strokeWidth="1.6" />
  </svg>
));

export const MvpCrownIcon: React.FC<IconProps> = React.memo(({ size = 15, color = '#d97706', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <polygon
      points="3,17 5,7 9.5,11.5 12,5.5 14.5,11.5 19,7 21,17"
      fill={color}
      fillOpacity="0.22"
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="miter"
    />
    <line x1="4" y1="20" x2="20" y2="20" stroke={color} strokeWidth="2.1" />
  </svg>
));

export const SvpStarIcon: React.FC<IconProps> = React.memo(({ size = 15, color = '#7c3aed', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <polygon
      points="12,3 14.8,8.8 21,9.6 16.4,14 17.6,20.2 12,17.2 6.4,20.2 7.6,14 3,9.6 9.2,8.8"
      fill={color}
      fillOpacity="0.18"
      stroke={color}
      strokeWidth="1.8"
      strokeLinejoin="miter"
    />
    <circle cx="12" cy="12.3" r="1.7" fill={color} />
  </svg>
));

export const GoldenDiamondIcon: React.FC<IconProps> = React.memo(({ size = 14, color = '#d97706', className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <polygon
      points="12,2.5 21.5,12 12,21.5 2.5,12"
      fill="#fef08a"
      stroke={color}
      strokeWidth="2"
    />
    <polygon points="12,7 17,12 12,17 7,12" fill={color} />
  </svg>
));

/**
 * Top-down Blueprint Mini Tank SVG (replaces generic color dots in Lobby, Roster, BuildCards & Champion Hero).
 */
export const MiniTankSvg: React.FC<{
  color: string;
  size?: number;
  label?: string;
  angleDeg?: number;
  isBot?: boolean;
  className?: string;
}> = React.memo(({ color, size = 34, label, angleDeg = 0, isBot = false, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    className={className}
    aria-hidden="true"
    style={{ flexShrink: 0 }}
  >
    <g transform={`rotate(${angleDeg} 20 20)`}>
      {/* Treads */}
      <rect x="6" y="7" width="24" height="5.5" rx="1.5" fill="#27272a" stroke="#18181b" strokeWidth="1.2" />
      <rect x="6" y="27.5" width="24" height="5.5" rx="1.5" fill="#27272a" stroke="#18181b" strokeWidth="1.2" />
      {/* Tread cleats */}
      <line x1="11" y1="7.5" x2="11" y2="12" stroke="#52525b" strokeWidth="1.1" />
      <line x1="17" y1="7.5" x2="17" y2="12" stroke="#52525b" strokeWidth="1.1" />
      <line x1="23" y1="7.5" x2="23" y2="12" stroke="#52525b" strokeWidth="1.1" />
      <line x1="11" y1="28" x2="11" y2="32.5" stroke="#52525b" strokeWidth="1.1" />
      <line x1="17" y1="28" x2="17" y2="32.5" stroke="#52525b" strokeWidth="1.1" />
      <line x1="23" y1="28" x2="23" y2="32.5" stroke="#52525b" strokeWidth="1.1" />

      {/* Chamfered Hull */}
      <polygon
        points="9,11.5 27,11.5 30,14.5 30,25.5 27,28.5 9,28.5 7,26.5 7,13.5"
        fill={color}
        stroke="#18181b"
        strokeWidth="1.5"
      />
      {/* Rear engine vents */}
      <line x1="10" y1="15.5" x2="10" y2="24.5" stroke="#18181b" strokeWidth="1.2" opacity="0.45" />
      <line x1="12.5" y1="15.5" x2="12.5" y2="24.5" stroke="#18181b" strokeWidth="1.2" opacity="0.45" />

      {/* Gun Barrel */}
      <rect x="22" y="18" width="14.5" height="4" rx="1" fill="#18181b" />
      <rect x="33.5" y="17.2" width="3.2" height="5.6" rx="0.8" fill={color} stroke="#18181b" strokeWidth="1.1" />

      {/* Turret Hatch */}
      <circle cx="19.5" cy="20" r="6" fill={color} stroke="#18181b" strokeWidth="1.5" />
      <circle
        cx="19.5"
        cy="20"
        r="3.2"
        fill={isBot ? 'rgba(24,24,27,0.3)' : 'rgba(255,255,255,0.28)'}
        stroke="#18181b"
        strokeWidth="1"
      />
    </g>
    {label && (
      <g>
        <rect x="1" y="27" width="15" height="11" rx="2" fill="#18181b" fillOpacity="0.88" />
        <text
          x="8.5"
          y="34.8"
          textAnchor="middle"
          fontSize="7.5"
          fontWeight="800"
          fontFamily="var(--bp-mono)"
          fill="#ffffff"
        >
          {label}
        </text>
      </g>
    )}
  </svg>
));
