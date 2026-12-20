import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ARENA_RULE_META,
  COMMANDER_ORDER_META,
  DEFAULT_BOARD_ID,
  STRATEGY_META,
  type Attributes,
  type BattlePrivateState,
  type BattleSnapshot,
  type BrainStrategy,
  type CommanderOrderId,
  type RoomStatePayload,
  type TacticalModuleId,
} from '@tank-war/shared';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Film,
  Megaphone,
  Radio,
  SkipForward,
  X,
} from 'lucide-react';
import type { ConnectionStatus } from '../socket';
import { getTankClient } from '../socket';
import { BattleArena, type BattlePerfStats } from './BattleArena';
import { CommanderRankRail } from './CommanderRankRail';
import { InterestBadge } from './InterestBadge';
import { MatchTopBar } from './MatchTopBar';
import { PrepMapCanvas } from './PrepMapCanvas';
import { PrepView, type OpponentWatchNote } from './PrepView';
import { RoundStatsDrawer } from './RoundStatsDrawer';
import { RoundSummaryView } from './RoundSummaryView';
import { useModalA11y } from '../hooks/useModalA11y';

interface UnifiedMatchStageProps {
  room: RoomStatePayload;
  connStatus: ConnectionStatus;
  errorSeq: number;
  modalBlocked: boolean;
  watchNotes: OpponentWatchNote[];
  equippedBoardId?: string;
  onRemoveWatchNote: (targetId: string) => void;
  onToggleWatchNote: (note: OpponentWatchNote) => void;
  onUpdateBuild: (attributes: Attributes, strategy: BrainStrategy, round: number, opId: string) => boolean;
  onUseRespec: (round: number, opId: string) => boolean;
  onCommitRespec: (attributes: Attributes, strategy: BrainStrategy, round: number, opId: string) => boolean;
  onSetReady: (ready: boolean, round: number, buildVersion: number) => boolean;
  onSelectModule: (moduleId: TacticalModuleId | null, round: number) => boolean;
  onSetCommanderOrder: (orderId: CommanderOrderId, autoTrigger: boolean, round: number) => boolean;
  onDraftStrategy: (strategy: BrainStrategy) => void;
  onTriggerCommanderOrder: () => void;
  onHonk: (doubleTap?: boolean) => void;
  onSkipSummary: () => void;
  onFastForwardBots: () => void;
}

/**
 * Unified Persistent-Map Match Stage (Sections 2.2 & 3):
 * Keeps the exact 16:9 board & maze anchored in the center across Prep -> Battle -> On-Map Round Settlement.
 * - Left drawer slides in (220ms) during Prep and retracts cleanly on Battle without jumping map scale.
 * - Top centered bar shows Round · Phase · MM:SS + 3-2-1 bell.
 * - Right rail shows Commander HP standings + inner-left expandable Round Stats drawer.
 * - Bottom bar holds Previous Round Details/Highlight button, 1-line arena rule tip, and Interest Badge.
 */
export const UnifiedMatchStage: React.FC<UnifiedMatchStageProps> = ({
  room,
  connStatus,
  errorSeq,
  modalBlocked,
  watchNotes,
  equippedBoardId,
  onRemoveWatchNote,
  onToggleWatchNote,
  onUpdateBuild,
  onUseRespec,
  onCommitRespec,
  onSetReady,
  onSelectModule,
  onSetCommanderOrder,
  onDraftStrategy,
  onTriggerCommanderOrder,
  onHonk,
  onSkipSummary,
  onFastForwardBots,
}) => {
  const [hudSnap, setHudSnap] = useState<BattleSnapshot | null>(null);
  const [battlePrivate, setBattlePrivate] = useState<BattlePrivateState | null>(null);
  const [focusedTankId, setFocusedTankId] = useState<string | null>(null);
  const [prepDrawerCollapsed, setPrepDrawerCollapsed] = useState(false);
  const [mobilePane, setMobilePane] = useState<'prep' | 'rank'>('prep');
  const [lastRoundModalOpen, setLastRoundModalOpen] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [, setPerfTick] = useState(0);
  const [previewAfterSpend, setPreviewAfterSpend] = useState<number | null>(null);
  const lastHonkClickRef = useRef<number>(0);
  const lastRoundModalRef = useModalA11y(lastRoundModalOpen, () => setLastRoundModalOpen(false));

  useEffect(() => {
    if (!showPerf || room.phase !== 'battle') return;
    const id = window.setInterval(() => setPerfTick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [showPerf, room.phase]);

  const perfRef = useRef<BattlePerfStats>({
    fps: 60,
    wsAvgMs: 33,
    wsMaxMs: 33,
    bufferFrames: 4,
    bufferMs: 140,
    stallMs: 0,
    resyncCount: 0,
  });

  // Subscribe to battle:private for Commander Order & Death Recap during battle
  useEffect(() => {
    const client = getTankClient();
    return client.subscribeBattlePrivate((st) => {
      setBattlePrivate(st);
    });
  }, []);

  // Auto-open prep drawer when entering prep; auto-close last-round modal when battle starts!
  useEffect(() => {
    if (room.phase === 'prep') {
      setPrepDrawerCollapsed(false);
      setMobilePane('prep');
      setPreviewAfterSpend(null);
    } else if (room.phase === 'battle') {
      setLastRoundModalOpen(false);
      setMobilePane('rank');
      setPreviewAfterSpend(null);
    }
  }, [room.phase, room.round]);

  // Keyboard shortcuts during battle: Q (commander order), H (horn), F3 (perf)
  useEffect(() => {
    if (room.phase !== 'battle' || modalBlocked || lastRoundModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'q' && room.config.allowManualCommanderOrder !== false) {
        e.preventDefault();
        onTriggerCommanderOrder();
      } else if (k === 'h') {
        e.preventDefault();
        const now = performance.now();
        const isDouble = now - lastHonkClickRef.current <= 360;
        lastHonkClickRef.current = now;
        onHonk(isDouble);
      } else if (e.key === 'F3') {
        e.preventDefault();
        setShowPerf((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [room.phase, room.config.allowManualCommanderOrder, modalBlocked, lastRoundModalOpen, onTriggerCommanderOrder, onHonk]);

  const selfPub = room.players.find((p) => p.id === room.selfId);
  const selfBoardId = equippedBoardId || selfPub?.boardId || DEFAULT_BOARD_ID;

  const teammateIds = useMemo(() => {
    if (room.config.mode !== 'team' || !selfPub || selfPub.teamId === null) return undefined;
    return new Set(
      room.players
        .filter((p) => p.teamId === selfPub.teamId && p.id !== room.selfId)
        .map((p) => p.id),
    );
  }, [room.config.mode, room.players, selfPub, room.selfId]);

  const handleHudSnapshot = useCallback((snap: BattleSnapshot) => {
    setHudSnap(snap);
  }, []);

  const aliveHumansExist = room.players.some((p) => !p.isBot && p.aliveInMatch && p.connected);
  const canFastForward = !aliveHumansExist;

  const orderState =
    battlePrivate?.round === room.round ? battlePrivate.commanderOrder : undefined;
  const selfDeathRecap =
    battlePrivate?.round === room.round ? battlePrivate.selfDeathRecap : undefined;

  const justWonRound = useMemo(() => {
    if (room.phase !== 'round_end' || !room.lastRoundSummary || !selfPub) return false;
    const selfKey =
      room.config.mode === 'team' && selfPub.teamId !== null ? `team_${selfPub.teamId}` : selfPub.id;
    return room.lastRoundSummary.placements[0]?.id === selfKey;
  }, [room.phase, room.lastRoundSummary, room.config.mode, selfPub]);

  const arenaRuleMeta =
    room.phase === 'round_end' && room.lastRoundSummary?.arenaRuleId
      ? ARENA_RULE_META[room.lastRoundSummary.arenaRuleId]
      : room.phase === 'battle' && hudSnap?.arenaRuleId
        ? ARENA_RULE_META[hudSnap.arenaRuleId]
        : room.nextArena
          ? ARENA_RULE_META[room.nextArena.ruleId]
          : hudSnap?.arenaRuleId
            ? ARENA_RULE_META[hudSnap.arenaRuleId]
            : null;

  const showPrepDrawer = room.phase === 'prep' && !prepDrawerCollapsed;

  return (
    <div className={`unified-stage-shell phase-${room.phase}`}>
      {/* Centered Persistent Top Bar */}
      <MatchTopBar room={room} battleSnap={hudSnap} />

      {/* Main Three-Zone Arena Workspace */}
      <div className={`unified-stage-body mobile-pane-${mobilePane}`}>
        {/* Mobile Tab Strip (<=960px): switch between Build Drawer & Commander Rank Rail below pinned live map */}
        {room.phase === 'prep' && room.selfPrivate && (
          <div className="unified-mobile-pane-tabs" role="tablist" aria-label="移动端视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === 'prep'}
              className={`unified-mobile-pane-btn ${mobilePane === 'prep' ? 'active' : ''}`}
              onClick={() => setMobilePane('prep')}
            >
              整备加点（余 {room.selfPrivate.availablePoints}）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobilePane === 'rank'}
              className={`unified-mobile-pane-btn ${mobilePane === 'rank' ? 'active' : ''}`}
              onClick={() => setMobilePane('rank')}
            >
              指挥官血榜 ({room.players.length})
            </button>
          </div>
        )}

        {/* Left Slide-In Prep Drawer (non-overlapping 3-col flex on desktop; tabbed sheet under pinned map on mobile) */}
        {room.phase === 'prep' && room.selfPrivate && (
          <div className={`unified-prep-drawer ${showPrepDrawer ? 'open' : 'collapsed'}`}>
            <button
              type="button"
              className="prep-drawer-toggle-tab"
              onClick={() => setPrepDrawerCollapsed((v) => !v)}
              title={showPrepDrawer ? '收起加点栏看全图' : '展开加点栏'}
              aria-label={showPrepDrawer ? '收起加点栏' : '展开加点栏'}
            >
              {showPrepDrawer ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
              <span>{showPrepDrawer ? '看图' : '加点'}</span>
            </button>

            <div className="unified-prep-drawer-scroll">
              <PrepView
                room={room}
                connStatus={connStatus}
                errorSeq={errorSeq}
                modalBlocked={modalBlocked || lastRoundModalOpen}
                watchNotes={watchNotes}
                onRemoveWatchNote={onRemoveWatchNote}
                onUpdateBuild={onUpdateBuild}
                onUseRespec={onUseRespec}
                onCommitRespec={onCommitRespec}
                onSetReady={onSetReady}
                onSelectModule={onSelectModule}
                onSetCommanderOrder={onSetCommanderOrder}
                onFastForwardBots={onFastForwardBots}
                drawerMode
                onPreviewPointsAfterSpend={setPreviewAfterSpend}
              />
            </div>
          </div>
        )}

        {/* Center Persistent 16:9 Map Viewport */}
        <main className="unified-map-center">
          <div className="unified-canvas-box">
            {room.phase === 'prep' ? (
              <PrepMapCanvas room={room} boardId={selfBoardId} />
            ) : (
              <BattleArena
                round={room.round}
                selfId={room.selfId}
                boardId={selfBoardId}
                phase={room.phase}
                winStreak={selfPub?.winStreak ?? 0}
                justWonRound={justWonRound}
                teammateIds={teammateIds}
                focusedTankId={focusedTankId}
                onSelectTank={setFocusedTankId}
                onHudSnapshot={handleHudSnapshot}
                perfRef={perfRef}
              />
            )}

            {/* Subtle Battle Action Bar (floating top-left inside center canvas area during battle) */}
            {room.phase === 'battle' && (
              <div className="battle-float-controls">
                {orderState && room.config.allowManualCommanderOrder !== false && (
                  <button
                    type="button"
                    className={`btn btn-sm ${orderState.activeRemainingSec > 0 ? 'btn-primary' : 'btn-secondary'}`}
                    disabled={orderState.used && orderState.activeRemainingSec <= 0}
                    onClick={onTriggerCommanderOrder}
                    title={`快捷键 Q · ${COMMANDER_ORDER_META[orderState.orderId].shortDesc}`}
                  >
                    <Radio size={13} />
                    {orderState.activeRemainingSec > 0
                      ? `${COMMANDER_ORDER_META[orderState.orderId].shortLabel} ${orderState.activeRemainingSec.toFixed(1)}s`
                      : orderState.used
                        ? '底牌已用'
                        : `${COMMANDER_ORDER_META[orderState.orderId].shortLabel} (Q)`}
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const now = performance.now();
                    const isDouble = now - lastHonkClickRef.current <= 360;
                    lastHonkClickRef.current = now;
                    onHonk(isDouble);
                  }}
                  title="鸣笛互动（快捷键 H，双击连按触发双响）"
                >
                  <Megaphone size={13} /> 喇叭 (H)
                </button>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowPerf((v) => !v)}
                  title="显示/隐藏帧率与网络监控 (F3)"
                >
                  <Activity size={13} />
                </button>

                {canFastForward && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={onFastForwardBots}
                  >
                    <FastForward size={13} /> 快进剩余电脑对局
                  </button>
                )}
              </div>
            )}

            {/* Lightweight FPS/WS Monitor */}
            {room.phase === 'battle' && showPerf && (
              <div className="battle-perf-overlay mono-num">
                FPS {perfRef.current.fps} · WS {perfRef.current.wsAvgMs}ms · BUF {perfRef.current.bufferFrames}f
              </div>
            )}

            {/* Private Death Recap + Pre-draft Strategy Floating Card when tank falls mid-round */}
            {room.phase === 'battle' && selfDeathRecap && selfPub?.aliveInMatch && (
              <div className="battle-death-recap-chip">
                <div style={{ fontWeight: 800, fontSize: 12 }}>
                  本轮已阵亡（{selfDeathRecap.eliminatedAtSec.toFixed(1)}s · 击毁者：{selfDeathRecap.killerName}）
                </div>
                <div className="battle-predraft-row">
                  <span style={{ fontSize: 11, color: '#cbd5e1' }}>预调下轮姿态：</span>
                  {STRATEGY_META.engageStance.options.map((opt) => {
                    const current =
                      room.pendingDraftStrategy?.engageStance ??
                      room.selfPrivate?.strategy.engageStance ??
                      'kite';
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`battle-predraft-btn ${current === opt.value ? 'active' : ''}`}
                        onClick={() =>
                          onDraftStrategy({
                            ...(room.pendingDraftStrategy ?? room.selfPrivate!.strategy),
                            engageStance: opt.value,
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Right Side Rail: Inner-Left Expandable Round Stats + Commander HP Standings */}
        <div className="unified-right-rail-wrap">
          <RoundStatsDrawer room={room} />
          <CommanderRankRail room={room} battleSnap={hudSnap} />
        </div>
      </div>

      {/* Bottom Persistent Utility Strip */}
      <footer className="unified-bottom-bar">
        <div className="unified-bottom-left">
          {room.lastRoundSummary && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLastRoundModalOpen(true)}
            >
              <Film size={14} /> 上轮详情 / 高光 (R{room.lastRoundSummary.round})
            </button>
          )}
          {room.phase === 'round_end' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={Boolean(selfPub?.skipSummaryReady)}
              onClick={onSkipSummary}
            >
              <SkipForward size={14} />
              {selfPub?.skipSummaryReady ? '已跳过，等待他人…' : '跳过结算'}
            </button>
          )}
        </div>

        <div className="unified-bottom-center">
          {room.phase === 'round_end' && room.nextArena ? (
            <span>
              <strong>下轮预告</strong>：{room.nextArena.mazeName} ·{' '}
              <strong style={{ color: ARENA_RULE_META[room.nextArena.ruleId].accentColor }}>
                {room.nextArena.ruleName}
              </strong>
              （{room.nextArena.tacticalTip}）
            </span>
          ) : arenaRuleMeta ? (
            <span title={arenaRuleMeta.summary}>
              <strong style={{ color: arenaRuleMeta.accentColor }}>{arenaRuleMeta.name}</strong>：
              {arenaRuleMeta.tacticalTip}
            </span>
          ) : (
            <span>观察全员出生位置，结合地形决定本轮加点与策略。</span>
          )}
        </div>

        <div className="unified-bottom-right">
          {room.selfPrivate && (
            <InterestBadge
              phase={room.phase}
              availablePoints={room.selfPrivate.availablePoints}
              lockedInterestPoints={room.selfPrivate.lockedInterestPoints}
              settledInterestPoints={room.selfPrivate.settledInterestPoints}
              previewAfterSpend={previewAfterSpend}
            />
          )}
        </div>
      </footer>

      {/* Previous Round Details & 3-Second Highlight Replay Modal (accessible across next prep, auto-closes on battle) */}
      {lastRoundModalOpen && room.lastRoundSummary && (
        <div className="cosmetic-modal-backdrop" onClick={() => setLastRoundModalOpen(false)}>
          <div
            ref={lastRoundModalRef}
            className="last-round-modal-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`第 ${room.lastRoundSummary.round} 回合详细战报与高光回看`}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="last-round-modal-head">
              <strong>第 {room.lastRoundSummary.round} 回合详细战报与高光回看（顶栏计时继续）</strong>
              <button
                type="button"
                className="rules-close-btn"
                onClick={() => setLastRoundModalOpen(false)}
                aria-label="关闭上轮详情"
              >
                <X size={18} />
              </button>
            </div>
            <RoundSummaryView
              room={room}
              watchNotes={watchNotes}
              historicalMode={room.phase !== 'round_end'}
              onToggleWatchNote={onToggleWatchNote}
              onSkipSummary={() => {
                if (room.phase === 'round_end') {
                  onSkipSummary();
                }
                setLastRoundModalOpen(false);
              }}
              onFastForwardBots={onFastForwardBots}
            />
          </div>
        </div>
      )}
    </div>
  );
};
