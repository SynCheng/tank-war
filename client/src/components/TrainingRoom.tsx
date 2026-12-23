import { useEffect, useMemo, useRef, useState } from 'react';
import { Target, X } from 'lucide-react';
import {
  AI_PERSONA_LIST, AI_PERSONAS, ATTRIBUTES_META, ATTR_KEYS, BADGES, DEFAULT_ATTRIBUTES, DEFAULT_STRATEGY,
  COMMANDER_ORDER_META, COMMANDER_ORDER_ORDER, DEFAULT_COMMANDER_ORDER, MAZES, STRATEGY_META, buildArenaPreview, computeBuildPointCost, getAttrLevelStepCost,
  type Attributes, type BattleSnapshot, type CommanderOrderId,
} from '@tank-war/shared';
import { BlueprintDialog } from './ui/BlueprintOverlay';
import { buildIssue, OPENINGS, readBuilds } from '../game/builds';
import { daily, FRAMES, opponentBuild, readProgress, recordPractice,
  type Practice, type PracticeFrame, type Scenario } from '../game/training';
import { BattleArena, type ArenaSource } from './BattleArena';
import { ArenaPreviewCard } from './ArenaPreviewCard';
import type { BattleSnapshotListener } from '../socket';

interface Props {
  profileId: string;
  dailyMode: boolean;
  boardId?: string;
  onClose: () => void;
}

function buildText(attrs: Attributes) {
  return ATTR_KEYS.filter(k => attrs[k]).map(k => ATTRIBUTES_META[k].name + attrs[k]).join(' · ');
}

function Sparring({run, boardId, onWin, retry, edit}: {
  run: Practice; boardId?: string; onWin: () => void; retry: () => void; edit: () => void;
}) {
  const worker = useRef<Worker | null>(null);
  const [speed, setSpeed] = useState(1);
  const [trigger, setTrigger] = useState<PracticeFrame['triggeredBy']>();
  const order = COMMANDER_ORDER_META[run.commanderOrder.orderId];
  const [failure, setFailure] = useState(false);
  const [result, setResult] = useState<PracticeFrame>();
  const [hud, setHud] = useState<BattleSnapshot>();
  const listeners = useRef(new Set<BattleSnapshotListener>());
  const win = useRef(onWin);
  win.current = onWin;
  const source = useMemo<ArenaSource>(() => ({
    subscribeBattleSnapshot(fn) {
      listeners.current.add(fn);
      return () => { listeners.current.delete(fn); };
    },
    subscribeBattlePrivate: () => () => {},
    subscribeBattleHorn: () => () => {},
  }), []);

  useEffect(() => {
    const task = new Worker(new URL('../game/practice.worker.ts', import.meta.url), { type: 'module' });
    worker.current = task;
    task.onmessage = ({data}: MessageEvent<PracticeFrame>) => {
      if (worker.current !== task) return;
      for (const fn of listeners.current) fn(data.snapshot, performance.now());
      if (data.triggeredBy) setTrigger(data.triggeredBy);
      if (data.won !== undefined) {
        setResult(data);
        if (data.won) win.current();
        task.terminate();
      }
    };
    task.onerror = () => setFailure(true);
    task.postMessage(run);
    return () => { worker.current = null; task.terminate(); };
  }, [run]);

  const canOrder = !!speed && !!hud && !trigger && !result && !failure;
  useEffect(() => {
    if (!canOrder) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'q' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        worker.current?.postMessage('order');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canOrder]);

  function changeSpeed(value: number) {
    worker.current?.postMessage(value);
    setSpeed(value);
  }

  return <section className="practice-play">
    <div className="practice-screen">
      <BattleArena source={source} round={1} selfId="self" boardId={boardId} onHudSnapshot={setHud} />
    </div>
    <div className="practice-controls">
      <strong role="status">{failure ? '训练加载失败，请重试' :
        result ? (result.won ? '训练胜利' : '训练落败') + ' · 输出 ' + result.damage :
        (hud?.selfIntentHint ?? '准备交战')}</strong>
      <span className="mono-num">{(hud?.elapsedSec ?? 0).toFixed(1)}s</span>
      {!result && !failure && <>
        <button className="btn btn-secondary" disabled={!canOrder} title={order.shortDesc}
          onClick={() => worker.current?.postMessage('order')}>
          {order.shortLabel}{trigger === 'auto' ? ' · 自动触发' : trigger ? ' · 手动触发' : ' (Q)'}
        </button>
        <button className="btn btn-secondary" onClick={() => changeSpeed(speed ? 0 : 1)}>{speed ? '暂停' : '继续'}</button>
        <button className="btn btn-secondary" aria-pressed={speed === 0.5}
          onClick={() => changeSpeed(speed === 0.5 ? 1 : 0.5)}>{speed === 0.5 ? '恢复原速' : '0.5× 慢放'}</button>
      </>}
      <button className="btn btn-primary" onClick={retry}>重新挑战</button>
      <button className="btn btn-secondary" onClick={edit}>调整构筑</button>
    </div>
  </section>;
}

export default function TrainingRoom({profileId, dailyMode, boardId, onClose}: Props) {
  const [today, setToday] = useState(() => daily());
  const [scenario, setScenario] = useState<Scenario>(dailyMode ? today :
    { mazeId: 1, opponent: 'balanced_tactician', budget: 12, seed: 20261221 });
  const [attrs, setAttrs] = useState<Attributes>(OPENINGS[2].attrs);
  const [commanderOrder, setOrder] = useState(DEFAULT_COMMANDER_ORDER);
  const [brain, setBrain] = useState(DEFAULT_STRATEGY);
  const [run, setRun] = useState<Practice>();
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(() => readProgress(profileId));
  const [saved] = useState(() => readBuilds('tankwar_builds_v1_' + profileId));
  // Keep an ongoing attempt on its original challenge, then refresh on the next setup.
  useEffect(() => {
    if (run) return;
    const refresh = () => {
      const current = daily();
      if (current.day === today.day) return;
      setToday(current);
      if (dailyMode) setScenario(current);
    };
    refresh();
    const timer = window.setTimeout(refresh, Math.max(0, (today.day + 1) * 86400_000 - 8 * 3600_000 - Date.now() + 10));
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [today.day, dailyMode, run]);
  const arena = useMemo(() => buildArenaPreview(scenario.mazeId, 1), [scenario.mazeId]);
  const issue = buildIssue(attrs, scenario.budget, DEFAULT_ATTRIBUTES());
  const spent = computeBuildPointCost(attrs);
  return <BlueprintDialog
    open
    onOpenChange={(next) => { if (!next) onClose(); }}
    ariaLabel={dailyMode ? '每日挑战' : '自由训练'}
    className="training-room"
    disablePointerDismissal
  >
      <header className="training-title">
        <Target size={22} color="#d9440d" />
        <h2>{dailyMode ? '每日挑战' : '自由训练'}</h2>
        <span>{dailyMode ? '击败今日对手 · 北京时间零点更新' : '同一地图和对手可重复演练'}</span>
        <button className="rules-close-btn" aria-label="退出训练" onClick={onClose}><X size={18}/></button>
      </header>
      {run ? <Sparring key={attempt} run={run} boardId={boardId}
        retry={() => {
          if (dailyMode && today.day !== daily().day) setRun(undefined);
          else setAttempt(n => n+1);
        }} edit={() => setRun(undefined)}
        onWin={() => { if (dailyMode) setProgress(recordPractice(profileId, {day: today.day})); }} /> :
        <div className="training-grid">
          <section>
            <div className="training-selects">
              <label>地图<select disabled={dailyMode} value={scenario.mazeId}
                onChange={e => setScenario({...scenario, mazeId: +e.target.value})}>
                {MAZES.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></label>
              <label>双方预算<select disabled={dailyMode} value={scenario.budget}
                onChange={e => setScenario({...scenario, budget: +e.target.value})}>
                {[12,15,24,39,60].map(v => <option key={v} value={v}>{v} 点</option>)}
              </select></label>
              <label>对手流派<select disabled={dailyMode} value={scenario.opponent}
                onChange={e => setScenario({...scenario, opponent: e.target.value as Scenario['opponent']})}>
                {AI_PERSONA_LIST.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>
            </div>
            <div className="training-opponent">{AI_PERSONAS[scenario.opponent].name}　{buildText(opponentBuild(scenario))}</div>
            <ArenaPreviewCard arena={arena} compact labelPrefix="训练地图" />
            <h3>我的策略</h3>
            <div className="training-selects">
              <label>指挥令（每场一次）
                <select value={commanderOrder.orderId} onChange={e =>
                  setOrder({...commanderOrder, orderId: e.target.value as CommanderOrderId})}>
                  {COMMANDER_ORDER_ORDER.map(id => <option key={id} value={id}>{COMMANDER_ORDER_META[id].name}</option>)}
                </select>
              </label>
              <label>触发方式
                <select value={commanderOrder.autoTrigger ? 'auto' : 'manual'}
                  onChange={e => setOrder({...commanderOrder, autoTrigger: e.target.value === 'auto'})}>
                  <option value="auto">自动 + 手动</option><option value="manual">仅手动</option>
                </select>
              </label>
            </div>
            <div className="training-selects">
              {(['primaryGoal','engageStance','targetPriority','lowHpReaction'] as const).map(k =>
                <label key={k}>{STRATEGY_META[k].label}
                  <select value={brain[k]} onChange={e => setBrain({...brain, [k]: e.target.value})}>
                    {STRATEGY_META[k].options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </label>)}
            </div>
          </section>
          <section>
            <h3>我的构筑　{spent} / {scenario.budget} 点</h3>
            <div className="shelf-options">
              {OPENINGS.map(o => <button key={o.name} onClick={() => setAttrs(o.attrs)}>{o.name}</button>)}
              <button onClick={() => setAttrs(DEFAULT_ATTRIBUTES())}>清空</button>
            </div>
            {!!saved.length && <select aria-label="载入本机构筑" value="" onChange={e => {
              const item = saved[+e.target.value];
              if (item) { setAttrs(item.attrs); setBrain(item.strategy); }
            }}>
              <option value="" disabled>载入本机构筑</option>
              {saved.map((b,i) => <option value={i} key={b.name}>{b.name} · {computeBuildPointCost(b.attrs)}点</option>)}
            </select>}
            <div className="lab-attrs">
              {ATTR_KEYS.map(k => {
                const plus = {...attrs, [k]: attrs[k]+1};
                return <div key={k} style={{borderLeftColor: ATTRIBUTES_META[k].color}}>
                  <b>{ATTRIBUTES_META[k].name}</b>
                  <button aria-label={'减少'+ATTRIBUTES_META[k].name} disabled={!attrs[k]}
                    onClick={() => setAttrs({...attrs,[k]:attrs[k]-1})}>−</button>
                  <strong>{attrs[k]}</strong>
                  <button aria-label={'增加'+ATTRIBUTES_META[k].name} disabled={!!buildIssue(plus,scenario.budget,DEFAULT_ATTRIBUTES())}
                    title={'消耗 ' + getAttrLevelStepCost(plus[k]) + ' 点'} onClick={() => setAttrs(plus)}>+</button>
                </div>;
              })}
            </div>
            <p>{BADGES.filter(b => attrs[b.attr] >= b.threshold).map(b => b.name).join(' · ') || '每项达到 3 / 6 / 9 级解锁徽章'}</p>
            <button className="btn btn-primary start-drill" disabled={!!issue}
              onClick={() => setRun({...scenario, attributes: attrs, strategy: brain, commanderOrder})}>
              {issue || (dailyMode ? '开始挑战' : '开始训练')}
            </button>
          </section>
        </div>}
      <footer className="training-rewards">
        <b>{progress.last === today.day ? '今日已通关' : '每日首胜'} · 累计 {progress.wins} 天</b>
        {FRAMES.map((f,i) => <button key={f.name} disabled={progress.wins < f.days}
          aria-pressed={progress.frame === i} style={{borderColor: f.color}}
          onClick={() => setProgress(recordPractice(profileId, {frame:i}))}>
          {progress.frame === i ? '✓ ' : ''}{f.name}{progress.wins < f.days && ' · ' + f.days + '天'}
        </button>)}
        <small>解锁本机首页头像框，不计入正式战绩</small>
      </footer>
  </BlueprintDialog>;
}
