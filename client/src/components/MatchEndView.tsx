import { RulesButton } from './RulesButton';
import React from 'react';
import { BADGE_BY_ID, computeBuildPointCost, type RoomStatePayload } from '@tank-war/shared';
import { CheckCircle2, LogOut, RotateCcw, Settings2, Sparkles, Trophy } from 'lucide-react';
import { BadgeIcon, MiniTankSvg, MvpCrownIcon } from './BlueprintIcons';
import { review } from '../game/review';
import { HighlightReplayCard } from './HighlightReplayCard';
import { BuildCard } from './BuildCard';
import { HoldConfirmButton } from './ui/HoldConfirmButton';

interface MatchEndViewProps {
  room: RoomStatePayload;
  onVoteRematch: (ready: boolean) => void;
  onReturnLobby: () => void;
  onResetSeries?: () => void;
  onLeave: () => void;
}

export const MatchEndView: React.FC<MatchEndViewProps> = ({
  room,
  onVoteRematch,
  onReturnLobby,
  onResetSeries,
  onLeave,
}) => {
  const self = room.players.find((p) => p.id === room.selfId);
  const recap = review(room.roundHistory ?? [], room.selfId);
  const isHost = Boolean(self?.isHost);
  const eligibleHumans = room.players.filter((p) => !p.isBot && p.connected);
  const votedCount = eligibleHumans.filter((p) => p.rematchReady).length;
  const selfVoted = Boolean(self?.rematchReady);
  const isSoloQuickRematch = eligibleHumans.length <= 1;
  const seriesWinner = room.series?.leaderboard.find(e => e.key === room.series?.winnerKey);
  const rematchLabel = seriesWinner ? '新系列赛' : room.config.seriesLength ? '继续系列赛' : '再来一局';
  const champ = room.champion;
  const champPlayers = champ
    ? champ.isTeam
      ? room.players.filter((p) => `team_${p.teamId}` === champ.id)
      : room.players.filter((p) => p.id === champ.id)
    : [];
  const leadChamp = champPlayers[0] ?? null;
  const champTeamTotals = champ?.isTeam
    ? champPlayers.reduce(
        (acc, p) => ({
          kills: acc.kills + p.killsTotal,
          captures: acc.captures + p.capturesTotal,
          damage: acc.damage + p.damageTotal,
        }),
        { kills: 0, captures: 0, damage: 0 },
      )
    : null;
  const leadChampTopBadges = (
    champ?.isTeam
      ? Array.from(
          new Set(champPlayers.flatMap((p) => p.revealedBuild?.badges ?? [])),
        )
      : (leadChamp?.revealedBuild?.badges ?? [])
  )
    .map((bid) => BADGE_BY_ID[bid])
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .sort((a, b) => b.threshold - a.threshold)
    .slice(0, 6);

  return (
    <div className="summary-container">
      <div
        className="panel-card champion-hero-card"
        style={{
          alignItems: 'center',
          textAlign: 'center',
          padding: '28px 24px',
          background:
            'radial-gradient(circle at 50% 0%, rgba(245, 158, 11, 0.16), var(--bg-surface) 72%)',
          borderColor: 'rgba(217, 119, 6, 0.42)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'center' }}>
          <MvpCrownIcon size={34} color="#d97706" />
          <MiniTankSvg color={champ?.color || '#d9440d'} size={56} angleDeg={-18} />
          <RulesButton />
        </div>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#b45309', letterSpacing: '0.12em' }}>
          经过 {room.round} 回合激战 · 总冠军诞生
        </div>
        <h1 className="champion-hero-name" style={{ color: champ?.color || 'var(--text-main)' }}>
          {champ?.name || '最终胜者'}
        </h1>
        {(champTeamTotals || leadChamp?.revealedBuild) && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 2 }}>
            <span className="archetype-banner">
              {champ?.isTeam && champTeamTotals
                ? `${champPlayers.map((p) => `${p.name}(${p.revealedBuild?.archetypeTitle ?? '指挥官'})`).join(' + ')} · 全队击杀 ${champTeamTotals.kills} · 打卡 ${champTeamTotals.captures} · 伤害 ${champTeamTotals.damage}`
                : `${leadChamp!.revealedBuild!.archetypeTitle} · 击杀 ${leadChamp!.killsTotal} · 打卡 ${leadChamp!.capturesTotal} · 伤害 ${leadChamp!.damageTotal}`}
            </span>
            {leadChampTopBadges.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {leadChampTopBadges.map((b) => (
                  <span
                    key={b.id}
                    className={`badge-pill unlocked ${b.tier}`}
                    style={{ padding: '3px 8px 3px 4px', fontSize: 11.5, cursor: 'default' }}
                  >
                    <BadgeIcon badgeId={b.id} tier={b.tier} unlocked size={16} />
                    {b.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              className={`btn ${selfVoted ? 'btn-success' : 'btn-primary'}`}
              onClick={() => onVoteRematch(!selfVoted)}
            >
              {selfVoted ? <CheckCircle2 size={16} /> : <RotateCcw size={16} />}
              {isSoloQuickRematch
                ? rematchLabel
                : selfVoted
                  ? `已同意再战 (${votedCount}/${eligibleHumans.length})`
                  : `${rematchLabel} (${votedCount}/${eligibleHumans.length})`}
            </button>
            {isHost && (
              <button className="btn btn-secondary" onClick={onReturnLobby}>
                <Settings2 size={16} /> 返回大厅调整
              </button>
            )}
            <button className="btn btn-secondary" onClick={onLeave}>
              <LogOut size={16} /> 退出房间
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <span>保留房间配置、队伍与大脑偏好，点数重置后直接进入 R1 整备</span>
            {eligibleHumans.length > 1 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {eligibleHumans.map((h) => (
                  <span
                    key={h.id}
                    title={`${h.name}：${h.rematchReady ? '已同意再战' : '等待表态'}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      padding: '1px 6px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      background: h.rematchReady ? 'rgba(22, 163, 74, 0.14)' : 'rgba(100, 116, 139, 0.12)',
                      color: h.rematchReady ? '#15803d' : 'var(--text-muted)',
                    }}
                  >
                    {h.rematchReady ? '✓' : '·'} {h.name}
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>
      </div>

      {recap.best && <section className="panel-card match-review">
        <h2 className="panel-title">我的战术复盘</h2>
        <div><strong>最佳收益轮</strong> R{recap.best.round} · +{recap.best.gained} 点 · 输出 {recap.best.stats.damageDealt}</div>
        <div><strong>累计入账</strong> +{recap.total} 点（不含开局）</div>
        <div><strong>主要承伤来源</strong> {recap.main}</div>
      </section>}
      {room.lastRoundSummary?.highlight &&
        <HighlightReplayCard round={room.lastRoundSummary.round} highlight={room.lastRoundSummary.highlight} />}

      {/* End-of-Match Fun Awards (up to 3 verifiable non-economic titles) */}
      {room.matchAwards && room.matchAwards.length > 0 && (
        <div className="panel-card" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
            <div className="panel-title">
              <Sparkles size={17} color="#d97706" /> 局末趣味颁奖
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              纯荣誉记忆点 · 不影响排名与经济
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 10,
            }}
          >
            {room.matchAwards.map((aw) => (
              <div
                key={aw.id}
                style={{
                  border: '1px solid var(--border)',
                  borderLeft: `4px solid ${aw.color}`,
                  borderRadius: 6,
                  padding: '10px 12px',
                  background: 'var(--bg-deep)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 900, fontSize: 14, color: 'var(--text-main)' }}>
                    「{aw.title}」
                  </span>
                  <span
                    className="mono-num"
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: aw.color,
                      background: 'var(--bg-surface)',
                      padding: '2px 6px',
                      borderRadius: 4,
                      border: '1px solid var(--border)',
                    }}
                  >
                    {aw.metricText}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 800, color: aw.color }}>
                  <span className="color-dot" style={{ background: aw.color, width: 8, height: 8 }} />
                  {aw.playerName}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{aw.subtitle}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Room Session Series Leaderboard (auto-expands on >= 2 consecutive matches) */}
      {room.series && (room.series.matchCount >= 2 || !!room.config.seriesLength) && (
        <div className="panel-card" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="panel-title">
              <Trophy size={17} color="#2563eb" /> {room.config.seriesLength === 3 ? '三局两胜' : room.config.seriesLength === 5 ? '五局三胜' : '好友房系列赛'} · 已战 {room.series.matchCount} 局
              {seriesWinner && ' · 系列冠军 ' + seriesWinner.name}
            </div>
            {isHost && onResetSeries && (
              <HoldConfirmButton
                className="btn btn-danger btn-sm"
                label="长按清零系列赛"
                holdingLabel="正在清零战绩…"
                hint="请长按 1 秒确认清空本房间累计系列赛战绩"
                onConfirm={onResetSeries}
              />
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {room.series.leaderboard.map((entry, idx) => (
              <div
                key={entry.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '7px 10px',
                  borderRadius: 5,
                  background: idx === 0 ? 'rgba(245, 158, 11, 0.09)' : 'var(--bg-deep)',
                  border: idx === 0 ? '1px solid rgba(217, 119, 6, 0.35)' : '1px solid var(--border)',
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                  <span className="mono-num" style={{ minWidth: 22, color: idx === 0 ? '#b45309' : 'var(--text-muted)' }}>
                    #{idx + 1}
                  </span>
                  <span className="color-dot" style={{ background: entry.color, width: 9, height: 9 }} />
                  <span style={{ color: entry.color }}>{entry.name}</span>
                </div>
                <div className="mono-num" style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>
                    夺冠 <strong style={{ color: 'var(--text-main)' }}>{entry.wins}</strong>/{entry.matches}
                  </span>
                  <span>总击杀 {entry.totalKills}</span>
                  <span>趣味奖 {entry.awardsCount}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="panel-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <div className="panel-title">全员 2K 流派亮牌 &amp; 战绩总览</div>
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            按最终淘汰名次排序（累计点含末轮结算发放）
          </span>
        </div>
        {room.config.mode === 'team' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {[...room.teams]
              .filter((t) => room.players.some((p) => p.teamId === t.teamId))
              .sort((a, b) => {
                const aChamp = champ?.id === `team_${a.teamId}` ? 1 : 0;
                const bChamp = champ?.id === `team_${b.teamId}` ? 1 : 0;
                return bChamp - aChamp || b.commanderHp - a.commanderHp;
              })
              .map((team) => {
                const members = room.players
                  .filter((p) => p.teamId === team.teamId)
                  .sort((a, b) => b.killsTotal - a.killsTotal || (b.damageTotal ?? 0) - (a.damageTotal ?? 0));
                const isChampTeam = champ?.id === `team_${team.teamId}`;
                return (
                  <div key={team.teamId} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      className="team-group-header"
                      style={{ borderLeft: `4px solid ${team.color}` }}
                    >
                      <span style={{ fontWeight: 900, color: team.color }}>
                        {team.name} {isChampTeam ? '· 总冠军队' : ''}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {team.aliveInMatch ? `剩余 ${team.commanderHp} HP` : '已淘汰'}
                      </span>
                    </div>
                    <div className="reveal-grid">
                      {members.map((p) =>
                        p.revealedBuild ? (
                          <BuildCard
                            key={p.id}
                            name={p.name}
                            color={p.color}
                            build={p.revealedBuild}
                            isTeamMode={true}
                            isSelf={p.id === room.selfId}
                            subtitle={`已投 ${computeBuildPointCost(p.revealedBuild.attributes)} / 累计 ${p.totalPointsEarned} 点 · ${p.killsTotal}杀/${p.assistsTotal ?? 0}助 · 打卡 ${p.capturesTotal} · 伤害 ${p.damageTotal ?? 0}`}
                          />
                        ) : null,
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        ) : (
          <div className="reveal-grid">
            {[...room.players]
              .sort((a, b) => {
                if (typeof a.finalRank === 'number' && typeof b.finalRank === 'number') {
                  return a.finalRank - b.finalRank;
                }
                return (
                  b.commanderHp - a.commanderHp ||
                  b.killsTotal - a.killsTotal ||
                  (b.damageTotal ?? 0) - (a.damageTotal ?? 0)
                );
              })
              .map((p, idx) =>
                p.revealedBuild ? (
                  <BuildCard
                    key={p.id}
                    name={`#${p.finalRank ?? idx + 1} ${p.name}`}
                    color={p.color}
                    build={p.revealedBuild}
                    isTeamMode={false}
                    isSelf={p.id === room.selfId}
                    subtitle={`${p.aliveInMatch ? `剩余 ${p.commanderHp} HP` : p.eliminatedRound ? `R${p.eliminatedRound} 淘汰` : '已淘汰'} · 已投 ${computeBuildPointCost(p.revealedBuild.attributes)} / 累计 ${p.totalPointsEarned} 点 · ${p.killsTotal}杀/${p.assistsTotal ?? 0}助 · 打卡 ${p.capturesTotal} · 伤害 ${p.damageTotal ?? 0}`}
                  />
                ) : null,
              )}
          </div>
        )}
      </div>
    </div>
  );
};
