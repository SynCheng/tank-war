import type { CommanderOrderId, HornVariant, VfxEvent, VfxType } from '@tank-war/shared';
import { safeLocalGet, safeLocalSet } from './storage';

type SoundListener = () => void;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private listeners = new Set<SoundListener>();
  private unlockBound = false;
  private muted = safeLocalGet('tankwar_muted') === '1';
  private hornMuted = safeLocalGet('tankwar_horn_muted') === '1';
  private bellVolume: number = (() => {
    const raw = safeLocalGet('tankwar_bell_vol');
    const n = raw !== null ? Number(raw) : 0.75;
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.75;
  })();
  private activeHornVoices = 0;
  private lastPlayed = new Map<string, number>();
  private duckUntilMs = 0;

  constructor() {
    this.bindAutoUnlock();
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  subscribe(listener: SoundListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  isHornMuted(): boolean {
    return this.hornMuted;
  }

  getBellVolume(): number {
    return this.bellVolume;
  }

  setBellVolume(vol: number): number {
    this.bellVolume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.75));
    safeLocalSet('tankwar_bell_vol', String(this.bellVolume));
    this.emitChange();
    return this.bellVolume;
  }

  /**
   * Section 3.1: Crisp metallic bell strike for final 3, 2, 1 prep seconds.
   * Seconds 3 & 2 share the same pitch; second 1 is slightly brighter with longer resonance.
   */
  playPrepBell(second: 3 | 2 | 1, bypassGlobalMute = false): void {
    const ctx = this.ensureCtx(bypassGlobalMute);
    if (!ctx || this.bellVolume <= 0.01) return;
    const t = ctx.currentTime;
    const isFinal = second === 1;
    const baseFreq = isFinal ? 987.77 : 783.99; // B5 for final, G5 for 3 & 2
    const partials = isFinal
      ? [
          { mult: 1.0, gain: 0.22, decay: 0.62 },
          { mult: 2.01, gain: 0.11, decay: 0.36 },
          { mult: 2.98, gain: 0.06, decay: 0.2 },
        ]
      : [
          { mult: 1.0, gain: 0.18, decay: 0.38 },
          { mult: 2.02, gain: 0.09, decay: 0.22 },
          { mult: 3.01, gain: 0.05, decay: 0.14 },
        ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * p.mult, t);
      const peak = p.gain * this.bellVolume;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + p.decay + 0.02);
    }
  }

  /** Preview countdown bell without changing global mute preference (F6) */
  previewPrepBell(): void {
    this.playPrepBell(1, true);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    safeLocalSet('tankwar_muted', this.muted ? '1' : '0');
    this.emitChange();
    return this.muted;
  }

  toggleHornMute(): boolean {
    this.hornMuted = !this.hornMuted;
    safeLocalSet('tankwar_horn_muted', this.hornMuted ? '1' : '0');
    this.emitChange();
    return this.hornMuted;
  }

  private ensureCtx(bypassMute = false): AudioContext | null {
    if (this.muted && !bypassMute) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private throttle(key: string, minMs: number, priority = false): boolean {
    const now = performance.now();
    const effectiveMin = priority ? Math.min(20, Math.round(minMs * 0.25)) : minMs;
    const prev = this.lastPlayed.get(key) ?? 0;
    if (now - prev < effectiveMin) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  playVfx(type: VfxType, opts?: { priority?: boolean; subKind?: VfxEvent['subKind'] }): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const prio = Boolean(opts?.priority);
    const subKind = opts?.subKind;
    const t = ctx.currentTime;
    const nowMs = performance.now();
    if ((type === 'kill' || type === 'shield_pop') && prio) {
      this.duckUntilMs = Math.max(this.duckUntilMs, nowMs + 180);
    }
    const volScale = prio ? 1.0 : nowMs < this.duckUntilMs ? 0.34 : 0.56;
    switch (type) {
      case 'fire': {
        if (!this.throttle('fire', 55, prio)) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190, t);
        osc.frequency.exponentialRampToValueAtTime(55, t + 0.08);
        gain.gain.setValueAtTime((prio ? 0.12 : 0.095) * volScale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.095);
        break;
      }
      case 'hit': {
        if (!this.throttle('hit', 42, prio)) return;
        // Crisp short metallic armor ping
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640 + Math.random() * 90, t);
        osc.frequency.exponentialRampToValueAtTime(280, t + 0.045);
        gain.gain.setValueAtTime(0.085 * volScale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.055);
        break;
      }
      case 'ricochet': {
        if (!this.throttle('ricochet', 45, prio)) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880 + Math.random() * 240, t);
        osc.frequency.exponentialRampToValueAtTime(420, t + 0.055);
        gain.gain.setValueAtTime(0.06 * volScale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.065);
        break;
      }
      case 'explosion': {
        if (!this.throttle('explosion', 85, prio)) return;
        this.playNoiseBurst(ctx, 0.17, 0.14 * volScale, 210);
        break;
      }
      case 'wall_break': {
        if (!this.throttle('wall_break', 90, prio)) return;
        // Distinct dual-layer masonry crack + low rubble crumble
        this.playNoiseBurst(ctx, 0.08, 0.19 * volScale, 900);
        this.playNoiseBurst(ctx, 0.24, 0.17 * volScale, 260);
        break;
      }
      case 'kill': {
        if (!this.throttle('kill', 90, prio)) return;
        this.playNoiseBurst(ctx, 0.28, (prio ? 0.24 : 0.18) * Math.max(0.65, volScale), 180);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = subKind === 'self_kill' ? 'triangle' : 'sawtooth';
        if (subKind === 'self_kill') {
          // Comedic self-ricochet descending warble
          osc.frequency.setValueAtTime(520, t);
          osc.frequency.exponentialRampToValueAtTime(160, t + 0.15);
          osc.frequency.exponentialRampToValueAtTime(260, t + 0.22);
          osc.frequency.exponentialRampToValueAtTime(95, t + 0.34);
          gain.gain.setValueAtTime(0.16, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.37);
        } else {
          osc.frequency.setValueAtTime(140, t);
          osc.frequency.exponentialRampToValueAtTime(40, t + 0.24);
          gain.gain.setValueAtTime((prio ? 0.16 : 0.12) * Math.max(0.65, volScale), t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.26);
        }
        break;
      }
      case 'capture_done': {
        if (subKind === 'golden_capture') {
          this.playChime(ctx, [523.25, 659.25, 783.99, 1046.5], 0.055, 0.14);
        } else {
          this.playChime(ctx, [523.25, 659.25, 783.99], 0.065, 0.12);
        }
        break;
      }
      case 'chest_open': {
        // Mechanical latch click + golden unlock arpeggio
        this.playChime(ctx, [440, 659.25, 880, 1174.66], 0.055, 0.12);
        break;
      }
      case 'shield_pop': {
        // Authoritative bass impact + rising protective chime
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'triangle';
        sub.frequency.setValueAtTime(160, t);
        sub.frequency.exponentialRampToValueAtTime(55, t + 0.18);
        subGain.gain.setValueAtTime(0.16, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        sub.connect(subGain).connect(ctx.destination);
        sub.start(t);
        sub.stop(t + 0.21);

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(980, t + 0.2);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
        break;
      }
      case 'dash': {
        if (!this.throttle('dash', 100)) return;
        // Wind-cut dash sweep
        this.playNoiseBurst(ctx, 0.1, 0.07, 1400);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320, t);
        osc.frequency.exponentialRampToValueAtTime(760, t + 0.09);
        gain.gain.setValueAtTime(0.07, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.11);
        break;
      }
      case 'phantom_dodge': {
        if (!this.throttle('phantom_dodge', 100)) return;
        // Distinct crystalline phase-shift double blip
        this.playChime(ctx, [980, 1480], 0.04, 0.08);
        break;
      }
      case 'crit_hit': {
        if (!this.throttle('crit_hit', 75, prio)) return;
        this.playChime(ctx, [880, 1320], 0.03, 0.09);
        break;
      }
      case 'sniper_beam': {
        if (!this.throttle('sniper_beam', 85, prio)) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1100, t);
        osc.frequency.exponentialRampToValueAtTime(220, t + 0.13);
        gain.gain.setValueAtTime(0.11, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.15);
        break;
      }
      case 'emp_pulse': {
        const isDisrupt = subKind === 'emp_disrupt';
        if (!this.throttle(isDisrupt ? 'emp_disrupt' : 'emp_pulse', isDisrupt ? 95 : 120, prio)) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isDisrupt ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(isDisrupt ? 920 : 620, t);
        osc.frequency.exponentialRampToValueAtTime(isDisrupt ? 340 : 110, t + (isDisrupt ? 0.11 : 0.22));
        gain.gain.setValueAtTime(isDisrupt ? 0.09 : 0.13, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (isDisrupt ? 0.12 : 0.23));
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + (isDisrupt ? 0.13 : 0.24));
        break;
      }
      case 'mine_boom': {
        if (!this.throttle('mine_boom', 90, prio)) return;
        this.playNoiseBurst(ctx, 0.2, 0.17, 190);
        break;
      }
      case 'shield_block': {
        if (!this.throttle('shield_block', 90, prio)) return;
        this.playChime(ctx, [520, 780], 0.035, 0.09);
        break;
      }
      case 'turret_deploy': {
        if (!this.throttle('turret_deploy', 120, prio)) return;
        this.playChime(ctx, [330, 440, 587], 0.04, 0.07);
        break;
      }
      case 'lifesteal': {
        if (!this.throttle('lifesteal', 110, prio)) return;
        this.playChime(ctx, [494, 659], 0.04, 0.07);
        break;
      }
      case 'wall_absorb': {
        if (!this.throttle('wall_absorb', 70, prio)) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240, t);
        osc.frequency.exponentialRampToValueAtTime(95, t + 0.09);
        gain.gain.setValueAtTime(0.08 * volScale, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.11);
        break;
      }
      case 'overload_blast': {
        if (!this.throttle('overload_blast', 120, prio)) return;
        this.playNoiseBurst(ctx, 0.24, 0.18 * Math.max(0.7, volScale), 260);
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(320, t);
        osc.frequency.exponentialRampToValueAtTime(72, t + 0.22);
        gain.gain.setValueAtTime(0.11 * Math.max(0.7, volScale), t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
        break;
      }
    }
  }

  playPoisonWarning(): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('poison_warn', 1500)) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.linearRampToValueAtTime(155, t + 0.26);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private playChime(ctx: AudioContext, freqs: number[], step: number, vol: number): void {
    const base = ctx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const st = base + idx * step;
      osc.frequency.setValueAtTime(f, st);
      gain.gain.setValueAtTime(vol, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(st);
      osc.stop(st + 0.24);
    });
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuf && this.noiseBuf.sampleRate === ctx.sampleRate) {
      return this.noiseBuf;
    }
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = buf;
    return buf;
  }

  private playNoiseBurst(ctx: AudioContext, duration: number, vol: number, filterFreq: number): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(ctx.currentTime, 0, duration);
  }

  playUiTick(isUp = true): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('ui_tick', 28)) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isUp ? 520 : 410, t);
    osc.frequency.exponentialRampToValueAtTime(isUp ? 680 : 300, t + 0.045);
    gain.gain.setValueAtTime(0.045, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  playBadgeUnlock(tier: 'bronze' | 'silver' | 'hof'): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (tier === 'bronze') {
      this.playChime(ctx, [440, 554.37], 0.065, 0.09);
    } else if (tier === 'silver') {
      this.playChime(ctx, [523.25, 659.25, 783.99], 0.06, 0.10);
    } else {
      // Hall of Fame Purple badge celebratory arpeggio
      this.playChime(ctx, [587.33, 739.99, 880, 1174.66], 0.06, 0.12);
    }
  }

  playCountdownTick(urgent = false): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('cd_tick', 250)) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(urgent ? 880 : 620, t);
    gain.gain.setValueAtTime(urgent ? 0.075 : 0.04, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  playRoundResult(isWin: boolean): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (isWin) {
      this.playChime(ctx, [523.25, 659.25, 783.99, 1046.5], 0.075, 0.11);
    } else {
      this.playChime(ctx, [392.0, 329.63, 261.63], 0.09, 0.085);
    }
  }

  playPortalWarp(priority = false): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('portal_warp', 110)) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.exponentialRampToValueAtTime(980, t + 0.14);
    const vol = priority ? 0.1 : 0.05;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playFragileCrack(priority = false): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('fragile_crack', 80)) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    const vol = priority ? 0.09 : 0.045;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  playHpDrop(hasElimination = false): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.16);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);

    if (hasElimination) {
      const stampAt = t + 0.48;
      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(115, stampAt);
      sub.frequency.exponentialRampToValueAtTime(42, stampAt + 0.24);
      sGain.gain.setValueAtTime(0.11, stampAt);
      sGain.gain.exponentialRampToValueAtTime(0.001, stampAt + 0.25);
      sub.connect(sGain).connect(ctx.destination);
      sub.start(stampAt);
      sub.stop(stampAt + 0.26);
    }
  }

  playCommanderOrder(orderId: CommanderOrderId, priority = true): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle(`order_${orderId}`, 140, priority)) return;
    const notes =
      orderId === 'emergency_retreat'
        ? [587.33, 440, 659.25]
        : orderId === 'all_out_contest'
          ? [523.25, 659.25, 880]
          : [440, 554.37, 739.99];
    this.playChime(ctx, notes, 0.045, priority ? 0.11 : 0.06);
  }

  playHorn(variant: HornVariant, priority = false): void {
    if (this.hornMuted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (this.activeHornVoices >= 2) return;

    const nowMs = performance.now();
    // Never mask urgent hazard / kill cues
    const ducked = nowMs < this.duckUntilMs;
    const vol = (priority ? 0.095 : 0.068) * (ducked ? 0.35 : 1.0);
    const t = ctx.currentTime;
    this.activeHornVoices++;

    const releaseVoice = (delayMs: number) => {
      window.setTimeout(() => {
        this.activeHornVoices = Math.max(0, this.activeHornVoices - 1);
      }, delayMs);
    };

    const playBlast = (startAt: number, dur: number, f1: number, f2: number, level: number) => {
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o1.type = 'sawtooth';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(f1, startAt);
      o2.frequency.setValueAtTime(f2, startAt);
      g.gain.setValueAtTime(0.001, startAt);
      g.gain.linearRampToValueAtTime(level, startAt + 0.015);
      g.gain.setValueAtTime(level, startAt + Math.max(0.02, dur - 0.025));
      g.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
      o1.connect(g);
      o2.connect(g);
      g.connect(ctx.destination);
      o1.start(startAt);
      o2.start(startAt);
      o1.stop(startAt + dur + 0.01);
      o2.stop(startAt + dur + 0.01);
    };

    if (variant === 'normal') {
      playBlast(t, 0.145, 370, 466.16, vol);
      releaseVoice(170);
    } else if (variant === 'double') {
      playBlast(t, 0.085, 415.3, 523.25, vol);
      playBlast(t + 0.115, 0.11, 440, 554.37, vol * 1.05);
      releaseVoice(250);
    } else if (variant === 'glitch') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(165, t + 0.1);
      osc.frequency.setValueAtTime(240, t + 0.11);
      osc.frequency.exponentialRampToValueAtTime(95, t + 0.24);
      g.gain.setValueAtTime(vol * 0.9, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
      releaseVoice(280);
    } else {
      // victory fanfare horn
      playBlast(t, 0.095, 523.25, 659.25, vol);
      playBlast(t + 0.11, 0.095, 659.25, 783.99, vol);
      playBlast(t + 0.22, 0.19, 783.99, 1046.5, vol * 1.12);
      releaseVoice(440);
    }
  }

  playCanisterPrime(priority = false): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('canister_prime', 120, priority)) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.16);
    g.gain.setValueAtTime(priority ? 0.11 : 0.065, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  playCanisterBlast(priority = true): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.throttle('canister_blast', 90, priority)) return;
    this.duckUntilMs = Math.max(this.duckUntilMs, performance.now() + 220);
    this.playNoiseBurst(ctx, 0.28, priority ? 0.24 : 0.16, 175);
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(155, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.26);
    g.gain.setValueAtTime(priority ? 0.16 : 0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  playBountyClaim(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this.playChime(ctx, [587.33, 739.99, 880, 1174.66], 0.055, 0.13);
  }
}

export const sfx = new SoundEngine();
