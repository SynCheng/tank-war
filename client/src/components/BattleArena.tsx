import React, { useEffect, useRef } from 'react';
import {
  type BattleHornEvent,
  type BattlePrivateState,
  type BattleSnapshot,
  COMMANDER_ORDER_META,
  type CommanderOrderId,
  DEFAULT_BOARD_ID,
  GAME_CONSTANTS,
  MAZE_BY_ID,
  type RoomPhase,
  type TankSnap,
  type VfxEvent,
} from '@tank-war/shared';
import { getTankClient } from '../socket';
import { sfx } from '../sfx';
import {
  computeBoardViewport,
  drawBoardOuterRimEffects,
  drawStaticBoardBackdrop,
  getBoardPrefVersion,
} from '../game/arena/boardRenderer';
import {
  drawAbsorberWallsOverlay,
  drawBoostPadsLayer,
  drawEnergyCanistersLayer,
  drawFragileWallsOverlay,
  drawOverloadZonesLayer,
  drawPortalsLayer,
} from '../game/arena/drawArenaRules';
import { drawTacticalPickupLayer } from '../game/arena/drawArenaPickups';

export interface BattlePerfStats {
  fps: number;
  renderMs?: number;
  wsAvgMs: number;
  wsMaxMs: number;
  bufferFrames: number;
  bufferMs: number;
  stallMs: number;
  resyncCount: number;
}

export type ArenaSource = Pick<ReturnType<typeof getTankClient>,
  'subscribeBattleSnapshot' | 'subscribeBattlePrivate' | 'subscribeBattleHorn'>;

interface BattleArenaProps {
  source?: ArenaSource;
  round: number;
  selfId: string;
  boardId?: string;
  phase?: RoomPhase;
  winStreak?: number;
  justWonRound?: boolean;
  teammateIds?: Set<string>;
  focusedTankId?: string | null;
  onSelectTank?: (tankId: string | null) => void;
  onHudSnapshot?: (snapshot: BattleSnapshot) => void;
  perfRef?: React.MutableRefObject<BattlePerfStats>;
}

interface BufferedFrame {
  seq: number;
  serverTimeMs: number;
  snapshot: BattleSnapshot;
  vfxPlayed: boolean;
}

const BUFFER_DELAY_MS = 140;
const SNAP_DRIFT_MS = 500;
const MAX_QUEUE_FRAMES = 90;
const MAX_INTERP_SEQ_GAP = 4;
const HUD_SYNC_INTERVAL_MS = 100;
const WS_WINDOW_MS = 2000;
const MAX_PARTICLES = 180;
const MAX_RINGS = 40;
const MAX_FLOATS = 32;

let cachedScorchCanvas: HTMLCanvasElement | null = null;
function getScorchCanvas(): HTMLCanvasElement | null {
  if (cachedScorchCanvas) return cachedScorchCanvas;
  if (typeof document === 'undefined') return null;
  const off = document.createElement('canvas');
  off.width = 44;
  off.height = 44;
  const octx = off.getContext('2d');
  if (octx) {
    const grad = octx.createRadialGradient(22, 22, 2, 22, 22, 20);
    grad.addColorStop(0, 'rgba(30, 33, 38, 0.34)');
    grad.addColorStop(1, 'rgba(30, 33, 38, 0)');
    octx.fillStyle = grad;
    octx.beginPath();
    octx.arc(22, 22, 20, 0, Math.PI * 2);
    octx.fill();
  }
  cachedScorchCanvas = off;
  return cachedScorchCanvas;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RingEffect {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const BattleArenaInner: React.FC<BattleArenaProps> = ({
  round,
  selfId,
  source,
  boardId = DEFAULT_BOARD_ID,
  phase = 'battle',
  winStreak = 0,
  justWonRound = false,
  teammateIds,
  focusedTankId = null,
  onSelectTank,
  onHudSnapshot,
  perfRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameQueueRef = useRef<BufferedFrame[]>([]);
  const playheadMsRef = useRef<number | null>(null);
  const lastIngestedSeqRef = useRef<number>(0);
  const activeRoundRef = useRef<number>(round);
  const displaySnapRef = useRef<BattleSnapshot | null>(null);
  const seenVfxRef = useRef<Set<number>>(new Set());

  const selfIdRef = useRef<string>(selfId);
  selfIdRef.current = selfId;
  const boardIdRef = useRef<string>(boardId);
  boardIdRef.current = boardId;
  const phaseRef = useRef<RoomPhase>(phase);
  phaseRef.current = phase;
  const winStreakRef = useRef<number>(winStreak);
  winStreakRef.current = winStreak;
  const justWonRoundRef = useRef<boolean>(justWonRound);
  justWonRoundRef.current = justWonRound;
  const boardImgRevRef = useRef<number>(0);
  const teammateIdsRef = useRef<Set<string> | undefined>(teammateIds);
  teammateIdsRef.current = teammateIds;
  const focusedTankIdRef = useRef<string | null>(focusedTankId);
  focusedTankIdRef.current = focusedTankId;
  const onSelectTankRef = useRef(onSelectTank);
  onSelectTankRef.current = onSelectTank;
  const onHudSnapshotRef = useRef(onHudSnapshot);
  onHudSnapshotRef.current = onHudSnapshot;
  const perfStatsRef = useRef(perfRef);
  perfStatsRef.current = perfRef;

  const wsGapsRef = useRef<Array<{ at: number; gap: number }>>([]);
  const lastWsAtRef = useRef<number>(0);
  const lastHudSnapRef = useRef<BattleSnapshot | null>(null);
  const lastHudSyncAtRef = useRef<number>(0);

  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<RingEffect[]>([]);
  const floatsRef = useRef<FloatText[]>([]);
  const bulletTrailsRef = useRef<Map<number, Array<{ x: number; y: number }>>>(new Map());
  const seenDestroyedWallsRef = useRef<Set<string>>(new Set());
  const wallBreachesRef = useRef<Array<{ x1: number; y1: number; x2: number; y2: number; life: number; maxLife: number }>>([]);
  const poisonWarnPlayedRef = useRef<boolean>(false);
  const lastHeavyShakeAtRef = useRef<number>(0);
  const reducedMotionRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  const shakeRef = useRef<{ mag: number; time: number; maxTime: number }>({
    mag: 0,
    time: 0,
    maxTime: 0.16,
  });
  const mazeCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    wallsPath: Path2D | null;
    mazeId: number;
    boardId: string;
    imgRev: number;
    prefVer: number;
    destroyedCount: number;
    dpr: number;
  } | null>(null);
  const stallMsRef = useRef<number>(0);
  const resyncCountRef = useRef<number>(0);
  const hpTrailRef = useRef<Map<string, number>>(new Map());
  const hitstopUntilRef = useRef<number>(0);
  const battlePrivateRef = useRef<BattlePrivateState | null>(null);
  const hornJiggleRef = useRef<Map<string, number>>(new Map());
  const spectatorHornsRef = useRef<Array<{ id: number; name: string; color: string; life: number }>>([]);

  const clearTransientVfx = () => {
    particlesRef.current.length = 0;
    ringsRef.current.length = 0;
    floatsRef.current.length = 0;
    bulletTrailsRef.current.clear();
    wallBreachesRef.current.length = 0;
    seenDestroyedWallsRef.current.clear();
    hpTrailRef.current.clear();
    hornJiggleRef.current.clear();
    spectatorHornsRef.current.length = 0;
    hitstopUntilRef.current = 0;
    poisonWarnPlayedRef.current = false;
    shakeRef.current = { mag: 0, time: 0, maxTime: 0.1 };
  };

  const resetArenaState = (nextRound: number) => {
    activeRoundRef.current = nextRound;
    battlePrivateRef.current = null;
    frameQueueRef.current = [];
    playheadMsRef.current = null;
    lastIngestedSeqRef.current = 0;
    displaySnapRef.current = null;
    seenVfxRef.current.clear();
    clearTransientVfx();
    mazeCacheRef.current = null;
    wsGapsRef.current = [];
    lastWsAtRef.current = 0;
    lastHudSnapRef.current = null;
    lastHudSyncAtRef.current = 0;
    stallMsRef.current = 0;
    resyncCountRef.current = 0;
    if (perfStatsRef.current) {
      perfStatsRef.current.current = {
        fps: perfStatsRef.current.current.fps,
        wsAvgMs: 0,
        wsMaxMs: 0,
        bufferFrames: 0,
        bufferMs: 0,
        stallMs: 0,
        resyncCount: 0,
      };
    }
  };

  useEffect(() => {
    if (activeRoundRef.current !== round) {
      resetArenaState(round);
    }
  }, [round]);

  // Subscribe directly to WS battle snapshots (bypasses React root state completely)
  useEffect(() => {
    const client = source ?? getTankClient();
    const unsubSnap = client.subscribeBattleSnapshot((snapshot, receivedAt) => {
      const tickRate = snapshot.tickRate > 0 ? snapshot.tickRate : 30;
      const incomingSeq =
        typeof snapshot.seq === 'number' && snapshot.seq > 0
          ? snapshot.seq
          : lastIngestedSeqRef.current + 1;

      // Reject stale packets from earlier rounds or out-of-order seqs in the current round
      if (snapshot.round < activeRoundRef.current) {
        return;
      }
      if (snapshot.round > activeRoundRef.current) {
        resetArenaState(snapshot.round);
      } else if (incomingSeq <= lastIngestedSeqRef.current) {
        return;
      }

      if (lastWsAtRef.current > 0) {
        const gap = Math.max(0, receivedAt - lastWsAtRef.current);
        const gaps = wsGapsRef.current;
        gaps.push({ at: receivedAt, gap });
        while (gaps.length > 0 && receivedAt - gaps[0].at > WS_WINDOW_MS) {
          gaps.shift();
        }
      }
      lastWsAtRef.current = receivedAt;
      lastIngestedSeqRef.current = incomingSeq;

      const serverTimeMs = incomingSeq * (1000 / tickRate);
      const queue = frameQueueRef.current;
      queue.push({
        seq: incomingSeq,
        serverTimeMs,
        snapshot,
        vfxPlayed: false,
      });

      if (queue.length > MAX_QUEUE_FRAMES) {
        queue.splice(0, queue.length - MAX_QUEUE_FRAMES);
      }

      if (playheadMsRef.current === null) {
        playheadMsRef.current = serverTimeMs - BUFFER_DELAY_MS;
      }
    });
    const unsubPrivate = client.subscribeBattlePrivate((state) => {
      if (state.round >= activeRoundRef.current) {
        battlePrivateRef.current = state;
      }
    });
    const unsubHorn = client.subscribeBattleHorn((ev: BattleHornEvent) => {
      const isSelf = ev.playerId === selfIdRef.current;
      sfx.playHorn(ev.variant, isSelf);
      const label =
        ev.variant === 'victory'
          ? '鸣笛致胜!'
          : ev.variant === 'double'
            ? '嘀嘀!'
            : ev.variant === 'glitch'
              ? '哔滋...'
              : '滴滴!';
      if (typeof ev.x === 'number' && typeof ev.y === 'number') {
        hornJiggleRef.current.set(ev.playerId, performance.now() + 200);
        ringsRef.current.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.variant === 'victory' ? 48 : 34,
          color: ev.color,
          life: 0.38,
          maxLife: 0.38,
        });
        if (ev.variant === 'double' || ev.variant === 'victory') {
          ringsRef.current.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 24,
            color: '#F59E0B',
            life: 0.24,
            maxLife: 0.24,
          });
        }
        floatsRef.current.push({
          x: ev.x,
          y: ev.y - 24,
          text: label,
          color: ev.color,
          life: 0.95,
          maxLife: 0.95,
        });
      } else {
        spectatorHornsRef.current.push({
          id: ev.id,
          name: ev.playerName,
          color: ev.color,
          life: 1.6,
        });
        if (spectatorHornsRef.current.length > 3) {
          spectatorHornsRef.current.shift();
        }
      }
    });
    return () => {
      unsubSnap();
      unsubPrivate();
      unsubHorn();
    };
  }, [source]);

  const triggerShake = (mag: number, duration: number, forceOverride = false) => {
    if (reducedMotionRef.current) return;
    if (mag >= 2.5 && !forceOverride) {
      const now = performance.now();
      if (now - lastHeavyShakeAtRef.current < 320) return;
      lastHeavyShakeAtRef.current = now;
    } else if (forceOverride && mag >= 2.5) {
      lastHeavyShakeAtRef.current = performance.now();
    }
    if (forceOverride || mag >= shakeRef.current.mag || shakeRef.current.time <= 0) {
      shakeRef.current = { mag, time: duration, maxTime: duration };
    }
  };

  const spawnClientVfx = (ev: VfxEvent) => {
    const selfIdVal = selfIdRef.current;
    const focusIdVal = focusedTankIdRef.current;
    const isPriority = Boolean(
      (ev.actorId && (ev.actorId === selfIdVal || ev.actorId === focusIdVal)) ||
        (ev.targetId && (ev.targetId === selfIdVal || ev.targetId === focusIdVal)),
    );
    const inferredSubKind =
      ev.subKind ??
      (ev.type === 'capture_done' && (ev.radius ?? 0) >= 40 ? 'golden_capture' : undefined);
    sfx.playVfx(ev.type, { priority: isPriority, subKind: inferredSubKind });
    const particles = particlesRef.current;
    const rings = ringsRef.current;
    const floats = floatsRef.current;

    if (ev.text) {
      floats.push({
        x: ev.x,
        y: ev.y - 16,
        text: ev.text,
        color: ev.color || '#f59e0b',
        life: 1.05,
        maxLife: 1.05,
      });
    }

    switch (ev.type) {
      case 'fire': {
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 25 + Math.random() * 45;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.5,
            color: ev.color || '#f59e0b',
            life: 0.18,
            maxLife: 0.18,
          });
        }
        break;
      }
      case 'hit': {
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 35 + Math.random() * 55;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.2,
            color: '#F8FAFC',
            life: 0.16,
            maxLife: 0.16,
          });
        }
        break;
      }
      case 'ricochet': {
        for (let i = 0; i < 5; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 40 + Math.random() * 60;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2,
            color: '#f59e0b',
            life: 0.2,
            maxLife: 0.2,
          });
        }
        break;
      }
      case 'explosion': {
        triggerShake(1.6, 0.1);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 48,
          color: '#f97316',
          life: 0.34,
          maxLife: 0.34,
        });
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 50 + Math.random() * 110;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 3 + Math.random() * 2.5,
            color: i % 2 === 0 ? '#f97316' : '#facc15',
            life: 0.35,
            maxLife: 0.35,
          });
        }
        break;
      }
      case 'wall_absorb': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 15,
          color: '#6366F1',
          life: 0.2,
          maxLife: 0.2,
        });
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 20 + Math.random() * 45;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.2,
            color: i % 2 === 0 ? '#6366F1' : '#A5B4FC',
            life: 0.22,
            maxLife: 0.22,
          });
        }
        break;
      }
      case 'overload_blast': {
        triggerShake(3.2, 0.18);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 46,
          color: '#EA580C',
          life: 0.36,
          maxLife: 0.36,
        });
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 45 + Math.random() * 110;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.8 + Math.random() * 2,
            color: i % 2 === 0 ? '#EA580C' : '#FACC15',
            life: 0.35,
            maxLife: 0.35,
          });
        }
        break;
      }
      case 'fragile_crack': {
        sfx.playFragileCrack(isPriority);
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 25 + Math.random() * 50;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.2,
            color: i % 2 === 0 ? '#D97706' : '#FDE047',
            life: 0.22,
            maxLife: 0.22,
          });
        }
        break;
      }
      case 'portal_warp': {
        sfx.playPortalWarp(isPriority);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 28,
          color: '#0891B2',
          life: 0.32,
          maxLife: 0.32,
        });
        if (ev.x2 !== undefined && ev.y2 !== undefined) {
          rings.push({
            x: ev.x2,
            y: ev.y2,
            maxRadius: 30,
            color: '#F59E0B',
            life: 0.36,
            maxLife: 0.36,
          });
          for (let i = 0; i < 10; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 35 + Math.random() * 65;
            particles.push({
              x: ev.x2,
              y: ev.y2,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              size: 2.4,
              color: i % 2 === 0 ? '#22D3EE' : '#FBBF24',
              life: 0.28,
              maxLife: 0.28,
            });
          }
        }
        break;
      }
      case 'pickup_collect': {
        sfx.playVfx('capture_done', { priority: isPriority });
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 34,
          color: ev.color || '#0284C7',
          life: 0.38,
          maxLife: 0.38,
        });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const sp = 45 + Math.random() * 65;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.5,
            color: ev.color || '#0284C7',
            life: 0.32,
            maxLife: 0.32,
          });
        }
        break;
      }
      case 'pulse_clear': {
        sfx.playVfx('emp_pulse', { priority: isPriority });
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 85,
          color: '#7C3AED',
          life: 0.34,
          maxLife: 0.34,
        });
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const sp = 60 + Math.random() * 70;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.4,
            color: i % 2 === 0 ? '#7C3AED' : '#DDD6FE',
            life: 0.28,
            maxLife: 0.28,
          });
        }
        break;
      }
      case 'commander_order': {
        const ordId: CommanderOrderId =
          ev.text?.includes('争夺')
            ? 'all_out_contest'
            : ev.text?.includes('集火') || ev.text?.includes('集中')
              ? 'focus_fire'
              : 'emergency_retreat';
        sfx.playCommanderOrder(ordId, isPriority);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 44,
          color: ev.color || '#0284C7',
          life: 0.42,
          maxLife: 0.42,
        });
        break;
      }
      case 'canister_prime': {
        sfx.playCanisterPrime(isPriority);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 34,
          color: '#F43F5E',
          life: 0.34,
          maxLife: 0.34,
        });
        break;
      }
      case 'canister_blast': {
        sfx.playCanisterBlast(true);
        triggerShake(5.0, 0.22);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 88,
          color: '#E11D48',
          life: 0.42,
          maxLife: 0.42,
        });
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
          const sp = 70 + Math.random() * 110;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 2.8,
            color: i % 2 === 0 ? '#FB7185' : '#FEF08A',
            life: 0.36,
            maxLife: 0.36,
          });
        }
        break;
      }
      case 'bounty_claim': {
        sfx.playBountyClaim();
        triggerShake(3.2, 0.16);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 52,
          color: '#F59E0B',
          life: 0.48,
          maxLife: 0.48,
        });
        break;
      }
      case 'wall_break': {
        triggerShake(3.0, 0.14);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 34,
          color: '#f97316',
          life: 0.3,
          maxLife: 0.3,
        });
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 40 + Math.random() * 120;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 3.5 + Math.random() * 3,
            color: i % 3 === 0 ? '#f97316' : '#3a3d42',
            life: 0.5,
            maxLife: 0.5,
          });
        }
        break;
      }
      case 'shield_pop': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 95,
          color: '#3b82f6',
          life: 0.45,
          maxLife: 0.45,
        });
        break;
      }
      case 'dash':
      case 'phantom_dodge': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 28,
          color: ev.color || '#06b6d4',
          life: 0.28,
          maxLife: 0.28,
        });
        break;
      }
      case 'capture_done':
      case 'chest_open': {
        const isGoldCapture = ev.type === 'capture_done' && (ev.radius ?? 0) >= 40;
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 42,
          color: isGoldCapture ? '#F59E0B' : ev.color || '#10b981',
          life: isGoldCapture ? 0.62 : 0.48,
          maxLife: isGoldCapture ? 0.62 : 0.48,
        });
        if (isGoldCapture) {
          rings.push({
            x: ev.x,
            y: ev.y,
            maxRadius: (ev.radius || 44) * 1.45,
            color: '#FDE047',
            life: 0.48,
            maxLife: 0.48,
          });
        }
        const count = isGoldCapture ? 20 : 12;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const sp = isGoldCapture ? 85 + (i % 3) * 24 : 75;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: isGoldCapture ? 3.5 : 3,
            color: isGoldCapture ? (i % 2 === 0 ? '#F59E0B' : '#FEF08A') : ev.color || '#f59e0b',
            life: isGoldCapture ? 0.55 : 0.42,
            maxLife: isGoldCapture ? 0.55 : 0.42,
          });
        }
        break;
      }
      case 'crit_hit': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 24,
          color: '#F59E0B',
          life: 0.28,
          maxLife: 0.28,
        });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * 90,
            vy: Math.sin(a) * 90,
            size: 2.6,
            color: i % 2 === 0 ? '#F59E0B' : '#FEF08A',
            life: 0.26,
            maxLife: 0.26,
          });
        }
        break;
      }
      case 'sniper_beam': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 22,
          color: '#F59E0B',
          life: 0.24,
          maxLife: 0.24,
        });
        for (let i = 0; i < 6; i++) {
          const a = Math.random() * Math.PI * 2;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * 70,
            vy: Math.sin(a) * 70,
            size: 2.4,
            color: '#FACC15',
            life: 0.22,
            maxLife: 0.22,
          });
        }
        break;
      }
      case 'emp_pulse': {
        const isDisrupt = ev.subKind === 'emp_disrupt' || (ev.radius ?? 110) <= 40;
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || (isDisrupt ? 28 : 115),
          color: isDisrupt ? '#0284C7' : '#06B6D4',
          life: isDisrupt ? 0.28 : 0.44,
          maxLife: isDisrupt ? 0.28 : 0.44,
        });
        const pCount = isDisrupt ? 6 : 12;
        for (let i = 0; i < pCount; i++) {
          const a = (i / pCount) * Math.PI * 2;
          const sp = isDisrupt ? 55 : 95;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: isDisrupt ? 2.2 : 2.8,
            color: i % 2 === 0 ? '#06B6D4' : '#67E8F9',
            life: isDisrupt ? 0.22 : 0.34,
            maxLife: isDisrupt ? 0.22 : 0.34,
          });
        }
        break;
      }
      case 'mine_boom': {
        triggerShake(2.2, 0.12);
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: ev.radius || 44,
          color: '#EA580C',
          life: 0.38,
          maxLife: 0.38,
        });
        for (let i = 0; i < 14; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 55 + Math.random() * 100;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 3,
            color: i % 2 === 0 ? '#EA580C' : '#FACC15',
            life: 0.36,
            maxLife: 0.36,
          });
        }
        break;
      }
      case 'shield_block': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 28,
          color: '#EA580C',
          life: 0.3,
          maxLife: 0.3,
        });
        break;
      }
      case 'turret_deploy': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 24,
          color: ev.color || '#EA580C',
          life: 0.32,
          maxLife: 0.32,
        });
        break;
      }
      case 'lifesteal': {
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 24,
          color: '#16A34A',
          life: 0.35,
          maxLife: 0.35,
        });
        break;
      }
      case 'kill': {
        triggerShake(isPriority ? 4.4 : 3.6, 0.2, true);
        if (isPriority && !reducedMotionRef.current) {
          hitstopUntilRef.current = Math.max(hitstopUntilRef.current, performance.now() + 55);
        }
        if (ev.subKind === 'self_kill') {
          floats.push({
            x: ev.x,
            y: ev.y - 26,
            text: '反弹乌龙!',
            color: '#DC2626',
            life: 1.25,
            maxLife: 1.25,
          });
        }
        rings.push({
          x: ev.x,
          y: ev.y,
          maxRadius: 44,
          color: ev.color || '#ef4444',
          life: 0.42,
          maxLife: 0.42,
        });
        for (let i = 0; i < 22; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 50 + Math.random() * 140;
          particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            size: 3 + Math.random() * 3.5,
            color: i % 3 === 0 ? '#111827' : i % 3 === 1 ? '#f97316' : ev.color || '#ef4444',
            life: 0.55,
            maxLife: 0.55,
          });
        }
        break;
      }
    }
  };

  // 60 FPS Animation Loop with Jitter Buffer interpolation
  useEffect(() => {
    let rafId = 0;
    let lastFrame = performance.now();
    let fpsFrames = 0;
    let fpsWindowStart = lastFrame;
    let currentFps = 60;

    // Reusable per-frame lookup collections (zero Map/Set allocations in rAF loop)
    const prevBulletMap = new Map<number, BattleSnapshot['bullets'][number]>();
    const activeBulletIds = new Set<number>();
    const prevTankMap = new Map<string, TankSnap>();
    const destroyedWallSet = new Set<string>();
    const bounceEventByBullet = new Map<number, { x: number; y: number; subT: number }>();

    let disposed = false;

    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        lastFrame = performance.now();
        clearTransientVfx();
        if (!rafId) {
          rafId = requestAnimationFrame(render);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const triggerFrameVfx = (frame: BufferedFrame) => {
      if (frame.vfxPlayed) return;
      frame.vfxPlayed = true;
      for (const ev of frame.snapshot.vfx) {
        if (seenVfxRef.current.has(ev.id)) continue;
        seenVfxRef.current.add(ev.id);
        spawnClientVfx(ev);
      }
    };

    const maybeSyncHud = (displaySnap: BattleSnapshot, now: number) => {
      const cb = onHudSnapshotRef.current;
      if (!cb) return;
      const prev = lastHudSnapRef.current;
      let urgent = !prev || prev.round !== displaySnap.round;
      if (!urgent && prev) {
        if (
          Boolean(prev.postBattleBanner) !== Boolean(displaySnap.postBattleBanner) ||
          prev.killFeed[0]?.id !== displaySnap.killFeed[0]?.id ||
          prev.poison.active !== displaySnap.poison.active
        ) {
          urgent = true;
        } else {
          let prevAlive = 0;
          let currAlive = 0;
          for (let i = 0; i < prev.tanks.length; i++) {
            if (prev.tanks[i].alive) prevAlive++;
          }
          for (let i = 0; i < displaySnap.tanks.length; i++) {
            if (displaySnap.tanks[i].alive) currAlive++;
          }
          if (prevAlive !== currAlive) urgent = true;
        }
      }

      if (urgent || now - lastHudSyncAtRef.current >= HUD_SYNC_INTERVAL_MS) {
        lastHudSnapRef.current = displaySnap;
        lastHudSyncAtRef.current = now;
        cb(displaySnap);
      }
    };

    const render = (now: number) => {
      rafId = 0;
      if (disposed || document.hidden) return;
      rafId = requestAnimationFrame(render);
      const rawDtMs = now - lastFrame;
      lastFrame = now;
      if (rawDtMs <= 0) return;
      if (hitstopUntilRef.current > now) return;

      const dtMs = Math.min(50, rawDtMs);
      const dt = dtMs / 1000;

      // Update local FPS rolling counter every 250ms
      fpsFrames++;
      if (now - fpsWindowStart >= 250) {
        currentFps = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      const canvas = canvasRef.current;
      const queue = frameQueueRef.current;
      if (!canvas || queue.length === 0) {
        if (perfStatsRef.current) {
          perfStatsRef.current.current.fps = currentFps;
        }
        return;
      }

      const latestTime = queue[queue.length - 1].serverTimeMs;
      const targetPlayhead = latestTime - BUFFER_DELAY_MS;
      let playhead = playheadMsRef.current ?? targetPlayhead;

      const drift = targetPlayhead - playhead;
      if (Math.abs(drift) > SNAP_DRIFT_MS) {
        // Large jump (e.g. tab switch or reconnect): snap cleanly without audio/VFX storm
        playhead = targetPlayhead;
        resyncCountRef.current++;
        clearTransientVfx();
        for (let i = 0; i < queue.length; i++) {
          if (queue[i].serverTimeMs < playhead - 100) {
            queue[i].vfxPlayed = true;
            for (const ev of queue[i].snapshot.vfx) {
              seenVfxRef.current.add(ev.id);
            }
          }
        }
      } else {
        let speed = 1;
        if (drift > 25) {
          speed = 1 + Math.min(0.25, (drift - 25) / 500);
        } else if (drift < -25) {
          speed = 1 + Math.max(-0.15, (drift + 25) / 500);
        }
        playhead += dtMs * speed;
      }

      if (playhead > latestTime) {
        stallMsRef.current += dtMs;
        playhead = latestTime;
      }
      playheadMsRef.current = playhead;

      // Discard expired frames behind playhead (firing any unplayed VFX along the way)
      while (queue.length > 2 && queue[1].serverTimeMs <= playhead) {
        const consumed = queue.shift()!;
        triggerFrameVfx(consumed);
      }

      let prevFrame: BufferedFrame;
      let nextFrame: BufferedFrame;
      let interpAlpha: number;

      if (queue.length === 1 || playhead <= queue[0].serverTimeMs) {
        prevFrame = queue[0];
        nextFrame = queue[0];
        interpAlpha = 0;
        if (playhead >= queue[0].serverTimeMs) {
          triggerFrameVfx(queue[0]);
        }
      } else {
        prevFrame = queue[0];
        nextFrame = queue[1];
        const span = Math.max(1, nextFrame.serverTimeMs - prevFrame.serverTimeMs);
        const rawAlpha = Math.max(0, Math.min(1, (playhead - prevFrame.serverTimeMs) / span));
        // Avoid linearly interpolating through walls across real multi-frame gaps
        const seqGap = nextFrame.seq - prevFrame.seq;
        interpAlpha = seqGap > MAX_INTERP_SEQ_GAP ? (rawAlpha >= 0.5 ? 1 : 0) : rawAlpha;
        if (playhead >= prevFrame.serverTimeMs) {
          triggerFrameVfx(prevFrame);
        }
        if (playhead >= nextFrame.serverTimeMs) {
          triggerFrameVfx(nextFrame);
        }
      }

      const prevSnap = prevFrame.snapshot;
      const nextSnap = nextFrame.snapshot;
      // Unify discrete state (wrecks, destroyed walls, checkpoints, chests, HUD) on displaySnap
      const displaySnap = interpAlpha >= 0.5 ? nextSnap : prevSnap;
      const snap = displaySnap;
      displaySnapRef.current = displaySnap;
      maybeSyncHud(displaySnap, now);

      // Update live performance telemetry ref (zero React re-renders)
      if (perfStatsRef.current) {
        const gaps = wsGapsRef.current;
        while (gaps.length > 0 && now - gaps[0].at > WS_WINDOW_MS) {
          gaps.shift();
        }
        let sumGap = 0;
        let maxGap = 0;
        for (let i = 0; i < gaps.length; i++) {
          const g = gaps[i].gap;
          sumGap += g;
          if (g > maxGap) maxGap = g;
        }
        const liveStall = lastWsAtRef.current > 0 ? now - lastWsAtRef.current : 0;
        if (liveStall > maxGap) maxGap = liveStall;

        let aheadFrames = 0;
        for (let i = 0; i < queue.length; i++) {
          if (queue[i].serverTimeMs > playhead) aheadFrames++;
        }

        perfStatsRef.current.current = {
          fps: currentFps,
          wsAvgMs: gaps.length > 0 ? Math.round(sumGap / gaps.length) : 0,
          wsMaxMs: Math.round(maxGap),
          bufferFrames: aheadFrames,
          bufferMs: Math.max(0, Math.round(latestTime - playhead)),
          stallMs: Math.round(stallMsRef.current),
          resyncCount: resyncCountRef.current,
        };
      }

      const maze = MAZE_BY_ID[snap.mazeId];
      if (!maze) return;

      const layout = computeBoardViewport(maze);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.round(layout.totalWidth * dpr);
      const targetH = Math.round(layout.totalHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Update subtle screen shake
      let shakeX = 0;
      let shakeY = 0;
      if (shakeRef.current.time > 0) {
        shakeRef.current.time = Math.max(0, shakeRef.current.time - dt);
        const ratio = shakeRef.current.time / shakeRef.current.maxTime;
        const amp = shakeRef.current.mag * ratio;
        shakeX = (Math.random() * 2 - 1) * amp;
        shakeY = (Math.random() * 2 - 1) * amp;
      }

      // 1. Rebuild offscreen static board + maze cache only when maze/board/walls/image/prefs change
      const activeBoardId = boardIdRef.current;
      const prefVer = getBoardPrefVersion();
      const cache = mazeCacheRef.current;
      if (
        !cache ||
        cache.mazeId !== snap.mazeId ||
        cache.boardId !== activeBoardId ||
        cache.imgRev !== boardImgRevRef.current ||
        cache.prefVer !== prefVer ||
        cache.destroyedCount !== snap.destroyedWallIds.length ||
        cache.dpr !== dpr
      ) {
        const off = document.createElement('canvas');
        off.width = targetW;
        off.height = targetH;
        const octx = off.getContext('2d');
        const destroyedSet = new Set(snap.destroyedWallIds);
        const wallsPath = typeof Path2D !== 'undefined' ? new Path2D() : null;

        if (octx) {
          octx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawStaticBoardBackdrop(octx, maze, layout, activeBoardId, () => {
            boardImgRevRef.current++;
          });

          // Destroyed wall rubble marks (underneath live entities) + cache intact walls Path2D
          octx.save();
          octx.translate(layout.offsetX, layout.offsetY);
          octx.lineCap = 'square';
          for (const w of maze.walls) {
            if (destroyedSet.has(w.id)) {
              octx.strokeStyle = 'rgba(58, 61, 66, 0.22)';
              octx.lineWidth = 3;
              octx.setLineDash([4, 6]);
              octx.beginPath();
              octx.moveTo(w.x1, w.y1);
              octx.lineTo(w.x2, w.y2);
              octx.stroke();
              octx.setLineDash([]);
            } else if (wallsPath) {
              wallsPath.moveTo(w.x1, w.y1);
              wallsPath.lineTo(w.x2, w.y2);
            }
          }
          octx.restore();
        }
        mazeCacheRef.current = {
          canvas: off,
          wallsPath,
          mazeId: snap.mazeId,
          boardId: activeBoardId,
          imgRev: boardImgRevRef.current,
          prefVer,
          destroyedCount: snap.destroyedWallIds.length,
          dpr,
        };
      }

      ctx.setTransform(dpr, 0, 0, dpr, shakeX * dpr, shakeY * dpr);
      if (mazeCacheRef.current) {
        ctx.drawImage(mazeCacheRef.current.canvas, 0, 0, layout.totalWidth, layout.totalHeight);
      }
      drawBoardOuterRimEffects(ctx, layout, activeBoardId, now, {
        phase: phaseRef.current,
        winStreak: winStreakRef.current,
        justWonRound: justWonRoundRef.current,
      });

      // Translate into centered Maze playfield coordinates for all live entities & VFX
      ctx.setTransform(
        dpr,
        0,
        0,
        dpr,
        (layout.offsetX + shakeX) * dpr,
        (layout.offsetY + shakeY) * dpr,
      );

      // 1b. Ground Scorch Marks & Fallen Tank Wrecks (reuses cached radial gradient sprite)
      if (snap.wrecks && snap.wrecks.length > 0) {
        const scorchSprite = getScorchCanvas();
        for (const wr of snap.wrecks) {
          ctx.save();
          ctx.translate(wr.x, wr.y);
          if (scorchSprite) {
            ctx.drawImage(scorchSprite, -22, -22, 44, 44);
          }

          // Faded wrecked chassis silhouette
          ctx.rotate(wr.angle);
          ctx.globalAlpha = 0.24;
          ctx.fillStyle = wr.color;
          ctx.strokeStyle = '#1f2937';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(-10, -8.5, 20, 17, 3);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // 2. Prophet Hints (visible ONLY if server sent them via battle:private for Tactics 9)
      const activeProphetHints =
        (battlePrivateRef.current?.round === snap.round
          ? battlePrivateRef.current.prophetHints
          : undefined) ?? snap.prophetHints;
      if (activeProphetHints && activeProphetHints.length > 0) {
        for (const h of activeProphetHints) {
          ctx.save();
          ctx.strokeStyle = h.kind === 'chest' ? '#9333EA' : h.kind === 'golden' ? '#D97706' : '#0EA5E9';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(h.x, h.y, 20 + Math.sin(now * 0.01) * 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`先知 ${h.inSec.toFixed(1)}s`, h.x, h.y - 24);
          ctx.restore();
        }
      }

      // 2b. Public 3-second shrinking Golden Checkpoint warning ring
      if (snap.goldenWarning) {
        const gw = snap.goldenWarning;
        const frac = Math.max(0, Math.min(1, gw.inSec / 3.0));
        const shrinkR = GAME_CONSTANTS.GOLDEN_CHECKPOINT_RADIUS + frac * 34;
        ctx.save();
        // Soft golden floor beacon
        const gGrad = ctx.createRadialGradient(gw.x, gw.y, 4, gw.x, gw.y, GAME_CONSTANTS.GOLDEN_CHECKPOINT_RADIUS);
        gGrad.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
        gGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.arc(gw.x, gw.y, GAME_CONSTANTS.GOLDEN_CHECKPOINT_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        // Shrinking outer warning ring
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(gw.x, gw.y, shrinkR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#B45309';
        ctx.font = 'bold 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`★ 黄金点 ${gw.inSec.toFixed(1)}s`, gw.x, gw.y - GAME_CONSTANTS.GOLDEN_CHECKPOINT_RADIUS - 8);
        ctx.restore();
      }

      // 2b. Arena Rules Floor Layers (Boost Pads, One-Way Portals, Overload Zones)
      drawBoostPadsLayer(ctx, maze, now);
      drawPortalsLayer(ctx, maze, now);
      drawOverloadZonesLayer(ctx, maze, snap.overloadZones, now);
      drawEnergyCanistersLayer(ctx, snap.canisters, now);

      // 2c. One-Time Tactical Pickup (warning, private radar beacon, active crate)
      const activeRadarHint =
        battlePrivateRef.current?.round === snap.round
          ? battlePrivateRef.current.pickupRadarHint
          : undefined;
      drawTacticalPickupLayer(
        ctx,
        snap.tacticalPickup,
        snap.tacticalPickupWarning,
        activeRadarHint,
        now,
      );

      // 3. Checkpoints (Upgraded Multi-Ring Golden Checkpoint + Normal Checkpoint)
      for (const cp of snap.checkpoints) {
        const isGolden = cp.kind === 'golden';
        const baseColor = isGolden ? '#D97706' : '#0284C7';
        const pulse = Math.sin(now * 0.006) * 2;

        ctx.save();
        if (isGolden) {
          // A) Outer expanding golden breathing ripple
          const wavePhase = (now * 0.00075) % 1;
          ctx.save();
          ctx.globalAlpha = (1 - wavePhase) * 0.42;
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, cp.radius + 4 + wavePhase * 16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // B) Radial golden soft-glow fill
          const grad = ctx.createRadialGradient(cp.x, cp.y, 4, cp.x, cp.y, cp.radius + 4);
          grad.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
          grad.addColorStop(0.62, 'rgba(245, 158, 11, 0.24)');
          grad.addColorStop(1, 'rgba(217, 119, 6, 0.04)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, cp.radius + 3 + pulse * 0.4, 0, Math.PI * 2);
          ctx.fill();

          // C) Slowly rotating segmented golden outer energy ring + counter-rotating inner gear ring
          ctx.save();
          ctx.translate(cp.x, cp.y);
          ctx.rotate(now * 0.0009);
          ctx.strokeStyle = cp.contested ? '#EF4444' : '#D97706';
          ctx.lineWidth = 3.2;
          ctx.setLineDash([12, 6]);
          ctx.beginPath();
          ctx.arc(0, 0, cp.radius + 2, 0, Math.PI * 2);
          ctx.stroke();

          ctx.rotate(-now * 0.0018);
          ctx.strokeStyle = cp.contested ? 'rgba(239,68,68,0.65)' : 'rgba(250, 204, 21, 0.9)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 7]);
          ctx.beginPath();
          ctx.arc(0, 0, cp.radius - 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          // D) Capture progress shimmering golden arc + converging energy motes
          if (cp.progress > 0) {
            ctx.save();
            ctx.strokeStyle = cp.contested ? '#EF4444' : '#FDE047';
            ctx.lineWidth = 7;
            ctx.globalAlpha = 0.45;
            ctx.beginPath();
            ctx.arc(cp.x, cp.y, cp.radius - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cp.progress);
            ctx.stroke();

            ctx.globalAlpha = 1;
            ctx.strokeStyle = cp.contested ? '#DC2626' : cp.capturingColor || '#D97706';
            ctx.lineWidth = 4.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(cp.x, cp.y, cp.radius - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cp.progress);
            ctx.stroke();

            // Converging light particles when actively capturing
            if (!cp.contested) {
              for (let m = 0; m < 6; m++) {
                const mp = (now * 0.0016 + m / 6) % 1;
                const ang = (m / 6) * Math.PI * 2 + now * 0.0012;
                const mr = (1 - mp) * (cp.radius + 10);
                ctx.globalAlpha = Math.sin(mp * Math.PI) * 0.9;
                ctx.fillStyle = '#FEF08A';
                ctx.beginPath();
                ctx.arc(cp.x + Math.cos(ang) * mr, cp.y + Math.sin(ang) * mr, 2.3, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            ctx.restore();
          }

          // E) High-contrast 3D golden diamond emblem + bold outlined +2 center badge
          const dR = 14.5;
          ctx.save();
          ctx.translate(cp.x, cp.y);
          const diaGrad = ctx.createLinearGradient(-dR, -dR, dR, dR);
          diaGrad.addColorStop(0, '#FEF08A');
          diaGrad.addColorStop(0.5, '#F59E0B');
          diaGrad.addColorStop(1, '#B45309');
          ctx.fillStyle = cp.contested ? '#FEE2E2' : diaGrad;
          ctx.strokeStyle = cp.contested ? '#DC2626' : '#78350F';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(0, -dR);
          ctx.lineTo(dR, 0);
          ctx.lineTo(0, dR);
          ctx.lineTo(-dR, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.font = '900 12.5px ui-monospace, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
          const centerTxt = cp.contested ? '‖' : `+${cp.points}`;
          ctx.strokeText(centerTxt, 0, 0.5);
          ctx.fillStyle = cp.contested ? '#DC2626' : '#78350F';
          ctx.fillText(centerTxt, 0, 0.5);
          ctx.restore();

          if (cp.contested) {
            ctx.fillStyle = '#DC2626';
            ctx.font = 'bold 10.5px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('争夺中', cp.x, cp.y + cp.radius + 11);
          }
        } else {
          // Normal checkpoint
          ctx.fillStyle = 'rgba(14, 165, 233, 0.12)';
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, cp.radius + pulse * 0.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = cp.contested ? '#EF4444' : baseColor;
          ctx.lineWidth = 2.2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, cp.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          if (cp.progress > 0) {
            ctx.strokeStyle = cp.contested ? '#EF4444' : cp.capturingColor || baseColor;
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(
              cp.x,
              cp.y,
              cp.radius - 3,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * cp.progress,
            );
            ctx.stroke();
          }

          ctx.fillStyle = cp.contested ? '#DC2626' : '#0369A1';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cp.contested ? '‖ 争夺' : `+${cp.points}点`, cp.x, cp.y);
        }

        if (cp.teamBoosted && !cp.contested) {
          ctx.fillStyle = cp.capturingColor || '#2563EB';
          ctx.font = 'bold 10px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText('协同 ×1.25', cp.x, cp.y - cp.radius - 9);
        }
        ctx.restore();
      }

      // 3b. Deployed Engineering Proximity Mines & Mini Sentry Turrets
      if (snap.mines && snap.mines.length > 0) {
        for (const m of snap.mines) {
          ctx.save();
          const blink = m.armed ? 0.55 + Math.sin(now * 0.014) * 0.45 : 0.25;
          // Trigger perimeter ring
          ctx.strokeStyle = m.armed ? `rgba(234, 88, 12, ${(0.38 * blink).toFixed(2)})` : 'rgba(100,116,139,0.28)';
          ctx.lineWidth = 1.3;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Mine body
          ctx.fillStyle = '#27272A';
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(m.x, m.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Blinking core LED
          ctx.fillStyle = m.armed ? `rgba(239, 68, 68, ${blink.toFixed(2)})` : '#94A3B8';
          ctx.beginPath();
          ctx.arc(m.x, m.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      if (snap.turrets && snap.turrets.length > 0) {
        for (const tr of snap.turrets) {
          ctx.save();
          ctx.translate(tr.x, tr.y);
          // Distinct 3-leg tripod sentry silhouette
          ctx.strokeStyle = '#18181B';
          ctx.lineWidth = 2.4;
          for (let leg = 0; leg < 3; leg++) {
            const la = -Math.PI / 2 + (leg * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(la) * 13, Math.sin(la) * 13);
            ctx.stroke();
          }
          ctx.fillStyle = '#27272A';
          ctx.strokeStyle = tr.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Rotating mini barrel
          ctx.rotate(tr.turretAngle);
          ctx.fillStyle = tr.color;
          ctx.fillRect(2, -2.2, 13, 4.4);
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Mini HP bar + subtle battery lifetime arc (16s lifetime)
          const bw = 24;
          const ratio = Math.max(0, Math.min(1, tr.hp / Math.max(1, tr.maxHp)));
          ctx.save();
          if (typeof tr.lifeRatio === 'number') {
            ctx.strokeStyle = tr.lifeRatio < 0.25 ? 'rgba(239, 68, 68, 0.8)' : 'rgba(248, 250, 252, 0.65)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(tr.x, tr.y, 12.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, tr.lifeRatio)));
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(24,24,27,0.75)';
          ctx.fillRect(tr.x - bw / 2 - 1, tr.y - 17, bw + 2, 4);
          ctx.fillStyle = tr.color;
          ctx.fillRect(tr.x - bw / 2, tr.y - 16, bw * ratio, 2.5);
          ctx.restore();
        }
      }

      // 4. Respec Chests
      for (const ch of snap.chests) {
        const bob = Math.sin(now * 0.008) * 2.5;
        ctx.save();
        ctx.translate(ch.x, ch.y + bob);
        // Aura
        ctx.fillStyle = 'rgba(147, 51, 234, 0.18)';
        ctx.beginPath();
        ctx.arc(0, 0, ch.radius + 5, 0, Math.PI * 2);
        ctx.fill();
        // Box
        ctx.fillStyle = '#7E22CE';
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-11, -9, 22, 18, 4);
        ctx.fill();
        ctx.stroke();
        // Lid stripe
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-11, -2, 22, 3);
        ctx.fillRect(-2.5, -4, 5, 7);
        ctx.fillStyle = '#581C87';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('洗点箱', 0, -14);
        ctx.restore();
      }

      // 5. Intact Maze Walls (drawn above checkpoints/chests using cached Path2D)
      destroyedWallSet.clear();
      for (let i = 0; i < snap.destroyedWallIds.length; i++) {
        destroyedWallSet.add(snap.destroyedWallIds[i]);
      }
      ctx.lineCap = 'square';
      ctx.strokeStyle = '#3A3D42';
      ctx.lineWidth = GAME_CONSTANTS.WALL_THICKNESS;
      if (mazeCacheRef.current?.wallsPath) {
        ctx.stroke(mazeCacheRef.current.wallsPath);
      } else {
        ctx.beginPath();
        for (const w of maze.walls) {
          if (destroyedWallSet.has(w.id)) continue;
          ctx.moveTo(w.x1, w.y1);
          ctx.lineTo(w.x2, w.y2);
        }
        ctx.stroke();
      }
      // 5a. Arena Rule: High-contrast Absorber & Fragile Wall segments overlay
      drawAbsorberWallsOverlay(ctx, maze, destroyedWallSet);
      drawFragileWallsOverlay(ctx, maze, destroyedWallSet, snap.fragileWallHits);

      // 5b. Track newly destroyed walls and draw crisp breach highlights (0.8s)
      if (snap.destroyedWallIds.length > seenDestroyedWallsRef.current.size) {
        const seen = seenDestroyedWallsRef.current;
        for (const wid of snap.destroyedWallIds) {
          if (!seen.has(wid)) {
            seen.add(wid);
            const wall = maze.walls.find((w) => w.id === wid);
            if (wall) {
              wallBreachesRef.current.push({
                x1: wall.x1,
                y1: wall.y1,
                x2: wall.x2,
                y2: wall.y2,
                life: 0.85,
                maxLife: 0.85,
              });
            }
          }
        }
      }
      const breaches = wallBreachesRef.current;
      for (let i = breaches.length - 1; i >= 0; i--) {
        const br = breaches[i];
        br.life -= dt;
        if (br.life <= 0) {
          breaches.splice(i, 1);
          continue;
        }
        const frac = br.life / br.maxLife;
        ctx.save();
        ctx.globalAlpha = frac;
        // Dashed open passage indicator
        ctx.strokeStyle = '#EA580C';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(br.x1, br.y1);
        ctx.lineTo(br.x2, br.y2);
        ctx.stroke();
        ctx.setLineDash([]);
        // Jagged end-cap flashes
        ctx.fillStyle = '#F97316';
        ctx.fillRect(br.x1 - 4, br.y1 - 4, 8, 8);
        ctx.fillRect(br.x2 - 4, br.y2 - 4, 8, 8);
        ctx.restore();
      }
      // Map sub-tick bounce events from nextSnap for exact wall-kiss piecewise interpolation
      bounceEventByBullet.clear();
      if (nextSnap.bulletEvents && nextSnap.bulletEvents.length > 0) {
        for (const be of nextSnap.bulletEvents) {
          if (be.kind === 'bounce' && !bounceEventByBullet.has(be.bulletId)) {
            bounceEventByBullet.set(be.bulletId, { x: be.x, y: be.y, subT: be.subT });
          }
        }
      }
      prevBulletMap.clear();
      for (let i = 0; i < prevSnap.bullets.length; i++) {
        const pb = prevSnap.bullets[i];
        prevBulletMap.set(pb.id, pb);
      }
      activeBulletIds.clear();
      for (const b of nextSnap.bullets) {
        activeBulletIds.add(b.id);
        const pb = prevBulletMap.get(b.id);
        const bounceEv = bounceEventByBullet.get(b.id);
        let bx = b.x;
        let by = b.y;
        if (pb && bounceEv) {
          const split = Math.max(0.05, Math.min(0.95, bounceEv.subT));
          if (interpAlpha <= split) {
            const u = interpAlpha / split;
            bx = lerp(pb.x, bounceEv.x, u);
            by = lerp(pb.y, bounceEv.y, u);
          } else {
            const u = (interpAlpha - split) / (1 - split);
            bx = lerp(bounceEv.x, b.x, u);
            by = lerp(bounceEv.y, b.y, u);
          }
        } else if (pb && Math.hypot(b.x - pb.x, b.y - pb.y) < 65) {
          bx = lerp(pb.x, b.x, interpAlpha);
          by = lerp(pb.y, b.y, interpAlpha);
        }

        // Update short bullet trail history
        let trail = bulletTrailsRef.current.get(b.id);
        if (!trail) {
          trail = [];
          bulletTrailsRef.current.set(b.id, trail);
        }
        const lastPt = trail[trail.length - 1];
        if (!lastPt || Math.hypot(bx - lastPt.x, by - lastPt.y) >= 2.5) {
          trail.push({ x: bx, y: by });
          if (trail.length > 7) trail.shift();
        }

        const showMagneticGlow = Boolean(b.actuallyCurved);
        ctx.save();
        // Render tapered trail
        if (trail.length >= 2) {
          const trailColor = b.isSniperBeam
            ? '#F59E0B'
            : showMagneticGlow
              ? '#A855F7'
              : b.isWallBreaker
                ? '#F97316'
                : b.bounces > 0
                  ? b.color
                  : '#475569';
          ctx.lineCap = 'round';
          for (let ti = 1; ti < trail.length; ti++) {
            const p0 = trail[ti - 1];
            const p1 = trail[ti];
            if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > 75) continue;
            const frac = ti / trail.length;
            ctx.globalAlpha = frac * (b.isSniperBeam ? 0.88 : b.bounces > 0 || showMagneticGlow ? 0.56 : 0.26);
            ctx.strokeStyle = trailColor;
            ctx.lineWidth = Math.max(1.2, b.radius * (b.isSniperBeam ? 1.55 : 1.15) * frac);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        // Ricochet / Wall-breaker / Actually-curved Magnetic / Sniper soft aura
        if (b.bounces > 0 || b.isWallBreaker || showMagneticGlow || b.isSniperBeam) {
          ctx.fillStyle = b.isSniperBeam
            ? 'rgba(250, 204, 21, 0.38)'
            : showMagneticGlow
              ? 'rgba(168, 85, 247, 0.30)'
              : b.isWallBreaker
                ? 'rgba(249, 115, 22, 0.28)'
                : `${b.color}38`;
          ctx.beginPath();
          ctx.arc(bx, by, b.radius + 3.5, 0, Math.PI * 2);
          ctx.fill();
        }

        if (b.isTurretShot) {
          // Distinct diamond bolt silhouette for mini sentry-turret shots
          const r = b.radius + 0.8;
          ctx.fillStyle = b.color;
          ctx.strokeStyle = '#18181B';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(bx, by - r);
          ctx.lineTo(bx + r, by);
          ctx.lineTo(bx, by + r);
          ctx.lineTo(bx - r, by);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (b.isWallBreaker) {
          // Heavy blunt square-bevel siege warhead silhouette
          const r = b.radius + 0.6;
          ctx.fillStyle = '#F97316';
          ctx.strokeStyle = '#18181B';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bx - r, by - r, r * 2, r * 2, 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FEF08A';
          ctx.fillRect(bx - 1.8, by - 1.8, 3.6, 3.6);
        } else {
          ctx.fillStyle = b.isSniperBeam
            ? '#FEF08A'
            : b.isExplosive
              ? '#DC2626'
              : '#1E293B';
          ctx.beginPath();
          ctx.arc(bx, by, b.radius, 0, Math.PI * 2);
          ctx.fill();

          if (b.bounces > 0 || showMagneticGlow || b.isSniperBeam) {
            ctx.strokeStyle = b.isSniperBeam
              ? '#D97706'
              : showMagneticGlow
                ? '#C084FC'
                : b.color;
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 6b. Highlighted Decisive / Ricochet Kill Trajectory Replay Polyline
      if (snap.finalKillTrace && snap.finalKillTrace.points.length >= 2) {
        const kt = snap.finalKillTrace;
        ctx.save();
        ctx.strokeStyle = kt.color;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 4]);
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.moveTo(kt.points[0].x, kt.points[0].y);
        for (let i = 1; i < kt.points.length; i++) {
          ctx.lineTo(kt.points[i].x, kt.points[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 1; i < kt.points.length - 1; i++) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = kt.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(kt.points[i].x, kt.points[i].y, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const endPt = kt.points[kt.points.length - 1];
        const tagLabel =
          kt.cause === 'self_ricochet'
            ? `${kt.bounces}跳乌龙`
            : kt.cause === 'sniper'
              ? '狙击贯杀'
              : `${kt.bounces}跳绝杀`;
        ctx.font = 'bold 11px ui-monospace, monospace';
        const tw = ctx.measureText(tagLabel).width + 12;
        ctx.fillStyle = 'rgba(24, 24, 27, 0.88)';
        ctx.beginPath();
        ctx.roundRect(endPt.x - tw / 2, endPt.y - 26, tw, 17, 3);
        ctx.fill();
        ctx.fillStyle = '#FEF08A';
        ctx.textAlign = 'center';
        ctx.fillText(tagLabel, endPt.x, endPt.y - 14);
        ctx.restore();
      }
      // Prune trails of expired bullets
      for (const bid of bulletTrailsRef.current.keys()) {
        if (!activeBulletIds.has(bid)) bulletTrailsRef.current.delete(bid);
      }

      // 7. Tanks (interpolated 360° 2D top-down, reusing Map)
      prevTankMap.clear();
      for (let i = 0; i < prevSnap.tanks.length; i++) {
        const pt = prevSnap.tanks[i];
        prevTankMap.set(pt.id, pt);
      }
      const teammates = teammateIdsRef.current;
      for (const t of nextSnap.tanks) {
        const discreteTank = snap === nextSnap ? t : prevTankMap.get(t.id);
        if (!discreteTank || !discreteTank.alive) continue;
        const pt = prevTankMap.get(t.id);
        const isSelfTank = t.id === selfIdRef.current;
        const isTeammateTank = !isSelfTank && Boolean(teammates?.has(t.id));
        const inPoison =
          snap.poison.active &&
          Math.hypot(t.x - snap.poison.centerX, t.y - snap.poison.centerY) >
            snap.poison.currentRadius;
        const syncedTank: TankSnap = {
          ...t,
          hp: discreteTank.hp,
          lastHitAge: discreteTank.lastHitAge,
          lastFireAge: discreteTank.lastFireAge,
          invulnerable: discreteTank.invulnerable,
          overhealShield: discreteTank.overhealShield,
        };
        const hpRatioNow = Math.max(0, Math.min(1, discreteTank.hp / Math.max(1, discreteTank.maxHp)));
        const prevTrail = hpTrailRef.current.get(t.id) ?? hpRatioNow;
        const nextTrail =
          prevTrail > hpRatioNow
            ? Math.max(hpRatioNow, prevTrail - dt * 1.4)
            : hpRatioNow;
        hpTrailRef.current.set(t.id, nextTrail);
        // Teleport snap guard: never interpolate a tank across walls when warping through a portal
        const jumped =
          Boolean(t.teleported) ||
          (pt !== undefined && Math.hypot(t.x - pt.x, t.y - pt.y) > 56);
        const renderTank = jumped && interpAlpha < 0.5 && pt ? { ...syncedTank, x: pt.x, y: pt.y, angle: pt.angle } : syncedTank;
        const jiggleUntil = hornJiggleRef.current.get(t.id) ?? 0;
        const finalRenderTank =
          jiggleUntil > now
            ? {
                ...renderTank,
                x: renderTank.x + Math.sin(now * 0.08) * 1.8,
                y: renderTank.y + Math.cos(now * 0.09) * 1.8,
              }
            : renderTank;
        const renderPrev = jumped ? undefined : pt;
        drawTank(
          ctx,
          finalRenderTank,
          renderPrev,
          jumped ? 1 : interpAlpha,
          isSelfTank,
          isTeammateTank,
          t.id === focusedTankIdRef.current,
          inPoison,
          snap.elapsedSec,
          now,
          nextTrail,
          snap.bountyTargetId === t.id,
        );
      }

      // 7b. Eliminated Spectator Horn Corner Bubbles
      if (spectatorHornsRef.current.length > 0) {
        ctx.save();
        let by = 22;
        for (let i = spectatorHornsRef.current.length - 1; i >= 0; i--) {
          const sh = spectatorHornsRef.current[i];
          sh.life -= dt;
          if (sh.life <= 0) {
            spectatorHornsRef.current.splice(i, 1);
            continue;
          }
          const alpha = Math.min(1, sh.life * 2);
          ctx.globalAlpha = alpha;
          const txt = `🎺 观众 ${sh.name}：哔滋...`;
          ctx.font = 'bold 11px system-ui, sans-serif';
          const tw = ctx.measureText(txt).width + 14;
          const bx = snap.width - tw - 12;
          ctx.fillStyle = 'rgba(24, 24, 27, 0.82)';
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, 20, 5);
          ctx.fill();
          ctx.strokeStyle = sh.color;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'left';
          ctx.fillText(txt, bx + 7, by + 13.5);
          by += 24;
        }
        ctx.restore();
      }

      // 8. Poison Gas Overlay + 5s Border Tick Warning
      if (!snap.poison.active && snap.poison.warningSec > 0 && snap.poison.warningSec <= 5) {
        if (!poisonWarnPlayedRef.current) {
          poisonWarnPlayedRef.current = true;
          sfx.playPoisonWarning();
        }
        ctx.save();
        const pulseAlpha = 0.25 + Math.abs(Math.sin(now * 0.008)) * 0.35;
        ctx.strokeStyle = `rgba(22, 163, 74, ${pulseAlpha.toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(2, 2, snap.width - 4, snap.height - 4);
        ctx.restore();
      }
      if (snap.poison.active || snap.poison.warningSec <= 5) {
        ctx.save();
        if (snap.poison.active) {
          ctx.beginPath();
          ctx.rect(0, 0, snap.width, snap.height);
          ctx.arc(
            snap.poison.centerX,
            snap.poison.centerY,
            Math.max(0, snap.poison.currentRadius),
            0,
            Math.PI * 2,
            true,
          );
          ctx.fillStyle = 'rgba(22, 163, 74, 0.24)';
          ctx.fill('evenodd');
        }

        ctx.strokeStyle = snap.poison.active ? '#16A34A' : 'rgba(22, 163, 74, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(
          snap.poison.centerX,
          snap.poison.centerY,
          Math.max(2, snap.poison.currentRadius),
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.restore();
      }

      // 9. Client Ring Effects, Particles, Floating Texts (capped + swap-pop removal)
      const rings = ringsRef.current;
      if (rings.length > MAX_RINGS) rings.splice(0, rings.length - MAX_RINGS);
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life -= dt;
        if (r.life <= 0) {
          rings[i] = rings[rings.length - 1];
          rings.pop();
          continue;
        }
        const prog = 1 - r.life / r.maxLife;
        ctx.save();
        ctx.globalAlpha = 1 - prog;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 3.5 * (1 - prog * 0.6);
        ctx.beginPath();
        ctx.arc(r.x, r.y, 6 + r.maxRadius * prog, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const particles = particlesRef.current;
      if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particles[i] = particles[particles.length - 1];
          particles.pop();
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const damp = Math.pow(0.92, dt * 60);
        p.vx *= damp;
        p.vy *= damp;
        ctx.save();
        ctx.globalAlpha = p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        ctx.restore();
      }

      const floats = floatsRef.current;
      if (floats.length > MAX_FLOATS) floats.splice(0, floats.length - MAX_FLOATS);
      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        f.life -= dt;
        if (f.life <= 0) {
          floats[i] = floats[floats.length - 1];
          floats.pop();
          continue;
        }
        f.y -= 26 * dt;
        ctx.save();
        ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.strokeText(f.text, f.x, f.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
        ctx.restore();
      }
    };

    if (!document.hidden) {
      rafId = requestAnimationFrame(render);
    }
    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const snap = displaySnapRef.current;
    const selectCb = onSelectTankRef.current;
    if (!canvas || !snap || !selectCb) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || snap.width <= 0 || snap.height <= 0) return;

    const maze = MAZE_BY_ID[snap.mazeId];
    const layout = maze ? computeBoardViewport(maze) : null;
    const contentW = layout?.totalWidth ?? snap.width;
    const contentH = layout?.totalHeight ?? snap.height;
    const boxAspect = rect.width / rect.height;
    const contentAspect = contentW / contentH;
    let drawW = rect.width;
    let drawH = rect.height;
    let offsetX = 0;
    let offsetY = 0;
    if (boxAspect > contentAspect) {
      drawW = rect.height * contentAspect;
      offsetX = (rect.width - drawW) / 2;
    } else if (boxAspect < contentAspect) {
      drawH = rect.width / contentAspect;
      offsetY = (rect.height - drawH) / 2;
    }

    const relX = e.clientX - rect.left - offsetX;
    const relY = e.clientY - rect.top - offsetY;
    if (relX < 0 || relX > drawW || relY < 0 || relY > drawH) {
      return;
    }

    const lx = (relX / drawW) * contentW - (layout?.offsetX ?? 0);
    const ly = (relY / drawH) * contentH - (layout?.offsetY ?? 0);

    let hitId: string | null = null;
    let bestDist = 28;
    for (const t of snap.tanks) {
      if (!t.alive) continue;
      const d = Math.hypot(t.x - lx, t.y - ly);
      if (d < bestDist) {
        bestDist = d;
        hitId = t.id;
      }
    }
    selectCb(hitId === focusedTankIdRef.current ? null : hitId);
  };

  return (
    <div className="arena-frame">
      <canvas
        ref={canvasRef}
        className="arena-canvas"
        onClick={handleCanvasClick}
        style={{ cursor: onSelectTank ? 'pointer' : 'default' }}
        title="点击任意坦克可高亮追踪观察其行为"
      />
    </div>
  );
};

export const BattleArena = React.memo(BattleArenaInner);

function drawTank(
  ctx: CanvasRenderingContext2D,
  t: TankSnap,
  pt: TankSnap | undefined,
  alpha: number,
  isSelf: boolean,
  isTeammate: boolean,
  isFocused: boolean,
  inPoison: boolean,
  elapsedSec: number,
  now: number,
  hpTrailRatio?: number,
  isBounty = false,
): void {
  const x = pt ? lerp(pt.x, t.x, alpha) : t.x;
  const y = pt ? lerp(pt.y, t.y, alpha) : t.y;
  const bodyAngle = pt ? lerpAngle(pt.angle, t.angle, alpha) : t.angle;
  const turretAngle = pt ? lerpAngle(pt.turretAngle, t.turretAngle, alpha) : t.turretAngle;
  const isHitFlash = t.lastHitAge < 0.11;
  const recoil = t.lastFireAge < 0.14 ? (1 - t.lastFireAge / 0.14) * 4.5 : 0;

  ctx.save();

  // 0. EMP Field subtle aura underneath tank
  if (t.empFieldActive) {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 182, 212, 0.06)';
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 0b. Armed Pulse Core / Emergency Resupply tactical buff halo
  if (t.pulseCoreArmed) {
    ctx.save();
    ctx.strokeStyle = 'rgba(124, 58, 237, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (t.resupplyBuffActive) {
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 119, 6, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 4.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();
  }
  if (t.activeOrder) {
    const orderMeta = COMMANDER_ORDER_META[t.activeOrder];
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
    ctx.save();
    ctx.strokeStyle = orderMeta.color;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.72 + 0.25 * pulse;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 9 + pulse * 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.94;
    ctx.font = 'bold 10px system-ui, sans-serif';
    const badgeTxt = `指令·${orderMeta.shortLabel}`;
    const bw = ctx.measureText(badgeTxt).width + 8;
    ctx.fillStyle = orderMeta.color;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y - t.radius - 31, bw, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(badgeTxt, x, y - t.radius - 21);
    ctx.restore();
  }
  if (isBounty) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.014);
    ctx.save();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 12 + pulse * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const topY = t.activeOrder ? y - t.radius - 46 : y - t.radius - 31;
    const tag = '🎯 通缉';
    ctx.font = 'bold 10px system-ui, sans-serif';
    const bw = ctx.measureText(tag).width + 8;
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, topY, bw, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.textAlign = 'center';
    ctx.fillText(tag, x, topY + 10.5);
    ctx.restore();
  }

  // 1. Directional dash afterimage streaks (behind hull)
  if (t.dashActive) {
    for (let step = 1; step <= 2; step++) {
      ctx.save();
      ctx.globalAlpha = step === 1 ? 0.32 : 0.16;
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(
        x - Math.cos(bodyAngle) * (8 * step),
        y - Math.sin(bodyAngle) * (8 * step),
        t.radius * (0.9 - step * 0.12),
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Tank Chassis & Turret (Optical Camo ONLY dims body/turret, never identity or status!)
  ctx.save();
  if (t.cloaked) {
    ctx.globalAlpha = 0.38;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bodyAngle);

  // Dark treads
  ctx.fillStyle = '#26292E';
  ctx.beginPath();
  ctx.roundRect(-13, -13, 26, 5, 2);
  ctx.roundRect(-13, 8, 26, 5, 2);
  ctx.fill();

  // Tank body
  ctx.fillStyle = isHitFlash ? '#FFFFFF' : t.color;
  ctx.strokeStyle = '#1E2126';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-11, -9.5, 22, 19, 4);
  ctx.fill();
  ctx.stroke();

  // Optical camo subtle horizontal scanlines
  if (t.cloaked) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1;
    for (let sy = -6; sy <= 6; sy += 4) {
      ctx.beginPath();
      ctx.moveTo(-9, sy);
      ctx.lineTo(9, sy);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Turret + Barrel (with subtle fire recoil)
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turretAngle);

  ctx.fillStyle = '#26292E';
  ctx.fillRect(2 - recoil, -3.2, 16, 6.4);
  ctx.fillStyle = isHitFlash ? '#FFFFFF' : t.color;
  ctx.fillRect(3 - recoil, -1.8, 13, 3.6);

  // Turret cupola
  ctx.fillStyle = isHitFlash ? '#FFFFFF' : t.color;
  ctx.strokeStyle = '#1E2126';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore(); // end hull alpha block

  // 3. Layered Status Indicators (independent, never mutually exclusive)
  if (t.invulnerable) {
    ctx.save();
    ctx.strokeStyle = '#2563EB';
    ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 7 + Math.sin(now * 0.028) * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  if (t.frenzyActive || t.frenzyPending) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-now * (t.frenzyActive ? 0.008 : 0.003));
    ctx.strokeStyle = t.frenzyActive ? '#EC4899' : 'rgba(236, 72, 153, 0.55)';
    ctx.lineWidth = t.frenzyActive ? 2.4 : 1.5;
    ctx.setLineDash(t.frenzyActive ? [6, 3] : [3, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, t.radius + (t.invulnerable ? 11.5 : 5.5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (t.orbitShieldAngle !== null && t.orbitShieldAngle !== undefined) {
    ctx.save();
    const ang = t.orbitShieldAngle;
    // Faint full 360° perimeter makes it clear the rotating shield blocks from ALL directions
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.34)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    // Bright rotating energy arc accent
    ctx.strokeStyle = '#EA580C';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 7, ang - 0.75, ang + 0.75);
    ctx.stroke();
    ctx.strokeStyle = '#FED7AA';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 7, ang - 0.65, ang + 0.65);
    ctx.stroke();
    ctx.restore();
  }

  if (t.overhealShield && t.overhealShield > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (t.silenced) {
    ctx.save();
    ctx.fillStyle = '#0891B2';
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚡哑火', x, y - 36);
    ctx.restore();
  }

  if (inPoison) {
    ctx.save();
    ctx.strokeStyle = 'rgba(22, 163, 74, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Identity Layer (always full alpha, drawn last for instant readability)
  // Self subtle ring + opening 0.85s converging lock-in brackets
  if (isSelf) {
    ctx.save();
    ctx.strokeStyle = '#D9440D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, t.radius + 5.5, 0, Math.PI * 2);
    ctx.stroke();

    if (elapsedSec < 0.85) {
      const p = Math.min(1, elapsedSec / 0.85);
      const boxR = lerp(t.radius + 26, t.radius + 9, 1 - Math.pow(1 - p, 3));
      const arm = 7;
      ctx.strokeStyle = '#D9440D';
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 1 - p * 0.45;
      ctx.beginPath();
      // TL, TR, BL, BR corner brackets
      ctx.moveTo(x - boxR, y - boxR + arm); ctx.lineTo(x - boxR, y - boxR); ctx.lineTo(x - boxR + arm, y - boxR);
      ctx.moveTo(x + boxR - arm, y - boxR); ctx.lineTo(x + boxR, y - boxR); ctx.lineTo(x + boxR, y - boxR + arm);
      ctx.moveTo(x - boxR, y + boxR - arm); ctx.lineTo(x - boxR, y + boxR); ctx.lineTo(x - boxR + arm, y + boxR);
      ctx.moveTo(x + boxR - arm, y + boxR); ctx.lineTo(x + boxR, y + boxR); ctx.lineTo(x + boxR, y + boxR - arm);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Focused tank animated corner reticle
  if (isFocused) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(now * 0.0022);
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, t.radius + 11.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Nameplate + Self/Teammate chevron marker
  ctx.save();
  ctx.font = isSelf ? 'bold 11.5px sans-serif' : 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(244, 243, 238, 0.94)';
  const labelText = isSelf ? `▼ ${t.name}` : isTeammate ? `▽ ${t.name}` : t.name;
  ctx.strokeText(labelText, x, y - 25);
  ctx.fillStyle = isSelf ? '#B91C1C' : isTeammate ? '#1D4ED8' : '#18181B';
  ctx.fillText(labelText, x, y - 25);

  // Clean numeric HP bar (with Regen shimmer & Unyielding 1 HP pin)
  const barW = 36;
  const barH = 5;
  const barX = x - barW / 2;
  const barY = y - 20;
  const hpRatio = Math.max(0, Math.min(1, t.hp / t.maxHp));

  ctx.fillStyle = 'rgba(24, 24, 27, 0.86)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
  if (typeof hpTrailRatio === 'number' && hpTrailRatio > hpRatio + 0.01) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(barX, barY, barW * Math.min(1, hpTrailRatio), barH);
  }
  ctx.fillStyle = inPoison
    ? '#16A34A'
    : hpRatio > 0.5
      ? '#10B981'
      : hpRatio > 0.25
        ? '#F59E0B'
        : '#EF4444';
  ctx.fillRect(barX, barY, barW * hpRatio, barH);

  // Regen active shimmer bar overlay (green highlight on right edge of HP bar)
  if (t.regenActive && hpRatio < 1) {
    const shimmerW = Math.min(barW * (1 - hpRatio), 5);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.fillRect(barX + barW * hpRatio, barY, shimmerW, barH);
  }

  // Overheal Siphon shield strip above HP bar
  if (t.overhealShield && t.overhealShield > 0) {
    const shRatio = Math.min(1, t.overhealShield / 35);
    ctx.fillStyle = '#34D399';
    ctx.fillRect(barX, barY - 2.5, barW * shRatio, 2);
  }

  // Unyielding Bastion bold "1 HP" pin
  if (t.invulnerable) {
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x - 15, y - 41, 30, 12, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1D4ED8';
    ctx.font = 'bold 9.5px ui-monospace, monospace';
    ctx.fillText('1 HP', x, y - 32);
  }
  ctx.restore();

  ctx.restore();
}
