import React, { useEffect, useRef, useState } from 'react';
import {
  ARENA_RULEBOOK_CARDS,
  ATTR_KEYS,
  ATTRIBUTES_META,
  BADGES,
  buildContextualRulebook,
  COMMANDER_ORDER_META,
  GAME_CONSTANTS,
  getBattleEventSchedule,
  PARTY_MUTATOR_META,
  type ArenaPreview,
  type ArenaRuleId,
  type RoomConfig,
  type RoomPhase,
} from '@tank-war/shared';
import {
  Award,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Flame,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { ArenaPreviewCard } from './ArenaPreviewCard';
import { BadgePreviewCanvas } from './BadgePreviewCanvas';
import { BlueprintDialog } from './ui/BlueprintOverlay';

type RuleTab = 'quick' | 'badges' | 'events' | 'economy';

interface RulesModalProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  phase?: RoomPhase;
  phaseEndsAt?: number;
  config?: RoomConfig;
  nextArena?: ArenaPreview;
  round?: number;
}

/**
 * Interactive 3.6s miniature Canvas walkthrough for Card 2 ("为什么坦克自己在动？").
 * Supports pause/replay and clickable retreat order route preview.
 */
const AutoBattleMiniDemo: React.FC<{
  playing: boolean;
  showRetreatPreview: boolean;
  seed: number;
}> = ({ playing, showRetreatPreview, seed }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 236;
    const H = 116;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    let rafId = 0;
    const startAt = performance.now();
    const LOOP_MS = 3800;

    const draw = (now: number) => {
      const t = reducedMotion || !playing ? 0.56 : ((now - startAt) % LOOP_MS) / LOOP_MS;

      ctx.fillStyle = '#ECECE8';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(58,61,66,0.06)';
      ctx.lineWidth = 1;
      for (let x = 20; x < W; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 20; y < H; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Arena corner walls
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(116, 16);
      ctx.lineTo(116, 68);
      ctx.moveTo(18, 98);
      ctx.lineTo(218, 98);
      ctx.stroke();

      // Checkpoint ring
      const capProg = Math.max(0, Math.min(1, (t - 0.52) / 0.36));
      ctx.save();
      ctx.strokeStyle = 'rgba(5, 150, 105, 0.35)';
      ctx.fillStyle = 'rgba(5, 150, 105, 0.1)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(178, 60, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (capProg > 0) {
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(178, 60, 18, -Math.PI / 2, -Math.PI / 2 + capProg * Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Tank path: spawn (42, 76) -> corner (84, 76) -> contest (162, 62)
      let tx = 42;
      let ty = 76;
      if (t < 0.22) {
        // Spawn ring unlock pulse
        const pulse = t / 0.22;
        ctx.strokeStyle = `rgba(37, 99, 235, ${1 - pulse * 0.6})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(42, 76, 14 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();
      } else if (t < 0.55) {
        const u = (t - 0.22) / 0.33;
        tx = 42 + u * 50;
        ty = 76;
      } else {
        const u = Math.min(1, (t - 0.55) / 0.35);
        tx = 92 + u * 72;
        ty = 76 - u * 15;
      }

      // Optional commander retreat route preview
      if (showRetreatPreview) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.quadraticCurveTo(tx - 24, 34, 42, 34);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#0284C7';
        ctx.beginPath();
        ctx.arc(42, 34, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Bank shot trajectory from corner off top wall toward enemy at (196, 32)
      if (t >= 0.28 && t <= 0.68) {
        const u = (t - 0.28) / 0.4;
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(217, 68, 13, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(80, 74);
        ctx.lineTo(148, 10);
        ctx.lineTo(196, 32);
        ctx.stroke();
        ctx.setLineDash([]);

        const bx = u < 0.5 ? 80 + (148 - 80) * (u * 2) : 148 + (196 - 148) * ((u - 0.5) * 2);
        const by = u < 0.5 ? 74 + (10 - 74) * (u * 2) : 10 + (32 - 10) * ((u - 0.5) * 2);
        ctx.fillStyle = '#D9440D';
        ctx.beginPath();
        ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Enemy tank
      ctx.save();
      ctx.translate(196, 32);
      ctx.fillStyle = '#E11D48';
      ctx.fillRect(-8, -6, 16, 12);
      ctx.fillStyle = '#9F1239';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Player tank
      ctx.save();
      ctx.translate(tx, ty);
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(-9, -7, 18, 14);
      ctx.strokeStyle = '#1E3A8A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(11, -4);
      ctx.stroke();
      ctx.fillStyle = '#1D4ED8';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (playing && !reducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      } else {
        rafId = 0;
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (playing && !reducedMotion && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (!document.hidden) {
      rafId = requestAnimationFrame(draw);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playing, showRetreatPreview, seed]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', maxWidth: 236, height: 'auto', aspectRatio: '236 / 116', borderRadius: 6, display: 'block' }}
    />
  );
};

export const RulesModal: React.FC<RulesModalProps> = ({
  open,
  onOpenChange: setOpen,
  phase,
  phaseEndsAt,
  config,
  nextArena,
  round,
}) => {
  const [tab, setTab] = useState<RuleTab>('quick');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Card 1 interactive trial (never writes to live build)
  const [trialMobility, setTrialMobility] = useState<2 | 3>(2);
  // Card 2 controls
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [demoSeed, setDemoSeed] = useState(0);
  const [showRetreatPreview, setShowRetreatPreview] = useState(false);
  // Contextual second-layer explainers
  const [openExplainer, setOpenExplainer] = useState<'interest' | 'streak' | null>(null);

  const ctxRules = buildContextualRulebook({ config, nextArena, phase, round });

  useEffect(() => {
    if (!open || !phaseEndsAt || (phase !== 'prep' && phase !== 'round_end')) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [open, phase, phaseEndsAt]);

  const secsLeft =
    phaseEndsAt && (phase === 'prep' || phase === 'round_end')
      ? Math.max(0, Math.ceil((phaseEndsAt - nowMs) / 1000))
      : null;

  const allArenaIds = Object.keys(ARENA_RULEBOOK_CARDS) as ArenaRuleId[];

  return (
    <BlueprintDialog
      open={open}
      onOpenChange={setOpen}
      ariaLabel="游戏规则手册"
      className="rules-modal-card"
    >
      <div className="rules-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="rules-icon-chip">
                <BookOpen size={18} />
              </span>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--text-main)' }}>
                    TANK WAR · 战场手册
                  </span>
                  <span className="rules-version-tag mono-num">v{ctxRules.version}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {ctxRules.inRoom
                    ? `本局同步：${ctxRules.mode === 'team' ? '组队对抗' : '自由混战'} · ${ctxRules.paceLabel} · ${ctxRules.commanderStartHp} HP · 开局 ${ctxRules.openingPoints} 点 · 保底 +${ctxRules.baseRoundPoints} · 整备 ${ctxRules.prepDurationSec}s`
                    : `默认示例（经典竞技）：${ctxRules.commanderStartHp} HP · 开局 ${ctxRules.openingPoints} 点 · 保底 +${ctxRules.baseRoundPoints}（进房后自动同步本局规则）`}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {secsLeft !== null && (
                <span
                  className="mono-num"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 9px',
                    borderRadius: 4,
                    background: secsLeft <= 3 ? 'rgba(220,38,38,0.14)' : 'rgba(217,68,13,0.1)',
                    border: `1px solid ${secsLeft <= 3 ? 'rgba(220,38,38,0.4)' : 'rgba(217,68,13,0.3)'}`,
                    color: secsLeft <= 3 ? '#dc2626' : '#d9440d',
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  <Clock size={13} /> 计时继续 {secsLeft}s
                </span>
              )}
              <button
                type="button"
                className="rules-close-btn"
                onClick={() => setOpen(false)}
                aria-label="关闭规则"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="rules-tabs">
            <button
              type="button"
              className={`rules-tab-btn ${tab === 'quick' ? 'active' : ''}`}
              aria-pressed={tab === 'quick'}
              onClick={() => setTab('quick')}
            >
              <Compass size={14} /> 30 秒上手
            </button>
            <button
              type="button"
              className={`rules-tab-btn ${tab === 'badges' ? 'active' : ''}`}
              aria-pressed={tab === 'badges'}
              onClick={() => setTab('badges')}
            >
              <Award size={14} /> 十维与 30 徽章
            </button>
            <button
              type="button"
              className={`rules-tab-btn ${tab === 'events' ? 'active' : ''}`}
              aria-pressed={tab === 'events'}
              onClick={() => setTab('events')}
            >
              <Flame size={14} /> 战场机关与事件
            </button>
            <button
              type="button"
              className={`rules-tab-btn ${tab === 'economy' ? 'active' : ''}`}
              aria-pressed={tab === 'economy'}
              onClick={() => setTab('economy')}
            >
              <Layers size={14} /> 扣血与经济细节
            </button>
          </div>

          <div className="rules-modal-body" key={tab}>
            {tab === 'quick' && (
              <div className="rules-section-stack">
                {/* Active round arena spotlight when inside a room */}
                {nextArena && (
                  <div className="rules-spotlight-box">
                    <div className="rules-spotlight-head">
                      <span>本轮战场机制优先读：{ctxRules.activeArenaCard.title}</span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        第 {nextArena.announcedForRound} 回合 · {nextArena.mazeName}
                      </span>
                    </div>
                    <ArenaPreviewCard arena={nextArena} compact />
                    <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-main)' }}>
                      {ctxRules.activeArenaCard.headline} {ctxRules.activeArenaCard.counterplay}
                    </p>
                    {ctxRules.teamCanisterWarning && nextArena.ruleId === 'energy_canisters' && (
                      <div className="rules-team-warn">{ctxRules.activeArenaCard.teamCaution}</div>
                    )}
                  </div>
                )}

                {/* First-screen 3 interactive questions */}
                <div className="rules-quick-grid">
                  {/* Card 1 */}
                  <div className="rules-quick-card">
                    <div className="rules-quick-q">1. 我现在能做什么？</div>
                    <div className="rules-quick-slogan">加到 3，解锁第一个徽章。</div>
                    <div className="rules-trial-row">
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#10B981' }}>
                        机动 Lv.{trialMobility}
                      </span>
                      <button
                        type="button"
                        className={`rules-trial-btn ${trialMobility === 3 ? 'unlocked' : ''}`}
                        onClick={() => setTrialMobility((v) => (v === 2 ? 3 : 2))}
                      >
                        {trialMobility === 2 ? '试玩 +1（点到 3）' : '已点亮「灵巧规避」· 重置'}
                      </button>
                    </div>
                    <div className="rules-demo-frame">
                      {trialMobility === 3 ? (
                        <BadgePreviewCanvas badgeId="nimble_evade" />
                      ) : (
                        <div className="rules-demo-static-hint">
                          点击上方「试玩 +1」体验机动 2 → 3 点亮青铜徽章后的主动侧移躲弹效果（不影响本局正式加点）。
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 2 */}
                  <div className="rules-quick-card">
                    <div className="rules-quick-q">2. 为什么坦克自己在动？</div>
                    <div className="rules-quick-slogan">坦克自动打，你来定策略。</div>
                    <div className="rules-trial-row">
                      <button
                        type="button"
                        className="rules-mini-ctrl"
                        onClick={() => setDemoPlaying((p) => !p)}
                      >
                        {demoPlaying ? <Pause size={12} /> : <Play size={12} />}
                        {demoPlaying ? '暂停' : '播放'}
                      </button>
                      <button
                        type="button"
                        className="rules-mini-ctrl"
                        onClick={() => {
                          setDemoSeed((s) => s + 1);
                          setDemoPlaying(true);
                        }}
                      >
                        <RotateCcw size={12} /> 重播
                      </button>
                      <button
                        type="button"
                        className={`rules-mini-ctrl ${showRetreatPreview ? 'active' : ''}`}
                        onClick={() => setShowRetreatPreview((v) => !v)}
                      >
                        {showRetreatPreview ? '隐藏撤退线' : '预览指挥令'}
                      </button>
                    </div>
                    <div className="rules-demo-frame">
                      <AutoBattleMiniDemo
                        playing={demoPlaying}
                        showRetreatPreview={showRetreatPreview}
                        seed={demoSeed}
                      />
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                      {ctxRules.allowManualCommanderOrder
                        ? '每轮可预设 1 次 3 秒指挥令（默认危机自动触发，也可战中按 Q 手动启动）。'
                        : '本房房主已关闭手动指令：指挥令将按设定条件全自动触发。'}
                    </div>
                  </div>

                  {/* Card 3 */}
                  <div className="rules-quick-card">
                    <div className="rules-quick-q">3. 车炸了就输了吗？</div>
                    <div className="rules-quick-slogan">车毁还能再战，指挥官归零才出局。</div>
                    <div className="rules-life-steps">
                      <div className="rules-life-pill">
                        <strong>① 车体耐久归零</strong>
                        <span>本轮暂退观战，头像标「本轮阵亡」</span>
                      </div>
                      <div className="rules-life-arrow">↓</div>
                      <div className="rules-life-pill">
                        <strong>② 右侧结算扣指挥官血</strong>
                        <span>
                          按本轮淘汰顺位扣除（初始 {ctxRules.commanderStartHp} HP
                          {ctxRules.isOneLife ? ' · 一命定胜负直接决出冠军' : ''}）
                        </span>
                      </div>
                      <div className="rules-life-arrow">↓</div>
                      <div className="rules-life-pill highlight">
                        <strong>③ 下轮换新图重新出车</strong>
                        <span>指挥官血量 &gt; 0 就继续整备升级！</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Contextual second-layer explainers */}
                <div className="rules-explainer-bar">
                  <button
                    type="button"
                    className={`rules-explainer-toggle ${openExplainer === 'interest' ? 'open' : ''}`}
                    onClick={() =>
                      setOpenExplainer((cur) => (cur === 'interest' ? null : 'interest'))
                    }
                  >
                    <span>为什么留 6 / 12 / 18 点更赚？（利息档位对比）</span>
                    {openExplainer === 'interest' ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                  {openExplainer === 'interest' && (
                    <div className="rules-explainer-panel">
                      开战时按未花点数锁定利息：每满 <strong>{GAME_CONSTANTS.INTEREST_UNIT} 点</strong> 结算多拿{' '}
                      <strong>+1 点</strong>（上限 <strong>+{GAME_CONSTANTS.INTEREST_MAX}</strong>）。
                      <div className="rules-interest-compare mono-num">
                        <span>留 5 点 → +0 利息</span>
                        <strong>留 6 点 → +1 利息</strong>
                        <span>留 11 点 → +1 利息</span>
                        <strong>留 12 点 → +2 利息</strong>
                        <span>留 17 点 → +2 利息</span>
                        <strong>留 18+ 点 → +3 满额</strong>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className={`rules-explainer-toggle ${openExplainer === 'streak' ? 'open' : ''}`}
                    onClick={() => setOpenExplainer((cur) => (cur === 'streak' ? null : 'streak'))}
                  >
                    <span>为什么我还在连胜冒火，却依然扣了血？</span>
                    {openExplainer === 'streak' ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                  {openExplainer === 'streak' && (
                    <div className="rules-explainer-panel">
                      <strong>排名血量</strong>与<strong>连胜计分</strong>是两条独立规则：
                      仅本轮 <strong>第 1 名</strong> 免扣指挥官血量；而多人局（如 4 队）的
                      <strong>前半区（前 2 名）</strong> 都算本轮计胜并延续连胜奖励。因此拿第 2 名时会出现「第 2 名 · 连胜冒火 · 仍少量扣血」。
                    </div>
                  )}
                </div>

                {/* Active mutators notice if any */}
                {ctxRules.activeMutators.length > 0 && (
                  <div className="rules-block">
                    <h4>本局已启用的派对变体</h4>
                    <div className="rules-two-col">
                      {ctxRules.activeMutators.map((id) => {
                        const m = PARTY_MUTATOR_META[id];
                        return (
                          <div key={id} className="rules-mini-card" style={{ borderLeft: `3px solid ${m.accentColor}` }}>
                            <strong>{m.name}（{m.shortTag}）</strong>
                            <p>{m.desc}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="rules-block">
                  <h4>本局可用战术系统</h4>
                  <ul className="rules-list">
                    {!ctxRules.inRoom && <li>首页可进入自由训练和每日挑战。两种模式都可暂停、慢放和重试。每日挑战首胜能解锁本机头像框。</li>}
                    {!ctxRules.isOneLife && !ctxRules.isMirrorOpening && <li>首轮从「快捷起手」预览 12 点加点。应用后保留策略，点「撤一步」可以还原。</li>}
                    {!!config?.seriesLength && <li>本房采用{config.seriesLength === 3 ? '三局两胜' : '五局三胜'}，按整场冠军计分。更换阵容或完成系列赛后，下次开局重新计分。</li>}
                    <li>
                      <strong>指挥令</strong>：每轮预选 1 个 3 秒宏观覆盖（
                      {Object.values(COMMANDER_ORDER_META)
                        .map((o) => o.name)
                        .join(' / ')}
                      ），支持危机自动触发
                      {ctxRules.allowManualCommanderOrder ? '与战中 Q 键手动启动' : '（本局房主仅开自动触发）'}。
                    </li>
                    {ctxRules.unlockedSystems.tacticalModules && (
                      <li>
                        <strong>回合战术模块</strong>：第 2 回合起（随机战术夜第 1 回合起）整备期免费选择 1 个当轮临时触发模块，落后方享 3 选 1 追赶池。
                      </li>
                    )}
                    {ctxRules.unlockedSystems.tacticalPickups && (
                      <li>
                        <strong>一次性战术补给</strong>：战中定时空投过载护盾 / 紧急补给 / 脉冲核心，仅提供当轮即时战力、不给永久点数。
                      </li>
                    )}
                    <li>
                      车毁后可查看最后 5 秒伤害，{!ctxRules.isOneLife && '预调下轮策略，'}也可点血榜追踪其他坦克。战中按 H 鸣笛。结算时点「详情 / 高光」回看，缺帧时显示文字战报。
                    </li>
                    {ctxRules.mode === 'team' && (
                      <li>
                        <strong>组队友伤规则</strong>：炮弹无直接友伤，但队友引爆的能量罐爆炸仍会对己方造成伤害。
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            )}

            {tab === 'badges' && (
              <div className="rules-section-stack">
                <div className="rules-block">
                  <h4>10 维属性与 3 / 6 / 9 徽章质变阈值</h4>
                  <p className="rules-desc">
                    本局开局赠送 <strong>{ctxRules.openingPoints} 点</strong> 自由构筑
                    {ctxRules.isMirrorOpening ? '（镜像开局首轮锁定对称构筑，第 2 轮起自由加点）' : ''}
                    ，10 项属性每项最高 {GAME_CONSTANTS.MAX_ATTR_LEVEL} 级。采用 2K 专精阶梯成本：
                    <strong>1~3 级每级 1 点（铜 3 点）</strong>、
                    <strong>4~6 级每级 2 点（银共 9 点）</strong>、
                    <strong>7~10 级每级 3 点（紫共 18 点）</strong>，且每车最多同时激活{' '}
                    <strong>{GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章线</strong>。
                  </p>
                </div>

                <div className="rules-badge-groups">
                  {ATTR_KEYS.map((key) => {
                    const meta = ATTRIBUTES_META[key];
                    const list = BADGES.filter((b) => b.attr === key);
                    return (
                      <div key={key} className="rules-attr-group">
                        <div className="rules-attr-head">
                          <span style={{ color: meta.color, fontWeight: 900 }}>{meta.name}</span>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {meta.growthDesc}
                          </span>
                        </div>
                        <div className="rules-badge-items">
                          {list.map((b) => (
                            <div key={b.id} className="rules-badge-line">
                              <span
                                className={`badge-pill unlocked ${b.tier}`}
                                style={{ cursor: 'default', padding: '2px 7px', fontSize: 11 }}
                              >
                                <span className="badge-tier-tag">
                                  {b.threshold}·{b.tier === 'hof' ? '紫' : b.tier === 'silver' ? '银' : '铜'}
                                </span>
                                {b.name}
                              </span>
                              <span className="rules-badge-text">{b.desc}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'events' &&
              (() => {
                const std = getBattleEventSchedule(1, 'ffa', 6);
                const lateMulti = getBattleEventSchedule(5, 'ffa', 4);
                const lateTeam10 = getBattleEventSchedule(10, 'team', 8);
                const lateDuel = getBattleEventSchedule(5, 'ffa', 2);
                return (
                  <div className="rules-section-stack">
                    <div className="rules-block">
                      <h4>7 类轮换战场机关（20 张高连通迷宫）</h4>
                      <div className="rules-two-col">
                        {allArenaIds.map((id) => {
                          const card = ARENA_RULEBOOK_CARDS[id];
                          const isCurrent = nextArena?.ruleId === id;
                          return (
                            <div
                              key={id}
                              className="rules-mini-card"
                              style={
                                isCurrent
                                  ? { borderColor: '#d9440d', background: 'rgba(217,68,13,0.06)' }
                                  : undefined
                              }
                            >
                              <strong>
                                {card.title} {isCurrent ? '· 本轮生效' : ''}
                              </strong>
                              <p>{card.headline}</p>
                              <p style={{ marginTop: 4, color: 'var(--text-muted)' }}>{card.counterplay}</p>
                              {card.teamCaution && ctxRules.mode === 'team' && (
                                <p style={{ marginTop: 4, color: '#b91c1c', fontWeight: 700 }}>
                                  {card.teamCaution}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rules-event-card">
                      <div className="rules-event-title" style={{ color: '#059669' }}>
                        <Sparkles size={16} /> 动态事件四档节奏（随回合与存活规模自动提速）
                      </div>
                      <p>
                        坦克停留在打卡圈内完成读条（基础 {GAME_CONSTANTS.BASE_CAPTURE_TIME} 秒；
                        <strong>敌对同圈会暂停争夺，同队多人同圈读条提速 +25%</strong>），普通打卡点{' '}
                        <strong>+1 点</strong>、黄金打卡点 <strong>+2 点</strong>（无上限，回合结算统一入账）。
                      </p>
                      <div className="rules-formula-box" style={{ marginTop: 6 }}>
                        <div>
                          <strong>常规档</strong>（R1~R4，或 R5~R6 超过 4 辆坦克的组队局）：首普通点{' '}
                          <strong>{std.firstNormalSec}s</strong> · 黄金点 <strong>{std.goldenSec}s</strong> · 宝箱{' '}
                          <strong>
                            {std.chestMinSec}~{std.chestMaxSec}s
                          </strong>
                          （R2起） · 缩毒 <strong>{std.poisonStartSec}s</strong>
                        </div>
                        <div>
                          <strong>中后期加速档</strong>（R5+ 多人混战 / R5+ ≤4 辆组队 / R7~R9 大规模组队）：首普通点{' '}
                          <strong>{lateMulti.firstNormalSec}s</strong> · 黄金点 <strong>{lateMulti.goldenSec}s</strong> ·
                          宝箱{' '}
                          <strong>
                            {lateMulti.chestMinSec}~{lateMulti.chestMaxSec}s
                          </strong>{' '}
                          · 缩毒 <strong>{lateMulti.poisonStartSec}s</strong>
                        </div>
                        <div>
                          <strong>终局组队加时档</strong>（R10+ 组队局）：首普通点{' '}
                          <strong>{lateTeam10.firstNormalSec}s</strong> · 黄金点 <strong>{lateTeam10.goldenSec}s</strong> ·
                          宝箱{' '}
                          <strong>
                            {lateTeam10.chestMinSec}~{lateTeam10.chestMaxSec}s
                          </strong>{' '}
                          · 缩毒 <strong>{lateTeam10.poisonStartSec}s</strong>
                        </div>
                        <div>
                          <strong>混战单挑决胜档</strong>（R5+ 仅剩 2 人混战）：黄金点{' '}
                          <strong>{lateDuel.goldenSec}s</strong> · 宝箱{' '}
                          <strong>
                            {lateDuel.chestMinSec}~{lateDuel.chestMaxSec}s
                          </strong>
                          （必定终局禁箱） · 首普通点 <strong>{lateDuel.firstNormalSec}s</strong> · 缩毒{' '}
                          <strong>{lateDuel.poisonStartSec}s</strong>
                        </div>
                      </div>
                    </div>

                    <div className="rules-event-card">
                      <div className="rules-event-title" style={{ color: '#DC2626' }}>
                        <ShieldAlert size={16} /> 迷宫毒圈与防僵持
                      </div>
                      <p>
                        毒圈启动后从边缘向安全中心持续收缩，圈外坦克承受分段递增伤害（
                        <strong>8 → 15 → 25 HP/秒</strong>，穿透不屈壁垒无敌，受「续航」属性每点 -3% 抗毒减免）。单局上限{' '}
                        {GAME_CONSTANTS.MAX_BATTLE_SEC} 秒，超时按存活总血量裁定胜负。
                      </p>
                    </div>
                  </div>
                );
              })()}

            {tab === 'economy' && (
              <div className="rules-section-stack">
                <div className="rules-block">
                  <h4>一、指挥官总血量与阶段式扣血（同步本局：{ctxRules.paceLabel}）</h4>
                  <p className="rules-desc">
                    当前设置下每名玩家（或每支队伍）初始拥有{' '}
                    <strong>{ctxRules.commanderStartHp} 点指挥官血量</strong>
                    （经典 100 HP / 极速 60 HP / 一命定胜负 1 HP）。第 1 名免伤（0 扣血），其余按对局阶段与淘汰顺位递进扣血：
                  </p>
                  <div className="rules-formula-box">
                    <div>阶段 1（R1~R3）：<strong>基础 3 + 顺位每早 1 名 +1</strong>（前期可卖血吃利息）</div>
                    <div>阶段 2（R4~R6）：<strong>基础 6 + 顺位每早 1 名 +2</strong></div>
                    <div>阶段 3（R7~R9）：<strong>基础 10 + 顺位每早 1 名 +3</strong></div>
                    <div>阶段 4（R10+）：<strong>基础 14 + 顺位每早 1 名 +3</strong>（终局加时收官）</div>
                  </div>
                </div>

                <div className="rules-block">
                  <h4>二、保底点数、存点利息、连胜连败与 MVP / SVP</h4>
                  <div className="rules-three-col">
                    <div className="rules-mini-card">
                      <strong>本局保底 + 短周期存点利息</strong>
                      <div className="rules-big-num">
                        +{ctxRules.baseRoundPoints} / 利息最高 +{GAME_CONSTANTS.INTEREST_MAX}
                      </div>
                      <p>
                        经典保底 +2 / 极速保底 +3；开战时每留存 {GAME_CONSTANTS.INTEREST_UNIT} 点给 +1 利息（
                        {GAME_CONSTANTS.INTEREST_UNIT * GAME_CONSTANTS.INTEREST_MAX} 点吃满 +
                        {GAME_CONSTANTS.INTEREST_MAX}），战斗新增点不重算当轮利息
                      </p>
                    </div>
                    <div className="rules-mini-card">
                      <strong>连胜 / 连败补偿</strong>
                      <div className="rules-big-num">+1 ~ +3 点</div>
                      <p>2~3 连 +1、4~5 连 +2、6+ 连 +3（独立于利息上限，连败奖在收益明细显示）</p>
                    </div>
                    <div className="rules-mini-card">
                      <strong>MVP &amp; SVP 荣誉</strong>
                      <div className="rules-big-num">+2 / +1 点</div>
                      <p>评分 = 击杀×3 + 助攻×1.5 + 打卡点×2；胜方 MVP +2、败方 SVP +1</p>
                    </div>
                  </div>
                  <p className="rules-desc" style={{ marginTop: 8 }}>
                    战斗内击杀 +1 点、普通打卡 +1 点、黄金打卡 +2 点（组队模式击杀/打卡全队同步，利息与 MVP/SVP 归获奖者个人）。
                    已开战锁定的属性点需使用洗点券重置。
                  </p>
                </div>
              </div>
            )}
          </div>
    </BlueprintDialog>
  );
};
