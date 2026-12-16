import React, { useState } from 'react';
import {
  AI_DIFFICULTY_META,
  AI_DIFFICULTY_ORDER,
  detectRoomPreset,
  GAME_CONSTANTS,
  getMutatorConflictReason,
  MAX_ACTIVE_MUTATORS,
  PACE_PRESETS,
  PARTY_MUTATOR_META,
  PARTY_MUTATOR_ORDER,
  type PartyMutatorId,
  ROOM_PRESET_META,
  ROOM_PRESET_ORDER,
  type RoomConfig,
  type RoomStatePayload,
  TEAM_META,
} from '@tank-war/shared';
import { Bot, Check, Copy, Crown, LogOut, Play, Settings, Trash2, Users } from 'lucide-react';
import { RulesButton } from './RulesButton';
import { MiniTankSvg } from './BlueprintIcons';

const AI_DIFF_SUMMARY: Record<string, string> = {
  rookie: '随意加点、直线交火，不主动攒利息或洗点',
  pro: '按流派凑 3/6/9 徽章，残血会尝试洗点保命',
  all_star: '精准预判折射与躲弹，中前期主动运营存利息',
  hof: '满级折射微操 + 纪律性经济爆发，后期直冲名人堂紫章',
};

interface LobbyViewProps {
  room: RoomStatePayload;
  onUpdateConfig: (partial: Partial<RoomConfig>) => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onSetTeam: (targetId: string, teamId: number) => void;
  onStartMatch: () => void;
  onLeave: () => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  room,
  onUpdateConfig,
  onAddBot,
  onRemoveBot,
  onSetTeam,
  onStartMatch,
  onLeave,
}) => {
  const [copied, setCopied] = useState(false);
  const [copyFallbackUrl, setCopyFallbackUrl] = useState<string | null>(null);
  const [showMutators, setShowMutators] = useState(false);

  const activeMutators: PartyMutatorId[] = room.config.mutators ?? [];
  const activePreset = room.config.preset ?? detectRoomPreset(room.config.pace ?? 'classic', activeMutators);

  const toggleMutator = (mid: PartyMutatorId) => {
    if (!isHost) return;
    if (activeMutators.includes(mid)) {
      onUpdateConfig({ mutators: activeMutators.filter((m) => m !== mid) });
    } else {
      const reason = getMutatorConflictReason(mid, activeMutators, room.config.mode);
      if (reason) return;
      onUpdateConfig({ mutators: [...activeMutators, mid] });
    }
  };

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const offlineHumans = room.players.filter((p) => !p.isBot && !p.connected);
  const activeRoster = room.players.filter((p) => p.isBot || p.connected);
  const populatedTeamCount =
    room.config.mode === 'team'
      ? new Set(activeRoster.map((p) => p.teamId).filter((t) => t !== null)).size
      : 0;
  const teamNotReady = room.config.mode === 'team' && populatedTeamCount < 2;
  const tooFewActive = activeRoster.length < GAME_CONSTANTS.MIN_PLAYERS;
  const canStart = !tooFewActive && !teamNotReady;

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;

  const copyInviteLink = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(inviteUrl)
        .then(() => {
          setCopied(true);
          setCopyFallbackUrl(null);
          window.setTimeout(() => setCopied(false), 1800);
        })
        .catch(() => {
          setCopyFallbackUrl(inviteUrl);
        });
    } else {
      setCopyFallbackUrl(inviteUrl);
    }
  };

  const teamCounts =
    room.config.mode === 'team'
      ? TEAM_META.slice(0, room.config.teamCount).map((tm) => ({
          ...tm,
          count: activeRoster.filter((p) => p.teamId === tm.teamId).length,
        }))
      : [];
  const emptyTeamCount = teamCounts.filter((t) => t.count === 0).length;

  const autoBalanceTeams = () => {
    if (!isHost || room.config.mode !== 'team') return;
    const count = room.config.teamCount;
    activeRoster.forEach((p, idx) => {
      const targetTeam = idx % count;
      if (p.teamId !== targetTeam) {
        onSetTeam(p.id, targetTeam);
      }
    });
  };

  const fillBotsTo = (targetTotal: number) => {
    const need = Math.min(
      GAME_CONSTANTS.MAX_PLAYERS - room.players.length,
      Math.max(0, targetTotal - activeRoster.length),
    );
    for (let i = 0; i < need; i++) {
      onAddBot();
    }
  };

  const startBlockReason = tooFewActive
    ? `还差 ${GAME_CONSTANTS.MIN_PLAYERS - activeRoster.length} 人即可开赛，邀请好友或添加 AI`
    : teamNotReady
      ? '组队模式至少需要 2 支有在线成员的队伍'
      : undefined;

  return (
    <div className="lobby-container">
      <div className="lobby-topbar">
        <div className="lobby-invite">
          <div className="room-code-pill">
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>房间号</span>
            <span className="room-code-text">{room.roomCode}</span>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={copyInviteLink} aria-live="polite">
            {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
            {copied ? '链接已复制' : '复制邀请链接'}
          </button>
        </div>

        <div className="lobby-actions">
          <RulesButton />
          <button className="btn btn-secondary btn-sm" onClick={onLeave}>
            <LogOut size={14} /> 离开房间
          </button>
          {isHost && (
            <button
              className="btn btn-primary"
              disabled={!canStart}
              onClick={onStartMatch}
              title={startBlockReason}
            >
              <Play size={16} /> 开始比赛 ({activeRoster.length}/{GAME_CONSTANTS.MAX_PLAYERS})
            </button>
          )}
        </div>
      </div>

      {copyFallbackUrl && (
        <div className="copy-fallback-box" role="status">
          <span>浏览器未开放自动剪贴板，请手动全选复制链接（或直接报房号 <strong>{room.roomCode}</strong>）：</span>
          <input
            className="copy-fallback-input"
            readOnly
            value={copyFallbackUrl}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setCopyFallbackUrl(null)}
          >
            收起
          </button>
        </div>
      )}

      {isHost && startBlockReason && (
        <div className="lobby-start-hint" role="status">
          {startBlockReason}
        </div>
      )}

      <div className="lobby-grid">
        {/* Roster Panel */}
        <div className="panel-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="panel-title">
              <Users size={18} color="#d9440d" /> 参赛编队
              {offlineHumans.length > 0 && `（离线 ${offlineHumans.length}）`}
            </div>
            <span className="mono-num" style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
              {activeRoster.length}/{GAME_CONSTANTS.MAX_PLAYERS}
            </span>
          </div>

          {room.config.mode === 'team' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="lobby-team-summary" aria-label="各队人数统计" style={{ alignItems: 'center' }}>
                {teamCounts.map((tm) => (
                  <span
                    key={tm.teamId}
                    className="lobby-team-chip"
                    style={{
                      borderLeft: `3px solid ${tm.color}`,
                      opacity: tm.count === 0 ? 0.62 : 1,
                    }}
                  >
                    <span style={{ color: tm.color }}>{tm.name}</span>
                    <span className="mono-num">{tm.count} 人</span>
                  </span>
                ))}
                <span className="mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 700 }}>
                  已入队 {populatedTeamCount}/{room.config.teamCount} 队
                </span>
                {isHost && activeRoster.length >= 2 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: 'auto', padding: '3px 9px', fontSize: 11.5 }}
                    onClick={autoBalanceTeams}
                    title={`按当前在线与 AI 成员均匀分配至 ${room.config.teamCount} 支队伍`}
                  >
                    一键均分队伍
                  </button>
                )}
              </div>
              {emptyTeamCount > 0 && populatedTeamCount >= 2 && (
                <div style={{ fontSize: 11.5, color: '#b45309', fontWeight: 700 }}>
                  提示：当前有 {emptyTeamCount} 支空队伍（{teamCounts.map((t) => t.count).join('/')}），直接开赛将按已入队的 {populatedTeamCount} 支队伍对抗；可点击「一键均分队伍」。
                </div>
              )}
            </div>
          )}

          <div className="roster-list">
            {room.players.map((p, idx) => {
              const isOfflineHuman = !p.isBot && !p.connected;
              const seatLabel = String(idx + 1).padStart(2, '0');
              return (
                <div key={p.id} className={`roster-row ${isOfflineHuman ? 'offline' : ''} ${p.id === room.selfId ? 'self' : ''}`}>
                  <div className="roster-player">
                    <MiniTankSvg
                      color={p.color}
                      size={36}
                      label={seatLabel}
                      isBot={p.isBot}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {p.name}
                        {p.id === room.selfId && (
                          <span style={{ fontSize: 11, color: '#d9440d', fontWeight: 800 }}>(你)</span>
                        )}
                        {p.isHost && <Crown size={14} color="#d97706" />}
                        {p.isBot && <span className="ai-tag-pill">AI</span>}
                        {isOfflineHuman && <span className="offline-pill">离线中 · 开赛将移出</span>}
                      </div>
                    </div>
                  </div>

                  <div className="roster-actions">
                    {room.config.mode === 'team' && (
                      <div className="pill-group">
                        {TEAM_META.slice(0, room.config.teamCount).map((tm) => {
                          const canSwitch = isHost || p.id === room.selfId;
                          const active = p.teamId === tm.teamId;
                          return (
                            <button
                              key={tm.teamId}
                              className="btn btn-sm"
                              aria-pressed={active}
                              disabled={!canSwitch}
                              onClick={() => onSetTeam(p.id, tm.teamId)}
                              style={{
                                background: active ? tm.color : 'var(--bg-surface)',
                                color: active ? '#fff' : 'var(--text-secondary)',
                                border: `1px solid ${active ? tm.color : 'var(--border-strong)'}`,
                              }}
                            >
                              {tm.name}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {isHost && p.isBot && (
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => onRemoveBot(p.id)}
                        title="移除该电脑 AI" aria-label={`移除 AI ${p.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {isHost && room.players.length < GAME_CONSTANTS.MAX_PLAYERS && (
            <div className="lobby-bots">
              <span>AI 匿名出战，流派与加点保密</span>
              <div className="lobby-bot-actions">
                <button className="btn btn-secondary btn-sm" onClick={onAddBot}>
                  <Bot size={16} /> +1 AI
                </button>
                {activeRoster.length < 4 && (
                  <button className="btn btn-secondary btn-sm" onClick={() => fillBotsTo(4)}>
                    补到 4 人
                  </button>
                )}
                {activeRoster.length < 6 && (
                  <button className="btn btn-secondary btn-sm" onClick={() => fillBotsTo(6)}>
                    补到 6 人
                  </button>
                )}
                {activeRoster.length < 8 && (
                  <button className="btn btn-secondary btn-sm" onClick={() => fillBotsTo(8)}>
                    补到 8 人
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Room Settings Panel */}
        <div className="panel-card lobby-settings">
          <div className="panel-title">
            <Settings size={18} color="#2563eb" /> {isHost ? '房间规则配置' : '当前房规摘要'}
          </div>

          {isHost ? (
            <>
              <div>
                <label className="field-label">对战模式</label>
                <div className="pill-group">
                  <button
                    className="capsule-btn" aria-pressed={room.config.mode === 'ffa'}
                    onClick={() => onUpdateConfig({ mode: 'ffa' })}
                  >
                    自由混战 (FFA)
                  </button>
                  <button
                    className="capsule-btn" aria-pressed={room.config.mode === 'team'}
                    onClick={() => onUpdateConfig({ mode: 'team' })}
                  >
                    组队对抗 (Team)
                  </button>
                </div>
              </div>

              {room.config.mode === 'team' && (
                <div>
                  <label className="field-label">分队数量</label>
                  <div className="pill-group">
                    {[2, 3, 4].map((n) => (
                      <button
                        key={n}
                        className="capsule-btn" aria-pressed={room.config.teamCount === n}
                        onClick={() => onUpdateConfig({ teamCount: n })}
                      >
                        {n} 支队伍
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="field-label">玩法预设</label>
                <div className="pill-group">
                  {ROOM_PRESET_ORDER.map((pid) => {
                    const meta = ROOM_PRESET_META[pid];
                    const active = activePreset === pid;
                    return (
                      <button
                        key={pid}
                        className="capsule-btn"
                        aria-pressed={active}
                        onClick={() => onUpdateConfig({ preset: pid })}
                        style={{ borderColor: active ? meta.accentColor : undefined }}
                      >
                        {pid === 'turbo' ? '⚡ ' : pid === 'party' ? '🎉 ' : ''}
                        {meta.name}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
                  {ROOM_PRESET_META[activePreset].summary}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label className="field-label" style={{ marginBottom: 0 }}>
                    派对规则 Mutators（已选 {activeMutators.length}/{MAX_ACTIVE_MUTATORS}）
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowMutators((s) => !s)}
                    style={{ fontSize: 11, padding: '2px 8px' }}
                  >
                    {showMutators ? '收起高级规则' : '自定义派对规则'}
                  </button>
                </div>
                {activeMutators.length > 0 && !showMutators && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {activeMutators.map((mid) => (
                      <span
                        key={mid}
                        className="highlight-tag"
                        style={{
                          borderColor: PARTY_MUTATOR_META[mid].accentColor,
                          color: PARTY_MUTATOR_META[mid].accentColor,
                          fontWeight: 800,
                        }}
                      >
                        {PARTY_MUTATOR_META[mid].name}
                      </span>
                    ))}
                  </div>
                )}
                {showMutators && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                      gap: 6,
                      marginTop: 6,
                    }}
                  >
                    {PARTY_MUTATOR_ORDER.map((mid) => {
                      const meta = PARTY_MUTATOR_META[mid];
                      const selected = activeMutators.includes(mid);
                      const conflict = selected
                        ? null
                        : getMutatorConflictReason(mid, activeMutators, room.config.mode);
                      return (
                        <button
                          key={mid}
                          type="button"
                          disabled={Boolean(conflict)}
                          onClick={() => toggleMutator(mid)}
                          title={conflict ? `${conflict}｜${meta.desc}` : meta.desc}
                          style={{
                            textAlign: 'left',
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: selected
                              ? `2px solid ${meta.accentColor}`
                              : '1px solid var(--border)',
                            background: selected ? `${meta.accentColor}16` : 'var(--bg-deep)',
                            opacity: conflict ? 0.45 : 1,
                            cursor: conflict ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 800, color: selected ? meta.accentColor : 'var(--text-main)' }}>
                            {selected ? '✓ ' : ''}
                            {meta.name}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.3 }}>
                            {conflict ?? meta.shortTag}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="field-label">对局节奏</label>
                <div className="pill-group">
                  {(['classic', 'turbo'] as const).map((p) => {
                    const active = (room.config.pace ?? 'classic') === p;
                    return (
                      <button
                        key={p}
                        className="capsule-btn"
                        aria-pressed={active}
                        onClick={() => onUpdateConfig({ pace: p })}
                      >
                        {p === 'turbo' ? '⚡ ' : ''}
                        {PACE_PRESETS[p].name} ({PACE_PRESETS[p].shortTag})
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
                  {PACE_PRESETS[room.config.pace ?? 'classic'].summary}
                </div>
              </div>

              <div>
                <label className="field-label">每回合整备时长</label>
                <div className="pill-group">
                  {[15, 25, 35, 45].map((sec) => (
                    <button
                      key={sec}
                      className="capsule-btn" aria-pressed={room.config.prepDurationSec === sec}
                      onClick={() => onUpdateConfig({ prepDurationSec: sec })}
                    >
                      {sec} 秒
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="field-label">AI 强度</label>
                <div className="pill-group">
                  {AI_DIFFICULTY_ORDER.map((diff) => {
                    const meta = AI_DIFFICULTY_META[diff];
                    const active = (room.config.aiDifficulty ?? GAME_CONSTANTS.DEFAULT_AI_DIFFICULTY) === diff;
                    return (
                      <button
                        key={diff}
                        className="capsule-btn" aria-pressed={active}
                        onClick={() => onUpdateConfig({ aiDifficulty: diff })}
                      >
                        {meta.name}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
                  {AI_DIFF_SUMMARY[room.config.aiDifficulty ?? GAME_CONSTANTS.DEFAULT_AI_DIFFICULTY]}
                </div>
              </div>

              <div>
                <label className="field-label">战中指挥官底牌</label>
                <div className="pill-group">
                  <button
                    className="capsule-btn"
                    aria-pressed={room.config.allowManualCommanderOrder !== false}
                    onClick={() => onUpdateConfig({ allowManualCommanderOrder: true })}
                  >
                    手动 + 自动兜底
                  </button>
                  <button
                    className="capsule-btn"
                    aria-pressed={room.config.allowManualCommanderOrder === false}
                    onClick={() => onUpdateConfig({ allowManualCommanderOrder: false })}
                  >
                    仅自动触发（竞技）
                  </button>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
                  {room.config.allowManualCommanderOrder === false
                    ? '每轮仅按整备期设定的条件自动触发 1 次，零手速差异'
                    : '战中可随时按 Q / 按钮手动发动 1 次，未按时满足危急条件自动兜底'}
                </div>
              </div>

              {room.config.mode === 'team' && (
                <div>
                  <label className="field-label">洗点宝箱归属</label>
                  <div className="pill-group">
                    <button
                      className="capsule-btn" aria-pressed={!room.config.respecChestForTeam}
                      onClick={() => onUpdateConfig({ respecChestForTeam: false })}
                    >
                      开启者个人获得
                    </button>
                    <button
                      className="capsule-btn" aria-pressed={room.config.respecChestForTeam}
                      onClick={() => onUpdateConfig({ respecChestForTeam: true })}
                    >
                      全队每人获得
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="readonly-rule-grid">
                <div className="readonly-rule-cell">
                  <span>对战模式</span>
                  <strong>{room.config.mode === 'ffa' ? '自由混战 (FFA)' : `组队对抗 (${room.config.teamCount} 队)`}</strong>
                </div>
                <div className="readonly-rule-cell">
                  <span>玩法预设</span>
                  <strong>{ROOM_PRESET_META[activePreset].name}</strong>
                </div>
                <div className="readonly-rule-cell">
                  <span>派对规则</span>
                  <strong>
                    {activeMutators.length > 0
                      ? activeMutators.map((m) => PARTY_MUTATOR_META[m].name).join(' · ')
                      : '关闭（纯净竞技）'}
                  </strong>
                </div>
                <div className="readonly-rule-cell">
                  <span>对局节奏</span>
                  <strong>{PACE_PRESETS[room.config.pace ?? 'classic'].shortTag}</strong>
                </div>
                <div className="readonly-rule-cell">
                  <span>每回合整备</span>
                  <strong className="mono-num">{room.config.prepDurationSec} 秒</strong>
                </div>
                <div className="readonly-rule-cell">
                  <span>AI 强度</span>
                  <strong>
                    {AI_DIFFICULTY_META[room.config.aiDifficulty ?? GAME_CONSTANTS.DEFAULT_AI_DIFFICULTY].name}
                  </strong>
                </div>
                <div className="readonly-rule-cell">
                  <span>指挥官底牌</span>
                  <strong>
                    {room.config.allowManualCommanderOrder === false ? '仅自动触发' : '手动 + 自动兜底'}
                  </strong>
                </div>
                {room.config.mode === 'team' && (
                  <div className="readonly-rule-cell">
                    <span>洗点宝箱归属</span>
                    <strong>{room.config.respecChestForTeam ? '全队每人 1 张' : '开启者 1 张'}</strong>
                  </div>
                )}
              </div>
              <div
                style={{
                  background: 'rgba(37, 99, 235, 0.08)',
                  border: '1px solid rgba(37, 99, 235, 0.25)',
                  borderRadius: 5,
                  padding: '10px 12px',
                  fontSize: 13,
                  color: '#1d4ed8',
                  fontWeight: 700,
                }}
              >
                等待房主开始比赛…{room.config.mode === 'team' ? '（可在参赛编队中切换队伍）' : ''}
              </div>
            </>
          )}

          {/* Blueprint Formation Preview Board (fills right card cleanly & restores tank identity) */}
          <div className="lobby-formation-board" aria-label="出战编队预览">
            <div className="lobby-formation-head">
              <span className="mono-num">DEPLOY.GRID // {room.config.mode === 'team' ? `${populatedTeamCount} 队对抗` : `${activeRoster.length} 车混战`}</span>
              <span className="mono-num" style={{ color: 'var(--bp-orange)' }}>
                READY {activeRoster.length}/{GAME_CONSTANTS.MAX_PLAYERS}
              </span>
            </div>
            {room.config.mode === 'team' ? (
              <div className="lobby-formation-teams">
                {TEAM_META.slice(0, room.config.teamCount).map((tm) => {
                  const members = activeRoster.filter((p) => p.teamId === tm.teamId);
                  return (
                    <div
                      key={tm.teamId}
                      className="lobby-formation-bay"
                      style={{ borderTop: `2.5px solid ${tm.color}` }}
                    >
                      <div className="lobby-formation-bay-title" style={{ color: tm.color }}>
                        {tm.name}
                        <span className="mono-num">{members.length}</span>
                      </div>
                      <div className="lobby-formation-tanks">
                        {members.length > 0 ? (
                          members.map((m) => {
                            const seat = String(room.players.findIndex((x) => x.id === m.id) + 1).padStart(2, '0');
                            return (
                              <div key={m.id} className="lobby-formation-unit" title={m.name}>
                                <MiniTankSvg
                                  color={tm.color}
                                  size={38}
                                  label={seat}
                                  angleDeg={tm.teamId % 2 === 0 ? 0 : 180}
                                  isBot={m.isBot}
                                />
                                <span className="lobby-formation-name">
                                  {m.id === room.selfId ? `${m.name}(你)` : m.name}
                                </span>
                              </div>
                            );
                          })
                        ) : (
                          <span className="lobby-formation-empty">待编入</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="lobby-formation-ffa">
                {activeRoster.map((m, idx) => {
                  const seat = String(room.players.findIndex((x) => x.id === m.id) + 1).padStart(2, '0');
                  const angleDeg = Math.round((idx / Math.max(1, activeRoster.length)) * 360);
                  return (
                    <div key={m.id} className="lobby-formation-unit" title={m.name}>
                      <MiniTankSvg
                        color={m.color}
                        size={40}
                        label={seat}
                        angleDeg={angleDeg}
                        isBot={m.isBot}
                      />
                      <span className="lobby-formation-name">
                        {m.id === room.selfId ? `${m.name}(你)` : m.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
