import React, { useEffect, useRef, useState } from 'react';
import {
  ARENA_RULE_META,
  getBattleEventSchedule,
  type BattleSnapshot,
  type RoomStatePayload,
} from '@tank-war/shared';
import { Bell, Megaphone, Volume2, VolumeX } from 'lucide-react';
import { Slider } from '@base-ui/react/slider';
import clsx from 'clsx';
import { sfx } from '../sfx';
import { RulesButton } from './RulesButton';
import { BlueprintPopover } from './ui/BlueprintOverlay';

interface MatchTopBarProps {
  room: RoomStatePayload;
  battleSnap?: BattleSnapshot | null;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/**
 * Centered persistent match header (Section 3.1):
 * Displays Round · Phase · MM:SS, 1-line nearest upcoming event, and deduplicated 3-2-1 metallic bell.
 */
export const MatchTopBar: React.FC<MatchTopBarProps> = ({ room, battleSnap }) => {
  const computeSecs = () => Math.ceil(Math.max(0, room.phaseEndsAt - Date.now()) / 1000);
  const [secsLeft, setSecsLeft] = useState<number>(computeSecs);
  const [muted, setMuted] = useState(() => sfx.isMuted());
  const [hornMuted, setHornMuted] = useState(() => sfx.isHornMuted());
  const [bellVol, setBellVol] = useState(() => sfx.getBellVolume());
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);

  // Deduplicate bell strikes per `${matchId}:${round}:${sec}` across redraws/reconnects/tab resume
  const rungKeysRef = useRef<Set<string>>(new Set());
  const prevSecRef = useRef<number | null>(null);
  const wasHiddenRef = useRef(false);
  const centerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return sfx.subscribe(() => {
      setMuted(sfx.isMuted());
      setHornMuted(sfx.isHornMuted());
      setBellVol(sfx.getBellVolume());
    });
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const next = Math.ceil(Math.max(0, room.phaseEndsAt - Date.now()) / 1000);
      setSecsLeft((cur) => (cur === next ? cur : next));
    };
    updateClock();
    const id = window.setInterval(updateClock, 200);
    return () => window.clearInterval(id);
  }, [room.phase, room.phaseEndsAt, room.round]);

  // Reset prevSec when round or phase changes (do NOT ring retroactively on reconnect at 0.4s!)
  useEffect(() => {
    prevSecRef.current = null;
  }, [room.matchId, room.round, room.phase]);

  // 3-2-1 Prep Bell Trigger (Section 3.1) — WAAPI pulse synced to the exact audio frame
  useEffect(() => {
    if (room.phase !== 'prep') return;

    const rawLeftMs = Math.max(0, room.phaseEndsAt - Date.now());
    const keyPrefix = `${room.matchId ?? room.roomCode}:${room.round}`;
    if (wasHiddenRef.current) {
      // Returning from background tab: sync without catching up missed bells
      wasHiddenRef.current = false;
      prevSecRef.current = secsLeft;
      return;
    }

    // Reconnect guard: if remaining is already < 1s on mount/initial sync, do not retroactively ring 1
    if (prevSecRef.current === null && rawLeftMs < 700) {
      prevSecRef.current = secsLeft;
      return;
    }

    if (secsLeft === 3 || secsLeft === 2 || secsLeft === 1) {
      const bellKey = `${keyPrefix}:${secsLeft}`;
      if (!rungKeysRef.current.has(bellKey)) {
        rungKeysRef.current.add(bellKey);
        if (!sfx.isMuted()) {
          sfx.playPrepBell(secsLeft);
        }
        const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
        if (!reduced && centerRef.current && typeof centerRef.current.animate === 'function') {
          centerRef.current.animate(
            [
              { transform: 'scale(1)' },
              { transform: 'scale(1.06)', offset: 0.25 },
              { transform: 'scale(1)' },
            ],
            { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
          );
        }
      }
    }
    prevSecRef.current = secsLeft;
  }, [room.phase, room.matchId, room.roomCode, room.round, room.phaseEndsAt, secsLeft]);

  const poisonActive = Boolean(room.phase === 'battle' && battleSnap?.poison?.active);

  const stageLabel =
    room.phase === 'prep'
      ? room.prepFastStartLocked
        ? '即将开战'
        : '整备'
      : room.phase === 'battle'
        ? poisonActive
          ? '缩圈中'
          : '交战'
        : room.phase === 'round_end'
          ? '结算'
          : '对局';

  // Nearest 1 upcoming event subtitle (never cluttering header)
  const nextEventText = (() => {
    if (room.phase === 'prep') {
      if (room.prepFastStartLocked) {
        return `全员准备就绪 · ${Math.max(1, secsLeft)} 秒后同步开战`;
      }
      if (room.nextArena) return `${room.nextArena.mazeName} · ${room.nextArena.ruleName}`;
      return '调整十维加点与坦克大脑策略';
    }
    if (room.phase === 'battle') {
      if (poisonActive) {
        const dps = Math.round(battleSnap?.poison?.dps ?? 8);
        return `毒圈收缩中 · 圈外 ${dps} HP/s`;
      }
      const aliveCount = Math.max(
        2,
        room.config.mode === 'team'
          ? room.teams.filter((t) => t.aliveInMatch).length
          : room.players.filter((p) => p.aliveInMatch).length,
      );
      const sched = getBattleEventSchedule(room.round, room.config.mode, aliveCount);
      const elapsed = battleSnap?.elapsedSec ?? 0;
      const poisonWarn = battleSnap?.poison?.warningSec ?? Math.max(0, Math.ceil(sched.poisonStartSec - elapsed));
      const candidates: Array<{ sec: number; label: string }> = [];
      if (elapsed < sched.firstNormalSec) {
        candidates.push({ sec: Math.ceil(sched.firstNormalSec - elapsed), label: '距首个打卡点' });
      }
      if (elapsed < sched.goldenSec) {
        candidates.push({ sec: Math.ceil(sched.goldenSec - elapsed), label: '距黄金打卡点' });
      }
      if (poisonWarn > 0) {
        candidates.push({ sec: poisonWarn, label: '距缩圈' });
      }
      candidates.sort((a, b) => a.sec - b.sec);
      if (candidates.length > 0) {
        return `${candidates[0].label} ${candidates[0].sec} 秒`;
      }
      return '全力激战中';
    }
    if (room.phase === 'round_end') {
      return room.nextArena
        ? `下一张地图：${room.nextArena.mazeName}（${room.nextArena.ruleName}）`
        : '本局终局结算中…';
    }
    return '';
  })();

  const isBellWindow = room.phase === 'prep' && secsLeft > 0 && secsLeft <= 3;

  // F4: During round_end, keep left map chip showing the JUST-SETTLED map (never conflating with nextArena!)
  const activeMapChipText = (() => {
    if (room.phase === 'round_end' && room.lastRoundSummary) {
      const ruleName = room.lastRoundSummary.arenaRuleId
        ? ARENA_RULE_META[room.lastRoundSummary.arenaRuleId]?.name
        : undefined;
      return ruleName
        ? `本轮：${room.lastRoundSummary.mazeName} · ${ruleName}`
        : `本轮：${room.lastRoundSummary.mazeName}`;
    }
    if (room.phase === 'battle' && battleSnap) {
      const ruleName = battleSnap.arenaRuleId
        ? ARENA_RULE_META[battleSnap.arenaRuleId]?.name
        : undefined;
      return ruleName ? `${battleSnap.mazeName} · ${ruleName}` : battleSnap.mazeName;
    }
    if (room.nextArena) {
      return `${room.nextArena.mazeName} · ${room.nextArena.ruleName}`;
    }
    return null;
  })();

  return (
    <header className="match-topbar" aria-label="对局阶段顶栏">
      <div className="match-topbar-left">
        <span className="match-room-tag mono-num">#{room.roomCode}</span>
        {activeMapChipText && <span className="match-map-chip">{activeMapChipText}</span>}
      </div>

      <div
        ref={centerRef}
        className={clsx('match-topbar-center', {
          'bell-urgent': isBellWindow,
          poison: poisonActive,
        })}
      >
        <div className="match-clock-row mono-num">
          <span className="match-round-label">第 {room.round} 回合</span>
          <span className="match-dot">·</span>
          <span className="match-stage-pill">{stageLabel}</span>
          <span className="match-dot">·</span>
          <span className={clsx('match-clock-num', { urgent: isBellWindow })}>
            {formatClock(secsLeft)}
          </span>
        </div>
        {nextEventText && <div className="match-next-event">{nextEventText}</div>}
      </div>

      <div className="match-topbar-right">
        <BlueprintPopover
          open={audioMenuOpen}
          onOpenChange={setAudioMenuOpen}
          side="bottom"
          align="end"
          sideOffset={8}
          popupClassName="bell-audio-popover"
          trigger={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              title="音效与倒计时钟声设置 (M 静音)"
              aria-label="音效与倒计时钟声设置"
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
          }
        >
          <div className="bell-pop-row">
            <span>全局音效</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMuted(sfx.toggleMute())}
            >
              {muted ? '已静音（点击开启）' : '开启中（点击静音）'}
            </button>
          </div>
          <div className="bell-pop-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Megaphone size={12} /> 坦克喇叭
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setHornMuted(sfx.toggleHornMute())}
            >
              {hornMuted ? '已静音（点击开启）' : '开启中（点击静音）'}
            </button>
          </div>
          <div className="bell-pop-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Bell size={12} /> 3秒钟声音量
            </span>
            <span className="mono-num">{Math.round(bellVol * 100)}%</span>
          </div>
          <Slider.Root
            className="bp-slider-root"
            min={0}
            max={100}
            value={Math.round(bellVol * 100)}
            onValueChange={(val) => {
              const num = Array.isArray(val) ? val[0] : val;
              setBellVol(sfx.setBellVolume(num / 100));
            }}
            onValueCommitted={() => {
              if (!sfx.isMuted()) sfx.previewPrepBell();
            }}
          >
            <Slider.Control className="bp-slider-control">
              <Slider.Track className="bp-slider-track">
                <Slider.Indicator className="bp-slider-indicator" />
                <Slider.Thumb className="bp-slider-thumb" aria-label="3秒钟声音量" />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={() => {
              sfx.previewPrepBell();
            }}
          >
            试听倒计时钟声
          </button>
        </BlueprintPopover>
        <RulesButton />
      </div>
    </header>
  );
};
