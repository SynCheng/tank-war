import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ATTR_KEYS,
  ATTRIBUTES_META,
  type Attributes,
  type AttrKey,
  type BadgeDef,
  BADGES,
  type BrainStrategy,
  cloneCommanderOrderConfig,
  COMMANDER_ORDER_META,
  COMMANDER_ORDER_ORDER,
  type CommanderOrderId,
  computeBuildPointCost,
  computeInterestPoints,
  computeTankStats,
  countHofLines,
  DEFAULT_ATTRIBUTES,
  GAME_CONSTANTS,
  generate2KArchetype,
  getAttrCostDelta,
  getAttrLevelStepCost,
  PACE_PRESETS,
  type RoomStatePayload,
  STRATEGY_META,
  TACTICAL_MODULE_META,
  type TacticalModuleId,
} from '@tank-war/shared';
import {
  AlertTriangle,
  Award,
  Brain,
  CheckCircle2,
  Clock,
  Eye,
  RotateCcw,
  Shield,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import NumberFlow from '@number-flow/react';
import clsx from 'clsx';
import { sfx } from '../sfx';
import type { ConnectionStatus } from '../socket';
import { BadgeTooltipCard } from './BadgeHoverPopover';
import { BadgePreviewCanvas } from './BadgePreviewCanvas';
import {
  AttrIcon,
  BadgeIcon,
  RespecTicketIcon,
  StrategyIcon,
} from './BlueprintIcons';
import { BuildShelf } from './BuildShelf';
import { BuildCard } from './BuildCard';
import { GoldPointsMedallion } from './GoldPointsMedallion';
import { RadarChart10 } from './RadarChart10';
import { StageTimelineBar } from './StageTimelineBar';
import { RulesButton } from './RulesButton';
import { ArenaPreviewCard } from './ArenaPreviewCard';
import { BlueprintDialog, BlueprintDrawer, BlueprintTooltip } from './ui/BlueprintOverlay';

export interface OpponentWatchNote {
  targetId: string;
  targetName: string;
  targetColor: string;
  round: number;
  summaryText: string;
}

interface PrepViewProps {
  room: RoomStatePayload;
  connStatus: ConnectionStatus;
  errorSeq?: number;
  modalBlocked?: boolean;
  watchNotes?: OpponentWatchNote[];
  onRemoveWatchNote?: (targetId: string) => void;
  onUpdateBuild: (attributes: Attributes, strategy: BrainStrategy, round: number, opId: string) => boolean;
  onUseRespec: (round: number, opId: string) => boolean;
  onCommitRespec: (attributes: Attributes, strategy: BrainStrategy, round: number, opId: string) => boolean;
  onSetReady: (ready: boolean, round: number, buildVersion: number) => boolean;
  onSelectModule?: (moduleId: TacticalModuleId | null, round: number) => boolean;
  onSetCommanderOrder?: (orderId: CommanderOrderId, autoTrigger: boolean, round: number) => boolean;
  onFastForwardBots?: () => void;
  drawerMode?: boolean;
  onPreviewPointsAfterSpend?: (remaining: number | null) => void;
}

const PrepCountdown: React.FC<{
  phaseEndsAt: number;
  alive: boolean;
  isReady: boolean;
  available: number;
}> = React.memo(({ phaseEndsAt, alive, isReady, available }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [phaseEndsAt]);

  const secsLeft = Math.max(0, Math.ceil((phaseEndsAt - nowMs) / 1000));

  return (
    <div className="timer-box" title={secsLeft <= 5 && available > 0 ? `还剩 ${available} 点，可留到下轮` : undefined}>
      <Clock size={15} color={secsLeft <= 3 ? '#dc2626' : '#d9440d'} />
      <span className={`timer-num ${secsLeft <= 3 ? 'urgent' : ''}`}>{secsLeft}s</span>
      {alive && !isReady && secsLeft <= 5 && available > 0 && (
        <span className="timer-hint">余 {available} 点可留用</span>
      )}
    </div>
  );
});

const ModalCountdown: React.FC<{ phaseEndsAt: number }> = ({ phaseEndsAt }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [phaseEndsAt]);
  const secsLeft = Math.max(0, Math.ceil((phaseEndsAt - nowMs) / 1000));
  return (
    <span
      className="mono-num"
      style={{
        fontSize: 12,
        fontWeight: 800,
        color: secsLeft <= 8 ? '#dc2626' : '#6d28d9',
        background: secsLeft <= 8 ? 'rgba(220,38,38,0.1)' : 'rgba(109,40,217,0.1)',
        padding: '3px 8px',
        borderRadius: 4,
      }}
    >
      剩余 {secsLeft}s{secsLeft <= 8 ? ' · 时间紧张!' : ''}
    </span>
  );
};

function formatAttrSummaryAccurate(key: AttrKey, attrs: Attributes): string {
  if (key === 'tactics') {
    const stats = computeTankStats(attrs);
    const capSec = (GAME_CONSTANTS.BASE_CAPTURE_TIME / stats.captureSpeedMult).toFixed(2);
    const visionPct = Math.round((stats.visionRange / GAME_CONSTANTS.BASE_VISION) * 100);
    return `读条 ${capSec}s · 视野 ${visionPct}%`;
  }
  return ATTRIBUTES_META[key].summary(attrs[key]);
}

export const PrepView: React.FC<PrepViewProps> = ({
  room,
  connStatus,
  errorSeq = 0,
  modalBlocked = false,
  watchNotes = [],
  onRemoveWatchNote,
  onUpdateBuild,
  onUseRespec: _onUseRespec,
  onCommitRespec,
  onSetReady,
  onSelectModule,
  onSetCommanderOrder,
  onFastForwardBots,
  drawerMode = false,
  onPreviewPointsAfterSpend,
}) => {
  const selfPub = room.players.find((p) => p.id === room.selfId);
  const selfPriv = room.selfPrivate!;

  const normalizeAttrs = (raw?: Partial<Attributes>): Attributes => ({
    ...DEFAULT_ATTRIBUTES(),
    ...(raw ?? {}),
  });

  const [attrs, setAttrs] = useState<Attributes>(() => normalizeAttrs(selfPriv.attributes));
  const [strategy, setStrategy] = useState<BrainStrategy>({ ...selfPriv.strategy });
  const [touchBadge, setTouchBadge] = useState<BadgeDef | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{ key: AttrKey; level: number } | null>(null);
  const [showRespecModal, setShowRespecModal] = useState(false);
  const [respecDraftMode, setRespecDraftMode] = useState(false);
  const [pendingRespecOpId, setPendingRespecOpId] = useState<string | null>(null);
  const [pendingBuildOpId, setPendingBuildOpId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'build' | 'brain' | 'standings'>('build');
  const [drawerTab, setDrawerTab] = useState<'build' | 'tactics'>('build');
  const [mobileRadarOpen, setMobileRadarOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<Array<{ attrs: Attributes; strategy: BrainStrategy }>>([]);
  const [justUnlockedIds, setJustUnlockedIds] = useState<Set<string>>(() => new Set());
  const [archetypeFlash, setArchetypeFlash] = useState(false);
  const scrubRef = useRef<{ key: AttrKey; pointerId: number; lastLevel: number } | null>(null);

  const serverLockedFloor = useMemo(
    () => normalizeAttrs(selfPriv.lockedAttributes ?? selfPriv.attributes),
    [selfPriv.lockedAttributes, selfPriv.attributes],
  );
  const lockedFloor = useMemo(
    () => (respecDraftMode ? DEFAULT_ATTRIBUTES() : serverLockedFloor),
    [respecDraftMode, serverLockedFloor],
  );

  const prevRoundRef = useRef(room.round);
  const prevRespecRef = useRef(selfPriv.respecCoupons);
  const prevErrorSeqRef = useRef(errorSeq);
  const prevConnStatusRef = useRef(connStatus);
  const pendingBuildOpIdRef = useRef<string | null>(null);
  const pendingRespecOpIdRef = useRef<string | null>(null);
  const pendingReadyRef = useRef(false);
  const preDraftSnapshotRef = useRef<{ attrs: Attributes; strategy: BrainStrategy } | null>(null);
  const opSeqRef = useRef(0);
  const prevArchetypeRef = useRef<string>(generate2KArchetype(selfPriv.attributes));
  const isConnected = connStatus === 'connected';
  const alive = Boolean(selfPub?.aliveInMatch);
  const isReady = Boolean(selfPub?.ready);
  const fastStartLocked = Boolean(room.prepFastStartLocked);
  const canEdit = alive && isConnected && pendingRespecOpId === null && !fastStartLocked;

  const canAllocate = canEdit && !room.mirrorOpeningLocked;
  const isCoarsePointer = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(pointer: coarse)').matches;
  }, []);

  const clearPendingOps = () => {
    pendingBuildOpIdRef.current = null;
    pendingRespecOpIdRef.current = null;
    pendingReadyRef.current = false;
    setPendingBuildOpId(null);
    setPendingRespecOpId(null);
  };

  // Authoritative sync: ONLY runs when server state, round, errorSeq, or reconnect changes —
  // never triggered by local optimistic pendingBuildOpId updates, so rapid clicks never wipe the draft.
  useEffect(() => {
    const roundChanged = prevRoundRef.current !== room.round;
    const respecUsed = selfPriv.respecCoupons < prevRespecRef.current;
    const serverErrorOccurred = errorSeq !== prevErrorSeqRef.current;
    const justReconnected = prevConnStatusRef.current !== 'connected' && connStatus === 'connected';
    const ackOp = selfPriv.lastAckOpId;

    prevRespecRef.current = selfPriv.respecCoupons;
    prevErrorSeqRef.current = errorSeq;
    prevConnStatusRef.current = connStatus;

    if (roundChanged) {
      prevRoundRef.current = room.round;
      clearPendingOps();
      setShowRespecModal(false);
      setRespecDraftMode(false);
      preDraftSnapshotRef.current = null;
      setTouchBadge(null);
      setUndoStack([]);
      setAttrs(normalizeAttrs(selfPriv.attributes));
      setStrategy({ ...selfPriv.strategy });
      return;
    }

    if (serverErrorOccurred || justReconnected) {
      clearPendingOps();
      setShowRespecModal(false);
      setRespecDraftMode(false);
      preDraftSnapshotRef.current = null;
      setAttrs(normalizeAttrs(selfPriv.attributes));
      setStrategy({ ...selfPriv.strategy });
      return;
    }

    const activeRespecOp = pendingRespecOpIdRef.current;
    if (activeRespecOp) {
      if (ackOp === activeRespecOp || respecUsed) {
        clearPendingOps();
        setShowRespecModal(false);
        setRespecDraftMode(false);
        preDraftSnapshotRef.current = null;
        setUndoStack([]);
        setAttrs(normalizeAttrs(selfPriv.attributes));
        setStrategy({ ...selfPriv.strategy });
      }
      return;
    }

    // While user is editing a local respec draft, never overwrite local draft from background room:state updates
    if (respecDraftMode) {
      return;
    }

    const activeBuildOp = pendingBuildOpIdRef.current;
    if (activeBuildOp) {
      // Ignore stale acks from earlier rapid clicks; only sync when our latest opId is confirmed
      if (ackOp === activeBuildOp) {
        pendingBuildOpIdRef.current = null;
        setPendingBuildOpId(null);
        setAttrs(normalizeAttrs(selfPriv.attributes));
        setStrategy({ ...selfPriv.strategy });
        if (pendingReadyRef.current) {
          pendingReadyRef.current = false;
          onSetReady(true, room.round, selfPriv.buildVersion);
        }
      }
      return;
    }

    setAttrs(normalizeAttrs(selfPriv.attributes));
    setStrategy({ ...selfPriv.strategy });
  }, [
    room.round,
    selfPriv.attributes,
    selfPriv.strategy,
    selfPriv.respecCoupons,
    selfPriv.buildVersion,
    selfPriv.lastAckOpId,
    errorSeq,
    connStatus,
    respecDraftMode,
    onSetReady,
  ]);

  useEffect(() => {
    if (!isConnected) {
      clearPendingOps();
      setShowRespecModal(false);
    }
  }, [isConnected]);

  const totalBudget = selfPub?.totalPointsEarned ?? GAME_CONSTANTS.OPENING_POINTS;
  const spent = computeBuildPointCost(attrs);
  const lockedSpent = computeBuildPointCost(lockedFloor);
  const roundSpent = Math.max(0, spent - lockedSpent);
  const hasRoundEdits = spent > lockedSpent;
  const available = Math.max(0, totalBudget - spent);
  const hofLineCount = countHofLines(attrs);
  const archetypeTitle = generate2KArchetype(attrs);
  const unlockedCount = useMemo(
    () => BADGES.filter((b) => attrs[b.attr] >= b.threshold).length,
    [attrs],
  );

  // Commander HP for header
  const myCommanderHp = useMemo(() => {
    if (room.config.mode === 'team' && selfPub?.teamId !== null && selfPub?.teamId !== undefined) {
      return room.teams.find((t) => t.teamId === selfPub.teamId)?.commanderHp ?? 0;
    }
    return selfPub?.commanderHp ?? 0;
  }, [room.config.mode, room.teams, selfPub]);

  // Subtle flash when archetype title changes
  useEffect(() => {
    if (prevArchetypeRef.current !== archetypeTitle) {
      prevArchetypeRef.current = archetypeTitle;
      setArchetypeFlash(true);
      const t = window.setTimeout(() => setArchetypeFlash(false), 380);
      return () => window.clearTimeout(t);
    }
  }, [archetypeTitle]);

  // Keyboard shortcut: R to toggle ready (respecting inputs, modals, repeat & modifiers)
  useEffect(() => {
    if (modalBlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (showRespecModal || touchBadge) {
        if (e.key === 'Escape') {
          setShowRespecModal(false);
          setTouchBadge(null);
        }
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        e.key.toLowerCase() === 'r' &&
        alive &&
        isConnected &&
        !room.prepFastStartLocked &&
        pendingRespecOpId === null &&
        !respecDraftMode
      ) {
        e.preventDefault();
        if (!isReady && pendingBuildOpIdRef.current !== null) {
          pendingReadyRef.current = true;
        } else {
          pendingReadyRef.current = false;
          onSetReady(!isReady, room.round, selfPriv.buildVersion);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalBlocked, alive, isConnected, room.prepFastStartLocked, isReady, pendingRespecOpId, respecDraftMode, showRespecModal, touchBadge, room.round, selfPriv.buildVersion, onSetReady]);

  const markNewlyUnlocked = (prevAttrs: Attributes, nextAttrs: Attributes) => {
    const newly = BADGES.filter(
      (b) => prevAttrs[b.attr] < b.threshold && nextAttrs[b.attr] >= b.threshold,
    );
    if (newly.length > 0) {
      const ids = new Set(newly.map((b) => b.id));
      setJustUnlockedIds(ids);
      window.setTimeout(() => setJustUnlockedIds(new Set()), 420);
      const highest = newly.some((b) => b.tier === 'hof')
        ? 'hof'
        : newly.some((b) => b.tier === 'silver')
          ? 'silver'
          : 'bronze';
      sfx.playBadgeUnlock(highest);
    } else if (computeBuildPointCost(nextAttrs) > computeBuildPointCost(prevAttrs)) {
      sfx.playUiTick(true);
    } else if (computeBuildPointCost(nextAttrs) < computeBuildPointCost(prevAttrs)) {
      sfx.playUiTick(false);
    }
  };

  const commitChange = (nextAttrs: Attributes, nextStrat: BrainStrategy, recordUndo = false) => {
    if (!canEdit) return;
    pendingReadyRef.current = false;
    if (recordUndo) {
      setUndoStack((prev) => [...prev.slice(-11), { attrs: { ...attrs }, strategy: { ...strategy } }]);
    }
    if (respecDraftMode) {
      setAttrs(nextAttrs);
      setStrategy(nextStrat);
      return;
    }
    const opId = `b_${room.round}_${++opSeqRef.current}`;
    const sent = onUpdateBuild(nextAttrs, nextStrat, room.round, opId);
    if (!sent) return;
    pendingBuildOpIdRef.current = opId;
    setPendingBuildOpId(opId);
    setAttrs(nextAttrs);
    setStrategy(nextStrat);
  };

  const currentInterest = computeInterestPoints(available);
  const formatSpendImpactHint = (cost: number): string => {
    if (cost <= 0) return '';
    const afterAvail = available - cost;
    if (afterAvail < 0) return `还差 ${-afterAvail} 点`;
    const nextInterest = computeInterestPoints(afterAvail);
    if (nextInterest < currentInterest) {
      return `余 ${afterAvail} · 利息 +${currentInterest}→+${nextInterest}`;
    }
    if (nextInterest < GAME_CONSTANTS.INTEREST_MAX) {
      const nextTierPts = (nextInterest + 1) * GAME_CONSTANTS.INTEREST_UNIT;
      return `余 ${afterAvail} · 距 +${nextInterest + 1} 息差 ${nextTierPts - afterAvail} 点`;
    }
    return `余 ${afterAvail} · 保持满息 +${nextInterest}`;
  };

  const isHofBlockedFor = (key: AttrKey, targetVal: number): boolean =>
    targetVal >= 9 && attrs[key] < 9 && hofLineCount >= GAME_CONSTANTS.MAX_HOF_LINES;

  const adjustAttr = (key: AttrKey, delta: number) => {
    if (!canAllocate) return;
    const cur = attrs[key];
    const min = lockedFloor[key];
    const nextVal = cur + delta;
    if (nextVal < min || nextVal > GAME_CONSTANTS.MAX_ATTR_LEVEL) return;
    if (isHofBlockedFor(key, nextVal)) return;
    const cost = getAttrCostDelta(cur, nextVal);
    if (cost > available) return;
    const nextAttrs = { ...attrs, [key]: nextVal };
    markNewlyUnlocked(attrs, nextAttrs);
    commitChange(nextAttrs, strategy, true);
  };

  const setAttrDirect = (key: AttrKey, targetVal: number) => {
    if (!canAllocate) return;
    const cur = attrs[key];
    const min = lockedFloor[key];
    const clamped = Math.max(min, Math.min(GAME_CONSTANTS.MAX_ATTR_LEVEL, targetVal));
    if (clamped === cur) return;
    if (isHofBlockedFor(key, clamped)) return;
    const cost = getAttrCostDelta(cur, clamped);
    if (cost > available) return;
    const nextAttrs = { ...attrs, [key]: clamped };
    markNewlyUnlocked(attrs, nextAttrs);
    commitChange(nextAttrs, strategy, true);
  };

  // Pointer-capture scrubbing helper for 10-segment attribute bars (1:1 horizontal drag allocation)
  const levelFromSegPointer = (bar: HTMLElement, clientX: number): number => {
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.min(GAME_CONSTANTS.MAX_ATTR_LEVEL, Math.max(1, Math.floor(ratio * 10) + 1));
  };

  const handleSegPointerDown = (key: AttrKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (!canAllocate) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const targetLevel = levelFromSegPointer(e.currentTarget, e.clientX);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    scrubRef.current = { key, pointerId: e.pointerId, lastLevel: targetLevel };
    setAttrDirect(key, targetLevel);
  };

  const handleSegPointerMove = (key: AttrKey, e: React.PointerEvent<HTMLDivElement>) => {
    const active = scrubRef.current;
    if (!active || active.key !== key || active.pointerId !== e.pointerId) return;
    const targetLevel = levelFromSegPointer(e.currentTarget, e.clientX);
    if (targetLevel === active.lastLevel) return;
    active.lastLevel = targetLevel;
    setAttrDirect(key, targetLevel);
  };

  const handleSegPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubRef.current?.pointerId === e.pointerId) {
      scrubRef.current = null;
    }
  };

  const handleUndoStep = () => {
    if (!canEdit || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    // Validate against lockedFloor
    for (const k of ATTR_KEYS) {
      if (prev.attrs[k] < lockedFloor[k]) return;
    }
    setUndoStack((s) => s.slice(0, -1));
    sfx.playUiTick(false);
    commitChange(prev.attrs, prev.strategy, false);
  };

  const handleRevertRoundPoints = () => {
    if (!canEdit || !hasRoundEdits) return;
    setUndoStack([]);
    sfx.playUiTick(false);
    commitChange({ ...lockedFloor }, strategy, false);
  };

  const setStratField = <K extends keyof BrainStrategy>(field: K, val: BrainStrategy[K]) => {
    if (!canEdit) return;
    sfx.playUiTick(true);
    commitChange(attrs, { ...strategy, [field]: val }, true);
  };

  const startRespecDraft = () => {
    if (!canEdit || selfPriv.respecCoupons <= 0) return;
    preDraftSnapshotRef.current = { attrs: { ...attrs }, strategy: { ...strategy } };
    setUndoStack([]);
    setRespecDraftMode(true);
    setAttrs(DEFAULT_ATTRIBUTES());
    setShowRespecModal(false);
    sfx.playUiTick(false);
  };

  const cancelRespecDraft = () => {
    if (preDraftSnapshotRef.current) {
      setAttrs(preDraftSnapshotRef.current.attrs);
      setStrategy(preDraftSnapshotRef.current.strategy);
    }
    preDraftSnapshotRef.current = null;
    setUndoStack([]);
    setRespecDraftMode(false);
    sfx.playUiTick(false);
  };

  const confirmRespecDraft = () => {
    if (!canEdit || !respecDraftMode) return;
    const opId = `r_${room.round}_${++opSeqRef.current}`;
    const sent = onCommitRespec(attrs, strategy, room.round, opId);
    if (!sent) return;
    pendingRespecOpIdRef.current = opId;
    setPendingRespecOpId(opId);
    sfx.playUiTick(true);
  };

  const activeHumans = room.players.filter((p) => !p.isBot && p.aliveInMatch && p.connected);
  const readyHumans = activeHumans.filter((p) => p.ready).length;
  const readyDisabled =
    !isConnected ||
    Boolean(room.prepFastStartLocked) ||
    pendingRespecOpId !== null ||
    respecDraftMode ||
    (!isReady && pendingBuildOpId !== null);

  // Eliminated players' revealed builds for Spectator Prep View
  const revealedPlayers = useMemo(
    () => room.players.filter((p) => !p.aliveInMatch && p.revealedBuild),
    [room.players],
  );

  const maxCommanderHp = room.config.mutators?.includes('one_life')
    ? 1
    : (PACE_PRESETS[room.config.pace ?? 'classic']?.commanderStartHp ??
        GAME_CONSTANTS.COMMANDER_START_HP);

  useEffect(() => {
    if (!onPreviewPointsAfterSpend) return;
    if (!previewTarget) {
      onPreviewPointsAfterSpend(null);
      return;
    }
    const curVal = attrs[previewTarget.key];
    if (
      previewTarget.level > curVal &&
      !isHofBlockedFor(previewTarget.key, previewTarget.level)
    ) {
      const cost = getAttrCostDelta(curVal, previewTarget.level);
      if (cost > 0 && cost <= available) {
        onPreviewPointsAfterSpend(available - cost);
        return;
      }
    }
    onPreviewPointsAfterSpend(null);
  }, [previewTarget, attrs, available, onPreviewPointsAfterSpend]);

  useEffect(() => {
    return () => onPreviewPointsAfterSpend?.(null);
  }, [onPreviewPointsAfterSpend]);

  const standingsPanel = (
    <div className="panel-card" style={{ gap: 10 }}>
      <div className="panel-title">
        <Shield size={17} color="#059669" /> 指挥官总血量排行
      </div>

      {room.config.mode === 'team' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {room.teams
            .filter((t) => room.players.some((p) => p.teamId === t.teamId))
            .sort((a, b) => b.commanderHp - a.commanderHp)
            .map((t) => {
              const members = room.players.filter((p) => p.teamId === t.teamId);
              const isMyTeam = selfPub?.teamId === t.teamId;
              return (
                <div key={t.teamId} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, gap: 6 }}>
                    <span style={{ fontWeight: 700, color: t.aliveInMatch ? t.color : '#64748b' }}>
                      {t.name}
                      {isMyTeam ? ' (我队)' : ''} · {members.map((m) => m.name).join('、')}
                    </span>
                    <span className="mono-num" style={{ fontWeight: 800, flexShrink: 0 }}>
                      {t.aliveInMatch ? `${t.commanderHp} HP` : '已淘汰'}
                    </span>
                  </div>
                  <div className="hp-bar-track">
                    <div
                      className="hp-bar-fill"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, t.commanderHp / Math.max(1, maxCommanderHp)))})`,
                        background: t.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[...room.players]
            .sort((a, b) => b.commanderHp - a.commanderHp)
            .map((p) => (
              <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, gap: 6 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, minWidth: 0 }}>
                    <span className="color-dot" style={{ background: p.color, width: 10, height: 10 }} />
                    <span
                      style={{
                        color: p.aliveInMatch ? 'var(--text-main)' : 'var(--text-muted)',
                        textDecoration: p.aliveInMatch ? 'none' : 'line-through',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.name}
                      {p.id === room.selfId ? ' (你)' : ''}
                    </span>
                    {!p.aliveInMatch && p.revealedBuild && (
                      <span style={{ fontSize: 11, color: '#6d28d9', flexShrink: 0 }}>
                        [{p.revealedBuild.archetypeTitle}]
                      </span>
                    )}
                  </span>
                  <span
                    className="mono-num"
                    style={{
                      fontWeight: 800,
                      color: p.aliveInMatch ? 'var(--text-main)' : 'var(--text-muted)',
                      flexShrink: 0,
                    }}
                  >
                    {p.aliveInMatch ? `${p.commanderHp} HP` : '淘汰'}
                  </span>
                </div>
                <div className="hp-bar-track">
                  <div
                    className="hp-bar-fill"
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, p.commanderHp / Math.max(1, maxCommanderHp)))})`,
                      background: p.color,
                    }}
                  />
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );

  // Eliminated spectator view in Prep Phase
  if (!alive) {
    return (
      <div className={drawerMode ? 'prep-container prep-drawer-spectator' : 'prep-container'}>
        {!drawerMode && (
          <div className="prep-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="stage-code-chip">R{String(room.round).padStart(2, '0')}</span>
              <div style={{ fontWeight: 900, fontSize: 17 }}>观战席 · 等待存活指挥官整备</div>
              <span className="secret-pill">
                <Eye size={13} /> 已淘汰 · 可提前查看已亮牌流派
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {activeHumans.length === 0 && onFastForwardBots && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={onFastForwardBots}
                  title="场上已无存活真人，立即快进至终局结果"
                >
                  快进至终局结果
                </button>
              )}
              <PrepCountdown phaseEndsAt={room.phaseEndsAt} alive={false} isReady={true} available={0} />
              <RulesButton />
            </div>
          </div>
        )}

        <div className="prep-grid">
          <div className="panel-card">
            <div className="panel-title">
              <Award size={17} color="#6d28d9" /> 已淘汰流派亮牌 ({revealedPlayers.length})
            </div>
            {drawerMode && activeHumans.length === 0 && onFastForwardBots && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%', marginBottom: 10 }}
                onClick={onFastForwardBots}
              >
                快进剩余电脑对局
              </button>
            )}
            {revealedPlayers.length > 0 ? (
              <div className="reveal-grid">
                {revealedPlayers.map((p) => (
                  <BuildCard
                    key={p.id}
                    name={p.name}
                    color={p.color}
                    build={p.revealedBuild!}
                    subtitle={`总点数 ${p.totalPointsEarned} · 击杀 ${p.killsTotal} · 打卡 ${p.capturesTotal}`}
                  />
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                本场暂无其他已亮牌构筑，开战后可自由点击坦克切换追踪视角。
              </p>
            )}
          </div>
          {!drawerMode && standingsPanel}
        </div>
      </div>
    );
  }

  const showDrawerBuild = !drawerMode || drawerTab === 'build';
  const showDrawerTactics = !drawerMode || drawerTab === 'tactics';

  return (
    <div className={`prep-container ${drawerMode ? 'prep-drawer-mode' : ''}`}>
      {/* Sticky Unified Tactical Stage Bar */}
      <div className="prep-header prep-editor-header">
        <div className="prep-header-info">
          <span className="stage-code-chip">R{String(room.round).padStart(2, '0')}</span>
          {!drawerMode && <div style={{ fontWeight: 900, fontSize: 16 }}>准备阶段</div>}
          {!drawerMode && (
            <span className="secret-pill" title="血量归零即被淘汰">
              血量 <strong className="mono-num" style={{ color: myCommanderHp <= 30 ? '#dc2626' : 'var(--text-main)' }}>{myCommanderHp}</strong>
            </span>
          )}
          <span className="points-badge mono-num">
            余 <NumberFlow value={available} />/{totalBudget} 点
          </span>
          {!drawerMode && (
            <span className={`archetype-banner ${archetypeFlash ? 'prep-archetype-flash' : ''}`}>
              <Sparkles size={13} /> {archetypeTitle}
              <span style={{ fontSize: 11, opacity: 0.75 }}>({unlockedCount}章)</span>
            </span>
          )}
          {selfPriv.respecCoupons > 0 && !respecDraftMode && (
            <button
              className="btn btn-purple btn-sm"
              disabled={!canEdit}
              onClick={() => setShowRespecModal(true)}
              title="进入本地洗点草稿，重配确认生效后才消耗 1 张洗点券（对对手完全保密）"
            >
              <RespecTicketIcon size={14} color="#ffffff" />{' '}
              {pendingRespecOpId ? '洗点中...' : `洗点券 ×${selfPriv.respecCoupons}`}
            </button>
          )}
        </div>

        <div className="prep-header-actions">
          {undoStack.length > 0 && (
            <button
              className="btn btn-secondary btn-sm"
              disabled={!canEdit}
              onClick={handleUndoStep}
              title="撤回上一步加点"
            >
              <Undo2 size={14} /> <span>撤一步</span>
            </button>
          )}
          {hasRoundEdits && (
            <button
              className="btn btn-secondary btn-sm"
              disabled={!canEdit}
              onClick={handleRevertRoundPoints}
              title="撤回本回合尚未锁定的新加点（不消耗洗点券）"
            >
              撤本轮
            </button>
          )}

          {!drawerMode && (
            <PrepCountdown
              phaseEndsAt={room.phaseEndsAt}
              alive={alive}
              isReady={isReady}
              available={available}
            />
          )}

          <span className="prep-mobile-points mono-num">余{available} · 息+{currentInterest}</span>
          <button
            className={`btn prep-ready ${isReady ? 'btn-secondary' : 'btn-success'}`}
            disabled={readyDisabled}
            onClick={() => onSetReady(!isReady, room.round, selfPriv.buildVersion)}
          >
            <CheckCircle2 size={15} />
            {!isConnected
              ? '重连中...'
              : room.prepFastStartLocked
                ? '已锁定 · 即将开战'
                : pendingBuildOpId
                  ? '同步中...'
                  : isReady
                    ? `已准备 (${readyHumans}/${activeHumans.length})`
                    : '准备完毕'}
            <span className="kbd-hint">R</span>
          </button>
        </div>
      </div>

      {/* V1: Compact 2-Tab Switcher inside Unified Stage Drawer (attributes always first!) */}
      {drawerMode && (
        <div className="prep-drawer-tabs" role="tablist" aria-label="整备抽屉切换">
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === 'build'}
            className={`prep-drawer-tab-btn ${drawerTab === 'build' ? 'active' : ''}`}
            onClick={() => setDrawerTab('build')}
          >
            十维加点（余 {available} 点）
            {!!selfPriv.offeredModules?.length && !selfPriv.selectedModule && <span className="prep-drawer-tab-dot" title="可选战术模块" />}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={drawerTab === 'tactics'}
            className={`prep-drawer-tab-btn ${drawerTab === 'tactics' ? 'active' : ''}`}
            onClick={() => setDrawerTab('tactics')}
          >
            大脑 · 底牌
          </button>
        </div>
      )}

      {/* Continuous Match Stage & Event Timeline (standalone prep only; UnifiedMatchStage already has MatchTopBar) */}
      {!drawerMode && (
        <StageTimelineBar
          round={room.round}
          phase="prep"
          mode={room.config.mode}
          aliveUnits={room.players.filter((p) => p.aliveInMatch).length}
        />
      )}

      {/* Public Next-Arena Preview (standalone prep only; UnifiedMatchStage displays the live full map beside the drawer!) */}
      {!drawerMode && room.nextArena && (
        <ArenaPreviewCard
          arena={room.nextArena}
          labelPrefix={`R${room.round} 即将开战`}
        />
      )}

      {/* Leader Bounty / Mirror Opening Party Notices */}
      {room.activeBounty && (
        <div
          className="tactical-module-strip"
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 14px',
            borderRadius: 10,
            background: 'rgba(220, 38, 38, 0.08)',
            border: '1.5px solid rgba(220, 38, 38, 0.35)',
            fontSize: 12.5,
          }}
        >
          <strong style={{ color: '#DC2626' }}>🎯 本轮全场通缉</strong>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 800, color: room.activeBounty.targetColor }}>
            <span className="color-dot" style={{ background: room.activeBounty.targetColor, width: 9, height: 9 }} />
            {room.activeBounty.targetName}
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            （{room.activeBounty.reason}）· 终结领跑者立刻获得满弹 + 30 临时护盾 + 25% 回血（可在大脑选敌切「追悬赏」）
          </span>
        </div>
      )}

      {room.mirrorOpeningLocked && (
        <div
          className="tactical-module-strip"
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 14px',
            borderRadius: 10,
            background: 'rgba(8, 145, 178, 0.08)',
            border: '1.5px solid rgba(8, 145, 178, 0.35)',
            fontSize: 12.5,
          }}
        >
          <strong style={{ color: '#0891B2' }}>🪞 镜像开局 R1</strong>
          <span style={{ color: 'var(--text-secondary)' }}>
            全员已统一锁定同款 12 点对称构筑，本轮纯比拼五维大脑与指挥官底牌（R2 起恢复自由加点）
          </span>
        </div>
      )}

      {showDrawerBuild && !room.mirrorOpeningLocked && <BuildShelf
        attrs={attrs} strategy={strategy} budget={totalBudget} floor={lockedFloor}
        disabled={!canAllocate || !!pendingBuildOpId}
        opening={room.round === 1 && !room.config.mutators?.includes('one_life')}
        onApply={(next, brain) => {
          markNewlyUnlocked(attrs, next);
          commitChange(next, brain, true);
        }}
      />}

      {/* R1+ Commander Order Strip (in drawerMode shown on Tactics tab so attributes stay on first screen) */}
      {alive && showDrawerTactics && (() => {
        const orderCfg = cloneCommanderOrderConfig(selfPriv.commanderOrder);
        const activeMeta = COMMANDER_ORDER_META[orderCfg.orderId];
        const manualAllowed = room.config.allowManualCommanderOrder !== false;
        return (
          <div
            className="tactical-module-strip"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              padding: '9px 14px',
              borderRadius: 10,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 132 }}>
              <strong style={{ fontSize: 12.5, color: 'var(--text-main)' }}>本轮指挥官底牌</strong>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: 999,
                  background: manualAllowed ? 'rgba(2, 132, 199, 0.12)' : 'rgba(100, 116, 139, 0.14)',
                  color: manualAllowed ? '#0369a1' : 'var(--text-secondary)',
                }}
              >
                {manualAllowed ? '每轮1次·Q键' : '仅自动模式'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
              {COMMANDER_ORDER_ORDER.map((oid) => {
                const meta = COMMANDER_ORDER_META[oid];
                const selected = orderCfg.orderId === oid;
                return (
                  <button
                    key={oid}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => {
                      if (!canEdit || !onSetCommanderOrder) return;
                      sfx.playUiTick(true);
                      onSetCommanderOrder(oid, orderCfg.autoTrigger, room.round);
                    }}
                    title={`${meta.shortDesc}｜自动兜底：${meta.autoTriggerDesc}`}
                    style={{
                      flex: '1 1 160px',
                      textAlign: 'left',
                      padding: '6px 10px',
                      borderRadius: 8,
                      cursor: canEdit ? 'pointer' : 'not-allowed',
                      background: selected ? `${meta.color}18` : 'var(--bg-muted, #f8fafc)',
                      border: selected ? `2px solid ${meta.color}` : '1px solid var(--border)',
                      transition: 'border-color 0.12s, background 0.12s',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 12.5, color: selected ? meta.color : 'var(--text-main)' }}>
                        {selected ? '✓ ' : ''}
                        {meta.name}
                      </strong>
                      <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-muted)' }}>3s</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.3 }}>
                      {meta.shortDesc}
                    </div>
                  </button>
                );
              })}
            </div>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
                fontWeight: 700,
                color: orderCfg.autoTrigger ? activeMeta.color : 'var(--text-muted)',
                cursor: canEdit && manualAllowed ? 'pointer' : 'default',
                padding: '5px 9px',
                borderRadius: 6,
                background: 'var(--bg-deep)',
                border: '1px solid var(--border)',
              }}
              title={activeMeta.autoTriggerDesc}
            >
              <input
                type="checkbox"
                checked={manualAllowed ? orderCfg.autoTrigger : true}
                disabled={!canEdit || !manualAllowed}
                onChange={(e) => {
                  if (!canEdit || !onSetCommanderOrder) return;
                  sfx.playUiTick(e.target.checked);
                  onSetCommanderOrder(orderCfg.orderId, e.target.checked, room.round);
                }}
              />
              <span>危急自动兜底</span>
            </label>
          </div>
        );
      })()}

      {/* R2+ Unified Single-Slot Round Tactical Module Picker (2-pick-1; underdogs get 3rd slot) */}
      {alive && showDrawerBuild && selfPriv.offeredModules && selfPriv.offeredModules.length > 0 && (
        <details className="module-picks"><summary>战术模块 · {selfPriv.selectedModule ? TACTICAL_MODULE_META[selfPriv.selectedModule].name : selfPriv.offeredModules.length + " 选 1（免费）"}</summary>
        <div
          className="tactical-module-strip"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            padding: '10px 14px',
            borderRadius: 10,
            background: 'var(--bg-surface)',
            border: selfPriv.isUnderdogOffer
              ? '1.5px solid rgba(220, 38, 38, 0.35)'
              : '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 120 }}>
            <strong style={{ fontSize: 12.5, color: 'var(--text-main)' }}>本轮战术模块</strong>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>单轮有效</span>
            {selfPriv.isUnderdogOffer && (
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  padding: '1px 6px',
                  borderRadius: 999,
                  background: 'rgba(220, 38, 38, 0.12)',
                  color: '#DC2626',
                  border: '1px solid rgba(220, 38, 38, 0.35)',
                }}
              >
                逆风加选 3选1
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: 1 }}>
            {selfPriv.offeredModules.map((modId) => {
              const meta = TACTICAL_MODULE_META[modId];
              const selected = selfPriv.selectedModule === modId;
              return (
                <button
                  key={modId}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => {
                    if (!canEdit || !onSelectModule) return;
                    sfx.playUiTick(!selected);
                    onSelectModule(selected ? null : modId, room.round);
                  }}
                  title={meta.desc}
                  style={{
                    flex: '1 1 175px',
                    textAlign: 'left',
                    padding: '7px 10px',
                    borderRadius: 8,
                    cursor: canEdit ? 'pointer' : 'not-allowed',
                    background: selected ? `${meta.color}1A` : 'var(--bg-muted, #f8fafc)',
                    border: selected ? `2px solid ${meta.color}` : '1px solid var(--border)',
                    transition: 'border-color 0.12s, background 0.12s',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 12.5, color: selected ? meta.color : 'var(--text-main)' }}>
                      {selected ? '✓ ' : ''}
                      {meta.name}
                    </strong>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: `${meta.color}18`,
                        color: meta.color,
                      }}
                    >
                      {meta.category === 'arena' ? '场地反制' : meta.category === 'underdog' ? '逆风专属' : '通用战术'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.35 }}>
                    {meta.desc}
                  </div>
                </button>
              );
            })}
            {selfPriv.selectedModule && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!canEdit}
                onClick={() => onSelectModule?.(null, room.round)}
                style={{ alignSelf: 'center', fontSize: 11.5 }}
              >
                不选
              </button>
            )}
          </div>
        </div>
        </details>
      )}

      {/* Local Respec Draft Banner (atomic commit — zero accidental empty-tank round) */}
      {respecDraftMode && (
        <div className="respec-draft-banner" role="status">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <RotateCcw size={15} color="#6d28d9" />
            <strong>洗点草稿模式</strong>
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              已解锁全部 <strong className="mono-num">{totalBudget}</strong> 点自由重配（当前剩余{' '}
              <strong className="mono-num">{available}</strong> 点）· 点击「确认生效」才会扣 1 张洗点券；超时未确认将保留原构筑。
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={cancelRespecDraft}
            >
              放弃草稿（还原）
            </button>
            <button
              type="button"
              className="btn btn-purple btn-sm"
              disabled={!canEdit}
              onClick={confirmRespecDraft}
            >
              <CheckCircle2 size={14} /> 确认洗点生效（扣 1 券）
            </button>
          </div>
        </div>
      )}

      {/* Multi-Rival Observation Reminders (in drawerMode shown on Tactics tab) */}
      {showDrawerTactics && watchNotes.length > 0 && (
        <div className="prep-obs-stack" role="note">
          {watchNotes.map((wn) => {
            const matchingPlayerIds =
              wn.targetId.startsWith('team_')
                ? room.players
                    .filter((p) => `team_${p.teamId}` === wn.targetId)
                    .map((p) => p.id)
                : [wn.targetId];
            const clues = Array.from(
              new Set(
                (room.publicClues ?? [])
                  .filter((c) => matchingPlayerIds.includes(c.targetId))
                  .map((c) => `R${c.round}·${c.tag}`),
              ),
            ).slice(-5);
            return (
              <div key={wn.targetId} className="prep-obs-strip">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="color-dot" style={{ background: wn.targetColor, width: 10, height: 10 }} />
                  <strong>留意对象 · {wn.targetName}</strong>
                  <span style={{ color: 'var(--text-secondary)' }}>{wn.summaryText}</span>
                  {clues.map((cl) => (
                    <span key={cl} className="clue-chip">
                      {cl}
                    </span>
                  ))}
                </div>
                {onRemoveWatchNote && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onRemoveWatchNote(wn.targetId)}
                  >
                    移除
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Mobile Sub-Tabs (<1020px, standalone mode only; drawerMode uses prep-drawer-tabs) */}
      {!drawerMode && (
      <div className="prep-mobile-tabs" role="tablist" aria-label="整备分区">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'build'}
          className={`prep-mobile-tab-btn ${mobileTab === 'build' ? 'active' : ''}`}
          onClick={() => setMobileTab('build')}
        >
          构筑 ({available}点)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'brain'}
          className={`prep-mobile-tab-btn ${mobileTab === 'brain' ? 'active' : ''}`}
          onClick={() => setMobileTab('brain')}
        >
          坦克大脑
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'standings'}
          className={`prep-mobile-tab-btn ${mobileTab === 'standings' ? 'active' : ''}`}
          onClick={() => setMobileTab('standings')}
        >
          对手排行
        </button>
      </div>
      )}

      {/* Main 2-column Grid */}
      <div className="prep-grid">
        {/* Left: 10-Attribute & 30 Badges Builder (Compact 2x5 Grid on Desktop) */}
        {showDrawerBuild && (
        <div
          className={`panel-card prep-builder ${!drawerMode && mobileTab !== 'build' ? 'prep-col-hidden-mobile' : ''}`}
        >
          <div className="panel-title" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Award size={17} color="#d9440d" /> 属性 &amp; 徽章
            </span>
            <span className="mono-num" style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>
              铜1 · 银2 · 紫3点/级 ｜ 名人堂紫章{' '}
              <strong style={{ color: hofLineCount >= GAME_CONSTANTS.MAX_HOF_LINES ? '#6d28d9' : 'var(--text-main)' }}>
                {hofLineCount}/{GAME_CONSTANTS.MAX_HOF_LINES}
              </strong>
            </span>
          </div>

          <div className="attr-grid-10">
            {ATTR_KEYS.map((key) => {
              const meta = ATTRIBUTES_META[key];
              const val = attrs[key];
              const floor = lockedFloor[key];
              const attrBadges = BADGES.filter((b) => b.attr === key);
              const isPreviewRow = previewTarget?.key === key;
              const previewLevel = isPreviewRow ? previewTarget.level : null;
              const previewAttrs =
                previewLevel !== null &&
                previewLevel > val &&
                !isHofBlockedFor(key, previewLevel) &&
                getAttrCostDelta(val, previewLevel) <= available
                  ? { ...attrs, [key]: previewLevel }
                  : null;
              const nextStepCost =
                val < GAME_CONSTANTS.MAX_ATTR_LEVEL ? getAttrLevelStepCost(val + 1) : 0;
              const nextStepBlocked =
                val >= GAME_CONSTANTS.MAX_ATTR_LEVEL ||
                isHofBlockedFor(key, val + 1) ||
                nextStepCost > available;

              return (
                <div key={key} className="attr-row attr-row-compact">
                  <div className="attr-row-top">
                    <div className="attr-row-title-wrap">
                      <AttrIcon attr={key} size={15} color={meta.color} />
                      <span style={{ fontWeight: 900, fontSize: 13.5, color: meta.color, flexShrink: 0 }}>
                        {meta.name}
                      </span>
                      <span
                        className="mono-num attr-summary-line"
                        style={{
                          fontSize: 11,
                          color: previewAttrs ? 'var(--bp-orange)' : 'var(--text-main)',
                          fontWeight: 700,
                        }}
                      >
                        {previewAttrs
                          ? `→ ${formatAttrSummaryAccurate(key, previewAttrs)}`
                          : formatAttrSummaryAccurate(key, attrs)}
                      </span>
                    </div>

                    <div className="attr-controls">
                      <button
                        type="button"
                        className="step-btn"
                        disabled={!canAllocate || val <= floor}
                        onClick={() => adjustAttr(key, -1)}
                        aria-label={`减少${meta.name}`}
                      >
                        -
                      </button>
                      <span className="attr-val" style={{ color: val >= 9 ? '#6d28d9' : 'var(--text-main)' }}>
                        {val}
                      </span>
                      <button
                        type="button"
                        className="step-btn"
                        disabled={!canAllocate || nextStepBlocked}
                        onClick={() => adjustAttr(key, 1)}
                        title={
                          isHofBlockedFor(key, val + 1)
                            ? `已达 ${GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章上限，可用洗点券换线`
                            : val < GAME_CONSTANTS.MAX_ATTR_LEVEL
                              ? `升至 ${val + 1} 级需 ${nextStepCost} 点`
                              : '已满级'
                        }
                        aria-label={`增加${meta.name}`}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* 10-segment accessible clickable & pointer-scrubbable bar */}
                  <div
                    className={clsx('seg-bar', { scrubbable: canAllocate })}
                    role="group"
                    aria-label={`${meta.name}点数刻度`}
                    onPointerDown={(e) => handleSegPointerDown(key, e)}
                    onPointerMove={(e) => handleSegPointerMove(key, e)}
                    onPointerUp={handleSegPointerEnd}
                    onPointerCancel={handleSegPointerEnd}
                  >
                    {Array.from({ length: 10 }, (_, idx) => {
                      const segLevel = idx + 1;
                      const filled = segLevel <= val;
                      const isLocked = segLevel <= floor;
                      const isInPreview =
                        previewAttrs !== null && segLevel > val && segLevel <= (previewLevel ?? 0);
                      const thresholdClass =
                        segLevel === 3
                          ? 'threshold-3'
                          : segLevel === 6
                            ? 'threshold-6'
                            : segLevel === 9
                              ? 'threshold-9'
                              : '';
                      const stepJumpCost = getAttrCostDelta(val, segLevel);
                      const hofBlocked = isHofBlockedFor(key, segLevel);
                      const affordableJump =
                        !hofBlocked && (segLevel <= val || stepJumpCost <= available);
                      return (
                        <button
                          key={segLevel}
                          type="button"
                          className={clsx('seg-cell', thresholdClass, {
                            'seg-locked': filled && isLocked,
                            'seg-preview': isInPreview,
                          })}
                          disabled={!canAllocate || segLevel < floor || (!filled && !affordableJump)}
                          onMouseEnter={() => {
                            if (!isCoarsePointer && segLevel > val && affordableJump) {
                              setPreviewTarget({ key, level: segLevel });
                            }
                          }}
                          onMouseLeave={() => {
                            setPreviewTarget((prev) => (prev?.key === key ? null : prev));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setAttrDirect(key, segLevel);
                            }
                          }}
                          style={{
                            background: filled
                              ? isLocked
                                ? meta.color
                                : `${meta.color}dd`
                              : '#e5e2d9',
                            boxShadow: filled && !isLocked ? `inset 0 0 0 1px rgba(255,255,255,0.4)` : undefined,
                          }}
                          title={
                            hofBlocked
                              ? `已达 ${GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章上限（可使用洗点券转型）`
                              : segLevel < floor
                                ? `已锁定至少 ${floor} 点`
                                : segLevel > val && !affordableJump
                                  ? `需 ${stepJumpCost} 点（当前余 ${available} 点）`
                                  : segLevel > val
                                    ? `花费 ${stepJumpCost} 点升至 ${meta.name} ${segLevel}（${formatSpendImpactHint(stepJumpCost)}）`
                                    : `调整 ${meta.name} 至 ${segLevel} 级`
                          }
                          aria-label={`${meta.name} ${segLevel} 点`}
                        />
                      );
                    })}
                  </div>

                  {/* 3 Badges for this Attribute */}
                  <div className="badge-row">
                    {attrBadges.map((b) => {
                      const unlocked = val >= b.threshold;
                      const need = unlocked ? 0 : getAttrCostDelta(val, b.threshold);
                      const hofBlocked = !unlocked && isHofBlockedFor(key, b.threshold);
                      const canJump = canAllocate && !unlocked && !hofBlocked && need <= available;
                      const justPop = justUnlockedIds.has(b.id);
                      const badgeCostHint = unlocked
                        ? '已解锁生效'
                        : hofBlocked
                          ? `已达 ${GAME_CONSTANTS.MAX_HOF_LINES} 条名人堂紫章上限，可用洗点券换线`
                          : need <= available
                            ? `点击花 ${need} 点解锁 · ${formatSpendImpactHint(need)}`
                            : `还差 ${need - available} 点可解锁（需 ${need} 点）`;
                      const badgeBtn = (
                        <button
                          type="button"
                          className={clsx('badge-pill', {
                            unlocked,
                            [b.tier]: unlocked,
                            affordable: canJump,
                            'just-unlocked': justPop,
                          })}
                          onMouseEnter={() => {
                            if (!isCoarsePointer && canJump) {
                              setPreviewTarget({ key, level: b.threshold });
                            }
                          }}
                          onMouseLeave={() => {
                            setPreviewTarget((prev) => (prev?.key === key ? null : prev));
                          }}
                          onClick={() => {
                            if (isCoarsePointer) {
                              setTouchBadge(b);
                            } else if (canJump) {
                              setAttrDirect(key, b.threshold);
                            }
                          }}
                        >
                          <BadgeIcon badgeId={b.id} tier={b.tier} unlocked={unlocked} size={17} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                            {b.name}
                          </span>
                          {!unlocked && (
                            <span
                              className="mono-num"
                              style={{
                                fontSize: 9.5,
                                color: hofBlocked ? '#71717a' : canJump ? 'var(--bp-orange)' : 'var(--text-muted)',
                                flexShrink: 0,
                              }}
                            >
                              {hofBlocked ? '满2紫' : canJump ? `${need}点` : `需${need}`}
                            </span>
                          )}
                        </button>
                      );
                      return (
                        <BlueprintTooltip
                          key={b.id}
                          disabled={isCoarsePointer}
                          side="top"
                          align="center"
                          sideOffset={10}
                          popupClassName={clsx('badge-popover', `tier-${b.tier}`)}
                          trigger={badgeBtn}
                          content={<BadgeTooltipCard badge={b} costHint={badgeCostHint} />}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        )}

        {/* Right: Economy Medallion + Radar + Strategy (+ 3rd col Standings on >=1680px) */}
        {showDrawerTactics && (
        <div
          className={`prep-right-col ${!drawerMode && mobileTab === 'build' ? 'prep-right-build-mobile' : ''}`}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          {!drawerMode && (
            <GoldPointsMedallion
              availablePoints={available}
              winStreak={selfPriv.winStreak}
              lossStreak={selfPriv.lossStreak}
              mode="prep"
              inline
            />
          )}

          {!drawerMode && (
            <div className={`panel-card radar-panel-card ${mobileTab !== 'build' ? 'prep-col-hidden-mobile' : ''}`}>
              <button
                type="button"
                className="radar-mobile-toggle"
                onClick={() => setMobileRadarOpen((v) => !v)}
                aria-expanded={mobileRadarOpen}
              >
                <span>十维构筑雷达 · {archetypeTitle}</span>
                <span>{mobileRadarOpen ? '收起 ▲' : '展开 ▼'}</span>
              </button>
              <div className={`radar-body-collapsible ${mobileRadarOpen ? 'open' : ''}`}>
                <RadarChart10
                  attributes={attrs}
                  previewAttributes={
                    previewTarget &&
                    previewTarget.level > attrs[previewTarget.key] &&
                    !isHofBlockedFor(previewTarget.key, previewTarget.level) &&
                    getAttrCostDelta(attrs[previewTarget.key], previewTarget.level) <= available
                      ? { ...attrs, [previewTarget.key]: previewTarget.level }
                      : null
                  }
                  archetypeTitle={archetypeTitle}
                  unlockedBadgesCount={unlockedCount}
                />
              </div>
            </div>
          )}

          <div
            className={`panel-card ${!drawerMode && mobileTab !== 'brain' ? 'prep-col-hidden-mobile' : ''}`}
            style={{ gap: 10 }}
          >
            <div className="panel-title">
              <Brain size={17} color="#6d28d9" /> 策略倾向
            </div>

            {(
              [
                'primaryGoal',
                'engageStance',
                'targetPriority',
                'lowHpReaction',
                ...(room.config.mode === 'team' ? (['teamSynergy'] as const) : []),
              ] as const
            ).map((field) => {
              const meta = STRATEGY_META[field];
              const activeVal = strategy[field];
              const activeOpt = meta.options.find((o) => o.value === activeVal);
              return (
                <div key={field} className="strategy-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <StrategyIcon field={field} size={13} color="#6d28d9" />
                      {meta.label}
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {field === 'primaryGoal' && activeVal === 'treasure' && room.round === 1
                        ? 'R1 无宝箱，优先转向黄金点'
                        : activeOpt?.tip}
                    </span>
                  </div>
                  <div className="pill-group">
                    {meta.options.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`capsule-btn ${activeVal === opt.value ? 'active' : ''}`}
                        disabled={!canEdit}
                        onClick={() =>
                          setStratField(field, opt.value as BrainStrategy[typeof field])
                        }
                        title={opt.tip}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {!drawerMode && (
            <div className={`prep-standings-col ${mobileTab !== 'standings' ? 'prep-col-hidden-mobile' : ''}`}>
              {standingsPanel}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Touch Device Badge Detail Bottom Drawer (Base UI Drawer: 1:1 drag, momentum flick, rubber-band) */}
      <BlueprintDrawer
        open={Boolean(touchBadge)}
        onOpenChange={(next) => {
          if (!next) setTouchBadge(null);
        }}
        ariaLabel={touchBadge ? `${touchBadge.name} 徽章详情` : '徽章详情'}
      >
        {touchBadge && (() => {
          const curVal = attrs[touchBadge.attr];
          const needPts = curVal < touchBadge.threshold ? getAttrCostDelta(curVal, touchBadge.threshold) : 0;
          const hofBlocked = curVal < touchBadge.threshold && isHofBlockedFor(touchBadge.attr, touchBadge.threshold);
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`badge-popover-tier ${touchBadge.tier}`}>
                    {ATTRIBUTES_META[touchBadge.attr].name} {touchBadge.threshold}点
                  </span>
                  <strong style={{ fontSize: 15 }}>{touchBadge.name}</strong>
                </div>
                <button
                  type="button"
                  className="rules-close-btn"
                  onClick={() => setTouchBadge(null)}
                  aria-label="关闭徽章详情"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="badge-preview-stage" style={{ display: 'flex', justifyContent: 'center' }}>
                <BadgePreviewCanvas badgeId={touchBadge.id} />
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {touchBadge.desc}
              </p>
              {curVal < touchBadge.threshold && !hofBlocked && needPts <= available && (
                <div
                  className="mono-num"
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color:
                      computeInterestPoints(available - needPts) < currentInterest
                        ? '#b45309'
                        : '#047857',
                    background: 'var(--bg-card)',
                    padding: '6px 9px',
                    borderRadius: 4,
                    border: '1px solid var(--border)',
                  }}
                >
                  预算预览：{formatSpendImpactHint(needPts)}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTouchBadge(null)}>
                  关闭
                </button>
                {curVal < touchBadge.threshold && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!canAllocate || hofBlocked || needPts > available}
                    onClick={() => {
                      setAttrDirect(touchBadge.attr, touchBadge.threshold);
                      setTouchBadge(null);
                    }}
                  >
                    {hofBlocked
                      ? `名人堂紫章上限已满 (${GAME_CONSTANTS.MAX_HOF_LINES}/${GAME_CONSTANTS.MAX_HOF_LINES})`
                      : needPts <= available
                        ? `花 ${needPts} 点升至 ${touchBadge.threshold}`
                        : `点数不足（缺 ${needPts - available} 点）`}
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </BlueprintDrawer>

      {/* Respec Confirmation Modal (Base UI Dialog: true focus trap, Escape/backdrop dismiss, centered enter/exit) */}
      <BlueprintDialog
        open={showRespecModal}
        onOpenChange={setShowRespecModal}
        ariaLabel="确认使用洗点券"
        className="modal-card"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div className="panel-title" style={{ color: '#6d28d9' }}>
            <AlertTriangle size={18} /> 确认使用洗点券？
          </div>
          <ModalCountdown phaseEndsAt={room.phaseEndsAt} />
        </div>

        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 4,
            padding: '10px 12px',
            fontSize: 12.5,
            lineHeight: 1.6,
            color: 'var(--text-main)',
          }}
        >
          <div>
            当前状态：已锁定 <strong className="mono-num">{lockedSpent}</strong> 点 + 本轮新增{' '}
            <strong className="mono-num">{roundSpent}</strong> 点 + 剩余{' '}
            <strong className="mono-num">{available}</strong> 点
          </div>
          <div>
            洗点结果：清空返还全部{' '}
            <strong className="mono-num" style={{ color: '#047857' }}>
              {totalBudget} 点
            </strong>
            可重新分配，消耗 <strong>1 张洗点券</strong>（剩余 {selfPriv.respecCoupons - 1} 张），大脑策略保留不变。
          </div>
        </div>

        {lockedSpent === 0 && (
          <div
            style={{
              fontSize: 12,
              color: '#b45309',
              background: '#fffbeb',
              border: '1px solid rgba(180,83,9,0.3)',
              borderRadius: 4,
              padding: '7px 10px',
              fontWeight: 700,
            }}
          >
            提示：你当前还没有已锁定的历史加点，直接点「撤本轮」即可免费重配，无需消耗洗点券！
          </div>
        )}

        <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          点击下方将先进入<strong>本地洗点草稿模式</strong>（不立刻扣券）：重配完成后点击「确认洗点生效」才会一次性消耗 1 张洗点券；若中途取消或倒计时结束，将自动保留原构筑且不扣券。
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowRespecModal(false)}>
            取消
          </button>
          {lockedSpent === 0 && hasRoundEdits && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canEdit}
              onClick={() => {
                handleRevertRoundPoints();
                setShowRespecModal(false);
              }}
            >
              免费撤回本轮（不耗券）
            </button>
          )}
          <button
            type="button"
            className="btn btn-purple btn-sm"
            disabled={!canEdit}
            onClick={startRespecDraft}
          >
            <RotateCcw size={14} /> 进入洗点草稿（确认后扣 1 券）
          </button>
        </div>
      </BlueprintDialog>
      {/* GoldPointsMedallion is now docked inline in the right column to eliminate desktop occlusion */}
    </div>
  );
};
