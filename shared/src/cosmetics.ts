import type { MatchFunAwardId } from './types.js';

export type CosmeticKind = 'poster' | 'board';
export type PosterCategory = 'tank' | 'ai' | 'anime';

export type CosmeticUnlockRule =
  | { type: 'default'; label: string }
  | { type: 'wins'; target: number; label: string }
  | { type: 'round_wins'; target: number; label: string }
  | { type: 'captures'; target: number; label: string }
  | { type: 'award'; awardId: MatchFunAwardId; label: string }
  | { type: 'feat'; featKey: CosmeticFeatKey; label: string };

export type CosmeticFeatKey =
  | 'single_match_walls_6'
  | 'win_streak_4'
  | 'clutch_decisive_10pct'
  | 'single_match_kills_8'
  | 'triple_ricochet_kill'
  | 'single_round_double_kill';

export interface PosterDef {
  id: string;
  name: string;
  subtitle: string;
  category: PosterCategory;
  categoryLabel: string;
  imageUrl: string;
  thumbUrl: string;
  accentColor: string;
  /** Vertical focal point % for top-square avatar cropping (default ~24%). */
  avatarCropY: number;
  pairedBoardId?: string;
  unlock: CosmeticUnlockRule;
}

export interface BoardDef {
  id: string;
  name: string;
  subtitle: string;
  imageUrl: string;
  thumbUrl: string;
  accentColor: string;
  floorTint: string;
  rimStyle:
    | 'blueprint'
    | 'foundry'
    | 'sonar'
    | 'orbital'
    | 'hangar'
    | 'citadel'
    | 'observatory'
    | 'sakura';
  unlock: CosmeticUnlockRule;
}

export const DEFAULT_POSTER_ID = 'tank_blueprint';
export const DEFAULT_BOARD_ID = 'board_classic_blueprint';

export const POSTER_CATALOG: PosterDef[] = [
  {
    id: 'tank_blueprint',
    name: '蓝图线稿',
    subtitle: '制式战术工程蓝图',
    category: 'tank',
    categoryLabel: '原创坦克',
    imageUrl: '/cosmetics/tank_blueprint.webp',
    thumbUrl: '/cosmetics/tank_blueprint_thumb.webp',
    accentColor: '#2563EB',
    avatarCropY: 28,
    pairedBoardId: 'board_classic_blueprint',
    unlock: { type: 'default', label: '初始默认拥有' },
  },
  {
    id: 'tank_heavy_assault',
    name: '重装突击',
    subtitle: '双管反应装甲突击车',
    category: 'tank',
    categoryLabel: '原创坦克',
    imageUrl: '/cosmetics/tank_heavy_assault.webp',
    thumbUrl: '/cosmetics/tank_heavy_assault_thumb.webp',
    accentColor: '#DC2626',
    avatarCropY: 28,
    pairedBoardId: 'board_foundry',
    unlock: { type: 'wins', target: 3, label: '累计夺冠 3 场' },
  },
  {
    id: 'tank_battle_scarred',
    name: '战损归来',
    subtitle: '废墟夕阳下的传奇老兵',
    category: 'tank',
    categoryLabel: '原创坦克',
    imageUrl: '/cosmetics/tank_battle_scarred.webp',
    thumbUrl: '/cosmetics/tank_battle_scarred_thumb.webp',
    accentColor: '#D97706',
    avatarCropY: 28,
    pairedBoardId: 'board_foundry',
    unlock: { type: 'feat', featKey: 'single_match_walls_6', label: '单局击毁内墙 ≥ 6 段' },
  },
  {
    id: 'ai_deepseek',
    name: '深海侦测官 · DeepSeek',
    subtitle: '蓝发鲸鱼娘 · 声呐侦测核心',
    category: 'ai',
    categoryLabel: 'AI 拟人',
    imageUrl: '/cosmetics/ai_deepseek.webp',
    thumbUrl: '/cosmetics/ai_deepseek_thumb.webp',
    accentColor: '#0284C7',
    avatarCropY: 22,
    pairedBoardId: 'board_abyssal_sonar',
    unlock: { type: 'round_wins', target: 5, label: '累计单回合获胜 5 轮' },
  },
  {
    id: 'ai_gpt',
    name: '环轨领航员 · GPT',
    subtitle: '白发龙娘 · 全息航线领航',
    category: 'ai',
    categoryLabel: 'AI 拟人',
    imageUrl: '/cosmetics/ai_gpt.webp',
    thumbUrl: '/cosmetics/ai_gpt_thumb.webp',
    accentColor: '#10B981',
    avatarCropY: 22,
    pairedBoardId: 'board_orbital_command',
    unlock: { type: 'wins', target: 1, label: '首次整场夺冠' },
  },
  {
    id: 'ai_claude',
    name: '黄昏总工程师 · Claude',
    subtitle: '橙发大小姐 · 机械臂检修官',
    category: 'ai',
    categoryLabel: 'AI 拟人',
    imageUrl: '/cosmetics/ai_claude.webp',
    thumbUrl: '/cosmetics/ai_claude_thumb.webp',
    accentColor: '#EA580C',
    avatarCropY: 22,
    pairedBoardId: 'board_dusk_hangar',
    unlock: { type: 'award', awardId: 'demolition_chief', label: '单局拆墙 ≥ 3 段' },
  },
  {
    id: 'ai_grok',
    name: '破阵先锋 · Grok',
    subtitle: '金发黑金礼服 · X 战斧突击',
    category: 'ai',
    categoryLabel: 'AI 拟人',
    imageUrl: '/cosmetics/ai_grok.webp',
    thumbUrl: '/cosmetics/ai_grok_thumb.webp',
    accentColor: '#991B1B',
    avatarCropY: 22,
    pairedBoardId: 'board_crimson_citadel',
    unlock: { type: 'wins', target: 7, label: '累计夺冠 7 场' },
  },
  {
    id: 'ai_gemini',
    name: '双星观测员 · Gemini',
    subtitle: '蓝紫猫耳异色瞳 · 轨道双探针',
    category: 'ai',
    categoryLabel: 'AI 拟人',
    imageUrl: '/cosmetics/ai_gemini.webp',
    thumbUrl: '/cosmetics/ai_gemini_thumb.webp',
    accentColor: '#7C3AED',
    avatarCropY: 22,
    pairedBoardId: 'board_twin_observatory',
    unlock: { type: 'award', awardId: 'ricochet_phd', label: '一发炮弹经过 ≥2 次反弹击毁敌车' },
  },
  {
    id: 'anime_frieren',
    name: '芙莉莲',
    subtitle: '葬送的芙莉莲 · 苍月魔导',
    category: 'anime',
    categoryLabel: '动漫立绘',
    imageUrl: '/cosmetics/anime_frieren.webp',
    thumbUrl: '/cosmetics/anime_frieren_thumb.webp',
    accentColor: '#38BDF8',
    avatarCropY: 22,
    pairedBoardId: 'board_sakura_courtyard',
    unlock: { type: 'wins', target: 10, label: '累计夺冠 10 场' },
  },
  {
    id: 'anime_misaka',
    name: '御坂美琴',
    subtitle: '超电磁炮 · 常盘台电击使',
    category: 'anime',
    categoryLabel: '动漫立绘',
    imageUrl: '/cosmetics/anime_misaka.webp',
    thumbUrl: '/cosmetics/anime_misaka_thumb.webp',
    accentColor: '#F59E0B',
    avatarCropY: 22,
    pairedBoardId: 'board_sakura_courtyard',
    unlock: { type: 'feat', featKey: 'win_streak_4', label: '单局达成 4 连胜' },
  },
  {
    id: 'anime_rem',
    name: '雷姆',
    subtitle: '冰华流星锤 · 宅邸守卫',
    category: 'anime',
    categoryLabel: '动漫立绘',
    imageUrl: '/cosmetics/anime_rem.webp',
    thumbUrl: '/cosmetics/anime_rem_thumb.webp',
    accentColor: '#60A5FA',
    avatarCropY: 22,
    pairedBoardId: 'board_sakura_courtyard',
    unlock: { type: 'award', awardId: 'medical_miracle', label: '残血或触发不屈时完成反杀' },
  },
];

export const BOARD_CATALOG: BoardDef[] = [
  {
    id: 'board_classic_blueprint',
    name: '经典图纸',
    subtitle: '高精度工程绘图台面',
    imageUrl: '/cosmetics/board_classic_blueprint.webp',
    thumbUrl: '/cosmetics/board_classic_blueprint_thumb.webp',
    accentColor: '#2563EB',
    floorTint: 'rgba(244, 241, 234, 0.25)',
    rimStyle: 'blueprint',
    unlock: { type: 'default', label: '初始默认拥有' },
  },
  {
    id: 'board_foundry',
    name: '熔铸工厂',
    subtitle: '重工业钢铁车间与熔融金属槽',
    imageUrl: '/cosmetics/board_foundry.webp',
    thumbUrl: '/cosmetics/board_foundry_thumb.webp',
    accentColor: '#EA580C',
    floorTint: 'rgba(203, 210, 218, 0.22)',
    rimStyle: 'foundry',
    unlock: { type: 'award', awardId: 'zone_landlord', label: '单局累计控区 ≥ 12 秒' },
  },
  {
    id: 'board_abyssal_sonar',
    name: '深渊声呐港',
    subtitle: '深海玻璃观测廊与潜航声呐舱',
    imageUrl: '/cosmetics/board_abyssal_sonar.webp',
    thumbUrl: '/cosmetics/board_abyssal_sonar_thumb.webp',
    accentColor: '#0284C7',
    floorTint: 'rgba(223, 234, 242, 0.2)',
    rimStyle: 'sonar',
    unlock: { type: 'captures', target: 12, label: '累计占领打卡点 12 次' },
  },
  {
    id: 'board_orbital_command',
    name: '环轨指挥站',
    subtitle: '近地轨道全景舷窗与导航灯槽',
    imageUrl: '/cosmetics/board_orbital_command.webp',
    thumbUrl: '/cosmetics/board_orbital_command_thumb.webp',
    accentColor: '#10B981',
    floorTint: 'rgba(231, 236, 239, 0.2)',
    rimStyle: 'orbital',
    unlock: { type: 'wins', target: 5, label: '累计夺冠 5 场' },
  },
  {
    id: 'board_dusk_hangar',
    name: '黄昏维修库',
    subtitle: '铜色吊轨与暖光战车检修台',
    imageUrl: '/cosmetics/board_dusk_hangar.webp',
    thumbUrl: '/cosmetics/board_dusk_hangar_thumb.webp',
    accentColor: '#D97706',
    floorTint: 'rgba(237, 228, 216, 0.22)',
    rimStyle: 'hangar',
    unlock: {
      type: 'feat',
      featKey: 'clutch_decisive_10pct',
      label: '以 ≤10% 剩余耐久完成决定本轮胜负的最后一击且存活',
    },
  },
  {
    id: 'board_crimson_citadel',
    name: '猩红角斗堡',
    subtitle: '黑曜石镀金城垛与暗红火槽',
    imageUrl: '/cosmetics/board_crimson_citadel.webp',
    thumbUrl: '/cosmetics/board_crimson_citadel_thumb.webp',
    accentColor: '#991B1B',
    floorTint: 'rgba(217, 212, 206, 0.22)',
    rimStyle: 'citadel',
    unlock: { type: 'feat', featKey: 'single_match_kills_8', label: '单局击毁敌车 ≥ 8 辆' },
  },
  {
    id: 'board_twin_observatory',
    name: '双星天文台',
    subtitle: '银紫星仪轨道与双星交汇穹顶',
    imageUrl: '/cosmetics/board_twin_observatory.webp',
    thumbUrl: '/cosmetics/board_twin_observatory_thumb.webp',
    accentColor: '#7C3AED',
    floorTint: 'rgba(227, 225, 238, 0.22)',
    rimStyle: 'observatory',
    unlock: { type: 'feat', featKey: 'triple_ricochet_kill', label: '一发炮弹经过 ≥3 次反弹击毁敌车' },
  },
  {
    id: 'board_sakura_courtyard',
    name: '樱雨庭院',
    subtitle: '和风缘侧回廊与场外樱瓣飘落',
    imageUrl: '/cosmetics/board_sakura_courtyard.webp',
    thumbUrl: '/cosmetics/board_sakura_courtyard_thumb.webp',
    accentColor: '#EC4899',
    floorTint: 'rgba(239, 236, 230, 0.22)',
    rimStyle: 'sakura',
    unlock: { type: 'feat', featKey: 'single_round_double_kill', label: '单回合内达成双杀（≥2 击杀）' },
  },
];

export const POSTER_BY_ID: Record<string, PosterDef> = Object.fromEntries(
  POSTER_CATALOG.map((p) => [p.id, p]),
);

export const BOARD_BY_ID: Record<string, BoardDef> = Object.fromEntries(
  BOARD_CATALOG.map((b) => [b.id, b]),
);

export function isValidPosterId(id: unknown): id is string {
  return typeof id === 'string' && Boolean(POSTER_BY_ID[id]);
}

export function isValidBoardId(id: unknown): id is string {
  return typeof id === 'string' && Boolean(BOARD_BY_ID[id]);
}

export function getPosterOrDefault(id?: string | null): PosterDef {
  return (id && POSTER_BY_ID[id]) || POSTER_BY_ID[DEFAULT_POSTER_ID];
}

export function getBoardOrDefault(id?: string | null): BoardDef {
  return (id && BOARD_BY_ID[id]) || BOARD_BY_ID[DEFAULT_BOARD_ID];
}

export function pickRandomBotPosterId(seed: number): string {
  const idx = Math.abs(Math.floor(seed)) % POSTER_CATALOG.length;
  return POSTER_CATALOG[idx].id;
}

export interface ProgressStatsSnapshot {
  winsTotal: number;
  roundWinsTotal: number;
  capturesTotal: number;
  earnedAwards: string[];
  earnedFeats: string[];
}

export function getUnlockProgressText(
  rule: CosmeticUnlockRule,
  stats: ProgressStatsSnapshot,
): { current: number; target: number; text: string; achieved: boolean } {
  switch (rule.type) {
    case 'default':
      return { current: 1, target: 1, text: '默认拥有', achieved: true };
    case 'wins': {
      const cur = Math.min(stats.winsTotal, rule.target);
      return {
        current: cur,
        target: rule.target,
        text: `累计夺冠 ${cur} / ${rule.target} 场`,
        achieved: stats.winsTotal >= rule.target,
      };
    }
    case 'round_wins': {
      const cur = Math.min(stats.roundWinsTotal, rule.target);
      return {
        current: cur,
        target: rule.target,
        text: `累计单回合胜场 ${cur} / ${rule.target} 轮`,
        achieved: stats.roundWinsTotal >= rule.target,
      };
    }
    case 'captures': {
      const cur = Math.min(stats.capturesTotal, rule.target);
      return {
        current: cur,
        target: rule.target,
        text: `累计占领打卡点 ${cur} / ${rule.target} 次`,
        achieved: stats.capturesTotal >= rule.target,
      };
    }
    case 'award': {
      const achieved = stats.earnedAwards.includes(rule.awardId);
      return {
        current: achieved ? 1 : 0,
        target: 1,
        text: achieved ? `已达成 · ${rule.label}` : rule.label,
        achieved,
      };
    }
    case 'feat': {
      const achieved = stats.earnedFeats.includes(rule.featKey);
      return {
        current: achieved ? 1 : 0,
        target: 1,
        text: achieved ? `实战已达成 · ${rule.label}` : rule.label,
        achieved,
      };
    }
  }
}

export function evaluateNewlyEarnedUnlockIds(
  stats: ProgressStatsSnapshot,
  ownedPosters: ReadonlySet<string>,
  ownedBoards: ReadonlySet<string>,
): { posters: string[]; boards: string[] } {
  const posters: string[] = [];
  const boards: string[] = [];
  for (const p of POSTER_CATALOG) {
    if (ownedPosters.has(p.id)) continue;
    if (getUnlockProgressText(p.unlock, stats).achieved) {
      posters.push(p.id);
    }
  }
  for (const b of BOARD_CATALOG) {
    if (ownedBoards.has(b.id)) continue;
    if (getUnlockProgressText(b.unlock, stats).achieved) {
      boards.push(b.id);
    }
  }
  return { posters, boards };
}
