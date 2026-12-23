import type { BattleSnapshot, RoomStatePayload } from '@tank-war/shared';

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

// Nearby deaths share immutable public frames. Each of the eight tanks can die only once.
export class HighlightRingBuffer {
  private match = '';
  private round = 0;
  private seq = -1;
  private recent: HighlightFrame[] = [];
  private clips = new Map<number, HighlightFrame[]>();
  private settled = false;

  reset(round = 0, match = '') {
    this.match = match;
    this.round = round;
    this.seq = -1;
    this.recent = [];
    this.clips.clear();
    this.settled = false;
  }

  sync(room: RoomStatePayload) {
    const match = room.matchId ?? room.roomCode;
    if (this.match !== match || room.phase === 'lobby') this.reset(0, match);
    if (room.phase === 'battle' && this.round !== room.round) this.reset(room.round, match);
    const summary = room.lastRoundSummary;
    if (summary?.round !== this.round || this.settled) return;
    this.settled = true;
    this.recent = [];
    for (const ts of this.clips.keys()) {
      if (ts !== summary.highlight?.timestampSec) this.clips.delete(ts);
    }
  }

  ingest(snapshot: BattleSnapshot) {
    if (snapshot.round < this.round) return;
    if (snapshot.round > this.round) this.reset(snapshot.round, this.match);
    if (this.settled || snapshot.seq <= this.seq) return;
    this.seq = snapshot.seq;
    const time = snapshot.elapsedSec;
    const death = snapshot.vfx.some(event => event.type === 'kill');
    if (!death && (snapshot.seq % 2 || snapshot.postBattleBanner)) return;
    const frame: HighlightFrame = {
      elapsedSec: time, mazeId: snapshot.mazeId, width: snapshot.width, height: snapshot.height,
      destroyedWallIds: snapshot.destroyedWallIds,
      tanks: snapshot.tanks, bullets: snapshot.bullets, canisters: snapshot.canisters,
      mines: snapshot.mines, turrets: snapshot.turrets, poison: snapshot.poison,
      bountyTargetId: snapshot.bountyTargetId, finalKillTrace: snapshot.finalKillTrace,
    };
    this.recent.push(frame);
    while (this.recent.length > 48 || time - this.recent[0].elapsedSec > 2.401) {
      this.recent.shift();
    }
    for (const [ts, clip] of this.clips) {
      if (time - ts <= 0.601 && clip.length < 60) clip.push(frame);
    }
    if (death && !this.clips.has(time) && this.clips.size < 8) {
      this.clips.set(time, this.recent.slice());
    }
  }

  extractClip(round: number, targetSec: number): HighlightFrame[] {
    const clip = this.clips.get(targetSec);
    if (round !== this.round || !clip || clip.length < 4) return [];
    if (clip.some((frame, i) => i && frame.elapsedSec - clip[i-1].elapsedSec > 0.35)) return [];
    return clip;
  }
}

export const highlightBuffer = new HighlightRingBuffer();
