import type { ProgressStatsSnapshot } from './cosmetics.js';

export type ProfileKind = 'guest' | 'registered';

export interface ProfileSyncPayload {
  profileId: string;
  kind: ProfileKind;
  username?: string;
  email?: string;
  emailVerified?: boolean;
  pendingEmail?: string;
  displayName: string;
  equippedPosterId: string;
  equippedBoardId: string;
  profileVersion: number;
  ownedPosters: string[];
  ownedBoards: string[];
  stats: ProgressStatsSnapshot;
  updatedAt: number;
}

export interface AuthMeResponse {
  ok: boolean;
  profile: ProfileSyncPayload | null;
  syncedAt: number;
}

export interface LoginPreviewResponse {
  ok: boolean;
  message?: string;
  requiresConfirm: boolean;
  targetUsername?: string;
  newPostersToMerge: string[];
  newBoardsToMerge: string[];
  guestUnmergedProgress: {
    winsTotal: number;
    roundWinsTotal: number;
    capturesTotal: number;
    awardsCount: number;
    featsCount: number;
  };
  profile?: ProfileSyncPayload;
}

export interface AuthMutationResponse {
  ok: boolean;
  message?: string;
  profile?: ProfileSyncPayload;
  mergedPosters?: string[];
  mergedBoards?: string[];
  devPreviewLink?: string;
}

export interface EquipCosmeticsResponse {
  ok: boolean;
  conflict?: boolean;
  message?: string;
  profile?: ProfileSyncPayload;
}

export interface RedeemCodeResponse {
  ok: boolean;
  message: string;
  addedPosters: string[];
  addedBoards: string[];
  profile?: ProfileSyncPayload;
}
