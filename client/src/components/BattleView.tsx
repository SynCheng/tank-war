import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ARENA_RULE_META,
  BADGE_BY_ID,
  type BadgeId,
  type BattlePrivateState,
  type BattleSnapshot,
  type BrainStrategy,
  COMMANDER_ORDER_META,
  type KillCause,
  PARTY_MUTATOR_META,
  type RoomStatePayload,
  STRATEGY_META,
  TACTICAL_MODULE_META,
} from '@tank-war/shared';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  Flame,
  Map as MapIcon,
  Megaphone,
  Radio,
  ShieldAlert,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BattleArena, type BattlePerfStats } from './BattleArena';
import { BadgeIcon } from './BlueprintIcons';
import { GoldPointsMedallion } from './GoldPointsMedallion';
import { StageTimelineBar } from './StageTimelineBar';
import { getTankClient } from '../socket';
import { sfx } from '../sfx';

interface BattleViewProps {
  room: RoomStatePayload;
  modalBlocked?: boolean;
  watchTargetIds?: string[];
  onSelectWatchTarget?: (tank: { id: string; name: string; color: string; captures: number; kills: number }) => void;
  onDraftStrategy?: (strategy: BrainStrategy) => void;
  onTriggerCommanderOrder?: () => void;
  onHonk?: (doubleTap?: boolean) => void;
  onFastForwardBots?: () => void;
}

const BATTLE_CAUSE_LABELS: Record<KillCause, string> = {
  direct: '直射命中',
  ricochet: '跳弹折射',
  splash: '高爆溅射',
  self_ricochet: '自身反弹误伤',
  self_splash: '自身高爆误伤',
  poison: '迷宫毒圈',
  mine: '感应地雷',
  turret: '迷你哨戒炮',
  sniper: '穿透狙击光束',
  hazard: '过载地板',
  canister: '连锁能量罐',
};

const BattlePerfOverlay: React.FC<{
  perfRef: React.MutableRefObject<BattlePerfStats>;
  visible: boolean;
}> = React.memo(({ perfRef, visible }) => {
  const [stats, setStats] = useState<BattlePerfStats>(() => ({ ...perfRef.current }));

  useEffect(() => {
    if (!visible) return;
    setStats({ ...perfRef.current });
    const id = window.setInterval(() => {
      setStats({ ...perfRef.current });
    }, 250);
    return () => window.clearInterval(id);
  }, [perfRef, visible]);

  if (!visible) return null;

  const fpsColor = stats.fps < 45 ? '#f87171' : stats.fps < 55 ? '#fbbf24' : '#4ade80';
  const wsColor = stats.wsMaxMs > 160 ? '#f87171' : stats.wsMaxMs > 80 ? '#fbbf24' : '#4ade80';
  const bufColor = stats.bufferFrames <= 0 ? '#f87171' : stats.bufferFrames <= 1 ? '#fbbf24' : '#4ade80';

  return (
    <div className="battle-perf-overlay" aria-label="性能监控浮窗">
      <span>
        FPS <strong style={{ color: fpsColor }}>{stats.fps}</strong>
      </span>
      <span className="perf-sep">|</span>
      <span>
        WS{' '}
        <strong style={{ color: wsColor }}>
          {stats.wsAvgMs}/{stats.wsMaxMs}ms
        </strong>
      </span>
      <span className="perf-sep">|</span>
      <span>
        BUF{' '}
        <strong style={{ color: bufColor }}>
          {stats.bufferFrames}f ({stats.bufferMs}ms)
        </strong>
      </span>
      {(stats.stallMs > 0 || stats.resyncCount > 0) && (
        <>
          <span className="perf-sep">|</span>
          <span>
            STALL <strong style={{ color: stats.stallMs > 250 ? '#f87171' : '#fbbf24' }}>{stats.stallMs}ms</strong>
            {stats.resyncCount > 0 ? ` · SYNC ${stats.resyncCount}` : ''}
          </span>
        </>
      )}
    </div>
  );
});

interface BattleHudSidebarProps {
  tanks: BattleSnapshot['tanks'];
  feedHistory: BattleSnapshot['killFeed'];
  selfId: string;
  selfAliveInMatch: boolean;
  teammateIds: Set<string>;
  mode: 'ffa' | 'team';
  aliveTeamCount: number;
  focusedTankId: string | null;
  selfBadges: BadgeId[];
  archetypeTitle?: string;
  watchTargetIdSet: Set<string>;
  seatNumberById: Map<string, number>;
  teamIdByPlayerId: Map<string, number | null>;
  medallionSlot?: React.ReactNode;
  deathRecapSlot?: React.ReactNode;
  onToggleFocus: (tankId: string) => void;
  onSelectWatchTarget?: (tank: { id: string; name: string; color: string; captures: number; kills: number }) => void;
}

const BattleHudSidebar: React.FC<BattleHudSidebarProps> = React.memo(
  ({
    tanks,
    feedHistory,
    selfId,
    selfAliveInMatch,
    teammateIds,
    mode,
    aliveTeamCount,
    focusedTankId,
    selfBadges,
    archetypeTitle,
    watchTargetIdSet,
    seatNumberById,
    teamIdByPlayerId,
    medallionSlot,
    deathRecapSlot,
    onToggleFocus,
    onSelectWatchTarget,
  }) => {
    const [showDead, setShowDead] = useState(false);

    const aliveTanks = useMemo(() => {
      const list = tanks.filter((t) => t.alive);
      // Sort: self first, then teammates, then enemies
      return list.sort((a, b) => {
        const score = (id: string) => (id === selfId ? 0 : teammateIds.has(id) ? 1 : 2);
        return score(a.id) - score(b.id);
      });
    }, [tanks, selfId, teammateIds]);

    const deadTanks = useMemo(() => tanks.filter((t) => !t.alive), [tanks]);
    const selfTank = useMemo(() => tanks.find((t) => t.id === selfId) ?? null, [tanks, selfId]);

    const activeBadgeSet = useMemo(() => {
      const s = new Set<BadgeId>();
      if (!selfTank || !selfTank.alive) return s;
      if (selfTank.invulnerable) s.add('unyielding_bastion');
      if (selfTank.frenzyActive || selfTank.frenzyPending) s.add('frenzy_reaper');
      if (selfTank.regenActive) s.add('regen_shield');
      if (selfTank.cloaked) s.add('optical_camo');
      if (selfTank.dashActive) s.add('tactical_dash');
      if (selfTank.overhealShield && selfTank.overhealShield > 0) s.add('overheal_siphon');
      if (selfTank.orbitShieldAngle !== null && selfTank.orbitShieldAngle !== undefined) {
        s.add('orbit_shield');
      }
      if (selfTank.empFieldActive) s.add('emp_field');
      if (selfBadges.includes('blood_surge') && selfTank.maxHp > 0 && selfTank.hp / selfTank.maxHp < 0.4) {
        s.add('blood_surge');
      }
      return s;
    }, [selfTank, selfBadges]);

    const latestFeed = feedHistory[0] ?? null;
    const olderFeeds = feedHistory.slice(1, 9);
    const aliveIdSet = useMemo(() => new Set(aliveTanks.map((t) => t.id)), [aliveTanks]);

    const handleFeedClick = (item: BattleSnapshot['killFeed'][number]) => {
      if (item.actorId && aliveIdSet.has(item.actorId)) {
        onToggleFocus(item.actorId);
      } else if (item.targetId && aliveIdSet.has(item.targetId)) {
        onToggleFocus(item.targetId);
      }
    };

    const renderFeedTag = (item: BattleSnapshot['killFeed'][number]) => {
      if (item.isTeamAssist) {
        return <span className="stage-code-chip" style={{ background: '#2563eb', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>协同</span>;
      }
      if (item.cause === 'ricochet' || item.cause === 'self_ricochet') {
        return <span className="stage-code-chip" style={{ background: '#d97706', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>折射</span>;
      }
      if (item.cause === 'splash' || item.cause === 'self_splash') {
        return <span className="stage-code-chip" style={{ background: '#dc2626', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>高爆</span>;
      }
      if (item.cause === 'sniper') {
        return <span className="stage-code-chip" style={{ background: '#b45309', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>狙击</span>;
      }
      if (item.cause === 'mine') {
        return <span className="stage-code-chip" style={{ background: '#ea580c', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>地雷</span>;
      }
      if (item.cause === 'turret') {
        return <span className="stage-code-chip" style={{ background: '#c2410c', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>哨戒</span>;
      }
      if (item.cause === 'poison') {
        return <span className="stage-code-chip" style={{ background: '#16a34a', marginRight: 5, padding: '1px 4px', fontSize: 9.5 }}>毒圈</span>;
      }
      return null;
    };

    return (
      <div className="battle-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {medallionSlot}
        {deathRecapSlot}

        {selfAliveInMatch ? (
          selfBadges.length > 0 && (
            <div className="panel-card" style={{ padding: '10px 12px', gap: 6 }}>
              <div className="panel-title" style={{ fontSize: 12.5 }}>
                已装备徽章 · {archetypeTitle}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {selfBadges.map((bid) => {
                  const b = BADGE_BY_ID[bid];
                  if (!b) return null;
                  const isActiveNow = activeBadgeSet.has(bid);
                  return (
                    <span
                      key={bid}
                      className={`badge-pill unlocked ${b.tier}`}
                      style={{
                        padding: '2px 6px 2px 3px',
                        fontSize: 10.5,
                        cursor: 'default',
                        boxShadow: isActiveNow ? '0 0 0 2px #d9440d' : undefined,
                      }}
                      title={b.desc}
                    >
                      <BadgeIcon badgeId={b.id} tier={b.tier} unlocked size={14} />
                      {b.name}
                      {isActiveNow && <span style={{ color: '#d9440d', fontWeight: 900 }}>●</span>}
                    </span>
                  );
                })}
              </div>
            </div>
          )
        ) : (
          <div className="panel-card" style={{ padding: 11, gap: 4 }}>
            <div className="panel-title" style={{ fontSize: 12.5 }}>
              <Eye size={14} color="#2563eb" /> 观战席模式
            </div>
            <p style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              你的指挥官总血量已归零，可点击任意存活坦克聚焦观战。
            </p>
          </div>
        )}

        <div className="panel-card" style={{ padding: 12, gap: 7 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <div className="panel-title" style={{ fontSize: 13.5 }}>
              <Flame size={15} color="#dc2626" /> 存活 {aliveTanks.length}/{tanks.length}
              {mode === 'team' && aliveTeamCount > 0 && (
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 700 }}>
                  · {aliveTeamCount} 队
                </span>
              )}
            </div>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>点击或按 1-8 追踪</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {aliveTanks.map((t) => {
              const isFocused = focusedTankId === t.id;
              const isSelf = t.id === selfId;
              const isMate = teammateIds.has(t.id);
              const tTeamId = teamIdByPlayerId.get(t.id);
              const canonicalWatchId =
                mode === 'team' && tTeamId !== null && tTeamId !== undefined ? `team_${tTeamId}` : t.id;
              const isWatched = watchTargetIdSet.has(t.id) || watchTargetIdSet.has(canonicalWatchId);
              const seatNo = seatNumberById.get(t.id) ?? 1;
              const hpScale = t.maxHp > 0 ? Math.max(0, Math.min(1, t.hp / t.maxHp)) : 0;
              return (
                <div key={t.id} style={{ display: 'flex', alignItems: 'stretch', gap: 4 }}>
                  <button
                    type="button"
                    className={`tank-hud-card ${isFocused ? 'focused' : ''}`}
                    onClick={() => onToggleFocus(t.id)}
                    style={{
                      flex: 1,
                      borderLeftWidth: isSelf ? 3 : isMate ? 3 : 1,
                      borderLeftColor: isSelf ? '#d9440d' : isMate ? '#2563eb' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 4 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, minWidth: 0 }}>
                        <span className="mono-num" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {seatNo}
                        </span>
                        <span className="color-dot" style={{ background: t.color, width: 9, height: 9 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t.name}
                        </span>
                        {isSelf && <span style={{ color: '#d9440d', fontSize: 11 }}>(你)</span>}
                        {isMate && <span style={{ color: '#2563eb', fontSize: 11 }}>(友)</span>}
                        {isFocused && <Crosshair size={12} color="#2563eb" />}
                      </span>
                      <span className="mono-num" style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                        {t.hp}/{t.maxHp}
                      </span>
                    </div>
                    <div className="hp-bar-track" style={{ height: 5 }}>
                      <div
                        className="hp-bar-fill-gpu"
                        style={{
                          transform: `scaleX(${hpScale})`,
                          background: t.invulnerable ? '#2563eb' : t.color,
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8, fontSize: 11, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                      <span>击杀 {t.killsThisRound}</span>
                      <span>打卡 {t.capturesThisRound}</span>
                      <span>弹 {t.ammo}/{t.maxAmmo}</span>
                      {t.invulnerable && <span style={{ color: '#1d4ed8', fontWeight: 800 }}>壁垒</span>}
                      {t.frenzyActive && <span style={{ color: '#db2777', fontWeight: 800 }}>狂热</span>}
                      {!t.frenzyActive && t.frenzyPending && (
                        <span style={{ color: '#db2777', fontWeight: 700, opacity: 0.8 }}>狂热待发</span>
                      )}
                      {t.orbitShieldAngle !== null && t.orbitShieldAngle !== undefined && (
                        <span style={{ color: '#ea580c', fontWeight: 800 }}>能量盾</span>
                      )}
                      {t.cloaked && <span style={{ color: '#6d28d9', fontWeight: 800 }}>迷彩</span>}
                      {t.overhealShield && t.overhealShield > 0 && (
                        <span style={{ color: '#059669', fontWeight: 800 }}>+{t.overhealShield}盾</span>
                      )}
                      {t.silenced && <span style={{ color: '#0891b2', fontWeight: 800 }}>哑火</span>}
                      {t.slowed && <span style={{ color: '#0284c7', fontWeight: 700 }}>减速</span>}
                    </div>
                  </button>
                  {!isSelf && !isMate && onSelectWatchTarget && (
                    <button
                      type="button"
                      className={`watch-mark-btn ${isWatched ? 'active' : ''}`}
                      title={isWatched ? '已标记为下轮留意对手' : '标记为下轮留意对手'}
                      onClick={() =>
                        onSelectWatchTarget({
                          id: t.id,
                          name: t.name,
                          color: t.color,
                          captures: t.capturesThisRound,
                          kills: t.killsThisRound,
                        })
                      }
                      style={{ alignSelf: 'stretch', padding: '0 6px' }}
                      aria-label={`留意 ${t.name}`}
                    >
                      <Eye size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {deadTanks.length > 0 && (
            <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 6 }}>
              <button
                type="button"
                onClick={() => setShowDead((v) => !v)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  fontSize: 11.5,
                  fontWeight: 700,
                }}
              >
                {showDead ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                已阵亡 ({deadTanks.length})
              </button>
              {showDead && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                  {deadTanks.map((t) => (
                    <div
                      key={t.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11.5,
                        color: 'var(--text-muted)',
                        padding: '3px 6px',
                        background: 'var(--bg-deep)',
                        borderRadius: 4,
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span className="color-dot" style={{ background: t.color, width: 8, height: 8, opacity: 0.6 }} />
                        <span style={{ textDecoration: 'line-through' }}>{t.name}</span>
                        {t.id === selfId && '(你)'}
                      </span>
                      <span>
                        杀 {t.killsThisRound} · 打卡 {t.capturesThisRound}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="panel-card" style={{ padding: 13, gap: 7 }}>
          <div className="panel-title" style={{ fontSize: 13.5 }}>战况播报</div>
          {latestFeed ? (
            <>
              <div
                className="battle-headline-feed"
                style={{
                  borderLeftColor: latestFeed.color,
                  cursor:
                    (latestFeed.actorId && aliveIdSet.has(latestFeed.actorId)) ||
                    (latestFeed.targetId && aliveIdSet.has(latestFeed.targetId))
                      ? 'pointer'
                      : 'default',
                }}
                onClick={() => handleFeedClick(latestFeed)}
                title="点击可快速追踪相关存活坦克"
              >
                {renderFeedTag(latestFeed)}
                {latestFeed.text}
              </div>
              {olderFeeds.length > 0 && (
                <div className="feed-list">
                  {olderFeeds.map((item) => {
                    const clickable =
                      (item.actorId && aliveIdSet.has(item.actorId)) ||
                      (item.targetId && aliveIdSet.has(item.targetId));
                    return (
                      <div
                        key={item.id}
                        className="feed-item"
                        style={{
                          borderLeftColor: item.color,
                          cursor: clickable ? 'pointer' : 'default',
                        }}
                        onClick={() => clickable && handleFeedClick(item)}
                      >
                        {renderFeedTag(item)}
                        {item.text}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              坦克已就位，等待首次交火或打卡点刷新…
            </div>
          )}
        </div>
      </div>
    );
  },
);

const EMPTY_TANKS: BattleSnapshot['tanks'] = [];

export const BattleView: React.FC<BattleViewProps> = ({
  room,
  modalBlocked = false,
  watchTargetIds = [],
  onSelectWatchTarget,
  onDraftStrategy,
  onTriggerCommanderOrder,
  onHonk,
  onFastForwardBots,
}) => {
  const [muted, setMuted] = useState(() => sfx.isMuted());
  const [hornMuted, setHornMuted] = useState(() => sfx.isHornMuted());
  const [focusedTankId, setFocusedTankId] = useState<string | null>(null);
  const [hudSnap, setHudSnap] = useState<BattleSnapshot | null>(null);
  const [privateState, setPrivateState] = useState<BattlePrivateState | null>(null);
  const [feedHistory, setFeedHistory] = useState<BattleSnapshot['killFeed']>([]);
  const [showPerf, setShowPerf] = useState<boolean>(false);
  const [dismissedDeathTip, setDismissedDeathTip] = useState<boolean>(false);
  const seenFeedIdsRef = useRef<Set<number>>(new Set());
  const hornTapTimerRef = useRef<number | null>(null);
  const perfRef = useRef<BattlePerfStats>({
    fps: 60,
    wsAvgMs: 0,
    wsMaxMs: 0,
    bufferFrames: 0,
    bufferMs: 0,
    stallMs: 0,
    resyncCount: 0,
  });

  useEffect(() => {
    setFocusedTankId(null);
    setHudSnap(null);
    setPrivateState(null);
    setFeedHistory([]);
    setDismissedDeathTip(false);
    seenFeedIdsRef.current.clear();
  }, [room.round]);

  useEffect(() => {
    const client = getTankClient();
    return client.subscribeBattlePrivate((state) => {
      if (state.round === room.round) {
        setPrivateState(state);
      }
    });
  }, [room.round]);

  const selfPub = useMemo(
    () => room.players.find((p) => p.id === room.selfId) ?? null,
    [room.players, room.selfId],
  );
  const selfAliveInMatch = Boolean(selfPub?.aliveInMatch);

  // Authoritative teammate lookup via room.players (never guess teams by color)
  const teammateIds = useMemo(() => {
    const s = new Set<string>();
    if (room.config.mode !== 'team' || selfPub?.teamId === null || selfPub?.teamId === undefined) {
      return s;
    }
    for (const p of room.players) {
      if (p.id !== room.selfId && p.teamId === selfPub.teamId) {
        s.add(p.id);
      }
    }
    return s;
  }, [room.config.mode, room.players, room.selfId, selfPub?.teamId]);

  const handleToggleMute = useCallback(() => {
    setMuted(sfx.toggleMute());
  }, []);

  const handleToggleHornMute = useCallback(() => {
    setHornMuted(sfx.toggleHornMute());
  }, []);

  const handleTriggerHorn = useCallback(() => {
    if (!onHonk) return;
    const selfLive = hudSnap?.tanks.find((t) => t.id === room.selfId)?.alive;
    const inLinger = Boolean(hudSnap?.postBattleBanner);
    // Double-tap horn applies only when alive mid-battle; dead/spectator/victory sends immediately
    if (!selfLive || inLinger) {
      if (hornTapTimerRef.current !== null) {
        window.clearTimeout(hornTapTimerRef.current);
        hornTapTimerRef.current = null;
      }
      onHonk(false);
      return;
    }
    if (hornTapTimerRef.current !== null) {
      window.clearTimeout(hornTapTimerRef.current);
      hornTapTimerRef.current = null;
      onHonk(true);
      return;
    }
    hornTapTimerRef.current = window.setTimeout(() => {
      hornTapTimerRef.current = null;
      onHonk(false);
    }, 210);
  }, [onHonk, hudSnap?.tanks, hudSnap?.postBattleBanner, room.selfId]);

  useEffect(() => {
    return () => {
      if (hornTapTimerRef.current !== null) {
        window.clearTimeout(hornTapTimerRef.current);
        hornTapTimerRef.current = null;
      }
    };
  }, []);

  const handleHudSnapshot = useCallback((snap: BattleSnapshot) => {
    setHudSnap(snap);
    if (snap.killFeed.length > 0) {
      let hasNew = false;
      for (const item of snap.killFeed) {
        if (!seenFeedIdsRef.current.has(item.id)) {
          hasNew = true;
          break;
        }
      }
      if (hasNew) {
        setFeedHistory((prev) => {
          const next = [...prev];
          // snap.killFeed is newest-first; append unseen items while preserving order
          const fresh: BattleSnapshot['killFeed'] = [];
          for (const item of snap.killFeed) {
            if (!seenFeedIdsRef.current.has(item.id)) {
              seenFeedIdsRef.current.add(item.id);
              fresh.push(item);
            }
          }
          return [...fresh, ...next].slice(0, 14);
        });
      }
    }
  }, []);

  const handleSelectTank = useCallback((tankId: string | null) => {
    setFocusedTankId(tankId);
  }, []);

  const handleToggleFocus = useCallback((tankId: string) => {
    setFocusedTankId((prev) => (prev === tankId ? null : tankId));
  }, []);

  const sortedAliveTanks = useMemo(() => {
    const list = (hudSnap?.tanks ?? EMPTY_TANKS).filter((t) => t.alive);
    return list.sort((a, b) => {
      const score = (id: string) => (id === room.selfId ? 0 : teammateIds.has(id) ? 1 : 2);
      return score(a.id) - score(b.id);
    });
  }, [hudSnap?.tanks, room.selfId, teammateIds]);

  const aliveTeamCount = useMemo(() => {
    if (room.config.mode !== 'team') return 0;
    const teamByPlayer = new Map(room.players.map((p) => [p.id, p.teamId]));
    const teams = new Set<number>();
    for (const t of sortedAliveTanks) {
      const tid = teamByPlayer.get(t.id);
      if (tid !== null && tid !== undefined) teams.add(tid);
    }
    return teams.size;
  }, [room.config.mode, room.players, sortedAliveTanks]);

  const seatNumberById = useMemo(() => {
    const m = new Map<string, number>();
    room.players.forEach((p, idx) => m.set(p.id, idx + 1));
    return m;
  }, [room.players]);

  const teamIdByPlayerId = useMemo(() => {
    const m = new Map<string, number | null>();
    room.players.forEach((p) => m.set(p.id, p.teamId));
    return m;
  }, [room.players]);

  const watchTargetIdSet = useMemo(() => new Set(watchTargetIds), [watchTargetIds]);

  const activeDraftStrat = room.pendingDraftStrategy ?? room.selfPrivate?.strategy;

  const activeOrderState = privateState?.commanderOrder ?? (
    room.selfPrivate?.commanderOrder && selfAliveInMatch
      ? {
          orderId: room.selfPrivate.commanderOrder.orderId,
          autoTrigger: room.selfPrivate.commanderOrder.autoTrigger,
          used: false,
          activeRemainingSec: 0,
          canManualTrigger: room.config.allowManualCommanderOrder !== false,
        }
      : undefined
  );

  // Keyboard shortcuts: F2 perf, M mute, Q commander order, H horn, 1-8 focus seat, 0 self, Esc clear
  useEffect(() => {
    if (modalBlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const lower = e.key.toLowerCase();
      if (e.key === 'F2') {
        e.preventDefault();
        setShowPerf((prev) => !prev);
      } else if (lower === 'm') {
        e.preventDefault();
        setMuted(sfx.toggleMute());
      } else if (lower === 'q') {
        if (activeOrderState?.canManualTrigger && onTriggerCommanderOrder) {
          e.preventDefault();
          onTriggerCommanderOrder();
        }
      } else if (lower === 'h') {
        e.preventDefault();
        handleTriggerHorn();
      } else if (e.key === 'Escape') {
        setFocusedTankId(null);
      } else if (e.key === '0') {
        const selfAlive = sortedAliveTanks.find((t) => t.id === room.selfId);
        if (selfAlive) setFocusedTankId(selfAlive.id);
      } else if (e.key >= '1' && e.key <= '8') {
        const seatPlayer = room.players[Number(e.key) - 1];
        if (seatPlayer) {
          const target = sortedAliveTanks.find((t) => t.id === seatPlayer.id);
          if (target) setFocusedTankId(target.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modalBlocked,
    sortedAliveTanks,
    room.selfId,
    room.players,
    activeOrderState?.canManualTrigger,
    onTriggerCommanderOrder,
    handleTriggerHorn,
  ]);

  const activeIntentHint = privateState?.selfIntentHint ?? hudSnap?.selfIntentHint;
  const activeDeathRecap = privateState?.selfDeathRecap ?? hudSnap?.selfDeathRecap;

  const selfBadges = useMemo(() => room.selfPrivate?.badges ?? [], [room.selfPrivate?.badges]);
  const selfTank = useMemo(
    () => hudSnap?.tanks.find((t) => t.id === room.selfId) ?? null,
    [hudSnap?.tanks, room.selfId],
  );
  const aliveTeammate = useMemo(
    () => sortedAliveTanks.find((t) => teammateIds.has(t.id)) ?? null,
    [sortedAliveTanks, teammateIds],
  );
  // Recommend alive killer first, then current kill/capture leader when spectating after death
  const recommendedSpectateTarget = useMemo(() => {
    if (sortedAliveTanks.length === 0) return null;
    const deathFeed = feedHistory.find(
      (f) => f.kind === 'kill' && f.targetId === room.selfId && f.actorId && f.actorId !== room.selfId,
    );
    if (deathFeed?.actorId) {
      const killer = sortedAliveTanks.find((t) => t.id === deathFeed.actorId);
      if (killer) return { tank: killer, label: `追踪击杀者 ${killer.name}` };
    }
    const leader = [...sortedAliveTanks].sort(
      (a, b) => b.killsThisRound - a.killsThisRound || b.capturesThisRound - a.capturesThisRound || b.hp - a.hp,
    )[0];
    return leader ? { tank: leader, label: `追踪领先者 ${leader.name}` } : null;
  }, [sortedAliveTanks, feedHistory, room.selfId]);
  const focusedTank = useMemo(
    () => hudSnap?.tanks.find((t) => t.id === focusedTankId && t.alive) ?? null,
    [hudSnap?.tanks, focusedTankId],
  );
  const banner = hudSnap?.postBattleBanner;
  const bannerProgressScale = banner
    ? Math.max(0, Math.min(1, banner.remainingSec / Math.max(0.1, banner.totalSec)))
    : 0;

  const showSelfDiedPrompt =
    selfAliveInMatch &&
    selfTank !== null &&
    !selfTank.alive &&
    !banner &&
    !dismissedDeathTip &&
    !focusedTank;

  return (
    <div className="battle-container">
      <div className="battle-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="stage-code-chip">R{String(room.round).padStart(2, '0')}</span>
          <div style={{ fontWeight: 900, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Swords size={17} color="#d9440d" />
            {banner ? '本回合决出胜负' : '实时自动演算'}
          </div>
          {hudSnap && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--text-secondary)',
                background: 'var(--bg-deep)',
                padding: '4px 9px',
                borderRadius: 4,
                border: '1px solid var(--border)',
              }}
            >
              <MapIcon size={13} color="#2563eb" /> #{hudSnap.mazeId} {hudSnap.mazeName}
              {hudSnap.mazeTerrainLabel && (
                <span style={{ fontSize: 11, color: '#2563eb', fontWeight: 800 }}>
                  · {hudSnap.mazeTerrainLabel}
                </span>
              )}
            </span>
          )}
          {hudSnap?.arenaRuleId && hudSnap.arenaRuleId !== 'classic' && (
            <span
              className="highlight-tag"
              title={ARENA_RULE_META[hudSnap.arenaRuleId].summary}
              style={{
                borderColor: ARENA_RULE_META[hudSnap.arenaRuleId].accentColor,
                color: ARENA_RULE_META[hudSnap.arenaRuleId].accentColor,
                fontWeight: 800,
              }}
            >
              {ARENA_RULE_META[hudSnap.arenaRuleId].name}
            </span>
          )}
          {room.config.mutators && room.config.mutators.length > 0 && room.config.mutators.map((mid) => (
            <span
              key={mid}
              className="highlight-tag"
              title={PARTY_MUTATOR_META[mid].desc}
              style={{
                borderColor: PARTY_MUTATOR_META[mid].accentColor,
                color: PARTY_MUTATOR_META[mid].accentColor,
                fontWeight: 800,
              }}
            >
              {PARTY_MUTATOR_META[mid].name}
            </span>
          ))}
          {room.activeBounty && hudSnap?.bountyTargetId === room.activeBounty.targetId && (
            <span
              className="highlight-tag"
              title="终结悬赏领跑者可获满弹 + 30 临时盾 + 25% 回血"
              style={{
                borderColor: '#DC2626',
                color: '#DC2626',
                fontWeight: 800,
              }}
            >
              🎯 通缉：{room.activeBounty.targetName}
            </span>
          )}
          {hudSnap?.scheduleTier === 'late_duel' && (
            <span className="highlight-tag gold" title="后期双人单挑：6s 黄金点 · 16s 缩毒">
              决战单挑节奏
            </span>
          )}
          {hudSnap?.scheduleTier === 'late_multi' && (
            <span className="highlight-tag" title="中后期提速日程，见顶部阶段时间轴">
              中后期提速
            </span>
          )}
          {onFastForwardBots && room.players.filter((p) => !p.isBot && p.aliveInMatch && p.connected).length === 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onFastForwardBots}
              title="场上已无存活真人，立即快进至终局结果"
            >
              快进至终局
            </button>
          )}
          {privateState?.activeModule && (
            <span
              className="intent-hint-pill"
              style={{
                borderColor: privateState.activeModuleConsumed
                  ? 'var(--border)'
                  : TACTICAL_MODULE_META[privateState.activeModule].color,
                color: privateState.activeModuleConsumed
                  ? 'var(--text-muted)'
                  : TACTICAL_MODULE_META[privateState.activeModule].color,
                opacity: privateState.activeModuleConsumed ? 0.65 : 1,
              }}
              title={TACTICAL_MODULE_META[privateState.activeModule].desc}
            >
              模块：{TACTICAL_MODULE_META[privateState.activeModule].name}
              {privateState.activeModuleConsumed ? ' (已触发)' : ''}
            </span>
          )}
          {activeIntentHint && selfTank?.alive && (
            <span className="intent-hint-pill" title="你的 AI 大脑当前战术意图（仅本人可见）">
              意图：{activeIntentHint}
            </span>
          )}
          {hudSnap && (
            <span
              className="mono-num"
              style={{
                fontSize: 14,
                fontWeight: 900,
                color: '#d9440d',
              }}
            >
              {hudSnap.elapsedSec.toFixed(1)}s
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {focusedTank && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setFocusedTankId(null)}
              style={{ borderColor: '#2563eb', color: '#1d4ed8' }}
              title="点击或按 Esc 取消追踪"
            >
              <Crosshair size={13} /> 追踪：{focusedTank.name} <X size={12} />
            </button>
          )}
          {hudSnap && (
            <span
              className="mono-num"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12,
                fontWeight: 800,
                padding: '5px 10px',
                borderRadius: 4,
                background: hudSnap.poison.active
                  ? 'rgba(22, 163, 74, 0.14)'
                  : hudSnap.poison.warningSec <= 5
                    ? 'rgba(22, 163, 74, 0.1)'
                    : 'var(--bg-deep)',
                border: `1px solid ${hudSnap.poison.active || hudSnap.poison.warningSec <= 5 ? '#16a34a' : 'var(--border)'}`,
                color: hudSnap.poison.active || hudSnap.poison.warningSec <= 5 ? '#15803d' : 'var(--text-secondary)',
              }}
            >
              <ShieldAlert size={13} />
              {hudSnap.poison.active
                ? `毒圈收缩中 (${hudSnap.poison.dps} HP/s)`
                : hudSnap.poison.warningSec <= 5
                  ? `毒圈逼近 ${hudSnap.poison.warningSec}s!`
                  : `距缩毒 ${hudSnap.poison.warningSec}s`}
            </span>
          )}

          {activeOrderState && selfAliveInMatch && (() => {
            const meta = COMMANDER_ORDER_META[activeOrderState.orderId];
            const isActive = activeOrderState.activeRemainingSec > 0;
            const isAutoOnly = room.config.allowManualCommanderOrder === false;
            const canClick = activeOrderState.canManualTrigger && Boolean(onTriggerCommanderOrder);
            return (
              <button
                type="button"
                className={`btn btn-sm ${isActive || canClick ? 'btn-primary' : 'btn-secondary'}`}
                disabled={!canClick}
                onClick={() => onTriggerCommanderOrder?.()}
                style={{
                  background: isActive
                    ? meta.color
                    : canClick
                      ? meta.color
                      : undefined,
                  borderColor: isActive || canClick ? meta.color : undefined,
                  color: isActive || canClick ? '#ffffff' : undefined,
                  opacity: activeOrderState.used && !isActive ? 0.65 : 1,
                }}
                title={`${meta.shortDesc}${activeOrderState.autoTrigger ? `｜自动兜底：${meta.autoTriggerDesc}` : ''}`}
              >
                <Radio size={14} />
                {isActive
                  ? `${meta.name} ${activeOrderState.activeRemainingSec.toFixed(1)}s`
                  : activeOrderState.used
                    ? `${meta.name}·已用${activeOrderState.triggeredBy === 'auto' ? '(自动)' : ''}`
                    : isAutoOnly
                      ? `${meta.name}·自动待命`
                      : `发动·${meta.name}`}
                {canClick && <span className="kbd-hint">Q</span>}
              </button>
            );
          })()}

          {onHonk && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleTriggerHorn}
              title="战车鸣笛：单击普通鸣笛，连按两次调皮双响 (H)"
            >
              <Megaphone size={14} />
              鸣笛
              <span className="kbd-hint">H</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleToggleHornMute}
            title={hornMuted ? '取消鸣笛静音' : '仅静音鸣笛音效（保留战斗音效）'}
            style={{ opacity: hornMuted ? 0.6 : 1 }}
          >
            {hornMuted ? '禁笛' : '笛开'}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowPerf((prev) => !prev)}
            title="切换性能浮窗 (F2)"
          >
            <Activity size={14} />
            {showPerf ? '监控开' : 'F2'}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleToggleMute}
            title="切换音效 (M)"
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            {muted ? '静音' : '音效'}
            <span className="kbd-hint">M</span>
          </button>
        </div>
      </div>

      {/* Continuous Match Stage & Event Timeline */}
      <StageTimelineBar
        round={room.round}
        phase="battle"
        mode={room.config.mode}
        aliveUnits={hudSnap?.tanks.length ?? room.players.filter((p) => p.aliveInMatch).length}
        elapsedSec={hudSnap?.elapsedSec ?? 0}
        poisonActive={Boolean(hudSnap?.poison.active)}
      />

      {/* Compact Mobile Status Strip (<1020px) */}
      {hudSnap && (
        <div className="battle-mobile-strip">
          <span className="mono-num">
            {selfTank
              ? selfTank.alive
                ? `我 ${selfTank.hp}/${selfTank.maxHp} HP`
                : '本轮已阵亡'
              : '观战中'}
            {' · '}存活 {sortedAliveTanks.length}/{hudSnap.tanks.length}
            {room.config.mode === 'team' ? ` (${aliveTeamCount}队)` : ''}
          </span>
          {feedHistory[0] && (
            <span style={{ color: 'var(--bp-orange)', fontSize: 11.5 }}>{feedHistory[0].text}</span>
          )}
        </div>
      )}

      <div className="battle-main">
        <div className="arena-wrapper">
          <BattleArena
            round={room.round}
            selfId={room.selfId}
            teammateIds={teammateIds}
            focusedTankId={focusedTank?.id ?? null}
            onSelectTank={handleSelectTank}
            onHudSnapshot={handleHudSnapshot}
            perfRef={perfRef}
          />

          <BattlePerfOverlay perfRef={perfRef} visible={showPerf} />

          {/* Non-intrusive Self Death Prompt inviting teammate/leader focus */}
          {showSelfDiedPrompt && (
            <div className="battle-death-toast" role="status">
              <span>本轮阵亡 · 总血量待结算</span>
              {aliveTeammate && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setFocusedTankId(aliveTeammate.id)}
                >
                  追踪队友 {aliveTeammate.name}
                </button>
              )}
              {!aliveTeammate && recommendedSpectateTarget && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setFocusedTankId(recommendedSpectateTarget.tank.id)}
                >
                  {recommendedSpectateTarget.label}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDismissedDeathTip(true)}
              >
                看全图
              </button>
            </div>
          )}

          {banner && (
            <div className="post-battle-banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 900 }}>
                <Trophy size={20} color="#d97706" />
                <span>
                  <span style={{ color: banner.winnerColor }}>{banner.winnerName}</span> 赢得第 {room.round} 回合！
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
                {banner.reason === 'timeout' ? '时间到 · 按存活总血量胜出' : '战场清空'} · 即将进入战后结算
              </div>
              <div className="post-battle-progress-track">
                <div
                  className="post-battle-progress-fill"
                  style={{
                    transform: `scaleX(${bannerProgressScale})`,
                    background: banner.winnerColor,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <BattleHudSidebar
          tanks={hudSnap?.tanks ?? EMPTY_TANKS}
          feedHistory={feedHistory}
          selfId={room.selfId}
          selfAliveInMatch={selfAliveInMatch}
          teammateIds={teammateIds}
          mode={room.config.mode}
          aliveTeamCount={aliveTeamCount}
          focusedTankId={focusedTank?.id ?? null}
          selfBadges={selfBadges}
          archetypeTitle={room.selfPrivate?.archetypeTitle}
          watchTargetIdSet={watchTargetIdSet}
          seatNumberById={seatNumberById}
          teamIdByPlayerId={teamIdByPlayerId}
          medallionSlot={
            room.selfPrivate && selfAliveInMatch ? (
              <GoldPointsMedallion
                availablePoints={room.selfPrivate.availablePoints}
                lockedInterestPoints={room.selfPrivate.lockedInterestPoints}
                pendingRoundGain={
                  selfTank ? selfTank.killsThisRound + selfTank.capturesThisRound : 0
                }
                winStreak={room.selfPrivate.winStreak}
                lossStreak={room.selfPrivate.lossStreak}
                mode="battle"
                inline
              />
            ) : undefined
          }
          deathRecapSlot={
            selfAliveInMatch && activeDeathRecap ? (
              <div className="panel-card death-recap-card">
                <div className="panel-title" style={{ fontSize: 12.5, color: '#b91c1c' }}>
                  本轮阵亡复盘 ({activeDeathRecap.eliminatedAtSec.toFixed(1)}s)
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="color-dot" style={{ background: activeDeathRecap.killerColor, width: 9, height: 9 }} />
                  <span>{activeDeathRecap.killerName}</span>
                  <span className="stage-code-chip" style={{ background: '#b91c1c', padding: '1px 5px', fontSize: 10 }}>
                    {BATTLE_CAUSE_LABELS[activeDeathRecap.cause]}
                    {activeDeathRecap.bounces > 0 ? ` · ${activeDeathRecap.bounces}跳` : ''}
                  </span>
                </div>
                {activeDeathRecap.last5sDamage.length > 0 && (
                  <div className="death-dmg-list">
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 700 }}>阵亡前 5 秒承伤来源</div>
                    {activeDeathRecap.last5sDamage.map((d, i) => (
                      <div key={`${d.sourceId}_${i}`} className="death-dmg-row mono-num">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <span className="color-dot" style={{ background: d.color, width: 7, height: 7 }} />
                          {d.sourceName}
                        </span>
                        <strong style={{ color: '#dc2626' }}>-{d.amount} HP</strong>
                      </div>
                    ))}
                  </div>
                )}
                {activeDraftStrat && onDraftStrategy && (
                  <div className="death-draft-strat">
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#6d28d9' }}>
                      观战草拟下轮策略（下回合自动带入）
                    </div>
                    {(['primaryGoal', 'engageStance', 'targetPriority'] as const).map((field) => (
                      <div key={field} style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 10.5, color: 'var(--text-muted)', minWidth: 32 }}>
                          {STRATEGY_META[field].label.slice(0, 2)}
                        </span>
                        {STRATEGY_META[field].options.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            className={`capsule-btn mini ${activeDraftStrat[field] === opt.value ? 'active' : ''}`}
                            onClick={() =>
                              onDraftStrategy({
                                ...activeDraftStrat,
                                [field]: opt.value as BrainStrategy[typeof field],
                              })
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : undefined
          }
          onToggleFocus={handleToggleFocus}
          onSelectWatchTarget={onSelectWatchTarget}
        />
      </div>
    </div>
  );
};
