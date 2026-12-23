import React, { useEffect, useState } from 'react';
import { getPosterOrDefault, TEAM_META } from '@tank-war/shared';
import clsx from 'clsx';

interface PosterAvatarProps {
  posterId?: string | null;
  name: string;
  color: string;
  teamId?: number | null;
  size?: number;
  isDead?: boolean;
  isSelf?: boolean;
  className?: string;
}

/**
 * Square / mini avatar cropped from the player's equipped vertical poster using its focal point.
 * Gracefully falls back to team/player color monogram if image fails to load.
 */
export const PosterAvatar: React.FC<PosterAvatarProps> = React.memo(
  ({ posterId, name, color, teamId, size = 34, isDead = false, isSelf = false, className = '' }) => {
    const [imgFailed, setImgFailed] = useState(false);
    const poster = getPosterOrDefault(posterId);
    const src = poster.thumbUrl || poster.imageUrl;

    useEffect(() => {
      setImgFailed(false);
    }, [src]);
    const teamLetter =
      teamId !== null && teamId !== undefined ? String.fromCharCode(65 + teamId) : null;
    const borderCol =
      teamId !== null && teamId !== undefined ? (TEAM_META[teamId]?.color ?? color) : color;

    return (
      <div
        className={clsx('poster-avatar-wrap', { dead: isDead, self: isSelf }, className)}
        style={{
          width: size,
          height: size,
          borderColor: borderCol,
          background: `${poster.accentColor}22`,
        }}
      >
        {!imgFailed ? (
          <img
            src={src}
            alt={poster.name}
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: `50% ${poster.avatarCropY}%`,
              display: 'block',
            }}
          />
        ) : (
          <span
            className="poster-avatar-fallback"
            style={{ background: borderCol, fontSize: Math.max(11, Math.round(size * 0.42)) }}
          >
            {teamLetter ?? name.slice(0, 1).toUpperCase()}
          </span>
        )}
        {teamLetter && (
          <span
            className="poster-avatar-team-dot"
            style={{ background: borderCol }}
            aria-hidden="true"
          >
            {teamLetter}
          </span>
        )}
      </div>
    );
  },
);
