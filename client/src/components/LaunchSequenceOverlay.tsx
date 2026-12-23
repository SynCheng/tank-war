import React, { useEffect, useState } from 'react';
import { getPosterOrDefault, TEAM_META, type RoomStatePayload } from '@tank-war/shared';
import clsx from 'clsx';

const LAUNCH_STAGGER_MS = [0, 42, 80, 112, 140, 164, 184, 200] as const;

interface LaunchSequenceOverlayProps {
  room: RoomStatePayload;
}

/**
 * 1.5s pre-match launch feedback sequence (Section 2.1):
 * Posters light up sequentially -> team emblems converge -> progress bar fills into Round 1 map.
 * Does NOT consume Round 1 prep timer; reconnect skips cleanly into live phase.
 */
export const LaunchSequenceOverlay: React.FC<LaunchSequenceOverlayProps> = ({ room }) => {
  const [progress, setProgress] = useState(0);
  const [stalled, setStalled] = useState(false);
  const [failedPosters, setFailedPosters] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const startMs = performance.now();
    const durationMs = Math.max(400, room.phaseEndsAt - Date.now());
    setStalled(false);
    let raf = 0;

    const stallTimer = window.setTimeout(() => {
      setStalled(true);
    }, durationMs + 600);

    const tick = (now: number) => {
      const elapsed = now - startMs;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      setProgress(pct);
      if (pct < 100) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(stallTimer);
    };
  }, [room.phaseEndsAt]);

  const participants = room.players.filter((p) => p.isBot || p.connected);

  return (
    <div className="launch-overlay" role="status" aria-live="polite">
      <div className="launch-header">
        <div className="launch-kicker">DEPLOYING SQUAD · ROUND 01</div>
        <h2 className="launch-title">全员出战 · 正在切入首轮战场</h2>
      </div>

      <div className="launch-poster-strip">
        {participants.map((p, idx) => {
          const poster = getPosterOrDefault(p.posterId);
          const teamMeta =
            room.config.mode === 'team' && p.teamId !== null ? TEAM_META[p.teamId] : null;
          const borderColor = teamMeta?.color ?? p.color;
          const teamLetter =
            room.config.mode === 'team' && p.teamId !== null
              ? String.fromCharCode(65 + p.teamId)
              : null;

          return (
            <div
              key={p.id}
              className={clsx('launch-poster-tile', { self: p.id === room.selfId })}
              style={{
                borderColor,
                animationDelay: `${LAUNCH_STAGGER_MS[idx] ?? 200 + (idx - 7) * 20}ms`,
              }}
            >
              {!failedPosters[p.id] ? (
                <img
                  src={poster.thumbUrl || poster.imageUrl}
                  alt={poster.name}
                  decoding="async"
                  onError={() => setFailedPosters((prev) => ({ ...prev, [p.id]: true }))}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    objectPosition: `50% ${poster.avatarCropY}%`,
                  }}
                />
              ) : (
                <div
                  className="roster-poster-fallback"
                  style={{ background: borderColor, width: '100%', height: '100%' }}
                >
                  <span>{teamLetter ?? p.name.slice(0, 1)}</span>
                  <small>{poster.name}</small>
                </div>
              )}
              <div className="launch-poster-grad" />
              {teamLetter && (
                <span className="launch-team-badge" style={{ background: borderColor }}>
                  {teamLetter} 队
                </span>
              )}
              <div className="launch-poster-name">
                <span>{p.name}</span>
                {p.id === room.selfId && <span className="launch-self-tag">我</span>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="launch-progress-wrap">
        <div className="launch-progress-track">
          <div className="launch-progress-fill" style={{ transform: `scaleX(${progress / 100})` }} />
        </div>
        <div className="launch-progress-label mono-num">
          {stalled ? '正在同步地图与出生点…' : `出战同步 ${progress}%`}
        </div>
      </div>
    </div>
  );
};
