import React from 'react';
import { type RoomStatePayload, sumAttributes } from '@tank-war/shared';
import { LogOut, RotateCcw, Trophy } from 'lucide-react';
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

  return (
    <div className="summary-container">
      <div
        className="panel-card"
        style={{
          alignItems: 'center',
          textAlign: 'center',
          padding: '32px 24px',
          background:
            'radial-gradient(circle at 50% 0%, rgba(245, 158, 11, 0.16), var(--bg-surface) 70%)',
          borderColor: 'rgba(217, 119, 6, 0.4)',
        }}
      >
        <Trophy size={48} color="#d97706" />
        <div style={{ fontSize: 13, fontWeight: 800, color: '#b45309', letterSpacing: '0.1em' }}>
          经过 {room.round} 回合激战 · 总冠军诞生
        </div>
        <h1 style={{ fontSize: 34, fontWeight: 900, color: champ?.color || 'var(--text-main)' }}>
          {champ?.name || '最终胜者'}
        </h1>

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
            按存活血量 → 击杀 → 总伤害排序（累计点含末轮结算发放）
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
                            subtitle={`已投 ${sumAttributes(p.revealedBuild.attributes)} / 累计 ${p.totalPointsEarned} 点 · ${p.killsTotal}杀/${p.assistsTotal ?? 0}助 · 打卡 ${p.capturesTotal} · 伤害 ${p.damageTotal ?? 0}`}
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
              .sort(
                (a, b) =>
                  b.commanderHp - a.commanderHp ||
                  b.killsTotal - a.killsTotal ||
                  (b.damageTotal ?? 0) - (a.damageTotal ?? 0),
              )
              .map((p) =>
                p.revealedBuild ? (
                  <BuildCard
                    key={p.id}
                    name={p.name}
                    color={p.color}
                    build={p.revealedBuild}
                    isTeamMode={false}
                    isSelf={p.id === room.selfId}
                    subtitle={`剩余 ${p.commanderHp} HP · 已投 ${sumAttributes(p.revealedBuild.attributes)} / 累计 ${p.totalPointsEarned} 点 · ${p.killsTotal}杀/${p.assistsTotal ?? 0}助 · 打卡 ${p.capturesTotal} · 伤害 ${p.damageTotal ?? 0}`}
                  />
                ) : null,
              )}
          </div>
        )}
      </div>
    </div>
  );
};
