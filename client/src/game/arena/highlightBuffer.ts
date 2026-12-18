import type { BattleSnapshot } from '@tank-war/shared';

export interface HighlightFrame {
  elapsedSec: number;
  mazeId: number;
  width: number;
  height: number;
  destroyedWallIds: string[];
  tanks: BattleSnapshot['tanks'];
  bullets: BattleSnapshot['bullets'];
  canisters?: BattleSnapshot['canisters'];
  mines?: BattleSnapshot['mines'];
  turrets?: BattleSnapshot['turrets'];
  poison: BattleSnapshot['poison'];
  bountyTargetId?: string;
  finalKillTrace?: BattleSnapshot['finalKillTrace'];
}

const MAX_BUFFER_FRAMES = 90; // ~6.0s at 15Hz

class HighlightRingBuffer {
  private round = 0;
  private frames: HighlightFrame[] = [];
  private ingestCounter = 0;

  reset(nextRound?: number): void {
    this.round = nextRound ?? 0;
    this.frames = [];
    this.ingestCounter = 0;
  }

  ingest(snapshot: BattleSnapshot): void {
    if (snapshot.round !== this.round) {
      this.round = snapshot.round;
      this.frames = [];
      this.ingestCounter = 0;
    }
    this.ingestCounter++;
    // Record at 15Hz (every 2nd tick) plus always record post-battle frames or final kill trace
    if (this.ingestCounter % 2 !== 0 && !snapshot.finalKillTrace && !snapshot.postBattleBanner) {
      return;
    }
    // Avoid duplicate elapsedSec timestamps during linger once we already have 2 linger frames
    const last = this.frames[this.frames.length - 1];
    if (last && last.elapsedSec === snapshot.elapsedSec && snapshot.postBattleBanner) {
      const prev2 = this.frames[this.frames.length - 2];
      if (prev2 && prev2.elapsedSec === snapshot.elapsedSec) return;
    }

    this.frames.push({
      elapsedSec: snapshot.elapsedSec,
      mazeId: snapshot.mazeId,
      width: snapshot.width,
      height: snapshot.height,
      destroyedWallIds: [...snapshot.destroyedWallIds],
      tanks: snapshot.tanks.map((t) => ({ ...t })),
      bullets: snapshot.bullets.map((b) => ({ ...b })),
      canisters: snapshot.canisters?.map((c) => ({ ...c })),
      mines: snapshot.mines?.map((m) => ({ ...m })),
      turrets: snapshot.turrets?.map((tr) => ({ ...tr })),
      poison: { ...snapshot.poison },
      bountyTargetId: snapshot.bountyTargetId,
      finalKillTrace: snapshot.finalKillTrace,
    });
    if (this.frames.length > MAX_BUFFER_FRAMES) {
      this.frames.splice(0, this.frames.length - MAX_BUFFER_FRAMES);
    }
  }

  extractClip(round: number, targetSec: number, windowSec = 3.0): HighlightFrame[] {
    if (this.round !== round || this.frames.length < 6) return [];
    const startSec = Math.max(0, targetSec - windowSec * 0.8);
    const endSec = targetSec + windowSec * 0.25;
    const sliced = this.frames.filter(
      (f) => f.elapsedSec >= startSec - 0.15 && f.elapsedSec <= endSec + 0.15,
    );
    if (sliced.length < 6) {
      // F4: Never substitute unrelated end-of-round frames when the target moment has aged out of the ring buffer!
      return [];
    }
    const coversTarget = sliced.some((f) => Math.abs(f.elapsedSec - targetSec) <= 1.2);
    if (!coversTarget) return [];
    return sliced;
  }
}

export const highlightBuffer = new HighlightRingBuffer();
