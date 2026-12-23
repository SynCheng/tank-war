import React, { useEffect, useMemo, useState } from 'react';
import { BADGE_BY_ID, GAME_CONSTANTS, type KillCause, PACE_PRESETS, type RoomStatePayload } from '@tank-war/shared';

const DEATH_CAUSE_LABELS: Record<KillCause, string> = {
  direct: '被直射炮弹击毁',
  ricochet: '被折射反弹弹击毁',
  splash: '被高爆溅射击毁',
  self_ricochet: '反弹炮弹误伤自己',
  self_splash: '高爆溅射误伤自己',
  poison: '被毒圈淘汰',
  mine: '踩中感应地雷击毁',
  turret: '被迷你哨戒炮击毁',
  sniper: '被穿透狙击弹贯杀',
  hazard: '被过载地板击毁',
  canister: '被连锁能量罐炸毁',
};
import { Clock, Eye, FastForward, Trophy } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import clsx from 'clsx';
import { BuildCard } from './BuildCard';
import {
  BadgeIcon,
  MvpCrownIcon,
  RespecTicketIcon,
  StreakFireIcon,
  StreakIceIcon,
  SvpStarIcon,
} from './BlueprintIcons';
import type { OpponentWatchNote } from './PrepView';
import { StageTimelineBar } from './StageTimelineBar';
import { ArenaPreviewCard } from './ArenaPreviewCard';
import { HighlightReplayCard } from './HighlightReplayCard';
import { CAUSES } from '../game/review';
import { sfx } from '../sfx';

interface RoundSummaryViewProps {
  room: RoomStatePayload;
  watchNotes?: OpponentWatchNote[];
  /** F4: True when viewing a previous round's report from next round's prep phase */
  historicalMode?: boolean;
  onToggleWatchNote?: (note: OpponentWatchNote) => void;
  onSkipSummary: () => void;
  onFastForwardBots?: () => void;
}

const PRE_IMPACT_MS = 450;
const ELIM_STAMP_MS = 950;

const SummaryCountdown: React.FC<{ phaseEndsAt: number; isFinalRound: boolean }> = React.memo(
  ({ phaseEndsAt, isFinalRound }) => {
    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
      setNowMs(Date.now());
      const id = window.setInterval(() => setNowMs(Date.now()), 250);
      return () => window.clearInterval(id);
    }, [phaseEndsAt]);
    const secsLeft = Math.max(0, Math.ceil((phaseEndsAt - nowMs) / 1000));
    return (
      <div className="timer-box">
        <Clock size={15} color="#d9440d" />
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 700 }}>
          {isFinalRound ? '揭晓冠军' : '下一阶段'}
        </span>
        <span className="timer-num">{secsLeft}s</span>
      </div>
    );
  },
);

export const RoundSummaryView: React.FC<RoundSummaryViewProps> = ({
  room,
  watchNotes = [],
  historicalMode = false,
  onToggleWatchNote,
  onSkipSummary,
  onFastForwardBots,
}) => {
  const summary = room.lastRoundSummary;
  const [impacted, setImpacted] = useState(Boolean(historicalMode));
  const [stampReady, setStampReady] = useState(Boolean(historicalMode));

  // Two-stage fighting-game style HP deduction timeline (skipped in historical replay modal; NumberFlow handles digit rolling)
  useEffect(() => {
    if (!summary) return;
    if (historicalMode) {
      setImpacted(true);
      setStampReady(true);
      return;
    }
    setImpacted(false);
    setStampReady(false);

    const anyEliminated = summary.placements.some((p) => p.eliminatedNow);
    const anyLoss = summary.placements.some((p) => p.hpLost > 0);

    const impactTimer = window.setTimeout(() => {
      setImpacted(true);
      if (anyLoss) {
        sfx.playHpDrop(anyEliminated);
      }
    }, PRE_IMPACT_MS);

    const stampTimer = window.setTimeout(() => {
      setStampReady(true);
    }, ELIM_STAMP_MS);

    return () => {
      window.clearTimeout(impactTimer);
      window.clearTimeout(stampTimer);
    };
  }, [summary?.round, historicalMode]);

  const self = room.players.find((p) => p.id === room.selfId);
  const selfKey =
    room.config.mode === 'team' && self?.teamId !== null && self?.teamId !== undefined
      ? `team_${self.teamId}`
      : room.selfId;

  const myPlacement = useMemo(
    () => summary?.placements.find((pl) => pl.id === selfKey) ?? null,
    [summary, selfKey],
  );
  const myMemberBreakdown = useMemo(
    () => myPlacement?.memberBreakdowns?.find((m) => m.playerId === room.selfId) ?? null,
    [myPlacement, room.selfId],
  );

  // Public observation candidate: top surviving opponent by points gained this round or total HP
  const topOpponent = useMemo(() => {
    if (!summary) return null;
    const candidates = summary.placements.filter(
      (pl) => pl.id !== selfKey && pl.remainingHp > 0,
    );
    if (candidates.length === 0) return null;
    return [...candidates].sort(
      (a, b) => b.pointsTotalGained - a.pointsTotalGained || b.remainingHp - a.remainingHp,
    )[0];
  }, [summary, selfKey]);

  const topOpponentPointsInfo = useMemo(() => {
    if (!topOpponent || !self) return null;
    if (topOpponent.isTeam) {
      const oppTeamMembers = room.players.filter((p) => `team_${p.teamId}` === topOpponent.id);
      if (oppTeamMembers.length === 0) return null;
      const maxPts = Math.max(...oppTeamMembers.map((p) => p.totalPointsEarned));
      const avgPts = Math.round(
        oppTeamMembers.reduce((sum, p) => sum + p.totalPointsEarned, 0) / oppTeamMembers.length,
      );
      return {
        totalPoints: maxPts,
        avgPoints: avgPts,
        isTeam: true,
        diff: maxPts - self.totalPointsEarned,
      };
    }
    const oppPlayer = room.players.find((p) => p.id === topOpponent.id);
    if (!oppPlayer) return null;
    return {
      totalPoints: oppPlayer.totalPointsEarned,
      avgPoints: oppPlayer.totalPointsEarned,
      isTeam: false,
      diff: oppPlayer.totalPointsEarned - self.totalPointsEarned,
    };
  }, [topOpponent, self, room.players]);

  const isFinalRound = Boolean(room.champion);
  const myDeathCause = myMemberBreakdown?.deathCause ?? myPlacement?.deathCause;
  const selfNextRoundHint = useMemo(() => {
    if (!self || !myPlacement || isFinalRound || myPlacement.eliminatedNow) return null;
    const avail = room.selfPrivate?.availablePoints;
    if (typeof avail === 'number') {
      const curInt = Math.min(GAME_CONSTANTS.INTEREST_MAX, Math.floor(avail / GAME_CONSTANTS.INTEREST_UNIT));
      if (myPlacement.remainingHp <= 25) {
        return `血线告急 (${myPlacement.remainingHp} HP)，下轮建议优先花点保命或洗点转型`;
      }
      if (curInt < GAME_CONSTANTS.INTEREST_MAX) {
        const nextTier = (curInt + 1) * GAME_CONSTANTS.INTEREST_UNIT;
        const need = nextTier - avail;
        if (need <= 3) {
          return `下轮留存 ${avail} 点，再留 ${need} 点即可升至 +${curInt + 1} 利息`;
        }
      }
    }
    return null;
  }, [self, myPlacement, room.selfPrivate?.availablePoints, isFinalRound]);

  if (!summary) return null;

  const eliminatedReveals = summary.placements.flatMap((p) => p.revealedBuilds ?? []);
  const aliveConnectedHumans = room.players.filter((p) => !p.isBot && p.connected && p.aliveInMatch);
  const skipVotePool =
    aliveConnectedHumans.length > 0
      ? aliveConnectedHumans
      : room.players.filter((p) => !p.isBot && p.connected);
  const skippedHumans = skipVotePool.filter((p) => p.skipSummaryReady).length;
  const selfSkipped = Boolean(self?.skipSummaryReady);
  const canFastForwardBots = !isFinalRound && aliveConnectedHumans.length === 0 && Boolean(onFastForwardBots);
  const nextLabel = isFinalRound ? '查看总冠军' : '继续下一回合';

  const myPrevHp = myPlacement
    ? typeof myPlacement.previousHp === 'number'
      ? myPlacement.previousHp
      : Math.min(GAME_CONSTANTS.COMMANDER_START_HP, myPlacement.remainingHp + myPlacement.hpLost)
    : 0;
  const myActualLoss = myPlacement ? Math.max(0, myPrevHp - myPlacement.remainingHp) : 0;

  const buildWatchNoteFor = (pl: (typeof summary.placements)[number]): OpponentWatchNote => {
    const parts: string[] = [];
    if (pl.pointsCapture > 0) parts.push(`打卡入账 +${pl.pointsCapture} 点`);
    if (pl.pointsKill > 0) parts.push(`击杀 +${pl.pointsKill}`);
    if (pl.damageDealt) parts.push(`输出 ${pl.damageDealt}`);
    if (pl.chestsThisRound > 0) parts.push(`开了洗点箱`);
    if (parts.length === 0) parts.push(`本轮第 #${pl.rank} · 剩余 ${pl.remainingHp} HP`);
    return {
      targetId: pl.id,
      targetName: pl.name,
      targetColor: pl.color,
      round: summary.round,
      summaryText: parts.join(' · '),
    };
  };

  return (
    <div className="summary-container">
      {/* Stage Bar */}
      <div className="prep-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="stage-code-chip">R{String(summary.round).padStart(2, '0')}</span>
          <Trophy size={20} color="#d9440d" />
          <div>
            <div style={{ fontSize: 18, fontWeight: 900 }}>
              回合结算 · <span style={{ color: summary.winnerColor }}>{summary.winnerName}</span> 获胜！
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              地图：{summary.mazeName}
              {summary.mazeTerrainLabel ? `（${summary.mazeTerrainLabel}）` : ''} · 耗时{' '}
              <span className="mono-num">{summary.durationSec.toFixed(1)}s</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {!historicalMode && (
            <SummaryCountdown phaseEndsAt={room.phaseEndsAt} isFinalRound={isFinalRound} />
          )}
          {!historicalMode && canFastForwardBots && (
            <button
              className="btn btn-secondary"
              onClick={onFastForwardBots}
              title="场上已无存活真人，立即模拟剩余 AI 回合并查看总冠军"
            >
              <FastForward size={15} /> 快进至终局结果
            </button>
          )}
          {historicalMode ? (
            <button className="btn btn-primary" onClick={onSkipSummary}>
              {room.phase === 'battle' ? '返回交战' : '返回本轮整备'}
            </button>
          ) : (
            <button
              className={`btn ${selfSkipped ? 'btn-secondary' : 'btn-primary'}`}
              disabled={selfSkipped}
              onClick={onSkipSummary}
            >
              <FastForward size={15} />
              {selfSkipped
                ? `等待其他玩家 (${skippedHumans}/${skipVotePool.length})`
                : skipVotePool.length > 1
                  ? `${nextLabel} (${skippedHumans}/${skipVotePool.length})`
                  : nextLabel}
            </button>
          )}
        </div>
      </div>

      {/* Continuous Stage Progress */}
      <StageTimelineBar
        round={summary.round}
        phase="round_end"
        mode={room.config.mode}
        aliveUnits={summary.placements.length}
      />

      {/* Next-Round Arena Preview Strip */}
      {!isFinalRound && room.phase !== 'battle' && room.nextArena && (
        <ArenaPreviewCard
          arena={room.nextArena}
          compact
          labelPrefix={historicalMode ? '当前地图' : '下轮 R' + room.nextArena.announcedForRound + ' 预告'}
        />
      )}

      {/* Optional 3s Round Highlight Replay Banner (collapsed by default; never blocks flow) */}
      {summary.highlight && (
        <HighlightReplayCard round={summary.round} highlight={summary.highlight} />
      )}

      {/* Pinned 3-Tile Personal Review Strip (Readable in 8s on Desktop & Mobile) */}
      {myPlacement ? (
        <div className="summary-self-hero">
          <div className="summary-hero-tile" style={{ borderLeft: `3px solid ${myPlacement.color}` }}>
            <span className="summary-hero-label">
              {myPlacement.isTeam ? '我队本轮名次与总血' : '我的本轮名次与总血'}
            </span>
            <div className="summary-hero-value mono-num">
              第 #{myPlacement.rank} 名 ·{' '}
              {myPlacement.streakKind === 'win' && (
                <span style={{ fontSize: 13, color: '#047857', marginRight: 6 }}>
                  上半区{(myPlacement.streakCount ?? 0) >= 2 ? ` ${myPlacement.streakCount}连胜` : ''}
                </span>
              )}
              {myPlacement.hpLost > 0 ? (
                <span style={{ color: '#dc2626' }}>-{myActualLoss} HP</span>
              ) : (
                <span style={{ color: '#059669' }}>免伤</span>
              )}
            </div>
            <div className="summary-hero-sub mono-num">
              {myPlacement.streakKind === 'win' && myPlacement.rank > 1 && <div>上半区计入连胜，只有第一名免扣血。</div>}
              总血 {myPrevHp} → <strong>{myPlacement.remainingHp} HP</strong>
              {myPlacement.hpLost > myActualLoss && `（名义罚 -${myPlacement.hpLost}）`}
              {myDeathCause && (
                <span style={{ color: '#b45309', marginLeft: 6 }}>
                  · {DEATH_CAUSE_LABELS[myDeathCause]}
                </span>
              )}
              {myPlacement.eliminatedNow && (
                <span className="eliminated-stamp" style={{ marginLeft: 6 }}>
                  本轮淘汰
                </span>
              )}
            </div>
            {selfNextRoundHint && (
              <div className="summary-hero-sub" style={{ color: '#1d4ed8', fontWeight: 700 }}>
                {selfNextRoundHint}
              </div>
            )}
          </div>

          <div className="summary-hero-tile" style={{ borderLeft: '3px solid #059669' }}>
            <span className="summary-hero-label">本轮点数入账</span>
            {(() => {
              const myTotal = myMemberBreakdown
                ? myMemberBreakdown.pointsTotalGained
                : myPlacement.pointsTotalGained;
              const myInt = myMemberBreakdown
                ? myMemberBreakdown.pointsInterest
                : (myPlacement.pointsInterest ?? 0);
              const myStreak = myMemberBreakdown
                ? myMemberBreakdown.pointsStreak
                : (myPlacement.pointsStreak ?? 0);
              const myAward = myMemberBreakdown
                ? myMemberBreakdown.pointsAward
                : (myPlacement.pointsAward ?? 0);
              const myAwardKind = myMemberBreakdown ? myMemberBreakdown.award : myPlacement.award;
              const myChestsEarned = myMemberBreakdown
                ? (myMemberBreakdown.chestsEarned ?? 0)
                : myPlacement.chestsThisRound;
              const parts: string[] = [`保底+${myPlacement.pointsBase}`];
              if (myInt > 0) parts.push(`利息+${myInt}`);
              if (myStreak > 0) {
                const sk = myMemberBreakdown?.streakKind ?? myPlacement.streakKind;
                const sc = myMemberBreakdown?.streakCount ?? myPlacement.streakCount ?? 0;
                parts.push(`${sk === 'win' ? `${sc}连胜` : `${sc}连败`}+${myStreak}`);
              }
              if (myPlacement.pointsKill > 0) parts.push(`击杀+${myPlacement.pointsKill}`);
              if (myPlacement.pointsCapture > 0) parts.push(`打卡+${myPlacement.pointsCapture}`);
              if (myAward > 0) parts.push(`${myAwardKind === 'mvp' ? 'MVP' : '追赶之星'}+${myAward}`);
              return (
                <>
                  <div className="summary-hero-value mono-num" style={{ color: '#047857', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    +{myTotal} 点
                    {myAwardKind === 'mvp' && (
                      <span className="award-chip mvp" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <MvpCrownIcon size={13} color="#b45309" /> 全场最佳 MVP +2
                      </span>
                    )}
                    {myAwardKind === 'svp' && (
                      <span className="award-chip svp" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <SvpStarIcon size={13} color="#6d28d9" /> 追赶之星 SVP +1
                      </span>
                    )}
                    {myChestsEarned > 0 && (
                      <span style={{ fontSize: 13, color: '#6d28d9', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <RespecTicketIcon size={14} color="#6d28d9" /> +{myChestsEarned}
                      </span>
                    )}
                  </div>
                  {myMemberBreakdown && <div className="summary-hero-sub">
                    队伍共享 +{myPlacement.pointsBase + myPlacement.pointsKill + myPlacement.pointsCapture + myStreak} · 个人利息与荣誉 +{myInt + myAward}
                  </div>}
                  <div className="summary-hero-sub">{parts.join(' · ')}</div>
                </>
              );
            })()}
          </div>

          <div className="summary-hero-tile" style={{ borderLeft: '3px solid #2563eb' }}>
            <span className="summary-hero-label">下轮公开观察（可标记 2 名）</span>
            {topOpponent ? (
              <>
                <div style={{ fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className="color-dot" style={{ background: topOpponent.color, width: 10, height: 10 }} />
                    {topOpponent.name} 本轮 +{topOpponent.pointsTotalGained} 点
                  </span>
                  {onToggleWatchNote && !isFinalRound && (
                    <button
                      type="button"
                      className={`watch-mark-btn ${watchNotes.some((n) => n.targetId === topOpponent.id) ? 'active' : ''}`}
                      onClick={() => onToggleWatchNote(buildWatchNoteFor(topOpponent))}
                    >
                      {watchNotes.some((n) => n.targetId === topOpponent.id) ? '已留意' : '下轮留意'}
                    </button>
                  )}
                </div>
                <div className="summary-hero-sub">
                  {topOpponent.pointsCapture >= 2
                    ? '本轮靠打卡大赚点数，下轮可考虑免费切「截打卡」干扰。'
                    : topOpponentPointsInfo && topOpponentPointsInfo.diff >= 3
                      ? topOpponentPointsInfo.isTeam
                        ? `队内最高累计 ${topOpponentPointsInfo.totalPoints} 点（队均 ${topOpponentPointsInfo.avgPoints} · 领先你 ${topOpponentPointsInfo.diff} 点），注意观察其下轮动向。`
                        : `累计 ${topOpponentPointsInfo.totalPoints} 点（领先你 ${topOpponentPointsInfo.diff} 点），注意观察其下轮动向。`
                      : `输出 ${topOpponent.damageDealt ?? 0}，剩余 ${topOpponent.remainingHp} HP，下轮重点提防。`}
                </div>
              </>
            ) : (
              <div className="summary-hero-sub">本场即将决出最终冠军！</div>
            )}
          </div>
        </div>
      ) : (
        <div className="prep-obs-strip">
          <span>
            <Eye size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
            观战席结算 · {summary.winnerName} 拿下第 {summary.round} 回合
          </span>
        </div>
      )}

      {/* Strictly-Private Personal Combat & Badge Attribution Card (answers "what did my build actually do?") */}
      {room.selfRoundAttribution &&
        room.selfRoundAttribution.round === summary.round &&
        (room.selfRoundAttribution.deathRecap || room.selfRoundAttribution.badgeImpacts.length > 0) && (
          <div className="panel-card attribution-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="panel-title" style={{ fontSize: 14 }}>
                本局实战归因 · 我的死因与徽章产出
              </div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>仅本人可见 · 严格基于服务端实战事件统计</span>
            </div>

            <div className="attribution-grid">
              {room.selfRoundAttribution.deathRecap && (
                <div className="attribution-box death">
                  <div className="attribution-box-title">
                    阵亡回溯 ({room.selfRoundAttribution.deathRecap.eliminatedAtSec.toFixed(1)}s)
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      className="color-dot"
                      style={{ background: room.selfRoundAttribution.deathRecap.killerColor, width: 9, height: 9 }}
                    />
                    <span>{room.selfRoundAttribution.deathRecap.killerName}</span>
                    <span className="stage-code-chip" style={{ background: '#b91c1c', padding: '1px 6px', fontSize: 10.5 }}>
                      {DEATH_CAUSE_LABELS[room.selfRoundAttribution.deathRecap.cause]}
                      {room.selfRoundAttribution.deathRecap.bounces > 0
                        ? ` (${room.selfRoundAttribution.deathRecap.bounces}跳)`
                        : ''}
                    </span>
                    {onToggleWatchNote &&
                      !isFinalRound &&
                      room.selfRoundAttribution.deathRecap.killerId &&
                      room.selfRoundAttribution.deathRecap.killerId !== room.selfId && (() => {
                        const killerId = room.selfRoundAttribution!.deathRecap!.killerId!;
                        const killerPl = summary.placements.find(
                          (pl) =>
                            pl.id === killerId ||
                            pl.memberBreakdowns?.some((m) => m.playerId === killerId),
                        );
                        if (!killerPl) return null;
                        const marked = watchNotes.some((n) => n.targetId === killerPl.id);
                        return (
                          <button
                            type="button"
                            className={`watch-mark-btn ${marked ? 'active' : ''}`}
                            onClick={() => onToggleWatchNote(buildWatchNoteFor(killerPl))}
                          >
                            {marked ? '已留意击杀者' : '标记击杀者'}
                          </button>
                        );
                      })()}
                  </div>
                  {room.selfRoundAttribution.deathRecap.last5sDamage.length > 0 && (
                    <div className="death-dmg-list" style={{ marginTop: 4 }}>
                      <strong>最后 5 秒伤害 {room.selfRoundAttribution.deathRecap.last5sTotal}（含护盾）</strong>
                      {room.selfRoundAttribution.deathRecap.last5sDamage.map((d, idx) => (
                        <div key={`${d.sourceId}_${idx}`} className="death-dmg-row mono-num">
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <span className="color-dot" style={{ background: d.color, width: 8, height: 8 }} />
                            {d.sourceName} · {CAUSES[d.cause]}
                          </span>
                          <strong style={{ color: '#dc2626' }}>−{d.amount}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="attribution-box badges">
                <div className="attribution-box-title">本轮已验证的徽章战果</div>
                {room.selfRoundAttribution.badgeImpacts.length > 0 ? (
                  <div className="attribution-badge-list">
                    {room.selfRoundAttribution.badgeImpacts.map((imp) => {
                      const def = BADGE_BY_ID[imp.badgeId];
                      if (!def) return null;
                      return (
                        <div key={imp.badgeId} className="attribution-badge-item">
                          <BadgeIcon badgeId={def.id} tier={def.tier} unlocked size={20} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-main)' }}>{def.name}</div>
                            <div className="mono-num" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                              {imp.summary}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    本局未触发专项主动徽章计数（或尚未解锁 3/6/9 质变阈值）。
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      {/* Round MVP / SVP Honor Banner */}
      {(summary.mvp || summary.svp) && (
        <div className="summary-awards-strip">
          {summary.mvp && (
            <div className="summary-award-pill mvp">
              <span className="award-chip mvp" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MvpCrownIcon size={13} color="#b45309" /> 全场最佳 MVP
              </span>
              <span className="color-dot" style={{ background: summary.mvp.color, width: 9, height: 9 }} />
              <strong>{summary.mvp.playerName}</strong>
              <span className="mono-num" style={{ color: '#92400e', fontSize: 12 }}>
                评分 {summary.mvp.score.toFixed(1)} · +{summary.mvp.bonusPoints} 点
              </span>
            </div>
          )}
          {summary.svp && (
            <div className="summary-award-pill svp">
              <span className="award-chip svp" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} title="非第 1 名中综合评分最高">
                <SvpStarIcon size={13} color="#6d28d9" /> 追赶之星 SVP
              </span>
              <span className="color-dot" style={{ background: summary.svp.color, width: 9, height: 9 }} />
              <strong>{summary.svp.playerName}</strong>
              <span className="mono-num" style={{ color: '#5b21b6', fontSize: 12 }}>
                评分 {summary.svp.score.toFixed(1)} · +{summary.svp.bonusPoints} 点
              </span>
            </div>
          )}
        </div>
      )}

      {/* Eliminated Build Reveals surfaced BEFORE full table for immediate payoff */}
      {eliminatedReveals.length > 0 && (
        <div className="panel-card">
          <div className="panel-title">
            <Eye size={17} color="#6d28d9" /> 淘汰亮牌 · 2K 流派与大脑策略公开！
          </div>
          <div className="reveal-grid">
            {eliminatedReveals.map((rev) => (
              <BuildCard
                key={rev.playerId}
                name={rev.playerName}
                color={rev.color}
                build={rev.build}
                isTeamMode={room.config.mode === 'team'}
                isSelf={rev.playerId === room.selfId}
                subtitle="本回合总血量归零淘汰"
              />
            ))}
          </div>
        </div>
      )}

      {/* Full Round Table */}
      <div className="panel-card round-report">
        <div className="panel-title">
          本回合完整战报
          <span className="report-scroll-hint">左右滑动查看更多 →</span>
        </div>
        <div className="summary-table-wrap" tabIndex={0} role="region" aria-label="完整战报，可横向滚动">
          <table className="summary-table" aria-label="本回合完整战报">
            <thead>
              <tr>
                <th>顺位</th>
                <th>参赛者 / 队伍</th>
                <th>总血量变动</th>
                <th>剩余总血量</th>
                <th>本局点数明细（保底/利息/连胜败/战绩/荣誉）</th>
                <th>战绩 / 高光</th>
                <th>洗点箱</th>
                {onToggleWatchNote && !isFinalRound && <th>观察</th>}
              </tr>
            </thead>
            <tbody>
              {summary.placements.map((p) => {
                const maxHp = room.config.mutators?.includes('one_life')
                  ? 1
                  : (PACE_PRESETS[room.config.pace ?? 'classic']?.commanderStartHp ??
                      GAME_CONSTANTS.COMMANDER_START_HP);
                const prevHp =
                  typeof p.previousHp === 'number'
                    ? p.previousHp
                    : Math.min(maxHp, p.remainingHp + p.hpLost);
                const actualLoss = Math.max(0, prevHp - p.remainingHp);
                const barRatio = Math.max(0, Math.min(1, (impacted ? p.remainingHp : prevHp) / Math.max(1, maxHp)));
                const shownHp = impacted ? p.remainingHp : prevHp;

                const rowClass =
                  p.eliminatedNow && stampReady
                    ? 'summary-row-eliminated'
                    : p.hpLost > 0 && impacted
                      ? 'summary-row-hit'
                      : '';
                const isSelfRow = p.id === selfKey;
                const isWatched = watchNotes.some((n) => n.targetId === p.id);

                return (
                  <tr
                    key={p.id}
                    className={rowClass}
                    style={isSelfRow ? { background: 'rgba(217, 68, 13, 0.05)' } : undefined}
                  >
                    <td
                      className="mono-num"
                      style={{
                        fontWeight: 900,
                        color: p.rank === 1 ? '#d9440d' : 'var(--text-muted)',
                      }}
                    >
                      #{p.rank}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, flexWrap: 'wrap' }}>
                        <span className="color-dot" style={{ background: p.color }} />
                        <span>{p.name}</span>
                        {isSelfRow && <span style={{ fontSize: 11, color: '#d9440d', fontWeight: 900 }}>(你)</span>}
                        {!p.isTeam && p.award === 'mvp' && <span className="award-chip mvp">MVP</span>}
                        {!p.isTeam && p.award === 'svp' && <span className="award-chip svp">SVP</span>}
                        {(p.streakCount ?? 0) >= 2 && (
                          <span className={`streak-mini-tag ${p.streakKind === 'win' ? 'win' : 'loss'}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            {p.streakKind === 'win' ? (
                              <>
                                <StreakFireIcon size={11} />
                                {p.streakCount}连胜
                              </>
                            ) : (
                              <>
                                <StreakIceIcon size={11} />
                                {p.streakCount}连败
                              </>
                            )}
                          </span>
                        )}
                        {p.eliminatedNow && stampReady && (
                          <span className="eliminated-stamp">已淘汰</span>
                        )}
                      </div>
                      {p.isTeam && p.memberBreakdowns && p.memberBreakdowns.length > 0 && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 3, fontSize: 11, color: 'var(--text-muted)' }}>
                          {p.memberBreakdowns.map((mb) => (
                            <span key={mb.playerId} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <span>{mb.playerName} · {mb.kills}杀 {mb.assists}助 · 打卡 {mb.captures} · 承伤 {mb.damageTakenHp ?? 0} · 实收 +{mb.pointsTotalGained}</span>
                              {mb.award === 'mvp' && <span className="award-chip mvp" style={{ fontSize: 9.5, padding: '0 4px' }}>MVP+2</span>}
                              {mb.award === 'svp' && <span className="award-chip svp" style={{ fontSize: 9.5, padding: '0 4px' }}>SVP+1</span>}
                              {mb.pointsInterest > 0 && <span className="mono-num" style={{ color: '#b45309' }}>息+{mb.pointsInterest}</span>}
                              {mb.deathCause && (
                                <span style={{ color: '#92400e', fontSize: 10 }}>
                                  ({DEATH_CAUSE_LABELS[mb.deathCause].replace(/^被/, '').replace(/击毁$/, '')})
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td style={{ minWidth: 108 }}>
                      {p.hpLost > 0 ? (
                        impacted ? (
                          <span
                            className="hp-loss-pop mono-num"
                            title={
                              p.hpLost > actualLoss
                                ? `回合名义惩罚 -${p.hpLost} HP，实际扣减 -${actualLoss} HP`
                                : undefined
                            }
                          >
                            -{actualLoss} HP
                            {p.hpLost > actualLoss && (
                              <span style={{ fontSize: 11, opacity: 0.78, marginLeft: 4 }}>
                                (罚-{p.hpLost})
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="hp-loss-pending">计算中…</span>
                        )
                      ) : (
                        <span className="hp-safe-badge">0 (免伤)</span>
                      )}
                    </td>
                    <td style={{ minWidth: 148 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div className="hp-bar-track" style={{ flex: 1 }}>
                          <div
                            className="hp-bar-trail"
                            style={{ transform: `scaleX(${barRatio})` }}
                          />
                          <div
                            className="hp-bar-fill"
                            style={{
                              transform: `scaleX(${barRatio})`,
                              background: p.color,
                            }}
                          />
                        </div>
                        <span
                          className="mono-num"
                          style={{
                            fontSize: 13,
                            fontWeight: 800,
                            minWidth: 30,
                            textAlign: 'right',
                            color:
                              p.hpLost > 0 && impacted && !stampReady
                                ? '#dc2626'
                                : 'var(--text-main)',
                          }}
                        >
                          <NumberFlow value={shownHp} />
                        </span>
                      </div>
                    </td>
                    <td>
                      {(() => {
                        const selfMb = p.isTeam
                          ? p.memberBreakdowns?.find((m) => m.playerId === room.selfId)
                          : undefined;
                        const shownTotal = selfMb ? selfMb.pointsTotalGained : p.pointsTotalGained;
                        // For non-self team rows, show strictly shared team arithmetic so parts always sum to shownTotal
                        const intPts = selfMb
                          ? selfMb.pointsInterest
                          : p.isTeam
                            ? 0
                            : (p.pointsInterest ?? 0);
                        const streakPts = selfMb ? selfMb.pointsStreak : (p.pointsStreak ?? 0);
                        const awardPts = selfMb
                          ? selfMb.pointsAward
                          : p.isTeam
                            ? 0
                            : (p.pointsAward ?? 0);
                        const awardKind = selfMb ? selfMb.award : p.award;
                        const detail: string[] = [`保底+${p.pointsBase}`];
                        if (intPts > 0) detail.push(`利息+${intPts}`);
                        if (streakPts > 0) {
                          detail.push(`${p.streakKind === 'win' ? '连胜' : '连败'}+${streakPts}`);
                        }
                        if (p.pointsCapture > 0) detail.push(`打卡+${p.pointsCapture}`);
                        if (p.pointsKill > 0) detail.push(`击杀+${p.pointsKill}`);
                        if (awardPts > 0) {
                          detail.push(`${awardKind === 'mvp' ? 'MVP' : 'SVP'}+${awardPts}`);
                        }
                        return (
                          <>
                            <span className="mono-num" style={{ fontWeight: 800, color: '#047857' }}>
                              +{shownTotal} 点
                            </span>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 6 }}>
                              ({detail.join(' · ')}{p.isTeam && !selfMb ? ' · 队共享' : ''})
                            </span>
                          </>
                        );
                      })()}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <span className="mono-num" style={{ fontSize: 11.5, color: 'var(--text-main)', fontWeight: 700 }}>
                          {p.killsThisRound}杀/{p.assistsThisRound ?? 0}助 · {p.damageDealt ?? 0}伤
                        </span>
                        {(p.highlights ?? []).map((tag) => (
                          <span
                            key={tag}
                            className={clsx('highlight-tag', {
                              warn: tag === '弹射乌龙' || tag === '高爆自伤',
                              gold: tag === '不屈逆转' || tag === '伤害王',
                            })}
                          >
                            {tag === '不屈逆转' ? '触发不屈·获胜' : tag}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td
                      style={{
                        fontWeight: 700,
                        color: p.chestsThisRound > 0 ? '#6d28d9' : 'var(--text-muted)',
                      }}
                    >
                      {p.chestsThisRound > 0
                        ? p.isTeam
                          ? `+${p.chestsThisRound} 张(${room.config.respecChestForTeam ? '全队' : '开启者'})`
                          : `+${p.chestsThisRound} 张`
                        : '—'}
                    </td>
                    {onToggleWatchNote && !isFinalRound && (
                      <td>
                        {!isSelfRow && p.remainingHp > 0 ? (
                          <button
                            type="button"
                            className={`watch-mark-btn ${isWatched ? 'active' : ''}`}
                            onClick={() => onToggleWatchNote(buildWatchNoteFor(p))}
                          >
                            {isWatched ? '已留意' : '留意'}
                          </button>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
