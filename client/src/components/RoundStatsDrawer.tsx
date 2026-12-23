import React, { useEffect, useMemo, useState } from 'react';
import type { KillCause, RoomStatePayload, RoundSummary } from '@tank-war/shared';
import { ChevronLeft, ChevronRight, Shield, Swords } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import clsx from 'clsx';

import { CAUSES as CAUSE_LABELS } from '../game/review';

interface RoundStatsDrawerProps {
  room: RoomStatePayload;
}

interface StatRow {
  key: string;
  name: string;
  color: string;
  isTeamHeader?: boolean;
  isSelf?: boolean;
  participated: boolean;
  damageDealt: number;
  damageTakenHp: number;
  damageBlockedShield: number;
  damageTakenByCause?: Partial<Record<KillCause, number>>;
}

/**
 * Expandable per-round Damage Dealt / Damage Taken drawer attached to the inner-left edge of the right rank rail (Section 3.3).
 * Expands leftward without blocking CommanderRankRail; Esc or re-click collapses; auto-collapses when entering battle.
 */
export const RoundStatsDrawer: React.FC<RoundStatsDrawerProps> = ({ room }) => {
  const [open, setOpen] = useState(false);
  const [metric, setMetric] = useState<'dealt' | 'taken'>('dealt');
  const [selectedRound, setSelectedRound] = useState<number | null>(null);
  const [focusedRowKey, setFocusedRowKey] = useState<string | null>(null);
  const shouldReduceMotion = Boolean(useReducedMotion());

  const history: RoundSummary[] = useMemo(() => {
    if (room.roundHistory && room.roundHistory.length > 0) return room.roundHistory;
    return room.lastRoundSummary ? [room.lastRoundSummary] : [];
  }, [room.roundHistory, room.lastRoundSummary]);

  // Auto-collapse on battle start so it never obstructs combat
  useEffect(() => {
    if (room.phase === 'battle') {
      setOpen(false);
    }
  }, [room.phase]);

  // Keep selected round synced to latest settled round when new round arrives
  useEffect(() => {
    if (history.length > 0) {
      setSelectedRound(history[history.length - 1].round);
    } else {
      setSelectedRound(null);
    }
  }, [history.length]);

  // Esc closes drawer
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const activeSummary = useMemo(() => {
    if (history.length === 0) return null;
    return history.find((r) => r.round === selectedRound) ?? history[history.length - 1];
  }, [history, selectedRound]);

  const rows: StatRow[] = useMemo(() => {
    if (!activeSummary) return [];
    const out: StatRow[] = [];
    const seenPlayerIds = new Set<string>();

    if (room.config.mode === 'team') {
      for (const pl of activeSummary.placements) {
        const teamTakenHp =
          pl.damageTakenHp ??
          (pl.memberBreakdowns?.reduce((s, m) => s + (m.damageTakenHp ?? 0), 0) ?? 0);
        const teamShield =
          pl.damageBlockedShield ??
          (pl.memberBreakdowns?.reduce((s, m) => s + (m.damageBlockedShield ?? 0), 0) ?? 0);
        out.push({
          key: `team:${pl.id}`,
          name: `${pl.name}（队伍小计）`,
          color: pl.color,
          isTeamHeader: true,
          participated: true,
          damageDealt: pl.damageDealt,
          damageTakenHp: teamTakenHp,
          damageBlockedShield: teamShield,
        });
        for (const m of pl.memberBreakdowns ?? []) {
          seenPlayerIds.add(m.playerId);
          out.push({
            key: m.playerId,
            name: m.playerName,
            color: m.color,
            isSelf: m.playerId === room.selfId,
            participated: true,
            damageDealt: m.damageDealt,
            damageTakenHp: m.damageTakenHp ?? 0,
            damageBlockedShield: m.damageBlockedShield ?? 0,
            damageTakenByCause: m.damageTakenByCause,
          });
        }
      }
    } else {
      for (const pl of activeSummary.placements) {
        seenPlayerIds.add(pl.id);
        out.push({
          key: pl.id,
          name: pl.name,
          color: pl.color,
          isSelf: pl.id === room.selfId,
          participated: true,
          damageDealt: pl.damageDealt,
          damageTakenHp: pl.damageTakenHp ?? 0,
          damageBlockedShield: pl.damageBlockedShield ?? 0,
          damageTakenByCause: pl.damageTakenByCause,
        });
      }
    }

    // Eliminated players who did not participate in this round show "—"
    for (const p of room.players) {
      if (!seenPlayerIds.has(p.id)) {
        out.push({
          key: `absent:${p.id}`,
          name: p.name,
          color: p.color,
          isSelf: p.id === room.selfId,
          participated: false,
          damageDealt: 0,
          damageTakenHp: 0,
          damageBlockedShield: 0,
        });
      }
    }
    return out;
  }, [activeSummary, room.config.mode, room.players, room.selfId]);

  const maxVal = useMemo(() => {
    const vals = rows
      .filter((r) => !r.isTeamHeader && r.participated)
      .map((r) => (metric === 'dealt' ? r.damageDealt : r.damageTakenHp));
    return Math.max(1, ...vals);
  }, [rows, metric]);

  return (
    <div className={clsx('round-stats-drawer-anchor', { open })}>
      {/* Generous transparent hit target for inner-left triangle button */}
      <button
        type="button"
        className="round-stats-triangle-btn"
        title="回合战报"
        aria-label={open ? '收起回合战报' : '展开回合战报'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="round-stats-triangle-pill">
          {open ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </span>
      </button>

      <AnimatePresence>
      {open && (
        <motion.div
          className="round-stats-panel"
          role="region"
          aria-label="回合战报"
          initial={{
            opacity: 0,
            x: shouldReduceMotion ? 0 : 12,
            scale: shouldReduceMotion ? 1 : 0.97,
          }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{
            opacity: 0,
            x: shouldReduceMotion ? 0 : 8,
            scale: shouldReduceMotion ? 1 : 0.98,
          }}
          transition={
            shouldReduceMotion
              ? { duration: 0.15 }
              : { type: 'spring', bounce: 0, duration: 0.28 }
          }
        >
          <div className="round-stats-head">
            <strong>回合战报</strong>
            <div className="round-stats-metric-tabs">
              <button
                type="button"
                className={clsx({ active: metric === 'dealt' })}
                onClick={() => setMetric('dealt')}
              >
                <Swords size={12} /> 造成伤害
              </button>
              <button
                type="button"
                className={clsx({ active: metric === 'taken' })}
                onClick={() => setMetric('taken')}
              >
                <Shield size={12} /> 承受伤害
              </button>
            </div>
          </div>

          {history.length > 0 && (
            <div className="round-stats-rounds">
              {history.map((h) => (
                <button
                  key={h.round}
                  type="button"
                  className={clsx('mono-num', { active: activeSummary?.round === h.round })}
                  onClick={() => setSelectedRound(h.round)}
                >
                  R{h.round}
                </button>
              ))}
            </div>
          )}

          {!activeSummary ? (
            <div className="round-stats-empty">首轮结算完成后将在此显示每轮输出与抗伤统计。</div>
          ) : (
            <>
              <div className="round-stats-note">
                {metric === 'dealt'
                  ? `R${activeSummary.round} ${activeSummary.mazeName} · 有效输出伤害`
                  : `R${activeSummary.round} ${activeSummary.mazeName} · 实际损失车体生命（点行看护盾吸收与来源）`}
              </div>
              <div className="round-stats-rows">
                {rows.map((r) => {
                  const val = metric === 'dealt' ? r.damageDealt : r.damageTakenHp;
                  const pct = r.isTeamHeader
                    ? 100
                    : r.participated
                      ? Math.min(100, Math.round((val / maxVal) * 100))
                      : 0;
                  const showDetail = focusedRowKey === r.key && metric === 'taken' && r.participated;
                  const causes = r.damageTakenByCause
                    ? Object.entries(r.damageTakenByCause).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                    : [];

                  return (
                    <div
                      key={r.key}
                      className={clsx('round-stat-row', {
                        'team-sub': r.isTeamHeader,
                        self: r.isSelf,
                      })}
                      role={r.isTeamHeader ? undefined : 'button'}
                      tabIndex={r.isTeamHeader ? undefined : 0}
                      aria-expanded={r.isTeamHeader ? undefined : showDetail}
                      onMouseEnter={() => !r.isTeamHeader && setFocusedRowKey(r.key)}
                      onMouseLeave={() => setFocusedRowKey(null)}
                      onClick={() =>
                        !r.isTeamHeader &&
                        setFocusedRowKey((cur) => (cur === r.key ? null : r.key))
                      }
                      onKeyDown={(e) => {
                        if (!r.isTeamHeader && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setFocusedRowKey((cur) => (cur === r.key ? null : r.key));
                        }
                      }}
                    >
                      <div className="round-stat-row-top">
                        <span className="round-stat-name" style={{ color: r.isTeamHeader ? r.color : undefined }}>
                          {r.name}
                        </span>
                        <span className="round-stat-val mono-num">
                          {r.participated ? val : '—'}
                          {metric === 'taken' && r.participated && r.damageBlockedShield > 0 && (
                            <small className="round-stat-shield"> (盾+{r.damageBlockedShield})</small>
                          )}
                        </span>
                      </div>
                      {!r.isTeamHeader && r.participated && (
                        <div className="round-stat-bar-bg">
                          <div
                            className="round-stat-bar-fill"
                            style={{
                              transform: `scaleX(${pct / 100})`,
                              background: metric === 'dealt' ? r.color : '#0284c7',
                            }}
                          />
                        </div>
                      )}
                      {showDetail && (
                        <div className="round-stat-breakdown">
                          <span>护盾吸收：{r.damageBlockedShield}</span>
                          {causes.length > 0 && (
                            <span>
                              来源：
                              {causes
                                .map(([c, amt]) => `${CAUSE_LABELS[c as KillCause] ?? c} ${amt}`)
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
