import { useState } from 'react';
import { Radio, Crosshair, ChevronDown } from 'lucide-react';
import {
  COMMANDER_ORDER_META, STRATEGY_META, TACTICAL_MODULE_META,
  type BattlePrivateState, type BattleSnapshot, type BrainStrategy, type RoomStatePayload,
} from '@tank-war/shared';
import { CAUSES, personalRound, spawnTip } from '../game/review';
import { safeLocalGet, safeLocalSet } from '../storage';

export function SpawnGuide({room}: {room: RoomStatePayload}) {
  const [open, setOpen] = useState(() => safeLocalGet('tankwar_map_guide') !== 'off');
  const tip = spawnTip(room);
  if (!tip) return null;
  return <div className="spawn-guide">
    <button type="button" aria-expanded={open} onClick={() => {
      safeLocalSet('tankwar_map_guide', open ? 'off' : 'on');
      setOpen(!open);
    }}><Crosshair size={14}/> 地形提示 {open ? '−' : '+'}</button>
    {open && <span>{tip}</span>}
  </div>;
}

export function Settlement({room}: {room: RoomStatePayload}) {
  const me = room.lastRoundSummary && personalRound(room.lastRoundSummary, room.selfId);
  if (!me) return null;
  const { placement: p, lost, gained, stats } = me;
  return <div className="settlement-strip" role="status">
    <strong>{p.isTeam ? '我队' : '本轮'}第 {p.rank} 名</strong>
    <span>{p.isTeam ? '队伍' : '指挥官'}血量 {p.previousHp} → {p.remainingHp}（{lost ? '−' + lost : '免伤'}）</span>
    <strong>个人 +{gained} 点</strong>
    {stats.deathCause && <span>车毁于{CAUSES[stats.deathCause]}</span>}
    {p.eliminatedNow && <b>已出局</b>}
    {p.rank > 1 && p.streakKind === 'win' && <span>上半区计胜，只有第 1 名免扣血</span>}
  </div>;
}

interface Props {
  room: RoomStatePayload;
  state: BattlePrivateState | null;
  snap: BattleSnapshot | null;
  connected: boolean;
  onSelect: (id: string | null) => void;
  onDraft: (strategy: BrainStrategy) => void;
  onOrder: () => void;
  controls: React.ReactNode;
}

export function BattleDesk({room, state, snap, connected, onSelect, onDraft, onOrder, controls}: Props) {
  const [open, setOpen] = useState(true);
  const [panel, setPanel] = useState<'damage' | 'draft' | null>(null);
  const [draft, setDraft] = useState<BrainStrategy | undefined>();
  const death = state?.selfDeathRecap;
  const v = state?.selfVitals;
  const order = state?.commanderOrder;
  const mod = state?.activeModule;
  const passive = mod === 'boost_stabilizer' || mod === 'direct_calibrator' || mod === 'pickup_radar';
  const alive = room.players.find(p => p.id === room.selfId)?.aliveInMatch;
  const killer = death?.killerId;
  const brain = draft ?? room.pendingDraftStrategy ?? room.selfPrivate?.strategy;
  const confirmed = brain && room.pendingDraftStrategy &&
    (Object.keys(STRATEGY_META) as (keyof BrainStrategy)[]).every(k => brain[k] === room.pendingDraftStrategy?.[k]);
  const manual = room.config.allowManualCommanderOrder !== false;
  const orderText = !order ? '' : order.triggeredBy === 'auto' ? '自动触发' :
    order.triggeredBy === 'manual' ? '手动触发' : order.used ? '指令确认中' :
    !manual ? '仅自动' : order.autoTrigger ? '自动保护开启' : '手动';
  return <section className="battle-desk" aria-label="我的战况">
    <div className="battle-line">
      <button type="button" className="desk-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronDown size={14}/>{!alive ? '已出局 · 观战' : death ? '本轮车毁' : '我的坦克'}
      </button>
      {alive && !death && order && <button type="button" className="desk-order"
        disabled={!connected || !order.canManualTrigger || !manual || !!snap?.postBattleBanner}
        onClick={onOrder} title={COMMANDER_ORDER_META[order.orderId].shortDesc}>
        <Radio size={14}/>{COMMANDER_ORDER_META[order.orderId].shortLabel}
        {order.activeRemainingSec > 0 ? ' ' + order.activeRemainingSec.toFixed(1) + 's' :
          order.used ? ' · 已用' : manual ? ' (Q)' : ' · 自动'}
      </button>}
      {controls}
    </div>
    {open && alive && !death && <div className="battle-readout">
      {v && <b className="mono-num">耐久 {v.hp}/{v.maxHp}　弹药 {v.ammo}/{v.maxAmmo}　护盾 {v.shield}</b>}
      <strong>{snap?.postBattleBanner ? '战斗结束' : state?.selfIntentHint ?? '等待行动'}</strong>
      {order && <span>{COMMANDER_ORDER_META[order.orderId].name} · {orderText}</span>}
      {mod && <span title={TACTICAL_MODULE_META[mod].desc}>{TACTICAL_MODULE_META[mod].name} · {passive ? '持续生效' : state?.activeModuleConsumed ? '已触发' : '待触发'}</span>}
    </div>}
    {open && alive && death && <div className="death-review">
      <div className="battle-line">
        <b>{death.eliminatedAtSec.toFixed(1)} 秒 · {CAUSES[death.cause]}{death.bounces > 0 && ' ×' + death.bounces} · {death.killerName}</b>
        {killer && killer !== room.selfId && snap?.tanks.some(t => t.id === killer && t.alive) &&
          <button onClick={() => onSelect(killer)}>观察击毁者</button>}
        <button aria-expanded={panel === 'damage'} onClick={() => setPanel(panel === 'damage' ? null : 'damage')}>最后 5 秒伤害</button>
        {brain && !room.config.mutators?.includes('one_life') &&
          <button aria-expanded={panel === 'draft'} onClick={() => setPanel(panel === 'draft' ? null : 'draft')}>预调下轮策略</button>}
      </div>
      {panel === 'damage' && <div className="battle-readout">
        <b>总伤害 {death.last5sTotal ?? death.last5sDamage.reduce((sum, d) => sum + d.amount, 0)}（含护盾）</b>
        {death.last5sDamage.length ? death.last5sDamage.map(d =>
          <span key={d.sourceId + d.cause}>{d.sourceName} · {CAUSES[d.cause]} −{d.amount}</span>) : '暂无伤害明细'}
      </div>}
      {panel === 'draft' && brain && <div className="draft-fields">
        {(Object.keys(STRATEGY_META) as (keyof BrainStrategy)[]).map(k =>
          (k !== 'teamSynergy' || room.config.mode === 'team') && <label key={k}>{STRATEGY_META[k].label}
            <select value={brain[k]} onChange={e => setDraft({...brain, [k]: e.target.value})}>
              {STRATEGY_META[k].options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>)}
        <button disabled={!connected || !draft || confirmed} onClick={() => onDraft(brain)}>
          {confirmed ? '已预调' : '确认预调'}
        </button>
        <small>指挥官存活时，下轮自动应用</small>
      </div>}
    </div>}
  </section>;
}
