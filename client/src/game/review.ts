import type { KillCause, RoundSummary, RoomStatePayload } from '@tank-war/shared';
import { MAZE_BY_ID } from '@tank-war/shared';

export const CAUSES: Record<KillCause, string> = {
  direct: '直射', ricochet: '反弹', splash: '高爆溅射', self_ricochet: '自身反弹',
  self_splash: '自身溅射', poison: '毒圈', mine: '感应地雷', turret: '哨戒炮',
  sniper: '狙击光束', hazard: '过载地板', canister: '能量罐',
};

export function personalRound(round: RoundSummary, self: string) {
  for (const p of round.placements) {
    const member = p.memberBreakdowns?.find(m => m.playerId === self);
    if (member || (!p.isTeam && p.id === self)) {
      const stats = member ?? p;
      return { round: round.round, placement: p, stats,
        lost: Math.max(0, p.previousHp - p.remainingHp), gained: stats.pointsTotalGained };
    }
  }
}

export function review(rounds: RoundSummary[], selfId: string) {
  const damage: Partial<Record<KillCause, number>> = {};
  let best: ReturnType<typeof personalRound>;
  let total = 0;
  for (const round of rounds) {
    const me = personalRound(round, selfId);
    if (!me) continue;
    total += me.gained;
    if (!best || me.gained > best.gained ||
      (me.gained === best.gained && me.stats.damageDealt > best.stats.damageDealt)) best = me;
    for (const cause of Object.keys(CAUSES) as KillCause[]) {
      const value = me.stats.damageTakenByCause?.[cause];
      if (value) damage[cause] = (damage[cause] ?? 0) + value;
    }
  }
  const main = (Object.keys(damage) as KillCause[]).sort((a,b) => damage[b]! - damage[a]!)[0];
  return { total, best, main: main ? CAUSES[main] + ' ' + Math.round(damage[main]!) : '—' };
}

export function spawnTip(room: RoomStatePayload) {
  const spawn = room.roundSpawns?.find(s => s.playerId === room.selfId);
  const maze = room.nextArena && MAZE_BY_ID[room.nextArena.mazeId];
  if (!maze || !spawn) return '';
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - spawn.x, p.y - spawn.y);
  const direction = (p: { x: number; y: number }) =>
    ['东','东南','南','西南','西','西北','北','东北'][(Math.round(Math.atan2(p.y-spawn.y,p.x-spawn.x)*4/Math.PI)+8)%8];
  const enemy = room.roundSpawns?.filter(s => s.playerId !== room.selfId &&
    (room.config.mode === 'ffa' || s.teamId !== spawn.teamId))
    .sort((a,b) => distance(a) - distance(b))[0];
  const wall = maze.walls.filter(w => w.destructible).map(w => ({
    x: Math.max(Math.min(w.x1,w.x2), Math.min(spawn.x, Math.max(w.x1,w.x2))),
    y: Math.max(Math.min(w.y1,w.y2), Math.min(spawn.y, Math.max(w.y1,w.y2))),
  })).sort((a,b) => distance(a)-distance(b))[0];
  return [enemy && ('最近敌方在' + direction(enemy) + '侧'), wall && ('最近内墙在' + direction(wall) + '侧'),
    room.nextArena?.tacticalTip].filter(Boolean).join(' · ');
}
