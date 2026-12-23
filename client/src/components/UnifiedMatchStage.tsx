import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ARENA_RULE_META,
  DEFAULT_BOARD_ID,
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
  SkipForward,
  X,
} from 'lucide-react';
import type { ConnectionStatus } from '../socket';
import { getTankClient } from '../socket';
import { BattleDesk, SpawnGuide, Settlement } from './BattleDesk';
import { BattleArena, type BattlePerfStats } from './BattleArena';
import { CommanderRankRail } from './CommanderRankRail';
import { InterestBadge } from './InterestBadge';
import { MatchTopBar } from './MatchTopBar';
import { PrepMapCanvas } from './PrepMapCanvas';
import { PrepView, type OpponentWatchNote } from './PrepView';
import { RoundStatsDrawer } from './RoundStatsDrawer';
import { RoundSummaryView } from './RoundSummaryView';
import { BlueprintDialog } from './ui/BlueprintOverlay';

function ReviewClock({room}: {room: RoomStatePayload}) {
  const seconds = () => Math.max(0, Math.ceil((room.phaseEndsAt - Date.now()) / 1000));
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    const update = () => setRemaining(seconds());
    update();
    const handle = window.setInterval(update, 200);
    return () => window.clearInterval(handle);
  }, [room.phaseEndsAt]);
  return <span className="mono-num">{room.phase === 'prep' ? '整备' : room.phase === 'battle' ? '交战' : '结算'}剩余 {remaining} 秒</span>;
}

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
      setFocusedTankId(null);
      setHudSnap(null);
      setBattlePrivate(null);
      setPrepDrawerCollapsed(false);
      setMobilePane('prep');
      setPreviewAfterSpend(null);
    } else if (room.phase === 'battle') {
      setLastRoundModalOpen(false);
      setMobilePane('rank');
      setPreviewAfterSpend(null);
    }
  }, [room.phase, room.round]);

  const ownState = battlePrivate?.round === room.round ? battlePrivate : null;
  const currentSnap = hudSnap?.round === room.round ? hudSnap : null;
  const canTrigger = Boolean(ownState?.commanderOrder?.canManualTrigger && !currentSnap?.postBattleBanner && connStatus === 'connected');

  // Keyboard shortcuts during battle: Q (commander order), H (horn), F3 (perf)
  useEffect(() => {
    if (room.phase !== 'battle' || modalBlocked || lastRoundModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'q' && canTrigger && room.config.allowManualCommanderOrder !== false) {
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
  }, [room.phase, canTrigger, room.config.allowManualCommanderOrder, modalBlocked, lastRoundModalOpen, onTriggerCommanderOrder, onHonk]);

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

  const tools = <>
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

  </>;

  return (
    <div className={`unified-stage-shell phase-${room.phase}`}>
      {/* Centered Persistent Top Bar */}
      <MatchTopBar room={room} battleSnap={currentSnap} />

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

            {/* Lightweight FPS/WS Monitor */}
            {room.phase === 'battle' && showPerf && (
              <div className="battle-perf-overlay mono-num">
                FPS {perfRef.current.fps} · WS {perfRef.current.wsAvgMs}ms · BUF {perfRef.current.bufferFrames}f
              </div>
            )}

          </div>
          {room.phase === 'prep' && <SpawnGuide room={room} />}
          {room.phase === 'battle' && <BattleDesk key={room.round} room={room} state={ownState}
            snap={currentSnap} connected={connStatus === 'connected'} onSelect={setFocusedTankId}
            onDraft={onDraftStrategy} onOrder={onTriggerCommanderOrder} controls={tools} />}
          {room.phase === 'round_end' && <Settlement room={room} />}
        </main>

        {/* Right Side Rail: Inner-Left Expandable Round Stats + Commander HP Standings */}
        <div className="unified-right-rail-wrap">
          <RoundStatsDrawer room={room} />
          <CommanderRankRail room={room} battleSnap={currentSnap}
            focused={focusedTankId} onSelect={setFocusedTankId} />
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
              <Film size={14} /> {room.phase === 'round_end' ? '本轮' : '上轮'}详情 / 高光 (R{room.lastRoundSummary.round})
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
          ) : room.phase === 'battle' && arenaRuleMeta ? (
            <span title={arenaRuleMeta.summary}>
              <strong style={{ color: arenaRuleMeta.accentColor }}>{arenaRuleMeta.name}</strong>：
              {arenaRuleMeta.tacticalTip}
            </span>
          ) : (
            <span>{room.phase === 'prep' ? '整备结束后，坦克自动移动和开火。' : ''}</span>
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
      <BlueprintDialog
        open={lastRoundModalOpen && Boolean(room.lastRoundSummary)}
        onOpenChange={setLastRoundModalOpen}
        ariaLabel={
          room.lastRoundSummary
            ? `第 ${room.lastRoundSummary.round} 回合详细战报与高光回看`
            : '回合战报详情'
        }
        className="last-round-modal-sheet"
      >
        {room.lastRoundSummary && (
          <>
            <div className="last-round-modal-head">
              <strong>第 {room.lastRoundSummary.round} 回合战报</strong>
              <ReviewClock room={room} />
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
          </>
        )}
      </BlueprintDialog>
    </div>
  );
};
