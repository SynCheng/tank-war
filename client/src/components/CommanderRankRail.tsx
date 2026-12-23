import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getPacePreset,
  TEAM_META,
  type BattleSnapshot,
  type PlayerPublicState,
  type RoomStatePayload,
  type RoundPlacementEntry,
} from '@tank-war/shared';
import { Flame } from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import clsx from 'clsx';
import { PosterAvatar } from './PosterAvatar';

interface CommanderRankRailProps {
  room: RoomStatePayload;
  focused?: string | null;
  onSelect?: (id: string | null) => void;
  battleSnap?: BattleSnapshot | null;
}

type SettlementStage = 'idle' | 'rank' | 'damage' | 'reorder' | 'income';

interface RailGroup {
  key: string;
  isTeam: boolean;
  teamId: number | null;
  teamLetter?: string;
  label: string;
  color: string;
  hp: number;
  maxHp: number;
  aliveInMatch: boolean;
  winStreak: number;
  members: PlayerPublicState[];
  placement?: RoundPlacementEntry;
  displayHp: number;
}

/**
 * Right-side Commander HP Standings & Choreographed On-Map Settlement Rail (Section 3.2):
 * - Every member gets their own row (square poster avatar + name).
 * - Team mode keeps teammates adjacent under ONE shared team HP bar & single HP-loss animation.
 * - Plays 2.4s deduplicated settlement choreography on round_end (0-0.3s rank -> 0.3-1.1s drop -> 1.1-1.6s reorder -> 1.6-2.4s income).
 */
export const CommanderRankRail: React.FC<CommanderRankRailProps> = ({ room, battleSnap, focused, onSelect }) => {
  const [stage, setStage] = useState<SettlementStage>('idle');
  const playedRoundKeyRef = useRef<string | null>(null);
  const prevOrderRef = useRef<string[]>([]);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const reducedMotion = shouldReduceMotion;

  const settledRound = room.lastRoundSummary?.round;
  // Trigger deduplicated 2.4s settlement choreography when entering round_end
  useEffect(() => {
    if (room.phase !== 'round_end' || !settledRound) {
      setStage('idle');
      return;
    }

    const roundKey = `${room.matchId ?? room.roomCode}:${settledRound}`;
    if (playedRoundKeyRef.current === roundKey) {
      // Duplicate packet for already-settled round: keep final settled state without replaying
      setStage('income');
      return;
    }
    playedRoundKeyRef.current = roundKey;

    if (reducedMotion) {
      setStage('income');
      return;
    }

    setStage('rank');
    const t1 = window.setTimeout(() => setStage('damage'), 300);
    const t2 = window.setTimeout(() => setStage('reorder'), 1100);
    const t3 = window.setTimeout(() => setStage('income'), 1600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [room.phase, room.matchId, room.roomCode, settledRound, reducedMotion]);

  const maxHp = room.config.mutators?.includes('one_life')
    ? 1
    : getPacePreset(room.config.pace).commanderStartHp;

  const tankAliveMap = useMemo(() => {
    const map = new Map<string, boolean>();
    if (room.phase === 'battle' && battleSnap) {
      for (const tk of battleSnap.tanks) {
        map.set(tk.id, tk.alive);
      }
    }
    return map;
  }, [room.phase, battleSnap]);

  const placementByKey = useMemo(() => {
    const map = new Map<string, RoundPlacementEntry>();
    if (room.phase === 'round_end' && room.lastRoundSummary) {
      for (const pl of room.lastRoundSummary.placements) {
        map.set(pl.id, pl);
      }
    }
    return map;
  }, [room.phase, room.lastRoundSummary]);

  const showPreSettlementHp = room.phase === 'round_end' && stage === 'rank';
  const showPreSettlementOrder =
    room.phase === 'round_end' && (stage === 'rank' || stage === 'damage');
  const showDamageDelta =
    room.phase === 'round_end' && (stage === 'damage' || stage === 'reorder' || stage === 'income');

  const groups: RailGroup[] = useMemo(() => {
    const raw: RailGroup[] = [];

    if (room.config.mode === 'team') {
      const teamIds = Array.from(
        new Set(room.players.map((p) => p.teamId).filter((t): t is number => t !== null)),
      ).sort((a, b) => a - b);

      for (const tid of teamIds) {
        const key = `team_${tid}`;
        const team = room.teams.find((t) => t.teamId === tid);
        const members = room.players.filter((p) => p.teamId === tid);
        if (members.length === 0) continue;
        const pl = placementByKey.get(key);
        const curHp = team?.commanderHp ?? members[0].commanderHp;
        const displayHp = showPreSettlementHp && pl ? pl.previousHp : curHp;
        const maxStreak = Math.max(0, ...members.map((m) => m.winStreak));
        const meta = TEAM_META[tid];
        raw.push({
          key,
          isTeam: true,
          teamId: tid,
          teamLetter: String.fromCharCode(65 + tid),
          label: team?.name ?? meta?.name ?? `队伍 ${tid + 1}`,
          color: team?.color ?? meta?.color ?? '#64748b',
          hp: curHp,
          maxHp,
          aliveInMatch: team?.aliveInMatch ?? curHp > 0,
          winStreak: maxStreak,
          members,
          placement: pl,
          displayHp,
        });
      }
    } else {
      for (const p of room.players) {
        const pl = placementByKey.get(p.id);
        const displayHp = showPreSettlementHp && pl ? pl.previousHp : p.commanderHp;
        raw.push({
          key: p.id,
          isTeam: false,
          teamId: null,
          label: p.name,
          color: p.color,
          hp: p.commanderHp,
          maxHp,
          aliveInMatch: p.aliveInMatch,
          winStreak: p.winStreak,
          members: [p],
          placement: pl,
          displayHp,
        });
      }
    }

    // Round 1 prep uses initial poster order; after Round 1 sort by HP descending preserving previous tie order
    const prevIdx = new Map<string, number>();
    prevOrderRef.current.forEach((k, i) => prevIdx.set(k, i));

    if (room.round > 1 || room.phase === 'round_end' || room.phase === 'battle') {
      raw.sort((a, b) => {
        const hpA = showPreSettlementOrder ? (a.placement?.previousHp ?? a.hp) : a.hp;
        const hpB = showPreSettlementOrder ? (b.placement?.previousHp ?? b.hp) : b.hp;
        const aliveA = hpA > 0 ? 1 : 0;
        const aliveB = hpB > 0 ? 1 : 0;
        if (aliveA !== aliveB) return aliveB - aliveA;
        if (hpA !== hpB) return hpB - hpA;
        const idxA = prevIdx.get(a.key) ?? 999;
        const idxB = prevIdx.get(b.key) ?? 999;
        return idxA - idxB;
      });
    }

    return raw;
  }, [room, maxHp, placementByKey, showPreSettlementHp, showPreSettlementOrder]);

  useEffect(() => {
    if (!showPreSettlementOrder) {
      prevOrderRef.current = groups.map((g) => g.key);
    }
  }, [groups, showPreSettlementOrder]);

  // Self round income banner for stage 3 (1.6-2.4s)
  const selfIncomeSummary = useMemo(() => {
    if (room.phase !== 'round_end' || stage !== 'income' || !room.lastRoundSummary) return null;
    const self = room.players.find((p) => p.id === room.selfId);
    if (!self) return null;
    const selfKey =
      room.config.mode === 'team' && self.teamId !== null ? `team_${self.teamId}` : self.id;
    const pl = room.lastRoundSummary.placements.find((x) => x.id === selfKey);
    if (!pl) return null;
    const memberBk = pl.memberBreakdowns?.find((m) => m.playerId === self.id);
    const totalPts = memberBk ? memberBk.pointsTotalGained : pl.pointsTotalGained;
    const lossStreakBonus =
      (memberBk?.streakKind ?? pl.streakKind) === 'loss'
        ? (memberBk?.pointsStreak ?? pl.pointsStreak)
        : 0;
    return {
      rank: pl.rank,
      totalPts,
      lossStreakBonus,
      nextMazeName: room.nextArena?.mazeName,
      nextRuleName: room.nextArena?.ruleName,
    };
  }, [room, stage]);

  return (
    <aside className="commander-rank-rail" aria-label="指挥官血量排名">
      <div className="rank-rail-head">
        <span>指挥官血榜</span>
        <span className="mono-num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {room.config.mode === 'team' ? `${groups.length} 队` : `${groups.length} 人`}
        </span>
      </div>

      {room.phase === 'battle' && battleSnap && <ol className="combat-feed" aria-label="战况播报">
        {battleSnap.killFeed.filter(e => e.kind && ['kill','capture','hazard','bounty','order','pickup'].includes(e.kind)).slice(0,3)
          .map(e => <li key={e.id} style={{borderLeftColor: e.color}} title={e.text}>{e.text}</li>)}
      </ol>}
      <LayoutGroup>
      <div className="rank-rail-list">
        {groups.map((g, rankIdx) => {
          const containsSelf = g.members.some((m) => m.id === room.selfId);
          const hpPct = Math.max(0, Math.min(100, Math.round((g.displayHp / Math.max(1, g.maxHp)) * 100)));
          const isEliminated = g.displayHp <= 0 && !g.aliveInMatch;
          const streakTier =
            g.winStreak >= 6 ? 'tier3' : g.winStreak >= 4 ? 'tier2' : g.winStreak >= 2 ? 'tier1' : '';

          return (
            <motion.div
              key={g.key}
              layout={shouldReduceMotion ? false : 'position'}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: 'spring', bounce: 0, duration: 0.4 }
              }
              className={clsx('rank-group-card', {
                self: containsSelf,
                eliminated: isEliminated,
                hit: Boolean(showDamageDelta && g.placement && g.placement.hpLost > 0),
              })}
              style={{ borderLeftColor: g.color }}
            >
              {/* Group header: team label or single-player HP bar */}
              <div className="rank-group-top">
                <div className="rank-group-ident">
                  <span className="rank-pos-num mono-num">#{rankIdx + 1}</span>
                  {g.isTeam && (
                    <span className="rank-team-label" style={{ color: g.color }}>
                      {g.teamLetter}队 · {g.label}
                    </span>
                  )}
                  {g.winStreak >= 2 && (
                    <span
                      className={clsx('rank-streak-flame', streakTier)}
                      title={`${g.winStreak} 连胜`}
                    >
                      <Flame size={12} />
                      <span className="mono-num">{g.winStreak}</span>
                    </span>
                  )}
                </div>

                <div className="rank-hp-readout mono-num">
                  {room.phase === 'round_end' && g.placement && (
                    <span className="rank-round-place">第{g.placement.rank}</span>
                  )}
                  {showDamageDelta && g.placement && g.placement.hpLost > 0 && (
                    <span className="rank-hp-delta">−{Math.max(0, g.placement.previousHp - g.placement.remainingHp)}</span>
                  )}
                  <span className="rank-hp-val">
                    <NumberFlow value={g.displayHp} />
                  </span>
                </div>
              </div>

              {/* Shared Commander HP Bar (GPU scaleX, single bar per team or per FFA player) */}
              <div className="rank-hp-bar-track">
                <div
                  className="rank-hp-bar-fill"
                  style={{
                    transform: `scaleX(${hpPct / 100})`,
                    background: isEliminated ? '#94a3b8' : g.color,
                  }}
                />
              </div>

              {/* One row per member (strictly every member on their own row!) */}
              <div className="rank-member-rows">
                {g.members.map((m) => {
                  const isSelf = m.id === room.selfId;
                  const deadThisRound =
                    room.phase === 'battle' && tankAliveMap.has(m.id) && tankAliveMap.get(m.id) === false;
                  const selectable = room.phase === 'battle' && tankAliveMap.get(m.id) === true;
                  return (
                    <button type="button" disabled={!selectable}
                      aria-pressed={selectable ? focused === m.id : undefined}
                      title={selectable ? '跟踪 ' + m.name : undefined}
                      onClick={() => onSelect?.(focused === m.id ? null : m.id)}
                      key={m.id}
                      className={clsx('rank-member-row', { self: isSelf, 'round-dead': deadThisRound })}
                    >
                      <PosterAvatar
                        posterId={m.posterId}
                        name={m.name}
                        color={g.color}
                        teamId={g.teamId}
                        size={26}
                        isDead={deadThisRound || isEliminated}
                        isSelf={isSelf}
                      />
                      <span className="rank-member-name">
                        {m.name}
                        {isSelf && <em className="rank-me-tag">我</em>}
                      </span>
                      {room.phase === 'prep' && m.aliveInMatch && (
                        <span className={clsx('rank-prep-dot', { ready: m.ready })}>
                          {m.ready ? '✓' : '…'}
                        </span>
                      )}
                      {deadThisRound && !isEliminated && (
                        <span className="rank-dead-pill">本轮阵亡</span>
                      )}
                      {isEliminated && <span className="rank-out-pill">出局</span>}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          );
        })}
      </div>
      </LayoutGroup>

      {/* Stage 3 (1.6-2.4s): personal round income & next map banner */}
      {selfIncomeSummary && (
        <div className="rank-income-toast" role="status">
          <div className="mono-num" style={{ fontWeight: 900, color: '#facc15' }}>
            本轮第 {selfIncomeSummary.rank} 名 · 收益 +{selfIncomeSummary.totalPts} 点
            {selfIncomeSummary.lossStreakBonus > 0 && `（含连败补偿 +${selfIncomeSummary.lossStreakBonus}）`}
          </div>
          {selfIncomeSummary.nextMazeName && (
            <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
              下张地图：{selfIncomeSummary.nextMazeName} · {selfIncomeSummary.nextRuleName}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
