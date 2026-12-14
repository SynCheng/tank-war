import React, { useEffect, useRef, useState } from 'react';
import { ROOM_CODE_LENGTH } from '@tank-war/shared';
import { HomeSimCanvas } from './HomeSimCanvas';

interface HomeViewProps {
  initialRoomCode: string;
  onCreateRoom: (name: string) => void;
  onQuickSolo: (name: string, botCount: number, mode: 'ffa' | 'team') => void;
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

const CHAMFER_PX = 14;

function sanitizeRoomCode(raw: string): string {
  const trimmed = raw.trim();
  // Support pasting full invite URLs like https://host/?room=A7K3
  const urlMatch = trimmed.match(/[?&]room=([a-zA-Z0-9]{4,6})/i);
  const extracted = urlMatch ? urlMatch[1] : trimmed;
  return extracted.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, ROOM_CODE_LENGTH);
}

/** Minimalist geometric SVG Tank + Crosshair emblem */
const BlueprintTankEmblem: React.FC = () => (
  <svg
    className="home-emblem-svg"
    width="40"
    height="40"
    viewBox="0 0 40 40"
    fill="none"
    aria-hidden="true"
  >
    {/* Outer crosshair ticks */}
    <path d="M20 2V7M20 33V38M2 20H7M33 20H38" stroke="#18181B" strokeWidth="1.4" />
    <circle cx="20" cy="20" r="14.5" stroke="#18181B" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="3 3" />
    {/* Chamfered tank chassis */}
    <polygon
      points="12,13 24,13 27,16 27,24 24,27 12,27 9,24 9,16"
      fill="rgba(255, 90, 31, 0.14)"
      stroke="#18181B"
      strokeWidth="1.5"
    />
    {/* Tracks */}
    <rect x="11" y="10.5" width="14" height="2" fill="#18181B" />
    <rect x="11" y="27.5" width="14" height="2" fill="#18181B" />
    {/* Barrel */}
    <line x1="20" y1="20" x2="34" y2="20" stroke="#18181B" strokeWidth="2.4" />
    <line x1="30.5" y1="20" x2="34.5" y2="20" stroke="#FF5A1F" strokeWidth="2.4" />
    {/* Turret core */}
    <circle cx="18.5" cy="20" r="4" fill="#F4F3EE" stroke="#18181B" strokeWidth="1.5" />
    <circle cx="18.5" cy="20" r="1.5" fill="#FF5A1F" />
  </svg>
);

/** Minimalist Dice / Randomize SVG Icon */
const RandomDiceIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <polygon
      points="4,1.5 14,1.5 16.5,4 16.5,14 14,16.5 4,16.5 1.5,14 1.5,4"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    <circle cx="6" cy="6" r="1.15" fill="currentColor" />
    <circle cx="12" cy="6" r="1.15" fill="currentColor" />
    <circle cx="9" cy="9" r="1.25" fill="#FF5A1F" />
    <circle cx="6" cy="12" r="1.15" fill="currentColor" />
    <circle cx="12" cy="12" r="1.15" fill="currentColor" />
  </svg>
);

export const HomeView: React.FC<HomeViewProps> = ({
  initialRoomCode,
  onCreateRoom,
  onQuickSolo,
  onJoinRoom,
}) => {
  const cleanedInitial = sanitizeRoomCode(initialRoomCode);

  const [name, setName] = useState(
    () => localStorage.getItem('tankwar_name') || `指挥官${Math.floor(100 + Math.random() * 899)}`,
  );
  const [activeTab, setActiveTab] = useState<HomeTab>(cleanedInitial.length > 0 ? 'join' : 'quick');
  const [codeSlots, setCodeSlots] = useState<[string, string, string, string]>(() => [
    cleanedInitial[0] || '',
    cleanedInitial[1] || '',
    cleanedInitial[2] || '',
    cleanedInitial[3] || '',
  ]);
  const [simSeed, setSimSeed] = useState<number>(1);
  const [diceSpin, setDiceSpin] = useState<boolean>(false);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);

  const joinCode = codeSlots.join('');
  const isCodeComplete = codeSlots.every((c) => c.length === 1);

  const consoleRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const codeInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [consoleSize, setConsoleSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  // Measure console exact width/height for razor-sharp 45-deg SVG border overlay
  useEffect(() => {
    const el = consoleRef.current;
    if (!el) return;

    const measure = () => {
      const r = el.getBoundingClientRect();
      setConsoleSize({ w: Math.round(r.width), h: Math.round(r.height) });
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const persistName = (val: string) => {
    setName(val);
    localStorage.setItem('tankwar_name', val);
  };

  const handleRandomCallsign = () => {
    const pool = RANDOM_CALLSIGNS.filter((c) => c !== name);
    const next = pool[Math.floor(Math.random() * pool.length)] || RANDOM_CALLSIGNS[0];
    const suffix = Math.random() < 0.35 ? `${Math.floor(10 + Math.random() * 89)}` : '';
    persistName(`${next}${suffix}`.slice(0, 14));
    setDiceSpin(true);
    window.setTimeout(() => setDiceSpin(false), 320);
  };

  const applyCodeString = (raw: string) => {
    const trimmed = raw.trim();
    const urlMatch = trimmed.match(/[?&]room=([a-zA-Z0-9]+)/i);
    const rawCore = (urlMatch ? urlMatch[1] : trimmed).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const sanitized = sanitizeRoomCode(raw);
    if (rawCore.length > ROOM_CODE_LENGTH) {
      setCodeNotice(`已自动截取前 ${ROOM_CODE_LENGTH} 位房号（${sanitized}），请核对无误后再加入`);
    } else {
      setCodeNotice(null);
    }
    const nextSlots: [string, string, string, string] = [
      sanitized[0] || '',
      sanitized[1] || '',
      sanitized[2] || '',
      sanitized[3] || '',
    ];
    setCodeSlots(nextSlots);
    const focusIdx = Math.min(3, sanitized.length === 4 ? 3 : sanitized.length);
    codeInputRefs.current[focusIdx]?.focus();
  };

  const handleCellChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (!cleaned) {
      setCodeSlots((prev) => {
        const next: [string, string, string, string] = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      applyCodeString(cleaned);
      return;
    }

    setCodeSlots((prev) => {
      const next: [string, string, string, string] = [...prev];
      next[index] = cleaned[0];
      return next;
    });

    if (index < 3) {
      codeInputRefs.current[index + 1]?.focus();
    }
  };

  const handleCellKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (codeSlots[index]) {
        setCodeSlots((prev) => {
          const next: [string, string, string, string] = [...prev];
          next[index] = '';
          return next;
        });
      } else if (index > 0) {
        setCodeSlots((prev) => {
          const next: [string, string, string, string] = [...prev];
          next[index - 1] = '';
          return next;
        });
        codeInputRefs.current[index - 1]?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      codeInputRefs.current[index - 1]?.focus();
      return;
    }

    if (e.key === 'ArrowRight' && index < 3) {
      e.preventDefault();
      codeInputRefs.current[index + 1]?.focus();
      return;
    }

    if (e.key === 'Enter' && isCodeComplete) {
      e.preventDefault();
      onJoinRoom(joinCode, name);
    }
  };

  const handleCodePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    applyCodeString(pasted);
  };

  const buildChamferPoints = (w: number, h: number, c: number): string => {
    const x0 = 0.5;
    const y0 = 0.5;
    const x1 = w - 0.5;
    const y1 = h - 0.5;
    return [
      `${x0 + c},${y0}`,
      `${x1 - c},${y0}`,
      `${x1},${y0 + c}`,
      `${x1},${y1 - c}`,
      `${x1 - c},${y1}`,
      `${x0 + c},${y1}`,
      `${x0},${y1 - c}`,
      `${x0},${y0 + c}`,
    ].join(' ');
  };

  return (
    <div className="home-blueprint-root">
      {/* Live AI Ricochet Simulation Canvas Layer (z-index: 0) */}
      <HomeSimCanvas consoleRef={consoleRef} heroRef={heroRef} simSeed={simSeed} />

      {/* Subtle corner tactical blueprint telemetry */}
      <div className="home-corner-tag home-corner-tl" aria-hidden="true">
        <span>SECTOR-01 // GRID.120</span>
      </div>
      <div className="home-corner-tag home-corner-tr" aria-hidden="true">
        <span>SYS.ONLINE</span>
        <i className="home-status-dot" />
      </div>

      {/* Centered Foreground Stage */}
      <main className="home-stage">
        {/* Top Visual Header */}
        <header className="home-hero" ref={heroRef}>
          <div className="home-title-row">
            <BlueprintTankEmblem />
            <h1 className="home-title">TANK WAR</h1>
          </div>
          <p className="home-tagline">构筑流派 · AI 自动跳弹对战</p>
        </header>

        {/* Single Centered Tactical Console (AABB Collision Target) */}
        <section className="home-console-wrap" ref={consoleRef} aria-label="战术控制台">
          {/* 4 Minimalist L-shaped Corner Reticle Brackets */}
          <span className="hud-bracket hud-bracket-tl" aria-hidden="true" />
          <span className="hud-bracket hud-bracket-tr" aria-hidden="true" />
          <span className="hud-bracket hud-bracket-bl" aria-hidden="true" />
          <span className="hud-bracket hud-bracket-br" aria-hidden="true" />

          {/* Crisp 1px SVG 45-degree Chamfer Border Overlay */}
          {consoleSize.w > 0 && consoleSize.h > 0 && (
            <svg
              className="home-console-border-svg"
              width={consoleSize.w}
              height={consoleSize.h}
              viewBox={`0 0 ${consoleSize.w} ${consoleSize.h}`}
              fill="none"
              aria-hidden="true"
            >
              <polygon
                points={buildChamferPoints(consoleSize.w, consoleSize.h, CHAMFER_PX)}
                stroke="#18181B"
                strokeWidth="1.2"
                strokeOpacity="0.86"
              />
            </svg>
          )}

          {/* Frosted Blueprint Console Surface */}
          <div className="home-console-surface">
            {/* Micro header strip */}
            <div className="home-console-meta">
              <span>CMD.DECK // 01</span>
              <span>READY_FOR_DEPLOY</span>
            </div>

            {/* Identity Bar */}
            <div className="home-identity-block">
              <div className="home-field-row">
                <label className="home-field-label" htmlFor="commander-name-input">
                  你的昵称
                </label>
                <span className="home-field-code">CALLSIGN</span>
              </div>
              <div className="home-name-input-group">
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
                  className={`home-dice-btn ${diceSpin ? 'spinning' : ''}`}
                  onClick={handleRandomCallsign}
                  title="随机指挥官代号"
                  aria-label="随机指挥官代号"
                >
                  <RandomDiceIcon />
                </button>
              </div>
            </div>

            {/* Dual Mode Tabs */}
            <div className="home-tabs" role="tablist" aria-label="开局方式">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'quick'}
                className={`home-tab-btn ${activeTab === 'quick' ? 'active' : ''}`}
                onClick={() => setActiveTab('quick')}
              >
                <span className="home-tab-idx">01</span>
                <span>极速开局</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'join'}
                className={`home-tab-btn ${activeTab === 'join' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('join');
                  window.setTimeout(() => {
                    const firstEmpty = codeSlots.findIndex((c) => !c);
                    const targetIdx = firstEmpty === -1 ? 3 : firstEmpty;
                    codeInputRefs.current[targetIdx]?.focus();
                  }, 20);
                }}
              >
                <span className="home-tab-idx">02</span>
                <span>加入好友房间</span>
              </button>
            </div>

            {/* Tab 1: Quick Start & Create Room */}
            {activeTab === 'quick' && (
              <div className="home-tab-panel" role="tabpanel">
                <div className="home-mode-grid">
                  <button
                    type="button"
                    className="tac-mode-btn tac-mode-orange"
                    onClick={() => onQuickSolo(name, 3, 'ffa')}
                  >
                    <span className="tac-mode-inner">
                      <span className="tac-mode-code">FFA-04 · 含3 AI</span>
                      <span className="tac-mode-label">4人混战</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="tac-mode-btn tac-mode-orange"
                    onClick={() => onQuickSolo(name, 5, 'ffa')}
                  >
                    <span className="tac-mode-inner">
                      <span className="tac-mode-code">FFA-06 · 含5 AI</span>
                      <span className="tac-mode-label">6人混战</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="tac-mode-btn tac-mode-orange"
                    onClick={() => onQuickSolo(name, 7, 'ffa')}
                  >
                    <span className="tac-mode-inner">
                      <span className="tac-mode-code">FFA-08 · 含7 AI</span>
                      <span className="tac-mode-label">8人混战</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="tac-mode-btn tac-mode-blue"
                    onClick={() => onQuickSolo(name, 3, 'team')}
                  >
                    <span className="tac-mode-inner">
                      <span className="tac-mode-code">2V2 · 含3 AI</span>
                      <span className="tac-mode-label">2v2 组队</span>
                    </span>
                  </button>
                </div>

                <div className="home-divider" aria-hidden="true">
                  <span>MULTIPLAYER ROOM</span>
                </div>

                <div className="tac-primary-wrap">
                  <span className="btn-reticle btn-reticle-tl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-tr" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-bl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-br" aria-hidden="true" />
                  <button
                    type="button"
                    className="tac-primary-btn"
                    onClick={() => onCreateRoom(name)}
                  >
                    <span className="tac-primary-inner">
                      <span className="tac-plus-mark">+</span>
                      <span>创建好友开黑房间（生成邀请链接）</span>
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Tab 2: Join Friend Room (4-Box Monospace Code Input) */}
            {activeTab === 'join' && (
              <div className="home-tab-panel" role="tabpanel">
                {cleanedInitial.length === ROOM_CODE_LENGTH && (
                  <div className="home-invite-banner">
                    <span>已收到 {cleanedInitial} 房间邀请 · 确认昵称即可加入</span>
                  </div>
                )}
                <div className="home-code-block">
                  <div className="home-field-row">
                    <label className="home-field-label" htmlFor="room-code-cell-0">
                      输入 4 位房间号
                    </label>
                    <span className="home-field-code">ROOM_CODE</span>
                  </div>

                  <div className="room-code-cells" role="group" aria-label="4位房间号输入">
                    {codeSlots.map((ch, idx) => (
                      <div key={idx} className={`room-code-cell-frame ${ch ? 'filled' : ''}`}>
                        <input
                          id={`room-code-cell-${idx}`}
                          ref={(el) => {
                            codeInputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="text"
                          autoComplete="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          maxLength={4}
                          value={ch}
                          onChange={(e) => handleCellChange(idx, e.target.value)}
                          onKeyDown={(e) => handleCellKeyDown(idx, e)}
                          onPaste={handleCodePaste}
                          onFocus={(e) => e.currentTarget.select()}
                          className="room-code-cell-input"
                          placeholder="—"
                          aria-label={`房间号第 ${idx + 1} 位`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="tac-primary-wrap">
                  <span className="btn-reticle btn-reticle-tl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-tr" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-bl" aria-hidden="true" />
                  <span className="btn-reticle btn-reticle-br" aria-hidden="true" />
                  <button
                    type="button"
                    className="tac-primary-btn tac-primary-blue"
                    disabled={!isCodeComplete}
                    onClick={() => onJoinRoom(joinCode, name)}
                  >
                    <span className="tac-primary-inner">
                      <span>进入房间大厅</span>
                    </span>
                  </button>
                </div>

                {codeNotice && <p className="home-code-warn">{codeNotice}</p>}
                <p className="home-join-hint">支持 2~8 人自由混战或组队对抗，也可直接粘贴邀请链接</p>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Bottom-Left Live Sim Capsule (Clickable to regenerate maze & reset demo tanks) */}
      <button
        type="button"
        className="home-sim-pill"
        onClick={() => setSimSeed((s) => s + 1)}
        title="点击重新生成背景迷宫与演示坦克"
      >
        <span className="home-sim-pill-inner">
          <span className="home-sim-dot" aria-hidden="true" />
          <span className="home-sim-label">演示场 · 换个迷宫</span>
        </span>
      </button>
    </div>
  );
};
