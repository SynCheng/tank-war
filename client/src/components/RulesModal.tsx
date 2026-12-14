import React, { useEffect, useState } from 'react';
import {
  ATTR_KEYS,
  ATTRIBUTES_META,
  BADGES,
  GAME_CONSTANTS,
  getBattleEventSchedule,
  type RoomPhase,
} from '@tank-war/shared';
import {
  Award,
  BookOpen,
  Clock,
  Flame,
  Layers,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';

type RuleTab = 'flow' | 'badges' | 'events' | 'economy';

interface RulesFabAndModalProps {
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  phase?: RoomPhase;
  phaseEndsAt?: number;
  inRoom?: boolean;
}

export const RulesFabAndModal: React.FC<RulesFabAndModalProps> = ({
  open: controlledOpen,
  onOpenChange,
  phase,
  phaseEndsAt,
  inRoom = false,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [tab, setTab] = useState<RuleTab>('flow');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Automatically close rules modal on phase change so timed stages are never blocked
  useEffect(() => {
    setOpen(false);
  }, [phase]);

  useEffect(() => {
    if (!open || !phaseEndsAt || (phase !== 'prep' && phase !== 'round_end')) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [open, phase, phaseEndsAt]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const secsLeft =
    phaseEndsAt && (phase === 'prep' || phase === 'round_end')
      ? Math.max(0, Math.ceil((phaseEndsAt - nowMs) / 1000))
      : null;

  return (
    <>
      <button
        type="button"
        className={`rules-fab ${inRoom ? 'in-room' : ''}`}
        onClick={() => setOpen(true)}
        title="查看完整游戏规则"
        aria-label="查看游戏规则"
      >
        <span className="rules-fab-inner">
          <BookOpen size={16} />
          <span className="rules-fab-text">游戏规则</span>
        </span>
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="rules-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="rules-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="rules-icon-chip">
                  <BookOpen size={18} />
                </span>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text-main)' }}>
                    TANK WAR · 游戏规则手册
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    NBA 2K 流派构筑 × 极简 2D 迷宫坦克自走棋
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
                      background: secsLeft <= 5 ? 'rgba(220,38,38,0.12)' : 'rgba(217,68,13,0.1)',
                      border: `1px solid ${secsLeft <= 5 ? 'rgba(220,38,38,0.35)' : 'rgba(217,68,13,0.3)'}`,
                      color: secsLeft <= 5 ? '#dc2626' : '#d9440d',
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
                className={`rules-tab-btn ${tab === 'flow' ? 'active' : ''}`}
                onClick={() => setTab('flow')}
              >
                <Swords size={14} /> 核心流程
              </button>
              <button
                type="button"
                className={`rules-tab-btn ${tab === 'badges' ? 'active' : ''}`}
                onClick={() => setTab('badges')}
              >
                <Award size={14} /> 十维与 30 徽章
              </button>
              <button
                type="button"
                className={`rules-tab-btn ${tab === 'events' ? 'active' : ''}`}
                onClick={() => setTab('events')}
              >
                <Flame size={14} /> 战场事件
              </button>
              <button
                type="button"
                className={`rules-tab-btn ${tab === 'economy' ? 'active' : ''}`}
                onClick={() => setTab('economy')}
              >
                <Layers size={14} /> 扣血与点数
              </button>
            </div>

            <div className="rules-modal-body">
              {tab === 'flow' && (
                <div className="rules-section-stack">
                  <div className="rules-block">
                    <h4>一、单回合三阶段循环</h4>
                    <ol className="rules-list">
                      <li>
                        <strong>整备期（暗牌保密）</strong>：分配可用属性点、解锁铜/银/紫徽章，调教「坦克大脑」策略。所有对手无法看到你的加点与流派；若持有「洗点券」可在此静默洗点反制。
                      </li>
                      <li>
                        <strong>同步演算期（全自动 30Hz）</strong>：从 20 张高连通迷宫库中不放回抽取 1 张地图，所有坦克按你的加点、徽章和大脑策略自动寻路、反弹盲射、抢点与躲毒。
                      </li>
                      <li>
                        <strong>回合结算</strong>：按本局淘汰顺位扣除指挥官总血量并结算新点数；总血量归零即淘汰并公开其 2K Build 亮牌，坚持到最后者夺冠。
                      </li>
                    </ol>
                  </div>

                  <div className="rules-block">
                    <h4>二、对战模式说明</h4>
                    <div className="rules-two-col">
                      <div className="rules-mini-card">
                        <strong>自由混战（FFA）</strong>
                        <p>2~8 人各自为战，独立 100 总血量与点数成长，活到最后 1 人吃鸡。</p>
                      </div>
                      <div className="rules-mini-card">
                        <strong>组队对抗（Team · 2~4 队）</strong>
                        <p>支持最多 4 队 2v2v2v2；全队共享 100 总血量与击杀/打卡点数，每队出生在地图独立角落防开局包围，无友伤！</p>
                      </div>
                    </div>
                  </div>

                  <div className="rules-block">
                    <h4>三、基础物理与保密原则</h4>
                    <ul className="rules-list">
                      <li>
                        <strong>炮弹反弹自伤</strong>：炮弹默认可反弹 {GAME_CONSTANTS.BASE_BOUNCES} 次，反弹后可误伤自身（解锁装甲 3 点「防爆内衬」可大幅减免 70% 自伤）。
                      </li>
                      <li>
                        <strong>暗牌心理博弈</strong>：电脑 AI 均以匿名编号（001 / 002…）出战，所有对手仅在淘汰或终局时才会亮牌。
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              {tab === 'badges' && (
                <div className="rules-section-stack">
                  <div className="rules-block">
                    <h4>10 维属性与 3 / 6 / 9 徽章质变阈值</h4>
                    <p className="rules-desc">
                      开局赠送 <strong>{GAME_CONSTANTS.OPENING_POINTS} 点</strong> 自由构筑，10 项属性每项最高 {GAME_CONSTANTS.MAX_ATTR_LEVEL} 级。采用 2K 专精阶梯成本：<strong>1~3 级每级 1 点（铜 3 点）</strong>、<strong>4~6 级每级 2 点（银共 9 点）</strong>、<strong>7~10 级每级 3 点（紫共 18 点）</strong>，且每车最多同时激活 <strong>{GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章线</strong>（可用洗点券随时转型换紫章）。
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
                                <span className={`badge-pill unlocked ${b.tier}`} style={{ cursor: 'default', padding: '2px 7px', fontSize: 11 }}>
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

              {tab === 'events' && (() => {
                const std = getBattleEventSchedule(1, 'ffa', 6);
                const lateMulti = getBattleEventSchedule(5, 'ffa', 4);
                const lateTeam10 = getBattleEventSchedule(10, 'team', 8);
                const lateDuel = getBattleEventSchedule(5, 'ffa', 2);
                return (
                <div className="rules-section-stack">
                  <div className="rules-event-card">
                    <div className="rules-event-title" style={{ color: '#059669' }}>
                      <Sparkles size={16} /> 动态事件三档节奏（随回合与存活规模自动提速）
                    </div>
                    <p>
                      坦克停留在打卡圈内完成读条（基础 {GAME_CONSTANTS.BASE_CAPTURE_TIME} 秒；<strong>敌对同圈会暂停争夺，同队多人同圈读条提速 +25%</strong>），普通打卡点 <strong>+1 点</strong>、黄金打卡点 <strong>+2 点</strong>（无上限，回合结算统一入账）。
                    </p>
                    <div className="rules-formula-box" style={{ marginTop: 6 }}>
                      <div>
                        <strong>常规档</strong>（R1~R4，或 R5~R6 超过 4 辆坦克的组队局）：首普通点 <strong>{std.firstNormalSec}s</strong> · 黄金点 <strong>{std.goldenSec}s</strong> · 宝箱 <strong>{std.chestMinSec}~{std.chestMaxSec}s</strong>（R2起） · 缩毒 <strong>{std.poisonStartSec}s</strong>
                      </div>
                      <div>
                        <strong>中后期加速档</strong>（R5+ 多人混战 / R5+ ≤4 辆组队 / R7~R9 大规模组队）：首普通点 <strong>{lateMulti.firstNormalSec}s</strong> · 黄金点 <strong>{lateMulti.goldenSec}s</strong> · 宝箱 <strong>{lateMulti.chestMinSec}~{lateMulti.chestMaxSec}s</strong> · 缩毒 <strong>{lateMulti.poisonStartSec}s</strong>
                      </div>
                      {lateTeam10.goldenSec !== std.goldenSec && (
                        <div>
                          <strong>终局组队加时档</strong>（R10+ 组队局）：首普通点 <strong>{lateTeam10.firstNormalSec}s</strong> · 黄金点 <strong>{lateTeam10.goldenSec}s</strong> · 宝箱 <strong>{lateTeam10.chestMinSec}~{lateTeam10.chestMaxSec}s</strong> · 缩毒 <strong>{lateTeam10.poisonStartSec}s</strong>
                        </div>
                      )}
                      <div>
                        <strong>混战单挑决胜档</strong>（R5+ 仅剩 2 人混战）：黄金点 <strong>{lateDuel.goldenSec}s</strong> · 宝箱 <strong>{lateDuel.chestMinSec}~{lateDuel.chestMaxSec}s</strong>（必定终局禁箱） · 首普通点 <strong>{lateDuel.firstNormalSec}s</strong> · 缩毒 <strong>{lateDuel.poisonStartSec}s</strong>
                      </div>
                    </div>
                  </div>

                  <div className="rules-event-card">
                    <div className="rules-event-title" style={{ color: '#7C3AED' }}>
                      <Award size={16} /> 洗点宝箱（秘密转型）
                    </div>
                    <p>
                      从第 {GAME_CONSTANTS.RESPEC_CHEST_MIN_ROUND} 回合起按上方节奏在中立路口刷出 1 个洗点宝箱（双方一局定胜负的必定终局自动禁箱），<strong>触碰即开</strong>。获得 1 张可跨回合留存的「洗点券」，整备期使用可返还全部已投点数重捏流派，且对对手完全静默保密。
                    </p>
                  </div>

                  <div className="rules-event-card">
                    <div className="rules-event-title" style={{ color: '#DC2626' }}>
                      <ShieldAlert size={16} /> 迷宫毒圈（防僵持机制）
                    </div>
                    <p>
                      毒圈启动后从边缘向安全中心持续收缩，圈外坦克承受分段递增伤害（<strong>8 → 15 → 25 HP/秒</strong>，穿透不屈壁垒无敌，但受「续航」属性每点 -3% 抗毒减免）。单局上限 {GAME_CONSTANTS.MAX_BATTLE_SEC} 秒，超时按存活总血量裁定胜负。
                    </p>
                  </div>
                </div>
                );
              })()}

              {tab === 'economy' && (
                <div className="rules-section-stack">
                  <div className="rules-block">
                    <h4>一、指挥官总血量与阶段式扣血</h4>
                    <p className="rules-desc">
                      每名玩家（或每支队伍）初始拥有 <strong>{GAME_CONSTANTS.COMMANDER_START_HP} 点血量</strong>。第 1 名免伤（0 扣血），其余按对局阶段与淘汰顺位递进扣血：
                    </p>
                    <div className="rules-formula-box">
                      <div>阶段 1（R1~R3）：<strong>基础 3 + 顺位每早 1 名 +1</strong>（前期可卖血吃利息）</div>
                      <div>阶段 2（R4~R6）：<strong>基础 6 + 顺位每早 1 名 +2</strong></div>
                      <div>阶段 3（R7~R9）：<strong>基础 10 + 顺位每早 1 名 +3</strong></div>
                      <div>阶段 4（R10+）：<strong>基础 14 + 顺位每早 1 名 +3</strong>（终局加时收官）</div>
                    </div>
                  </div>

                  <div className="rules-block">
                    <h4>二、金铲铲式存点利息、连胜连败与 MVP / SVP</h4>
                    <div className="rules-three-col">
                      <div className="rules-mini-card">
                        <strong>保底 + 短周期存点利息</strong>
                        <div className="rules-big-num">+{GAME_CONSTANTS.BASE_ROUND_POINTS} / 最高 +{GAME_CONSTANTS.INTEREST_MAX}</div>
                        <p>进战时每留存 {GAME_CONSTANTS.INTEREST_UNIT} 点给 +1 利息（{GAME_CONSTANTS.INTEREST_UNIT * GAME_CONSTANTS.INTEREST_MAX} 点吃满 +{GAME_CONSTANTS.INTEREST_MAX}），结算统一到账</p>
                      </div>
                      <div className="rules-mini-card">
                        <strong>连胜 / 连败补偿</strong>
                        <div className="rules-big-num">+1 ~ +3 点</div>
                        <p>2~3 连 +1、4~5 连 +2、6+ 连 +3（独立于利息上限）</p>
                      </div>
                      <div className="rules-mini-card">
                        <strong>MVP &amp; SVP 荣誉</strong>
                        <div className="rules-big-num">+2 / +1 点</div>
                        <p>评分 = 击杀×3 + 助攻×1.5 + 打卡点×2；胜方 MVP +2、败方 SVP +1</p>
                      </div>
                    </div>
                    <p className="rules-desc" style={{ marginTop: 8 }}>
                      战斗内击杀 +1 点、普通打卡 +1 点、黄金打卡 +2 点（组队模式击杀/打卡全队同步，利息与 MVP/SVP 归获奖者个人）。连胜按本局前半区（前 ⌊阵营数/2⌋ 名）计胜、其余计败；仅第 1 名免扣总血，因此多人局第 2 名可能同时触发「连胜 + 扣血 + 败方 SVP」。已开战锁定的属性点需使用洗点券重置。
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
