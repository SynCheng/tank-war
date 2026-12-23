import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AI_DIFFICULTY_META,
  BOARD_CATALOG,
  DEFAULT_BOARD_ID,
  DEFAULT_POSTER_ID,
  detectRoomPreset,
  GAME_CONSTANTS,
  getBoardOrDefault,
  getMutatorConflictReason,
  getPosterOrDefault,
  getUnlockProgressText,
  type LobbyStep,
  MAX_ACTIVE_MUTATORS,
  PACE_PRESETS,
  PARTY_MUTATOR_META,
  PARTY_MUTATOR_ORDER,
  type PartyMutatorId,
  type PlayerPublicState,
  POSTER_CATALOG,
  type ProgressStatsSnapshot,
  ROOM_PRESET_META,
  ROOM_PRESET_ORDER,
  type RoomConfig,
  type RoomStatePayload,
  TEAM_META,
} from '@tank-war/shared';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  Copy,
  Crown,
  Image as ImageIcon,
  Lock,
  LogOut,
  Play,
  Settings,
  Shuffle,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { toast } from 'sonner';
import { sfx } from '../sfx';
import { RulesButton } from './RulesButton';
import { AiStrengthSelector } from './AiStrengthSelector';
import { BlueprintDialog } from './ui/BlueprintOverlay';

const DEFAULT_PROGRESS: ProgressStatsSnapshot = {
  winsTotal: 0,
  roundWinsTotal: 0,
  capturesTotal: 0,
  earnedAwards: [],
  earnedFeats: [],
};

interface LobbyViewProps {
  room: RoomStatePayload;
  ownedPosters?: readonly string[];
  ownedBoards?: readonly string[];
  progressStats?: ProgressStatsSnapshot;
  onUpdateConfig: (partial: Partial<RoomConfig>) => void;
  onSetLobbyStep: (step: LobbyStep) => void;
  onSetRosterReady: (ready: boolean) => void;
  onBalanceTeams: () => void;
  onSetCosmetics: (posterId?: string, boardId?: string) => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onSetTeam: (targetId: string, teamId: number) => void;
  onStartMatch: () => void;
  onLeave: () => void;
  onOpenCollection?: () => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  room,
  ownedPosters = [DEFAULT_POSTER_ID],
  ownedBoards = [DEFAULT_BOARD_ID],
  progressStats = DEFAULT_PROGRESS,
  onUpdateConfig,
  onSetLobbyStep,
  onSetRosterReady,
  onBalanceTeams,
  onSetCosmetics,
  onAddBot,
  onRemoveBot,
  onSetTeam,
  onStartMatch,
  onLeave,
  onOpenCollection,
}) => {
  const [copied, setCopied] = useState(false);
  const [copySwapping, setCopySwapping] = useState(false);
  const [copyFallbackUrl, setCopyFallbackUrl] = useState<string | null>(null);
  const [showMutators, setShowMutators] = useState(false);
  const [previewPlayer, setPreviewPlayer] = useState<PlayerPublicState | null>(null);
  const [selfPickerOpen, setSelfPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'poster' | 'board'>('poster');
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});
  const [muted, setMuted] = useState(() => sfx.isMuted());
  const copyTimerRef = useRef<number | null>(null);
  const swapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsub = sfx.subscribe(() => setMuted(sfx.isMuted()));
    return () => {
      unsub();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current);
    };
  }, []);

  const ownedPosterSet = useMemo(() => new Set(ownedPosters), [ownedPosters]);
  const ownedBoardSet = useMemo(() => new Set(ownedBoards), [ownedBoards]);

  const lobbyStep: LobbyStep = room.lobbyStep ?? 'settings';
  const activeMutators: PartyMutatorId[] = room.config.mutators ?? [];
  const activePreset =
    room.config.preset ?? detectRoomPreset(room.config.pace ?? 'classic', activeMutators);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const offlineHumans = room.players.filter((p) => !p.isBot && !p.connected);
  const activeRoster = room.players.filter((p) => p.isBot || p.connected);
  const onlineHumans = room.players.filter((p) => !p.isBot && p.connected);
  const unreadyOtherHumans = onlineHumans.filter((p) => p.id !== room.selfId && !p.rosterReady);

  const populatedTeamCount =
    room.config.mode === 'team'
      ? new Set(activeRoster.map((p) => p.teamId).filter((t) => t !== null)).size
      : 0;
  const teamNotReady = room.config.mode === 'team' && populatedTeamCount < 2;
  const tooFewActive = activeRoster.length < GAME_CONSTANTS.MIN_PLAYERS;
  const waitingOthers = isHost && unreadyOtherHumans.length > 0;
  const wrongSeriesSize = !!room.config.seriesLength &&
    (room.config.mode === 'team' ? populatedTeamCount : activeRoster.length) !== 2;
  const canLaunch = !wrongSeriesSize && !tooFewActive && !teamNotReady && !waitingOthers;

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;

  const copyInviteLink = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(inviteUrl)
        .then(() => {
          setCopySwapping(true);
          if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current);
          swapTimerRef.current = window.setTimeout(() => setCopySwapping(false), 140);
          setCopied(true);
          setCopyFallbackUrl(null);
          toast.success(`房间 #${room.roomCode} 邀请链接已复制`, { duration: 2200 });
          if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
          copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
        })
        .catch(() => setCopyFallbackUrl(inviteUrl));
    } else {
      setCopyFallbackUrl(inviteUrl);
    }
  };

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

  const fillBotsTo = (targetTotal: number) => {
    const need = Math.min(
      GAME_CONSTANTS.MAX_PLAYERS - room.players.length,
      Math.max(0, targetTotal - activeRoster.length),
    );
    for (let i = 0; i < need; i++) {
      onAddBot();
    }
  };

  const summaryLine = [
    room.config.mode === 'team' ? `组队 · ${room.config.teamCount} 队` : '自由混战',
    activeMutators.includes('one_life')
      ? '一命定胜负'
      : room.config.pace === 'turbo'
        ? '极速'
        : '经典',
    ...(room.config.seriesLength ? [room.config.seriesLength === 3 ? '三局两胜' : '五局三胜'] : []),
    `${room.config.prepDurationSec} 秒整备`,
    `AI ${AI_DIFFICULTY_META[room.config.aiDifficulty]?.name ?? room.config.aiDifficulty}`,
    ...(activeMutators.length > 0
      ? [activeMutators.map((m) => PARTY_MUTATOR_META[m].shortTag).join('+')]
      : []),
  ].join(' · ');

  const launchBlockReason = wrongSeriesSize ? '固定赛制仅限两人混战或两支队伍' : tooFewActive
    ? `还差 ${GAME_CONSTANTS.MIN_PLAYERS - activeRoster.length} 人即可出战，可邀请好友或添加 AI`
    : teamNotReady
      ? '组队模式至少需要 2 支有在线成员的队伍'
      : waitingOthers
        ? `等待 ${unreadyOtherHumans.map((p) => p.name).join('、')} 确认出战`
        : undefined;

  const markImgFailed = (key: string) =>
    setFailedImgs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  const renderPosterCard = (p: PlayerPublicState) => {
    const poster = getPosterOrDefault(p.posterId);
    const board = getBoardOrDefault(p.boardId);
    const isSelf = p.id === room.selfId;
    const isOffline = !p.isBot && !p.connected;
    const teamMeta =
      room.config.mode === 'team' && p.teamId !== null ? TEAM_META[p.teamId] : null;
    const accent = teamMeta?.color ?? p.color;
    const teamLetter =
      room.config.mode === 'team' && p.teamId !== null ? String.fromCharCode(65 + p.teamId) : null;
    const posterImgKey = `poster:${poster.id}`;
    const boardImgKey = `board:${board.id}`;

    return (
      <div
        key={p.id}
        className={clsx('roster-poster-card', {
          self: isSelf,
          offline: isOffline,
          ready: p.rosterReady,
        })}
        style={{ borderColor: isSelf ? '#d9440d' : accent }}
        onClick={() => {
          if (isSelf) {
            setSelfPickerOpen(true);
          } else {
            setPreviewPlayer(p);
          }
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isSelf) setSelfPickerOpen(true);
            else setPreviewPlayer(p);
          }
        }}
        aria-label={isSelf ? `${p.name}（我），点击更换海报和棋盘` : `${p.name}，点击预览搭配`}
      >
        <div className="roster-poster-media">
          {!failedImgs[posterImgKey] ? (
            <img
              src={poster.thumbUrl || poster.imageUrl}
              alt={poster.name}
              loading="lazy"
              decoding="async"
              onError={() => markImgFailed(posterImgKey)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: `50% ${poster.avatarCropY}%`,
              }}
            />
          ) : (
            <div className="roster-poster-fallback" style={{ background: accent }}>
              <span>{teamLetter ?? p.name.slice(0, 1)}</span>
              <small>{poster.name}</small>
            </div>
          )}

          <div className="roster-poster-top-tags">
            {teamLetter && (
              <span className="roster-team-pill" style={{ background: accent }}>
                {teamLetter} 队
              </span>
            )}
            {p.isHost && (
              <span className="roster-badge-chip host">
                <Crown size={11} /> 房主
              </span>
            )}
            {p.isBot && <span className="roster-badge-chip ai">AI</span>}
            {isSelf && <span className="roster-badge-chip me">我</span>}
            {isOffline && <span className="roster-badge-chip offline">断线</span>}
          </div>

          {isHost && p.isBot && (
            <button
              type="button"
              className="roster-bot-remove"
              title={`移除 AI ${p.name}`}
              aria-label={`移除 AI ${p.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveBot(p.id);
              }}
            >
              <Trash2 size={12} />
            </button>
          )}

          <div className="roster-poster-bottom">
            <div className="roster-poster-player-row">
              <span className="roster-player-name">{p.name}</span>
              <span className={`roster-ready-stamp ${p.rosterReady ? 'ok' : ''}`}>
                {p.rosterReady ? '✓ 已确认' : isOffline ? '离线' : '未确认'}
              </span>
            </div>
            <div className="roster-poster-title">{poster.name}</div>
          </div>
        </div>

        {/* Bottom horizontal board thumbnail strip */}
        <div className="roster-board-strip">
          <div className="roster-board-thumb">
            {!failedImgs[boardImgKey] ? (
              <img
                src={board.thumbUrl || board.imageUrl}
                alt={board.name}
                loading="lazy"
                decoding="async"
                onError={() => markImgFailed(boardImgKey)}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ width: '100%', height: '100%', background: board.accentColor }} />
            )}
          </div>
          <span className="roster-board-name">{board.name}</span>
          <span className="roster-board-hint">{isSelf ? '换图' : '预览'}</span>
        </div>

        {room.config.mode === 'team' && (isHost || isSelf) && (
          <div
            className="roster-quick-team-bar"
            onClick={(e) => e.stopPropagation()}
          >
            {TEAM_META.slice(0, room.config.teamCount).map((tm) => {
              const active = p.teamId === tm.teamId;
              const letter = String.fromCharCode(65 + tm.teamId);
              return (
                <button
                  key={tm.teamId}
                  type="button"
                  className={`roster-team-mini-btn ${active ? 'active' : ''}`}
                  style={{
                    borderColor: active ? tm.color : 'var(--border)',
                    background: active ? tm.color : 'transparent',
                    color: active ? '#fff' : tm.color,
                  }}
                  onClick={() => onSetTeam(p.id, tm.teamId)}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="lobby-container">
      {/* Shared Top Bar */}
      <div className="lobby-topbar">
        <div className="lobby-invite">
          <div className="room-code-pill">
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>房间号</span>
            <span className="room-code-text">{room.roomCode}</span>
          </div>
          <button className="btn btn-secondary btn-sm copy-invite-btn" onClick={copyInviteLink} aria-live="polite">
            <span className={clsx('copy-invite-content', { swapping: copySwapping })}>
              {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
              {copied ? '已复制' : '复制邀请'}
            </span>
          </button>
          {lobbyStep === 'roster' && (
            <div className="lobby-summary-chip" title={summaryLine}>
              <span>{summaryLine}</span>
              {isHost && (
                <button
                  type="button"
                  className="lobby-summary-edit-btn"
                  onClick={() => onSetLobbyStep('settings')}
                >
                  <Settings size={12} /> 修改设置
                </button>
              )}
            </div>
          )}
        </div>

        <div className="lobby-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => sfx.toggleMute()}
            title={muted ? '开启声音 (M)' : '静音 (M)'}
            aria-label={muted ? '开启声音' : '静音'}
            aria-pressed={muted}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <RulesButton />
          <button className="btn btn-secondary btn-sm" onClick={onLeave}>
            <LogOut size={14} /> 离开房间
          </button>
        </div>
      </div>

      {copyFallbackUrl && (
        <div className="copy-fallback-box" role="status">
          <span>请手动复制邀请链接（或报房号 <strong>{room.roomCode}</strong>）：</span>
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

      {/* ===== STEP 1: ROOM SETTINGS ===== */}
      {lobbyStep === 'settings' && (
        <div className="panel-card lobby-settings-stage">
          <div className="lobby-step-header">
            <div>
              <div className="panel-title">
                <Settings size={18} color="#d9440d" /> 第 1 步 · 本局规则设置
              </div>
              <p className="lobby-step-sub">
                {isHost
                  ? '先定好对战模式、节奏、变体与电脑强度，再进入海报组队页调整阵容与外观。'
                  : '房主正在确认本局规则设置，完成后将自动同步至海报组队页。'}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="mono-num" style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
                当前在线 {activeRoster.length}/{GAME_CONSTANTS.MAX_PLAYERS}
              </span>
              {isHost && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onSetLobbyStep('roster')}
                >
                  进入海报组队 <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>

          <div className="lobby-settings-grid">
            {/* Mode & Teams */}
            <div className="setting-box">
              <div className="setting-label">对战模式</div>
              <div className="pill-group">
                <button
                  className={`capsule-btn ${room.config.mode === 'ffa' ? 'active' : ''}`}
                  disabled={!isHost}
                  onClick={() => onUpdateConfig({ mode: 'ffa' })}
                >
                  自由混战 (FFA)
                </button>
                <button
                  className={`capsule-btn ${room.config.mode === 'team' ? 'active' : ''}`}
                  disabled={!isHost}
                  onClick={() => onUpdateConfig({ mode: 'team' })}
                >
                  组队对抗 (2~4 队)
                </button>
              </div>
              {room.config.mode === 'team' && (
                <div style={{ marginTop: 10 }}>
                  <div className="setting-label">队伍数量</div>
                  <div className="pill-group">
                    {[2, 3, 4].map((cnt) => (
                      <button
                        key={cnt}
                        className={`capsule-btn ${room.config.teamCount === cnt ? 'active' : ''}`}
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ teamCount: cnt })}
                      >
                        {cnt} 队
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Preset & Pace */}
            <div className="setting-box">
              <div className="setting-label">对局预设与节奏</div>
              <div className="pill-group">
                {ROOM_PRESET_ORDER.map((pid) => {
                  const meta = ROOM_PRESET_META[pid];
                  return (
                    <button
                      key={pid}
                      className={`capsule-btn ${activePreset === pid ? 'active' : ''}`}
                      disabled={!isHost}
                      onClick={() => onUpdateConfig({ preset: pid })}
                    >
                      {meta.name}
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                {ROOM_PRESET_META[activePreset].summary}
              </div>
              <div className="pill-group" style={{ marginTop: 8 }}>
                {(['classic', 'turbo'] as const).map((paceId) => (
                  <button
                    key={paceId}
                    className={`capsule-btn ${room.config.pace === paceId ? 'active' : ''}`}
                    disabled={!isHost}
                    onClick={() => onUpdateConfig({ pace: paceId })}
                  >
                    {PACE_PRESETS[paceId].shortTag}
                  </button>
                ))}
              </div>
            </div>

            {/* Prep Duration & Permissions */}
            <div className="setting-box">
              <div className="setting-label">整备思考时长</div>
              <div className="pill-group">
                {[15, 20, 25, 30, 40].map((sec) => (
                  <button
                    key={sec}
                    className={`capsule-btn mono-num ${room.config.prepDurationSec === sec ? 'active' : ''}`}
                    disabled={!isHost}
                    onClick={() => onUpdateConfig({ prepDurationSec: sec })}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 10 }}>
                <div className="setting-label">指挥令权限</div>
                <div className="pill-group">
                  <button
                    className={`capsule-btn ${room.config.allowManualCommanderOrder !== false ? 'active' : ''}`}
                    disabled={!isHost}
                    onClick={() => onUpdateConfig({ allowManualCommanderOrder: true })}
                  >
                    自动 + 手动 (Q)
                  </button>
                  <button
                    className={`capsule-btn ${room.config.allowManualCommanderOrder === false ? 'active' : ''}`}
                    disabled={!isHost}
                    onClick={() => onUpdateConfig({ allowManualCommanderOrder: false })}
                  >
                    仅自动触发
                  </button>
                </div>
              </div>
            </div>

            {/* AI Difficulty */}
            <div className="setting-box">
              <div className="setting-label">系列赛</div>
              <div className="pill-group">
                {([0, 3, 5] as const).map(n => <button key={n}
                  className={'capsule-btn ' + ((room.config.seriesLength ?? 0) === n ? 'active' : '')}
                  disabled={!isHost} onClick={() => onUpdateConfig({seriesLength: n})}>
                  {n === 3 ? '三局两胜' : n === 5 ? '五局三胜' : '自由累计'}
                </button>)}
              </div>
              <small>固定赛制限双方对战。换赛制或更换固定阵容会重新计分。</small>
              {!!room.config.seriesLength && room.series && <div className="lobby-series-score">
                {room.series.leaderboard.map(p => p.name + ' ' + p.wins).join(' ∶ ')}
                {room.series.winnerKey && ' · 已结束，下局重新计分'}
              </div>}
              <div className="setting-label">电脑思考强度（仅影响电脑对手）</div>
              <AiStrengthSelector
                value={room.config.aiDifficulty}
                disabled={!isHost}
                onChange={(aiDifficulty) => onUpdateConfig({ aiDifficulty })}
              />
            </div>
          </div>

          {/* Collapsible Party Mutators */}
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowMutators((v) => !v)}
            >
              派对变体规则（已选 {activeMutators.length}/{MAX_ACTIVE_MUTATORS}）{showMutators ? ' ▲' : ' ▼'}
            </button>
            {showMutators && (
              <div className="mutator-grid" style={{ marginTop: 10 }}>
                {PARTY_MUTATOR_ORDER.map((mid) => {
                  const meta = PARTY_MUTATOR_META[mid];
                  const active = activeMutators.includes(mid);
                  const conflict = active
                    ? null
                    : getMutatorConflictReason(mid, activeMutators, room.config.mode);
                  return (
                    <button
                      key={mid}
                      type="button"
                      className={`mutator-card ${active ? 'active' : ''}`}
                      disabled={!isHost || Boolean(conflict)}
                      onClick={() => toggleMutator(mid)}
                      title={conflict ?? meta.desc}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ color: active ? meta.accentColor : 'var(--text-main)' }}>
                          {meta.name}
                        </strong>
                        <span className="mutator-tag">{meta.shortTag}</span>
                      </div>
                      <p>{conflict ?? meta.desc}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== STEP 2: POSTER TEAM-UP ROSTER ===== */}
      {lobbyStep === 'roster' && (
        <div className="lobby-roster-stage">
          <div className="lobby-roster-toolbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div className="panel-title" style={{ margin: 0 }}>
                <Users size={18} color="#d9440d" /> 海报组队 ({activeRoster.length}/{GAME_CONSTANTS.MAX_PLAYERS})
              </div>
              {offlineHumans.length > 0 && (
                <span className="offline-pill">离线 {offlineHumans.length} 人（出战将移出）</span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {isHost && room.config.mode === 'team' && activeRoster.length >= 2 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onBalanceTeams}
                >
                  <Shuffle size={14} /> 均分队伍
                </button>
              )}
              {isHost && room.players.length < GAME_CONSTANTS.MAX_PLAYERS && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onAddBot}
                  >
                    <Bot size={14} /> + 添加电脑
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      fillBotsTo(room.config.seriesLength ? (room.config.mode === 'team' ? 4 : 2) :
                        room.config.mode === 'team' ? room.config.teamCount * 2 : 4)
                    }
                  >
                    快速凑桌
                  </button>
                </>
              )}
            </div>
          </div>

          {isHost && launchBlockReason && (
            <div className="lobby-start-hint" role="status">
              {launchBlockReason}
            </div>
          )}

          {/* Poster Cards Layout: Grouped by Team vs FFA Seats */}
          {room.config.mode === 'team' ? (
            <div className="poster-teams-grid">
              {TEAM_META.slice(0, room.config.teamCount).map((tm) => {
                const members = room.players.filter((p) => p.teamId === tm.teamId);
                const letter = String.fromCharCode(65 + tm.teamId);
                return (
                  <div
                    key={tm.teamId}
                    className="poster-team-group"
                    style={{ borderTopColor: tm.color }}
                  >
                    <div className="poster-team-group-head">
                      <span style={{ color: tm.color, fontWeight: 900 }}>
                        {letter} 队 · {tm.name}
                      </span>
                      <span className="mono-num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {members.length} 人
                      </span>
                    </div>
                    <div className="poster-team-cards">
                      {members.map(renderPosterCard)}
                      {members.length === 0 && (
                        <div className="poster-empty-slot">空席位（点击上方队伍字母可切入）</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="poster-ffa-grid">
              {room.players.map(renderPosterCard)}
            </div>
          )}

          {/* Bottom Action Dock */}
          <div className="roster-action-dock">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {isHost && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onSetLobbyStep('settings')}
                >
                  <ArrowLeft size={15} /> 返回设置
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelfPickerOpen(true)}
              >
                <ImageIcon size={15} /> 更换海报 / 棋盘
              </button>
              {onOpenCollection && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onOpenCollection}
                >
                  打开收藏馆
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {self && !self.isBot && (
                <button
                  type="button"
                  className={`btn ${self.rosterReady ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => onSetRosterReady(!self.rosterReady)}
                >
                  <Check size={16} />
                  {self.rosterReady ? '已确认出战（点击取消）' : '确认出战'}
                </button>
              )}
              {isHost && (
                <button
                  type="button"
                  className="btn btn-primary launch-go-btn"
                  disabled={!canLaunch}
                  title={launchBlockReason}
                  onClick={onStartMatch}
                >
                  <Play size={16} /> 出战 ({activeRoster.length}/{GAME_CONSTANTS.MAX_PLAYERS})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== SELF QUICK COSMETIC PICKER MODAL ===== */}
      <BlueprintDialog
        open={selfPickerOpen && Boolean(self)}
        onOpenChange={setSelfPickerOpen}
        ariaLabel="我的出战搭配"
        className="cosmetic-modal-card"
      >
        {self && (
          <>
            <div className="cosmetic-modal-head">
              <div>
                <strong>我的出战搭配（更换不取消确认状态）</strong>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  海报对全房可见 · 棋盘仅自己战场显示，不影响迷宫碰撞
                </div>
              </div>
              <button
                type="button"
                className="rules-close-btn"
                onClick={() => setSelfPickerOpen(false)}
                aria-label="关闭搭配"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rules-tabs" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={clsx('rules-tab-btn', { active: pickerTab === 'poster' })}
                onClick={() => setPickerTab('poster')}
              >
                海报 ({ownedPosters.length}/{POSTER_CATALOG.length})
              </button>
              <button
                type="button"
                className={clsx('rules-tab-btn', { active: pickerTab === 'board' })}
                onClick={() => setPickerTab('board')}
              >
                棋盘背景 ({ownedBoards.length}/{BOARD_CATALOG.length})
              </button>
            </div>

            {pickerTab === 'poster' ? (
              <div className="quick-picker-grid posters">
                {POSTER_CATALOG.map((p) => {
                  const owned = ownedPosterSet.has(p.id);
                  const equipped = (self.posterId ?? DEFAULT_POSTER_ID) === p.id;
                  const prog = getUnlockProgressText(p.unlock, progressStats);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={clsx('quick-picker-item', { equipped, locked: !owned })}
                      disabled={!owned}
                      onClick={() => onSetCosmetics(p.id, undefined)}
                      title={owned ? p.subtitle : `未解锁：${prog.text}`}
                    >
                      <div className="quick-picker-thumb poster">
                        <img
                          src={p.thumbUrl || p.imageUrl}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          style={{ objectPosition: `50% ${p.avatarCropY}%` }}
                        />
                        {!owned && (
                          <span className="quick-lock-badge">
                            <Lock size={12} />
                          </span>
                        )}
                      </div>
                      <div className="quick-picker-name">{p.name}</div>
                      <div className="quick-picker-sub">{owned ? (equipped ? '已装备' : p.categoryLabel) : prog.text}</div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="quick-picker-grid boards">
                {BOARD_CATALOG.map((b) => {
                  const owned = ownedBoardSet.has(b.id);
                  const equipped = (self.boardId ?? DEFAULT_BOARD_ID) === b.id;
                  const prog = getUnlockProgressText(b.unlock, progressStats);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={clsx('quick-picker-item', { equipped, locked: !owned })}
                      disabled={!owned}
                      onClick={() => onSetCosmetics(undefined, b.id)}
                      title={owned ? b.subtitle : `未解锁：${prog.text}`}
                    >
                      <div className="quick-picker-thumb board">
                        <img
                          src={b.thumbUrl || b.imageUrl}
                          alt={b.name}
                          loading="lazy"
                          decoding="async"
                        />
                        {!owned && (
                          <span className="quick-lock-badge">
                            <Lock size={12} />
                          </span>
                        )}
                      </div>
                      <div className="quick-picker-name">{b.name}</div>
                      <div className="quick-picker-sub">{owned ? (equipped ? '已装备' : b.subtitle) : prog.text}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </BlueprintDialog>

      {/* ===== OTHER PLAYER LOADOUT PREVIEW MODAL ===== */}
      <BlueprintDialog
        open={Boolean(previewPlayer)}
        onOpenChange={(next) => {
          if (!next) setPreviewPlayer(null);
        }}
        ariaLabel={previewPlayer ? `${previewPlayer.name} 的出战搭配预览` : '出战搭配预览'}
        className="cosmetic-modal-card preview-other"
      >
        {previewPlayer && (() => {
          const poster = getPosterOrDefault(previewPlayer.posterId);
          const board = getBoardOrDefault(previewPlayer.boardId);
          const ownPoster = ownedPosterSet.has(poster.id);
          const ownBoard = ownedBoardSet.has(board.id);
          const posterProg = getUnlockProgressText(poster.unlock, progressStats);
          const boardProg = getUnlockProgressText(board.unlock, progressStats);
          return (
            <>
              <div className="cosmetic-modal-head">
                <div>
                  <strong>{previewPlayer.name} 的出战搭配预览</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    仅预览已装备外观 · 下方进度为你自己的解锁状态
                  </div>
                </div>
                <button
                  type="button"
                  className="rules-close-btn"
                  onClick={() => setPreviewPlayer(null)}
                  aria-label="关闭预览"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="other-preview-layout">
                <div className="other-preview-poster">
                  <img
                    src={poster.imageUrl}
                    alt={poster.name}
                    decoding="async"
                    style={{ objectPosition: `50% ${poster.avatarCropY}%` }}
                  />
                  <div className="other-preview-meta">
                    <strong>{poster.name}</strong>
                    <span>{ownPoster ? '你已拥有此海报' : `解锁条件：${posterProg.text}`}</span>
                    {ownPoster && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          onSetCosmetics(poster.id, undefined);
                          setPreviewPlayer(null);
                        }}
                      >
                        使用同款海报
                      </button>
                    )}
                  </div>
                </div>

                <div className="other-preview-board">
                  <img src={board.imageUrl} alt={board.name} decoding="async" />
                  <div className="other-preview-meta">
                    <strong>{board.name}</strong>
                    <span>{ownBoard ? '你已拥有此棋盘' : `解锁条件：${boardProg.text}`}</span>
                    {ownBoard && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          onSetCosmetics(undefined, board.id);
                          setPreviewPlayer(null);
                        }}
                      >
                        使用同款棋盘
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          );
        })()}
      </BlueprintDialog>
    </div>
  );
};
