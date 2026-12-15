import { RulesButton } from './RulesButton';
import React from 'react';
import { BADGE_BY_ID, computeBuildPointCost, type RoomStatePayload } from '@tank-war/shared';
import { LogOut, RotateCcw } from 'lucide-react';
import { BadgeIcon, MiniTankSvg, MvpCrownIcon } from './BlueprintIcons';
import { BuildCard } from './BuildCard';

interface MatchEndViewProps {
  room: RoomStatePayload;
  onReturnLobby: () => void;
  onLeave: () => void;
}

export const MatchEndView: React.FC<MatchEndViewProps> = ({
  room,
  onReturnLobby,
  onLeave,
}) => {
  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const champ = room.champion;
  const champPlayers = champ
    ? champ.isTeam
      ? room.players.filter((p) => `team_${p.teamId}` === champ.id)
      : room.players.filter((p) => p.id === champ.id)
    : [];
  const leadChamp = champPlayers[0] ?? null;
  const leadChampTopBadges = (leadChamp?.revealedBuild?.badges ?? [])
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
        <h1 style={{ fontSize: 34, fontWeight: 900, color: champ?.color || 'var(--text-main)' }}>
          {champ?.name || '最终胜者'}
        </h1>
        {leadChamp?.revealedBuild && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 2 }}>
            <span className="archetype-banner">
              {leadChamp.revealedBuild.archetypeTitle} · 击杀 {leadChamp.killsTotal} · 打卡 {leadChamp.capturesTotal} · 伤害 {leadChamp.damageTotal}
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

        <div style={{ display: 'flex', gap: 12, marginTop: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
          {isHost ? (
            <button className="btn btn-primary" onClick={onReturnLobby}>
              <RotateCcw size={16} /> 返回大厅再来一局
            </button>
          ) : (
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 700 }}>
              等待房主返回大厅开下一局…
            </span>
          )}
          <button className="btn btn-secondary" onClick={onLeave}>
            <LogOut size={16} /> 退出房间
          </button>
        </div>
      </div>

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
