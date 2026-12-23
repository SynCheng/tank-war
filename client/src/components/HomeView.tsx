import React, { useEffect, useRef, useState } from 'react';
import {
  type GamePace,
  type ProfileSyncPayload,
  ROOM_CODE_LENGTH,
  PACE_PRESETS,
  ROOM_PRESET_META,
  ROOM_PRESET_ORDER,
  type RoomPresetId,
} from '@tank-war/shared';
import {
  ArrowRight,
  ChevronRight,
  Cloud,
  Crosshair,
  Dices,
  Target,
  CalendarDays,
  LogIn,
  Pause,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { OTPInput, REGEXP_ONLY_DIGITS_AND_CHARS } from 'input-otp';
import clsx from 'clsx';
import { HomeSimCanvas } from './HomeSimCanvas';
import { PosterAvatar } from './PosterAvatar';
import type { AccountSyncState } from './AccountPanel';
import { sfx } from '../sfx';
import { safeLocalGet, safeLocalSet } from '../storage';

import { FRAMES, readProgress } from '../game/training';
const TrainingRoom = React.lazy(() => import('./TrainingRoom'));

interface HomeViewProps {
  initialRoomCode: string;
  profile: ProfileSyncPayload | null;
  syncState: AccountSyncState;
  equippedPosterId: string;
  pendingAction?: 'create' | 'quick' | 'join' | null;
  modalOpen?: boolean;
  onOpenAccount: () => void;
  onOpenCollection: () => void;
  onCreateRoom: (name: string) => void;
  onEnsureGuest: (name: string) => Promise<boolean>;
  onQuickSolo: (
    name: string,
    botCount: number,
    mode: 'ffa' | 'team',
    pace: GamePace,
    preset?: RoomPresetId,
  ) => void;
  onJoinRoom: (roomCode: string, name: string) => void;
}

type HomeTab = 'quick' | 'join';

const RANDOM_CALLSIGNS = [
  '铁甲先知',
  '跳弹大师',
  '钢铁重锤',
  '幽灵炮手',
  '穿甲狐狸',
  '弹道学者',
  '北极星号',
  '棱镜先锋',
  '赤焰炮塔',
  '折跃骑兵',
  '寒霜履带',
  '雷霆哨兵',
  '零号战车',
  '蓝图猎手',
  '矢量炮手',
  '铁幕统帅',
  '相位射手',
  '堡垒中尉',
];

function sanitizeRoomCode(raw: string): string {
  const trimmed = raw.trim();
  // Support pasting full invite URLs like https://host/?room=A7K3
  const urlMatch = trimmed.match(/[?&]room=([a-zA-Z0-9]{4,6})/i);
  const extracted = urlMatch ? urlMatch[1] : trimmed;
  return extracted.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, ROOM_CODE_LENGTH);
}

const QUICK_MODES = [
  { mode: 'ffa', players: 4, label: '4 人混战' },
  { mode: 'ffa', players: 6, label: '6 人混战' },
  { mode: 'ffa', players: 8, label: '8 人混战' },
  { mode: 'team', players: 4, label: '2v2 组队' },
] as const;

// Cut lettering follows the same angles as the console, independent of installed fonts.
const TankWordmark = () => (
  <svg viewBox="0 0 386 52" fill="currentColor" aria-hidden="true">
    <path d="M9 31h59l6 6-11 13H12L2 40zM10 28l6-8h35l13 8zM23 17l6-12h19l8 12z"/>
    <path d="M46 8L78 1v6L46 14zM74 1h9v7h-9z"/>
    <path fill="var(--bp-orange)" d="M29 5h19l8 12H23zM15 21h26l-5 6H11z"/>
    <path d="M35 1h10v4H35zM28 21h4l-5 6h-4zM20 21h4l-5 6h-4z"/>
    <g fill="var(--bp-bg)">
      {[17, 30, 43, 56].map(x => <circle key={x} cx={x} cy="40" r="4.5"/>)}
    </g>
    <g transform="translate(100 5) skewX(-10)" fillRule="evenodd">
      <path d="M0 0h34v10H23v32H11V10H0z"/>
      <path id="title-a" d="M31 42L41 0h17l10 42H56l-1.5-8h-10L43 42zm15-17h7l-3.5-16z"/>
      <path d="M71 42V0h12l12 21V0h11v42H94L82 21v21zM111 0h12v16L134 0h14l-15 20 15 22h-15l-10-17v17h-12z"/>
      <g fill="var(--bp-orange)">
        <path d="M160 0h12l3 26 6-26h11l5 26 4-26h11l-9 42h-13l-4-22-5 22h-13z"/>
        <use href="#title-a" x="178"/>
        <path d="M249 0h29l7 7v15l-6 5 8 15h-14l-7-14h-5v14h-12zm12 10v9h12v-9z"/>
      </g>
    </g>
  </svg>
);

const FormationIcon = ({ players, team }: { players: number; team: boolean }) => (
  <svg className="tac-formation" viewBox="0 0 44 44" fill="currentColor" aria-hidden="true">
    {team ? (
      <>
        <path d="M4 6l13 7-13 7 3-7zm0 18l13 7-13 7 3-7zM40 6l-13 7 13 7-3-7zm0 18l-13 7 13 7-3-7z"/>
        <path d="M22 3v38" stroke="currentColor" strokeDasharray="4 3" opacity=".6"/>
      </>
    ) : (
      <>
        <circle cx="22" cy="22" r="16" fill="none" stroke="currentColor" strokeDasharray="2 3" opacity=".42" />
        <path d="M17 22h10M22 17v10" stroke="currentColor" strokeWidth="2"/>
        {Array.from({ length: players }, (_, i) => (
          <path key={i} d="M17 1l5 2 5-2-5 10z" transform={`rotate(${i * 360 / players} 22 22)`} />
        ))}
      </>
    )}
  </svg>
);

export const HomeView: React.FC<HomeViewProps> = ({
  initialRoomCode,
  profile,
  syncState,
  equippedPosterId,
  pendingAction = null,
  modalOpen = false,
  onOpenAccount,
  onOpenCollection,
  onCreateRoom,
  onEnsureGuest,
  onQuickSolo,
  onJoinRoom,
}) => {
  const [practice, setPractice] = useState<'free' | 'daily' | null>(null);
  const localId = profile?.profileId ?? 'offline';
  const frame = React.useMemo(() => FRAMES[readProgress(localId).frame], [localId, practice]);
  const openPractice = async (mode: 'free' | 'daily') => {
    if (!profile && syncState === 'guest_pending') await onEnsureGuest(name.trim());
    setPractice(mode);
  };
  const cleanedInitial = sanitizeRoomCode(initialRoomCode);

  const [name, setName] = useState(
    () => safeLocalGet('tankwar_name') || `指挥官${Math.floor(100 + Math.random() * 899)}`,
  );
  const [activeTab, setActiveTab] = useState<HomeTab>(cleanedInitial.length > 0 ? 'join' : 'quick');
  const [preset, setPreset] = useState<RoomPresetId>('classic');
  const [joinCode, setJoinCode] = useState<string>(cleanedInitial);
  const [simSeed, setSimSeed] = useState<number>(1);
  const [paused, setPaused] = useState(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  const [diceSpin, setDiceSpin] = useState<boolean>(false);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(() => sfx.isMuted());

  const isCodeComplete = joinCode.length === ROOM_CODE_LENGTH;

  const consoleRef = useRef<HTMLElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const diceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsub = sfx.subscribe(() => setMuted(sfx.isMuted()));
    return () => {
      unsub();
      if (diceTimerRef.current) window.clearTimeout(diceTimerRef.current);
    };
  }, []);

  const persistName = (val: string) => {
    setName(val);
    safeLocalSet('tankwar_name', val);
  };

  const handleRandomCallsign = () => {
    const pool = RANDOM_CALLSIGNS.filter((c) => c !== name);
    const next = pool[Math.floor(Math.random() * pool.length)] || RANDOM_CALLSIGNS[0];
    const suffix = Math.random() < 0.35 ? `${Math.floor(10 + Math.random() * 89)}` : '';
    persistName(`${next}${suffix}`.slice(0, 14));
    setDiceSpin(true);
    if (diceTimerRef.current) window.clearTimeout(diceTimerRef.current);
    diceTimerRef.current = window.setTimeout(() => setDiceSpin(false), 260);
  };

  const transformRoomPaste = (raw: string): string => {
    const trimmed = raw.trim();
    const urlMatch = trimmed.match(/[?&]room=([a-zA-Z0-9]+)/i);
    const rawCore = (urlMatch ? urlMatch[1] : trimmed).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const sanitized = sanitizeRoomCode(raw);
    if (rawCore.length > ROOM_CODE_LENGTH) {
      setCodeNotice(`已自动截取前 ${ROOM_CODE_LENGTH} 位房号（${sanitized}），请核对无误后再加入`);
    } else {
      setCodeNotice(null);
    }
    return sanitized;
  };

  const handleOtpChange = (nextRaw: string) => {
    setCodeNotice(null);
    setJoinCode(nextRaw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, ROOM_CODE_LENGTH));
  };

  return (
    <div className="home-blueprint-root">
      {/* Live AI Ricochet Simulation Canvas Layer (z-index: 0) */}
      <HomeSimCanvas
        consoleRef={consoleRef}
        heroRef={heroRef}
        simSeed={simSeed}
        paused={paused || modalOpen || !!practice}
      />

      {/* Subtle corner tactical blueprint telemetry */}
      <div className="home-corner-tag home-corner-tl" aria-hidden="true">
        <Crosshair size={16} /> SECTOR-01 <span>//</span> GRID.120
      </div>
      <button
        type="button"
        className="home-corner-tag home-corner-tr"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? '继续背景演示' : '暂停背景演示'}
        title={paused ? '继续背景演示' : '暂停背景演示'}
      >
        <i className="home-status-dot" />
        {paused ? 'SIM.PAUSED' : 'SIM.LIVE'}
        {paused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
      </button>

      {/* Centered Foreground Stage */}
      <main className="home-stage">
        {/* Top Visual Header */}
        <header className="home-hero" ref={heroRef}>
          <h1 className="home-title" aria-label="TANK WAR"><TankWordmark /></h1>
          <p className="home-tagline">构筑流派 · AI 自动跳弹对战</p>
        </header>

        {/* Single Centered Tactical Console (AABB Collision Target) */}
        <section className="home-console-wrap" ref={consoleRef} aria-label="战术控制台">
          {/* 4 Minimalist L-shaped Corner Reticle Brackets */}
          <span className="hud-bracket hud-bracket-tl" aria-hidden="true" />
          <span className="hud-bracket hud-bracket-tr" aria-hidden="true" />
          <span className="hud-bracket hud-bracket-bl" aria-hidden="true" />
          <span className="hud-bracket hud-bracket-br" aria-hidden="true" />

          <div className="home-console-surface">
            {/* Identity Bar + Account & Collection Shortcuts */}
            <div className="home-identity-block">
              <div className="home-field-row">
                <label className="home-field-label" htmlFor="commander-name-input">
                  指挥官昵称
                </label>
                <div className="home-identity-chips">
                  <button
                    type="button"
                    className={clsx('home-account-chip', { synced: profile?.kind === 'registered' })}
                    onClick={onOpenAccount}
                  >
                    <Cloud size={12} />
                    {profile?.kind === 'registered'
                      ? syncState === 'synced'
                        ? `已同步 · ${profile.username}`
                        : syncState === 'offline'
                          ? `离线 · ${profile.username}`
                          : '同步中…'
                      : syncState === 'offline'
                        ? '离线临时游玩（不保存）'
                        : profile
                          ? '游客已存档 · 登录 / 注册'
                          : '游客待建档 · 登录 / 注册'}
                  </button>
                  <button
                    type="button"
                    className="home-collection-chip"
                    onClick={onOpenCollection}
                  >
                    <Sparkles size={12} /> 收藏
                  </button>
                  <button
                    type="button"
                    className="home-collection-chip"
                    onClick={() => sfx.toggleMute()}
                    title={muted ? '开启声音 (M)' : '静音 (M)'}
                    aria-label={muted ? '开启声音' : '静音'}
                    aria-pressed={muted}
                  >
                    {muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  </button>
                </div>
              </div>
              <div className="home-name-input-group">
                <button
                  type="button"
                  className="home-avatar-trigger"
                  style={{boxShadow: '0 0 0 3px ' + frame.color, borderRadius: 7}}
                  onClick={onOpenCollection}
                  title="点击更换海报与棋盘"
                  aria-label="更换海报与棋盘"
                >
                  <PosterAvatar
                    posterId={equippedPosterId}
                    name={name}
                    color="#d9440d"
                    size={30}
                  />
                </button>
                <input
                  id="commander-name-input"
                  className="home-name-input"
                  maxLength={14}
                  value={name}
                  onChange={(e) => persistName(e.target.value)}
                  placeholder="输入指挥官代号..."
                />
                <button
                  type="button"
                  className={clsx('home-dice-btn', { spinning: diceSpin })}
                  onClick={handleRandomCallsign}
                  title="随机指挥官代号"
                  aria-label="随机指挥官代号"
                >
                  <Dices size={20} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Dual Mode Tabs */}
            <div className="home-tabs" role="tablist" aria-label="开局方式">
              {(['quick', 'join'] as const).map((tab) => (
                <button
                  key={tab}
                  id={`home-tab-${tab}`}
                  type="button"
                  role="tab"
                  aria-controls="home-panel"
                  aria-selected={activeTab === tab}
                  tabIndex={activeTab === tab ? 0 : -1}
                  className={clsx('home-tab-btn', { active: activeTab === tab })}
                  onKeyDown={(e) => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
                    e.preventDefault();
                    const next = e.key === 'Home' || (e.key !== 'End' && tab === 'join') ? 'quick' : 'join';
                    setActiveTab(next);
                    document.getElementById(`home-tab-${next}`)?.focus();
                  }}
                  onClick={() => {
                    setActiveTab(tab);
                    if (tab === 'join') {
                      requestAnimationFrame(() => otpInputRef.current?.focus());
                    }
                  }}
                >
                  {tab === 'quick' ? <Zap size={16} fill="currentColor" /> : <LogIn size={16} />}
                  {tab === 'quick' ? '单人开局' : '加入好友房间'}
                </button>
              ))}
            </div>

            {activeTab === 'quick' && (
              <div className="home-tab-panel" role="tabpanel" id="home-panel" aria-labelledby="home-tab-quick">
                <div className="pill-group" style={{ marginBottom: 10 }}>
                  {ROOM_PRESET_ORDER.map((pid) => {
                    const meta = ROOM_PRESET_META[pid];
                    return (
                      <button
                        key={pid}
                        type="button"
                        className="capsule-btn"
                        aria-pressed={preset === pid}
                        onClick={() => setPreset(pid)}
                        title={meta.summary}
                        style={{
                          flex: 1,
                          fontSize: 12,
                          borderColor: preset === pid ? meta.accentColor : undefined,
                        }}
                      >
                        {pid === 'turbo' ? '⚡ ' : pid === 'party' ? '🎉 ' : ''}
                        {meta.name}
                      </button>
                    );
                  })}
                </div>
                <div className="quick-facts" aria-live="polite">
                  <b>{PACE_PRESETS[ROOM_PRESET_META[preset].pace].commanderStartHp} 指挥官血量</b>
                  <span>开局 {PACE_PRESETS[ROOM_PRESET_META[preset].pace].openingPoints} 点</span>
                  <span>约 {preset === 'classic' ? '10–15' : '6–9'} 分钟</span>
                </div>
                <div className="home-mode-grid">
                  {QUICK_MODES.map(({ mode, players, label }) => (
                    <button
                      key={label}
                      type="button"
                      className={`tac-mode-btn ${mode === 'team' ? 'tac-mode-blue' : ''}`}
                      disabled={pendingAction !== null}
                      onClick={() =>
                        onQuickSolo(name, players - 1, mode, ROOM_PRESET_META[preset].pace, preset)
                      }
                    >
                      <span className="tac-mode-inner">
                        <FormationIcon players={players} team={mode === 'team'} />
                        <span>
                          <span className="tac-mode-label">
                            {pendingAction === 'quick' ? '正在进场…' : label}
                          </span>
                          <span className="tac-mode-code">你 + {players - 1} AI</span>
                        </span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>

                <div className="lab-links">
                  <button disabled={!!pendingAction || syncState === 'syncing'} onClick={() => void openPractice('free')}><Target size={15}/> 自由训练</button>
                  <button disabled={!!pendingAction || syncState === 'syncing'} onClick={() => void openPractice('daily')}><CalendarDays size={15}/> 每日挑战</button>
                </div>
                <div className="home-divider" aria-hidden="true">
                  <span>多人联机</span>
                </div>

                <div className="tac-primary-wrap">
                  <span className="btn-reticle btn-reticle-tl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-tr" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-bl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-br" aria-hidden="true" />
                  <button
                    type="button"
                    className="tac-primary-btn"
                    disabled={pendingAction !== null}
                    onClick={() => onCreateRoom(name)}
                  >
                    <span className="tac-primary-inner">
                      <Plus size={20} strokeWidth={2.5} />
                      {pendingAction === 'create' ? '正在创建房间…' : '创建好友房间'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Tab 2: Join Friend Room (4-Box Monospace Code Input) */}
            {activeTab === 'join' && (
              <div className="home-tab-panel home-join-panel" role="tabpanel" id="home-panel" aria-labelledby="home-tab-join">
                {isCodeComplete && joinCode === cleanedInitial && (
                  <div className="home-invite-banner">
                    <span>已收到 {cleanedInitial} 房间邀请 · 确认昵称即可加入</span>
                  </div>
                )}
                <div className="home-code-block">
                  <div className="home-field-row">
                    <label className="home-field-label" htmlFor="room-code-otp-input">
                      输入 4 位房间号
                    </label>
                    <span className="home-field-code">ROOM_CODE</span>
                  </div>

                  <OTPInput
                    id="room-code-otp-input"
                    ref={otpInputRef}
                    maxLength={ROOM_CODE_LENGTH}
                    value={joinCode}
                    onChange={handleOtpChange}
                    pasteTransformer={transformRoomPaste}
                    pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
                    inputMode="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-label="4位房间号输入"
                    containerClassName="room-code-otp-container"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing && isCodeComplete) {
                        e.preventDefault();
                        onJoinRoom(joinCode, name);
                      }
                    }}
                    render={({ slots }) => (
                      <div className="room-code-cells">
                        {slots.map((slot, idx) => (
                          <div
                            key={idx}
                            className={clsx('room-code-cell-frame', {
                              filled: Boolean(slot.char),
                              active: slot.isActive,
                            })}
                          >
                            <div className="room-code-cell-display" aria-hidden="true">
                              {slot.char ? (
                                slot.char
                              ) : slot.hasFakeCaret ? (
                                <span className="room-code-caret" />
                              ) : (
                                <span className="room-code-cell-placeholder">—</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  />
                </div>

                <div className="tac-primary-wrap">
                  <span className="btn-reticle btn-reticle-tl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-tr" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-bl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-br" aria-hidden="true" />
                  <button
                    type="button"
                    className="tac-primary-btn tac-primary-blue"
                    disabled={!isCodeComplete || pendingAction !== null}
                    onClick={() => onJoinRoom(joinCode, name)}
                  >
                    <span className="tac-primary-inner">
                      {pendingAction === 'join' ? '正在连接房间…' : '进入房间大厅'}{' '}
                      <ArrowRight size={18} />
                    </span>
                  </button>
                </div>

                {codeNotice && <p className="home-code-warn" role="status">{codeNotice}</p>}
                <p className="home-join-hint">支持 2–8 人对战，可直接粘贴邀请链接</p>
              </div>
            )}
          </div>
        </section>
      </main>

      {practice && <React.Suspense fallback={<div className="stage-lazy-fallback">正在载入训练场…</div>}>
        <TrainingRoom key={localId} dailyMode={practice === 'daily'} profileId={localId}
          boardId={profile?.equippedBoardId} onClose={() => setPractice(null)} />
      </React.Suspense>}

      {/* Bottom-Left Live Sim Capsule (Clickable to regenerate maze & reset demo tanks) */}
      <button
        type="button"
        className="home-sim-pill"
        onClick={() => setSimSeed((s) => s + 1)}
        title="点击重新生成背景迷宫与演示坦克"
      >
        <span className="home-sim-pill-inner">
          <Shuffle size={16} aria-hidden="true" /> 换个迷宫
        </span>
      </button>
    </div>
  );
};
