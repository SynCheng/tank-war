import {
  BOARD_CATALOG,
  DEFAULT_BOARD_ID,
  DEFAULT_POSTER_ID,
  evaluateNewlyEarnedUnlockIds,
  isValidBoardId,
  isValidPosterId,
  POSTER_CATALOG,
  type AuthMutationResponse,
  type EquipCosmeticsResponse,
  type LoginPreviewResponse,
  type ProfileSyncPayload,
  type ProgressStatsSnapshot,
  type RedeemCodeResponse,
} from '@tank-war/shared';
import type { MatchParticipantRewardEvent } from '../roomManager.js';
import {
  generateRandomToken,
  generateUuid,
  hashPassword,
  sha256Hex,
  validatePasswordStrength,
  verifyPassword,
  verifyRedeemCodeHash,
} from './crypto.js';
import type { Mailer } from './mailer.js';
import { ACCOUNT_SCHEMA_STATEMENTS } from './schema.js';
import type { SqlBatchStatement, SqlExecutor } from './store.js';

const GUEST_SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
const AUTH_SESSION_SHORT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (public device)
const AUTH_SESSION_REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const EMAIL_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

interface ProfileRow {
  id: string;
  kind: 'guest' | 'registered';
  display_name: string;
  equipped_poster_id: string;
  equipped_board_id: string;
  profile_version: number;
  wins_total: number;
  round_wins_total: number;
  captures_total: number;
  merged_into_profile_id: string | null;
  created_at: number;
  updated_at: number;
}

interface AccountRow {
  id: string;
  profile_id: string;
  username_norm: string;
  username_display: string;
  password_hash: string;
  email_norm: string | null;
  email_verified: number;
  pending_email_norm: string | null;
  created_at: number;
  updated_at: number;
}

interface SessionRow {
  id: string;
  token_hash: string;
  profile_id: string;
  account_id: string | null;
  kind: 'guest' | 'auth';
  remember_me: number;
  expires_at: number;
  revoked_at: number | null;
  last_seen_at: number;
}

export interface IssuedSessionCookie {
  token: string;
  kind: 'guest' | 'auth';
  maxAgeSec?: number;
}

export interface ServiceResult<T> {
  body: T;
  status?: number;
  setSession?: IssuedSessionCookie;
  clearSession?: boolean;
}

export interface AccountServiceOptions {
  redeemCodeSha256?: string;
  mailer: Mailer;
  now?: () => number;
  /** Skip per-instance DDL/PRAGMA checks when schema is already verified in this isolate/deploy */
  skipEnsureSchema?: boolean;
  /** Overrideable catalog for testing future cosmetic additions + re-redeem */
  getCatalog?: () => { posterIds: string[]; boardIds: string[] };
}

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function validateUsername(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 24) {
    return '登录用户名长度需在 3~24 个字符之间';
  }
  if (!/^[a-zA-Z0-9_\-.]+$/.test(trimmed)) {
    return '登录用户名仅支持字母、数字、下划线、点或短横线';
  }
  return null;
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
}

export class AccountService {
  private initialized = false;
  private pruneCounter = 0;
  private readonly now: () => number;
  private readonly getCatalog: () => { posterIds: string[]; boardIds: string[] };

  constructor(
    private readonly db: SqlExecutor,
    private readonly opts: AccountServiceOptions,
  ) {
    this.initialized = Boolean(opts.skipEnsureSchema);
    this.now = opts.now ?? (() => Date.now());
    this.getCatalog =
      opts.getCatalog ??
      (() => ({
        posterIds: POSTER_CATALOG.map((p) => p.id),
        boardIds: BOARD_CATALOG.map((b) => b.id),
      }));
  }

  async ensureSchema(): Promise<void> {
    if (this.initialized) return;
    await this.db.execStatements(ACCOUNT_SCHEMA_STATEMENTS);
    // Seamlessly upgrade legacy v2.0.0 match_reward_ledger tables (pre-existing rows are already applied)
    try {
      const cols = await this.db.all<{ name: string }>('PRAGMA table_info(match_reward_ledger)');
      const colNames = new Set(cols.map((c) => c.name));
      if (colNames.size > 0) {
        if (!colNames.has('status')) {
          await this.db.run(
            `ALTER TABLE match_reward_ledger ADD COLUMN status TEXT NOT NULL DEFAULT 'applied'`,
          );
        }
        if (!colNames.has('attempts')) {
          await this.db.run(
            `ALTER TABLE match_reward_ledger ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1`,
          );
        }
        if (!colNames.has('applied_at')) {
          await this.db.run(`ALTER TABLE match_reward_ledger ADD COLUMN applied_at INTEGER`);
        }
        if (!colNames.has('apply_nonce')) {
          await this.db.run(`ALTER TABLE match_reward_ledger ADD COLUMN apply_nonce TEXT`);
        }
        if (!colNames.has('last_error')) {
          await this.db.run(`ALTER TABLE match_reward_ledger ADD COLUMN last_error TEXT`);
        }
      }
      // Create status index strictly AFTER ensuring the `status` column exists on legacy v2.0.0 databases
      await this.db.run(
        `CREATE INDEX IF NOT EXISTS idx_match_reward_ledger_status ON match_reward_ledger(status, created_at)`,
      );
    } catch {
      // Ignore pragma/alter errors on fresh or read-only schemas
    }
    this.initialized = true;
  }

  private async runTx<T>(fn: () => Promise<T>): Promise<T> {
    if (this.db.transaction) {
      return this.db.transaction(fn);
    }
    return fn();
  }

  private async runBatch(statements: readonly SqlBatchStatement[]): Promise<Array<{ changes: number }>> {
    if (this.db.batch) {
      return this.db.batch(statements);
    }
    const results: Array<{ changes: number }> = [];
    for (const stmt of statements) {
      results.push(await this.db.run(stmt.sql, stmt.params ?? []));
    }
    return results;
  }

  private async maybePruneExpired(): Promise<void> {
    this.pruneCounter++;
    if (this.pruneCounter % 64 !== 0) return;
    const now = this.now();
    try {
      await this.runBatch([
        { sql: 'DELETE FROM rate_limits WHERE reset_at <= ?', params: [now] },
        {
          sql: 'DELETE FROM email_tokens WHERE expires_at <= ? OR (used_at IS NOT NULL AND used_at <= ?)',
          params: [now, now - 24 * 3600 * 1000],
        },
        {
          sql: 'DELETE FROM sessions WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)',
          params: [now, now - 7 * 24 * 3600 * 1000],
        },
      ]);
    } catch {
      // Best-effort housekeeping; never fail caller path
    }
  }

  private async checkRateLimit(bucketKey: string, maxHits: number, windowMs: number): Promise<boolean> {
    await this.ensureSchema();
    void this.maybePruneExpired();
    const now = this.now();
    const nextReset = now + windowMs;
    const row = await this.db.first<{ count: number }>(
      `INSERT INTO rate_limits (bucket_key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       RETURNING count`,
      [bucketKey, nextReset, now, now, nextReset],
    );
    return (row?.count ?? 1) <= maxHits;
  }

  private async checkPasswordAuthRateLimit(ipKey: string, normUser: string): Promise<boolean> {
    const userOk = await this.checkRateLimit(`login:${ipKey}:${normUser}`, 12, 15 * 60 * 1000);
    if (!userOk) return false;
    return this.checkRateLimit(`login_ip:${ipKey}`, 36, 15 * 60 * 1000);
  }

  private async resolveSession(rawToken?: string | null): Promise<SessionRow | null> {
    if (!rawToken) return null;
    await this.ensureSchema();
    const tokenHash = await sha256Hex(rawToken);
    const now = this.now();
    const row = await this.db.first<SessionRow>(
      'SELECT id, token_hash, profile_id, account_id, kind, remember_me, expires_at, revoked_at, last_seen_at FROM sessions WHERE token_hash = ?',
      [tokenHash],
    );
    if (!row || row.revoked_at !== null || row.expires_at <= now) {
      return null;
    }
    if (now - (row.last_seen_at ?? 0) >= 60_000) {
      await this.db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', [now, row.id]);
    }
    return row;
  }

  async resolveProfileIdFromToken(rawToken?: string | null): Promise<string | null> {
    const sess = await this.resolveSession(rawToken);
    return sess?.profile_id ?? null;
  }

  private async buildCreateSessionStatement(
    profileId: string,
    accountId: string | null,
    kind: 'guest' | 'auth',
    rememberMe: boolean,
    now: number,
  ): Promise<{ stmt: SqlBatchStatement; session: IssuedSessionCookie }> {
    const token = generateRandomToken(32);
    const tokenHash = await sha256Hex(token);
    const ttlMs =
      kind === 'guest'
        ? GUEST_SESSION_TTL_MS
        : rememberMe
          ? AUTH_SESSION_REMEMBER_TTL_MS
          : AUTH_SESSION_SHORT_TTL_MS;
    return {
      stmt: {
        sql: `INSERT INTO sessions (id, token_hash, profile_id, account_id, kind, remember_me, expires_at, revoked_at, created_at, last_seen_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        params: [generateUuid(), tokenHash, profileId, accountId, kind, rememberMe ? 1 : 0, now + ttlMs, now, now],
      },
      session: {
        token,
        kind,
        maxAgeSec: kind === 'auth' && !rememberMe ? undefined : Math.floor(ttlMs / 1000),
      },
    };
  }

  private async createGuestProfile(displayName?: string): Promise<{ profileId: string; session: IssuedSessionCookie }> {
    await this.ensureSchema();
    const now = this.now();
    const profileId = generateUuid();
    const safeName = (displayName?.trim() || '指挥官').slice(0, 14);
    const { stmt: sessionStmt, session } = await this.buildCreateSessionStatement(
      profileId,
      null,
      'guest',
      true,
      now,
    );
    await this.runBatch([
      {
        sql: `INSERT INTO profiles (id, kind, display_name, equipped_poster_id, equipped_board_id, profile_version, wins_total, round_wins_total, captures_total, merged_into_profile_id, created_at, updated_at)
              VALUES (?, 'guest', ?, ?, ?, 1, 0, 0, 0, NULL, ?, ?)`,
        params: [profileId, safeName, DEFAULT_POSTER_ID, DEFAULT_BOARD_ID, now, now],
      },
      {
        sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at) VALUES (?, 'poster', ?, 'default', ?)`,
        params: [profileId, DEFAULT_POSTER_ID, now],
      },
      {
        sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at) VALUES (?, 'board', ?, 'default', ?)`,
        params: [profileId, DEFAULT_BOARD_ID, now],
      },
      sessionStmt,
    ]);
    return { profileId, session };
  }

  async loadProfilePayload(profileId: string): Promise<ProfileSyncPayload | null> {
    await this.ensureSchema();
    const prof = await this.db.first<ProfileRow>('SELECT * FROM profiles WHERE id = ?', [profileId]);
    if (!prof) return null;

    const acc = await this.db.first<AccountRow>('SELECT * FROM accounts WHERE profile_id = ?', [profileId]);
    const cosRows = await this.db.all<{ item_type: string; item_id: string }>(
      'SELECT item_type, item_id FROM profile_cosmetics WHERE profile_id = ?',
      [profileId],
    );
    const achRows = await this.db.all<{ kind: string; achievement_key: string }>(
      'SELECT kind, achievement_key FROM profile_achievements WHERE profile_id = ?',
      [profileId],
    );

    const ownedPosters = new Set<string>([DEFAULT_POSTER_ID]);
    const ownedBoards = new Set<string>([DEFAULT_BOARD_ID]);
    for (const r of cosRows) {
      if (r.item_type === 'poster') ownedPosters.add(r.item_id);
      else if (r.item_type === 'board') ownedBoards.add(r.item_id);
    }

    const earnedAwards: string[] = [];
    const earnedFeats: string[] = [];
    for (const a of achRows) {
      if (a.kind === 'award') earnedAwards.push(a.achievement_key);
      else if (a.kind === 'feat') earnedFeats.push(a.achievement_key);
    }

    const stats: ProgressStatsSnapshot = {
      winsTotal: prof.wins_total,
      roundWinsTotal: prof.round_wins_total,
      capturesTotal: prof.captures_total,
      earnedAwards,
      earnedFeats,
    };

    return {
      profileId: prof.id,
      kind: prof.kind,
      ...(acc
        ? {
            username: acc.username_display,
            ...(acc.email_norm ? { email: acc.email_norm, emailVerified: acc.email_verified === 1 } : {}),
            ...(acc.pending_email_norm ? { pendingEmail: acc.pending_email_norm } : {}),
          }
        : {}),
      displayName: prof.display_name,
      equippedPosterId: ownedPosters.has(prof.equipped_poster_id)
        ? prof.equipped_poster_id
        : DEFAULT_POSTER_ID,
      equippedBoardId: ownedBoards.has(prof.equipped_board_id)
        ? prof.equipped_board_id
        : DEFAULT_BOARD_ID,
      profileVersion: prof.profile_version,
      ownedPosters: Array.from(ownedPosters),
      ownedBoards: Array.from(ownedBoards),
      stats,
      updatedAt: prof.updated_at,
    };
  }

  async getMe(rawToken?: string | null): Promise<ServiceResult<{ ok: boolean; profile: ProfileSyncPayload | null; syncedAt: number }>> {
    await this.ensureSchema();
    const sess = await this.resolveSession(rawToken);
    if (!sess) {
      return { body: { ok: true, profile: null, syncedAt: this.now() } };
    }
    const profile = await this.loadProfilePayload(sess.profile_id);
    return { body: { ok: true, profile, syncedAt: this.now() } };
  }

  async ensureGuest(rawToken?: string | null, displayName?: string): Promise<{
    profileId: string;
    setSession?: IssuedSessionCookie;
  }> {
    const sess = await this.resolveSession(rawToken);
    if (sess) {
      return { profileId: sess.profile_id };
    }
    const created = await this.runTx(() => this.createGuestProfile(displayName));
    return { profileId: created.profileId, setSession: created.session };
  }

  /**
   * Idempotent guest initialization endpoint (S2):
   * Ensures first-time visitors have a durable server-side guest profile & HttpOnly cookie BEFORE entering a match.
   */
  async ensureGuestSession(params: {
    sessionToken?: string | null;
    displayName?: string;
    ipKey: string;
  }): Promise<ServiceResult<{ ok: boolean; profile: ProfileSyncPayload | null; syncedAt: number; message?: string }>> {
    await this.ensureSchema();
    const existingSess = await this.resolveSession(params.sessionToken);
    if (existingSess) {
      const profile = await this.loadProfilePayload(existingSess.profile_id);
      if (profile) {
        return { body: { ok: true, profile, syncedAt: this.now() } };
      }
    }
    const allowed = await this.checkRateLimit(`guest:${params.ipKey}`, 30, 15 * 60 * 1000);
    if (!allowed) {
      return {
        status: 429,
        body: { ok: false, profile: null, syncedAt: this.now(), message: '创建游客档案过于频繁，请稍后再试' },
      };
    }
    const created = await this.runTx(() => this.createGuestProfile(params.displayName));
    const profile = await this.loadProfilePayload(created.profileId);
    return {
      body: { ok: true, profile, syncedAt: this.now() },
      setSession: created.session,
    };
  }

  /**
   * Registers a new account. If caller currently has a guest profile, upgrades that EXACT profile in-place
   * atomically inside a transaction so ALL guest cosmetics, equipped loadout, display name, wins,
   * achievements & feats are preserved without partial state!
   */
  async register(params: {
    sessionToken?: string | null;
    username: string;
    password: string;
    displayName?: string;
    rememberMe?: boolean;
    ipKey: string;
  }): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const allowed = await this.checkRateLimit(`reg:${params.ipKey}`, 10, 15 * 60 * 1000);
    if (!allowed) {
      return { status: 429, body: { ok: false, message: '尝试过于频繁，请稍后再试' } };
    }

    const userErr = validateUsername(params.username);
    if (userErr) return { status: 400, body: { ok: false, message: userErr } };
    const passErr = validatePasswordStrength(params.password);
    if (passErr) return { status: 400, body: { ok: false, message: passErr } };

    const usernameNorm = normalizeUsername(params.username);
    const existing = await this.db.first<{ id: string }>(
      'SELECT id FROM accounts WHERE username_norm = ?',
      [usernameNorm],
    );
    if (existing) {
      return { status: 409, body: { ok: false, message: '该登录用户名已被使用，请换一个' } };
    }

    // Compute PBKDF2 hash BEFORE entering DB write transaction
    const passwordHash = await hashPassword(params.password);
    const currentSess = await this.resolveSession(params.sessionToken);
    const now = this.now();
    const accountId = generateUuid();

    try {
      const { profileId, newSession } = await this.runTx(async () => {
        const dup = await this.db.first<{ id: string }>(
          'SELECT id FROM accounts WHERE username_norm = ?',
          [usernameNorm],
        );
        if (dup) {
          throw new Error('USERNAME_CONFLICT');
        }

        let upgradingGuestProf: ProfileRow | null = null;
        if (currentSess && currentSess.kind === 'guest') {
          const prof = await this.db.first<ProfileRow>('SELECT * FROM profiles WHERE id = ?', [
            currentSess.profile_id,
          ]);
          if (prof && prof.kind === 'guest' && !prof.merged_into_profile_id) {
            upgradingGuestProf = prof;
          }
        }

        const pid = upgradingGuestProf ? upgradingGuestProf.id : generateUuid();
        const { stmt: sessionStmt, session } = await this.buildCreateSessionStatement(
          pid,
          accountId,
          'auth',
          params.rememberMe !== false,
          now,
        );
        const stmts: SqlBatchStatement[] = [];

        if (upgradingGuestProf) {
          const safeDisplay = params.displayName?.trim()
            ? params.displayName.trim().slice(0, 14)
            : upgradingGuestProf.display_name;
          stmts.push({
            sql: `UPDATE profiles
                  SET kind = 'registered', display_name = ?, updated_at = ?
                  WHERE id = ? AND kind = 'guest' AND merged_into_profile_id IS NULL`,
            params: [safeDisplay, now, pid],
          });
        } else {
          const safeName = (params.displayName?.trim() || '指挥官').slice(0, 14);
          stmts.push(
            {
              sql: `INSERT INTO profiles (id, kind, display_name, equipped_poster_id, equipped_board_id, profile_version, wins_total, round_wins_total, captures_total, merged_into_profile_id, created_at, updated_at)
                    VALUES (?, 'registered', ?, ?, ?, 1, 0, 0, 0, NULL, ?, ?)`,
              params: [pid, safeName, DEFAULT_POSTER_ID, DEFAULT_BOARD_ID, now, now],
            },
            {
              sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at) VALUES (?, 'poster', ?, 'default', ?)`,
              params: [pid, DEFAULT_POSTER_ID, now],
            },
            {
              sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at) VALUES (?, 'board', ?, 'default', ?)`,
              params: [pid, DEFAULT_BOARD_ID, now],
            },
          );
        }

        // Atomic single-batch commit (rolls back profiles.kind update on D1 & SQLite if username/profile_id collides!)
        stmts.push({
          sql: `INSERT INTO accounts (id, profile_id, username_norm, username_display, password_hash, email_norm, email_verified, pending_email_norm, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, NULL, 0, NULL, ?, ?)`,
          params: [accountId, pid, usernameNorm, params.username.trim(), passwordHash, now, now],
        });
        if (currentSess) {
          stmts.push({
            sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ?',
            params: [now, currentSess.id],
          });
        }
        stmts.push(sessionStmt);

        await this.runBatch(stmts);
        return { profileId: pid, newSession: session };
      });

      const profile = await this.loadProfilePayload(profileId);
      return {
        body: { ok: true, message: '注册成功，进度已同步至云端', profile: profile ?? undefined },
        setSession: newSession,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'USERNAME_CONFLICT' || msg.includes('UNIQUE constraint failed')) {
        return { status: 409, body: { ok: false, message: '该登录用户名已被使用，请换一个' } };
      }
      throw err;
    }
  }

  private isBlankGuest(p: ProfileSyncPayload): boolean {
    const extraPosters = p.ownedPosters.filter((id) => id !== DEFAULT_POSTER_ID);
    const extraBoards = p.ownedBoards.filter((id) => id !== DEFAULT_BOARD_ID);
    return (
      extraPosters.length === 0 &&
      extraBoards.length === 0 &&
      p.stats.winsTotal === 0 &&
      p.stats.roundWinsTotal === 0 &&
      p.stats.capturesTotal === 0 &&
      p.stats.earnedAwards.length === 0 &&
      p.stats.earnedFeats.length === 0
    );
  }

  /**
   * Step 1 of logging into an existing account (Section 7.3):
   * Verifies password; if caller has a non-blank guest profile, returns exact cosmetics diff & unmerged stats for confirmation.
   * If caller has no guest profile or a blank guest profile, completes login immediately!
   */
  async previewLogin(params: {
    sessionToken?: string | null;
    username: string;
    password: string;
    rememberMe?: boolean;
    ipKey: string;
  }): Promise<ServiceResult<LoginPreviewResponse>> {
    await this.ensureSchema();
    const normUser = normalizeUsername(params.username || '');
    const allowed = await this.checkPasswordAuthRateLimit(params.ipKey, normUser);
    if (!allowed) {
      return {
        status: 429,
        body: {
          ok: false,
          message: '登录尝试过于频繁，请 15 分钟后再试',
          requiresConfirm: false,
          newPostersToMerge: [],
          newBoardsToMerge: [],
          guestUnmergedProgress: { winsTotal: 0, roundWinsTotal: 0, capturesTotal: 0, awardsCount: 0, featsCount: 0 },
        },
      };
    }

    const acc = await this.db.first<AccountRow>(
      'SELECT * FROM accounts WHERE username_norm = ?',
      [normUser],
    );
    if (!acc || !(await verifyPassword(params.password || '', acc.password_hash))) {
      return {
        status: 401,
        body: {
          ok: false,
          message: '用户名或密码错误',
          requiresConfirm: false,
          newPostersToMerge: [],
          newBoardsToMerge: [],
          guestUnmergedProgress: { winsTotal: 0, roundWinsTotal: 0, capturesTotal: 0, awardsCount: 0, featsCount: 0 },
        },
      };
    }

    const targetProfile = await this.loadProfilePayload(acc.profile_id);
    if (!targetProfile) {
      return {
        status: 500,
        body: {
          ok: false,
          message: '账号档案读取失败',
          requiresConfirm: false,
          newPostersToMerge: [],
          newBoardsToMerge: [],
          guestUnmergedProgress: { winsTotal: 0, roundWinsTotal: 0, capturesTotal: 0, awardsCount: 0, featsCount: 0 },
        },
      };
    }

    const currentSess = await this.resolveSession(params.sessionToken);
    let guestPayload: ProfileSyncPayload | null = null;
    if (currentSess && currentSess.kind === 'guest') {
      const guestRow = await this.db.first<ProfileRow>('SELECT * FROM profiles WHERE id = ?', [
        currentSess.profile_id,
      ]);
      if (guestRow && guestRow.kind === 'guest' && !guestRow.merged_into_profile_id) {
        guestPayload = await this.loadProfilePayload(guestRow.id);
      }
    }

    // No guest or blank guest -> sign in directly without confirmation modal
    if (!guestPayload || this.isBlankGuest(guestPayload)) {
      const now = this.now();
      const { stmt: sessionStmt, session: newSess } = await this.buildCreateSessionStatement(
        acc.profile_id,
        acc.id,
        'auth',
        params.rememberMe !== false,
        now,
      );
      const stmts: SqlBatchStatement[] = [];
      if (currentSess) {
        stmts.push({
          sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ?',
          params: [now, currentSess.id],
        });
      }
      stmts.push(sessionStmt);
      await this.runBatch(stmts);
      return {
        body: {
          ok: true,
          requiresConfirm: false,
          targetUsername: acc.username_display,
          newPostersToMerge: [],
          newBoardsToMerge: [],
          guestUnmergedProgress: { winsTotal: 0, roundWinsTotal: 0, capturesTotal: 0, awardsCount: 0, featsCount: 0 },
          profile: targetProfile,
        },
        setSession: newSess,
      };
    }

    const targetPosters = new Set(targetProfile.ownedPosters);
    const targetBoards = new Set(targetProfile.ownedBoards);
    const newPostersToMerge = guestPayload.ownedPosters.filter((id) => !targetPosters.has(id));
    const newBoardsToMerge = guestPayload.ownedBoards.filter((id) => !targetBoards.has(id));

    return {
      body: {
        ok: true,
        requiresConfirm: true,
        targetUsername: acc.username_display,
        newPostersToMerge,
        newBoardsToMerge,
        guestUnmergedProgress: {
          winsTotal: guestPayload.stats.winsTotal,
          roundWinsTotal: guestPayload.stats.roundWinsTotal,
          capturesTotal: guestPayload.stats.capturesTotal,
          awardsCount: guestPayload.stats.earnedAwards.length,
          featsCount: guestPayload.stats.earnedFeats.length,
        },
      },
    };
  }

  /**
   * Step 2 of logging into an existing account (Section 7.3):
   * Atomically & idempotently unions ONLY guest cosmetics into target account.
   * Target account's loadout, displayName, wins, achievements & combat feats remain 100% unchanged!
   */
  async confirmLogin(params: {
    sessionToken?: string | null;
    username: string;
    password: string;
    rememberMe?: boolean;
    ipKey: string;
  }): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const normUser = normalizeUsername(params.username || '');
    // Unified password auth rate limit (S5): enforce identical policy on login-confirm as login-preview
    const allowed = await this.checkPasswordAuthRateLimit(params.ipKey, normUser);
    if (!allowed) {
      return { status: 429, body: { ok: false, message: '登录尝试过于频繁，请 15 分钟后再试' } };
    }

    const acc = await this.db.first<AccountRow>(
      'SELECT * FROM accounts WHERE username_norm = ?',
      [normUser],
    );
    if (!acc || !(await verifyPassword(params.password || '', acc.password_hash))) {
      return { status: 401, body: { ok: false, message: '用户名或密码错误' } };
    }

    const now = this.now();
    const currentSess = await this.resolveSession(params.sessionToken);
    const { stmt: sessionStmt, session: issued } = await this.buildCreateSessionStatement(
      acc.profile_id,
      acc.id,
      'auth',
      params.rememberMe !== false,
      now,
    );

    const { mergedPosters, mergedBoards, newSess } = await this.runTx(async () => {
      const posters: string[] = [];
      const boards: string[] = [];

      if (currentSess && currentSess.kind === 'guest') {
        const guestItems = await this.db.all<{ item_type: string; item_id: string }>(
          'SELECT item_type, item_id FROM profile_cosmetics WHERE profile_id = ?',
          [currentSess.profile_id],
        );
        const targetItems = await this.db.all<{ item_type: string; item_id: string }>(
          'SELECT item_type, item_id FROM profile_cosmetics WHERE profile_id = ?',
          [acc.profile_id],
        );
        const targetKeys = new Set(targetItems.map((i) => `${i.item_type}:${i.item_id}`));
        const itemsToCopy = guestItems.filter((i) => !targetKeys.has(`${i.item_type}:${i.item_id}`));

        // Atomic single-batch guest claim + cosmetic copy + session rotation (S4 + D1 parity)
        const stmts: SqlBatchStatement[] = [
          {
            sql: `UPDATE profiles
                  SET merged_into_profile_id = ?, updated_at = ?
                  WHERE id = ? AND kind = 'guest' AND merged_into_profile_id IS NULL`,
            params: [acc.profile_id, now, currentSess.profile_id],
          },
        ];
        const copyStartIdx = stmts.length;
        for (const item of itemsToCopy) {
          stmts.push({
            sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at)
                  SELECT ?, ?, ?, 'guest_merge', ?
                  WHERE EXISTS (SELECT 1 FROM profiles WHERE id = ? AND merged_into_profile_id = ?)`,
            params: [acc.profile_id, item.item_type, item.item_id, now, currentSess.profile_id, acc.profile_id],
          });
        }
        stmts.push({
          sql: `UPDATE sessions SET revoked_at = ?
                WHERE profile_id = ?
                  AND EXISTS (SELECT 1 FROM profiles WHERE id = ? AND merged_into_profile_id = ?)`,
          params: [now, currentSess.profile_id, currentSess.profile_id, acc.profile_id],
        });
        if (itemsToCopy.length > 0) {
          stmts.push({
            sql: `UPDATE profiles SET profile_version = profile_version + 1, updated_at = ?
                  WHERE id = ?
                    AND EXISTS (SELECT 1 FROM profiles WHERE id = ? AND merged_into_profile_id = ?)`,
            params: [now, acc.profile_id, currentSess.profile_id, acc.profile_id],
          });
        }
        stmts.push(sessionStmt);

        const results = await this.runBatch(stmts);
        if (results[0]?.changes === 1) {
          for (let i = 0; i < itemsToCopy.length; i++) {
            if ((results[copyStartIdx + i]?.changes ?? 0) > 0) {
              const item = itemsToCopy[i];
              if (item.item_type === 'poster') posters.push(item.item_id);
              else if (item.item_type === 'board') boards.push(item.item_id);
            }
          }
        }
      } else {
        const stmts: SqlBatchStatement[] = [];
        if (currentSess) {
          stmts.push({
            sql: 'UPDATE sessions SET revoked_at = ? WHERE id = ?',
            params: [now, currentSess.id],
          });
        }
        stmts.push(sessionStmt);
        await this.runBatch(stmts);
      }

      return { mergedPosters: posters, mergedBoards: boards, newSess: issued };
    });

    const profile = await this.loadProfilePayload(acc.profile_id);
    return {
      body: {
        ok: true,
        message: '登录成功，已同步云端档案',
        profile: profile ?? undefined,
        mergedPosters,
        mergedBoards,
      },
      setSession: newSess,
    };
  }

  async logout(rawToken?: string | null, allDevices = false): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const sess = await this.resolveSession(rawToken);
    if (sess) {
      const now = this.now();
      if (allDevices && sess.account_id) {
        await this.db.run('UPDATE sessions SET revoked_at = ? WHERE account_id = ?', [
          now,
          sess.account_id,
        ]);
      } else {
        await this.db.run('UPDATE sessions SET revoked_at = ? WHERE id = ?', [now, sess.id]);
      }
    }
    return { body: { ok: true, message: allDevices ? '已退出所有设备' : '已退出当前设备' }, clearSession: true };
  }

  async changePassword(params: {
    sessionToken?: string | null;
    currentPassword: string;
    newPassword: string;
    ipKey?: string;
  }): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const sess = await this.resolveSession(params.sessionToken);
    if (!sess || !sess.account_id) {
      return { status: 401, body: { ok: false, message: '请先登录正式账号' } };
    }
    const allowed = await this.checkRateLimit(
      `chpwd:${params.ipKey ?? 'local'}:${sess.account_id}`,
      10,
      15 * 60 * 1000,
    );
    if (!allowed) {
      return { status: 429, body: { ok: false, message: '尝试过于频繁，请 15 分钟后再试' } };
    }
    const acc = await this.db.first<AccountRow>('SELECT * FROM accounts WHERE id = ?', [sess.account_id]);
    if (!acc || !(await verifyPassword(params.currentPassword || '', acc.password_hash))) {
      return { status: 403, body: { ok: false, message: '当前密码不正确' } };
    }
    const passErr = validatePasswordStrength(params.newPassword);
    if (passErr) return { status: 400, body: { ok: false, message: passErr } };

    const now = this.now();
    const nextHash = await hashPassword(params.newPassword);
    const { stmt: sessionStmt, session: rotated } = await this.buildCreateSessionStatement(
      acc.profile_id,
      acc.id,
      'auth',
      sess.remember_me === 1,
      now,
    );
    await this.runBatch([
      {
        sql: 'UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?',
        params: [nextHash, now, acc.id],
      },
      {
        sql: 'UPDATE sessions SET revoked_at = ? WHERE account_id = ?',
        params: [now, acc.id],
      },
      sessionStmt,
    ]);
    return {
      body: { ok: true, message: '密码已更新，其他设备已退出登录' },
      setSession: rotated,
    };
  }

  async bindEmail(params: {
    sessionToken?: string | null;
    currentPassword: string;
    email: string;
    originUrl: string;
    ipKey?: string;
  }): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const sess = await this.resolveSession(params.sessionToken);
    if (!sess || !sess.account_id) {
      return { status: 401, body: { ok: false, message: '请先登录正式账号' } };
    }
    const allowed = await this.checkRateLimit(
      `bindmail:${params.ipKey ?? 'local'}:${sess.account_id}`,
      10,
      15 * 60 * 1000,
    );
    if (!allowed) {
      return { status: 429, body: { ok: false, message: '尝试过于频繁，请 15 分钟后再试' } };
    }
    if (!isValidEmail(params.email || '')) {
      return { status: 400, body: { ok: false, message: '请输入有效的邮箱地址' } };
    }
    // Production safety (S5): if mailer is unconfigured in production, disable email binding cleanly without leaking links
    if (!this.opts.mailer.isConfigured && !this.opts.mailer.devExposeLinks) {
      return {
        status: 503,
        body: { ok: false, message: '当前服务器尚未启用邮件服务，暂不支持绑定找回邮箱' },
      };
    }

    const acc = await this.db.first<AccountRow>('SELECT * FROM accounts WHERE id = ?', [sess.account_id]);
    if (!acc || !(await verifyPassword(params.currentPassword || '', acc.password_hash))) {
      return { status: 403, body: { ok: false, message: '当前密码验证失败' } };
    }

    const now = this.now();
    const targetEmail = normalizeEmail(params.email);
    const rawVerifyToken = generateRandomToken(24);
    const tokenHash = await sha256Hex(rawVerifyToken);

    await this.runBatch([
      {
        sql: `UPDATE email_tokens SET used_at = ? WHERE account_id = ? AND purpose = 'verify_email' AND used_at IS NULL`,
        params: [now, acc.id],
      },
      {
        sql: 'UPDATE accounts SET pending_email_norm = ?, updated_at = ? WHERE id = ?',
        params: [targetEmail, now, acc.id],
      },
      {
        sql: `INSERT INTO email_tokens (token_hash, account_id, purpose, target_email, expires_at, used_at, created_at)
              VALUES (?, ?, 'verify_email', ?, ?, NULL, ?)`,
        params: [tokenHash, acc.id, targetEmail, now + EMAIL_TOKEN_TTL_MS, now],
      },
    ]);

    const verifyUrl = `${params.originUrl.replace(/\/+$/, '')}/?verify_email=${rawVerifyToken}`;
    const mailRes = await this.opts.mailer.sendVerificationEmail(
      targetEmail,
      verifyUrl,
      acc.username_display,
    );
    const profile = await this.loadProfilePayload(acc.profile_id);
    if (!mailRes.sent && !mailRes.devPreviewLink) {
      return {
        status: 503,
        body: {
          ok: false,
          message: '验证邮件投递失败，请稍后重试',
          profile: profile ?? undefined,
        },
      };
    }
    return {
      body: {
        ok: true,
        message: mailRes.sent
          ? '验证邮件已发送，请在 15 分钟内点击链接完成绑定（验证前原邮箱仍有效）'
          : '开发预览模式：已生成本地验证链接',
        profile: profile ?? undefined,
        ...(mailRes.devPreviewLink ? { devPreviewLink: mailRes.devPreviewLink } : {}),
      },
    };
  }

  async verifyEmailToken(rawToken: string): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    if (!rawToken) return { status: 400, body: { ok: false, message: '无效的验证链接' } };
    const tokenHash = await sha256Hex(rawToken.trim());
    const now = this.now();

    const outcome = await this.runTx(async (): Promise<'ok' | 'invalid' | 'stale_email'> => {
      const row = await this.db.first<{ account_id: string; target_email: string }>(
        `SELECT account_id, target_email FROM email_tokens
         WHERE token_hash = ? AND purpose = 'verify_email' AND used_at IS NULL AND expires_at > ?`,
        [tokenHash, now],
      );
      if (!row) return 'invalid';

      // Atomic single-batch consume + account update (D1 & SQLite parity)
      const [consumed, accUpdated] = await this.runBatch([
        {
          sql: `UPDATE email_tokens
                SET used_at = ?
                WHERE token_hash = ? AND purpose = 'verify_email' AND used_at IS NULL AND expires_at > ?`,
          params: [now, tokenHash, now],
        },
        {
          sql: `UPDATE accounts
                SET email_norm = ?, email_verified = 1, pending_email_norm = NULL, updated_at = ?
                WHERE id = ? AND pending_email_norm = ?
                  AND EXISTS (SELECT 1 FROM email_tokens WHERE token_hash = ? AND used_at = ?)`,
          params: [row.target_email, now, row.account_id, row.target_email, tokenHash, now],
        },
      ]);
      if ((consumed?.changes ?? 0) !== 1) return 'invalid';
      if ((accUpdated?.changes ?? 0) !== 1) return 'stale_email';
      return 'ok';
    });

    if (outcome === 'invalid') {
      return { status: 400, body: { ok: false, message: '验证链接已失效或已被使用' } };
    }
    if (outcome === 'stale_email') {
      return { status: 400, body: { ok: false, message: '验证链接与当前待验证邮箱不匹配，请使用最新邮件' } };
    }
    return { body: { ok: true, message: '找回邮箱已验证并生效' } };
  }

  async requestPasswordReset(params: {
    identifier: string;
    originUrl: string;
    ipKey: string;
  }): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const neutral = '若该账号已绑定并验证找回邮箱，重置链接已发送，请在 15 分钟内查收邮件。';
    const allowed = await this.checkRateLimit(`forgot:${params.ipKey}`, 5, 15 * 60 * 1000);
    if (!allowed) {
      return { status: 429, body: { ok: false, message: '请求过于频繁，请稍后再试' } };
    }

    // Production safety (S5): refuse to issue/log reset tokens when mailer is disabled in production
    if (!this.opts.mailer.isConfigured && !this.opts.mailer.devExposeLinks) {
      return {
        status: 503,
        body: { ok: false, message: '当前服务器尚未启用邮件服务，暂不支持邮箱找回密码' },
      };
    }

    const q = (params.identifier || '').trim().toLowerCase();
    if (!q) return { body: { ok: true, message: neutral } };

    const acc = await this.db.first<AccountRow>(
      'SELECT * FROM accounts WHERE username_norm = ? OR email_norm = ?',
      [q, q],
    );
    // Unverified or unbound email CANNOT reset password (return same neutral text to avoid enumeration)
    if (!acc || !acc.email_norm || acc.email_verified !== 1) {
      return { body: { ok: true, message: neutral } };
    }

    const now = this.now();
    const rawResetToken = generateRandomToken(24);
    const tokenHash = await sha256Hex(rawResetToken);
    await this.runBatch([
      {
        sql: `UPDATE email_tokens SET used_at = ? WHERE account_id = ? AND purpose = 'reset_password' AND used_at IS NULL`,
        params: [now, acc.id],
      },
      {
        sql: `INSERT INTO email_tokens (token_hash, account_id, purpose, target_email, expires_at, used_at, created_at)
              VALUES (?, ?, 'reset_password', ?, ?, NULL, ?)`,
        params: [tokenHash, acc.id, acc.email_norm, now + EMAIL_TOKEN_TTL_MS, now],
      },
    ]);
    const resetUrl = `${params.originUrl.replace(/\/+$/, '')}/?reset_token=${rawResetToken}`;
    const mailRes = await this.opts.mailer.sendPasswordResetEmail(
      acc.email_norm,
      resetUrl,
      acc.username_display,
    );
    return {
      body: {
        ok: true,
        message: neutral,
        ...(mailRes.devPreviewLink ? { devPreviewLink: mailRes.devPreviewLink } : {}),
      },
    };
  }

  async confirmPasswordReset(params: {
    token: string;
    newPassword: string;
  }): Promise<ServiceResult<AuthMutationResponse>> {
    await this.ensureSchema();
    const passErr = validatePasswordStrength(params.newPassword);
    if (passErr) return { status: 400, body: { ok: false, message: passErr } };

    const tokenHash = await sha256Hex((params.token || '').trim());
    // Compute PBKDF2 hash BEFORE entering DB write transaction
    const nextHash = await hashPassword(params.newPassword);
    const now = this.now();

    const applied = await this.runTx(async (): Promise<boolean> => {
      const row = await this.db.first<{ account_id: string }>(
        `SELECT account_id FROM email_tokens
         WHERE token_hash = ? AND purpose = 'reset_password' AND used_at IS NULL AND expires_at > ?`,
        [tokenHash, now],
      );
      if (!row) return false;

      // Atomic single-batch token consumption + password update + session revocation (S5 + D1 parity)
      const [consumed] = await this.runBatch([
        {
          sql: `UPDATE email_tokens
                SET used_at = ?
                WHERE token_hash = ? AND purpose = 'reset_password' AND used_at IS NULL AND expires_at > ?`,
          params: [now, tokenHash, now],
        },
        {
          sql: `UPDATE accounts SET password_hash = ?, updated_at = ?
                WHERE id = ?
                  AND EXISTS (SELECT 1 FROM email_tokens WHERE token_hash = ? AND used_at = ?)`,
          params: [nextHash, now, row.account_id, tokenHash, now],
        },
        {
          sql: `UPDATE sessions SET revoked_at = ?
                WHERE account_id = ?
                  AND EXISTS (SELECT 1 FROM email_tokens WHERE token_hash = ? AND used_at = ?)`,
          params: [now, row.account_id, tokenHash, now],
        },
      ]);
      return (consumed?.changes ?? 0) === 1;
    });

    if (!applied) {
      return { status: 400, body: { ok: false, message: '重置链接已过期或已使用，请重新申请' } };
    }
    return { body: { ok: true, message: '密码已重置，请使用新密码重新登录' }, clearSession: true };
  }

  async equipCosmetics(params: {
    sessionToken?: string | null;
    posterId?: string;
    boardId?: string;
    displayName?: string;
    expectedVersion?: number;
  }): Promise<ServiceResult<EquipCosmeticsResponse>> {
    await this.ensureSchema();
    const { profileId, setSession } = await this.ensureGuest(params.sessionToken, params.displayName);
    const profile = await this.loadProfilePayload(profileId);
    if (!profile) return { status: 404, body: { ok: false, message: '档案不存在' } };

    if (
      typeof params.expectedVersion === 'number' &&
      params.expectedVersion !== profile.profileVersion
    ) {
      return {
        status: 409,
        body: {
          ok: false,
          conflict: true,
          message: '其他设备已更新搭配，已为你刷新最新档案',
          profile,
        },
        setSession,
      };
    }

    let nextPoster = profile.equippedPosterId;
    let nextBoard = profile.equippedBoardId;
    let nextName = profile.displayName;

    if (params.posterId !== undefined) {
      if (!isValidPosterId(params.posterId) || !profile.ownedPosters.includes(params.posterId)) {
        return { status: 403, body: { ok: false, message: '尚未解锁该海报，无法装备', profile }, setSession };
      }
      nextPoster = params.posterId;
    }
    if (params.boardId !== undefined) {
      if (!isValidBoardId(params.boardId) || !profile.ownedBoards.includes(params.boardId)) {
        return { status: 403, body: { ok: false, message: '尚未解锁该棋盘，无法装备', profile }, setSession };
      }
      nextBoard = params.boardId;
    }
    if (params.displayName !== undefined && params.displayName.trim()) {
      nextName = params.displayName.trim().slice(0, 14);
    }

    const now = this.now();
    // Atomic Compare-And-Swap on profile_version (S4): prevents lost updates under concurrent writes
    const versionToMatch =
      typeof params.expectedVersion === 'number' ? params.expectedVersion : profile.profileVersion;
    const upd = await this.db.run(
      `UPDATE profiles
       SET equipped_poster_id = ?, equipped_board_id = ?, display_name = ?, profile_version = profile_version + 1, updated_at = ?
       WHERE id = ? AND profile_version = ?`,
      [nextPoster, nextBoard, nextName, now, profileId, versionToMatch],
    );
    if (upd.changes !== 1) {
      const latest = await this.loadProfilePayload(profileId);
      return {
        status: 409,
        body: {
          ok: false,
          conflict: true,
          message: '其他设备已更新搭配，已为你刷新最新档案',
          profile: latest ?? profile,
        },
        setSession,
      };
    }

    const updated = await this.loadProfilePayload(profileId);
    return { body: { ok: true, profile: updated ?? undefined }, setSession };
  }

  /**
   * Unified repeatable redeem code (Section 6.5):
   * Grants all currently released posters + boards not yet owned. Never persists raw code, never alters stats/wins.
   */
  async redeemCode(params: {
    sessionToken?: string | null;
    rawCode: string;
    displayName?: string;
    ipKey: string;
  }): Promise<ServiceResult<RedeemCodeResponse>> {
    await this.ensureSchema();
    const allowed = await this.checkRateLimit(`redeem:${params.ipKey}`, 15, 10 * 60 * 1000);
    if (!allowed) {
      return {
        status: 429,
        body: { ok: false, message: '兑换尝试过于频繁，请稍后再试', addedPosters: [], addedBoards: [] },
      };
    }

    const valid = await verifyRedeemCodeHash(params.rawCode || '', this.opts.redeemCodeSha256);
    if (!valid) {
      return {
        status: 400,
        body: { ok: false, message: '兑换码无效，请核对后重试', addedPosters: [], addedBoards: [] },
      };
    }

    const { profileId, setSession } = await this.ensureGuest(params.sessionToken, params.displayName);
    const now = this.now();
    const { posterIds, boardIds } = this.getCatalog();
    const addedPosters: string[] = [];
    const addedBoards: string[] = [];

    const insertStmts: SqlBatchStatement[] = [];
    for (const pid of posterIds) {
      insertStmts.push({
        sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at)
              VALUES (?, 'poster', ?, 'redeem', ?)`,
        params: [profileId, pid, now],
      });
    }
    for (const bid of boardIds) {
      insertStmts.push({
        sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at)
              VALUES (?, 'board', ?, 'redeem', ?)`,
        params: [profileId, bid, now],
      });
    }

    const batchRes = await this.runBatch(insertStmts);
    for (let i = 0; i < posterIds.length; i++) {
      if ((batchRes[i]?.changes ?? 0) > 0) addedPosters.push(posterIds[i]);
    }
    for (let i = 0; i < boardIds.length; i++) {
      if ((batchRes[posterIds.length + i]?.changes ?? 0) > 0) addedBoards.push(boardIds[i]);
    }

    if (addedPosters.length > 0 || addedBoards.length > 0) {
      await this.db.run(
        'UPDATE profiles SET profile_version = profile_version + 1, updated_at = ? WHERE id = ?',
        [now, profileId],
      );
    }

    const profile = await this.loadProfilePayload(profileId);
    const totalAdded = addedPosters.length + addedBoards.length;
    const message =
      totalAdded === 0
        ? '当前收藏已集齐，上新后可以再次兑换'
        : `新增 ${addedPosters.length} 张海报、${addedBoards.length} 块棋盘`;

    return {
      body: { ok: true, message, addedPosters, addedBoards, profile: profile ?? undefined },
      setSession,
    };
  }

  private async resolveActiveProfileId(profileId: string): Promise<string | null> {
    let cur = profileId;
    for (let hop = 0; hop < 5; hop++) {
      const row = await this.db.first<{ id: string; merged_into_profile_id: string | null }>(
        'SELECT id, merged_into_profile_id FROM profiles WHERE id = ?',
        [cur],
      );
      if (!row) return null;
      if (!row.merged_into_profile_id) return row.id;
      cur = row.merged_into_profile_id;
    }
    return cur;
  }

  private async settleSingleMatchReward(
    idemKey: string,
    ev: MatchParticipantRewardEvent,
    targetProfileId: string,
  ): Promise<{ profileId: string; newPosters: string[]; newBoards: string[] } | null> {
    const now = this.now();
    const featsEarned: string[] = [];
    if (ev.wallsBrokenTotal >= 6) featsEarned.push('single_match_walls_6');
    if (ev.maxWinStreak >= 4) featsEarned.push('win_streak_4');
    if (ev.decisiveClutch10Pct) featsEarned.push('clutch_decisive_10pct');
    if (ev.killsTotal >= 8) featsEarned.push('single_match_kills_8');
    if (ev.tripleRicochetKills >= 1) featsEarned.push('triple_ricochet_kill');
    if (ev.maxSingleRoundKills >= 2) featsEarned.push('single_round_double_kill');

    const applyNonce = generateUuid();

    try {
      const applied = await this.runTx(async () => {
        const ledgerRow = await this.db.first<{ status: string }>(
          'SELECT status FROM match_reward_ledger WHERE idempotency_key = ?',
          [idemKey],
        );
        if (!ledgerRow || ledgerRow.status === 'applied') {
          return null;
        }

        const preSnap = await this.loadProfilePayload(targetProfileId);
        const projectedNewly = preSnap
          ? evaluateNewlyEarnedUnlockIds(
              {
                winsTotal: preSnap.stats.winsTotal + (ev.wonMatch ? 1 : 0),
                roundWinsTotal: preSnap.stats.roundWinsTotal + ev.roundWins,
                capturesTotal: preSnap.stats.capturesTotal + ev.capturesTotal,
                earnedAwards: Array.from(new Set([...preSnap.stats.earnedAwards, ...ev.awardIds])),
                earnedFeats: Array.from(new Set([...preSnap.stats.earnedFeats, ...featsEarned])),
              },
              new Set(preSnap.ownedPosters),
              new Set(preSnap.ownedBoards),
            )
          : { posters: [] as string[], boards: [] as string[] };

        // Single atomic batch (BEGIN IMMEDIATE..COMMIT on Node SQLite, native db.batch() tx on Cloudflare D1):
        // commits ledger 'applied' + stats + achievements + newly unlocked cosmetics together!
        const coreStatements: SqlBatchStatement[] = [
          {
            sql: `UPDATE match_reward_ledger
                  SET status = 'applied', apply_nonce = ?, applied_at = ?, attempts = attempts + 1, last_error = NULL
                  WHERE idempotency_key = ? AND status = 'pending'`,
            params: [applyNonce, now, idemKey],
          },
          {
            sql: `UPDATE profiles
                  SET wins_total = wins_total + ?,
                      round_wins_total = round_wins_total + ?,
                      captures_total = captures_total + ?,
                      profile_version = profile_version + 1,
                      updated_at = ?
                  WHERE id = ?
                    AND EXISTS (SELECT 1 FROM match_reward_ledger WHERE idempotency_key = ? AND apply_nonce = ?)`,
            params: [
              ev.wonMatch ? 1 : 0,
              ev.roundWins,
              ev.capturesTotal,
              now,
              targetProfileId,
              idemKey,
              applyNonce,
            ],
          },
        ];

        for (const awardId of ev.awardIds) {
          coreStatements.push({
            sql: `INSERT OR IGNORE INTO profile_achievements (profile_id, kind, achievement_key, achieved_at, match_id)
                  SELECT ?, 'award', ?, ?, ?
                  WHERE EXISTS (SELECT 1 FROM match_reward_ledger WHERE idempotency_key = ? AND apply_nonce = ?)`,
            params: [targetProfileId, awardId, now, ev.matchId, idemKey, applyNonce],
          });
        }
        for (const featKey of featsEarned) {
          coreStatements.push({
            sql: `INSERT OR IGNORE INTO profile_achievements (profile_id, kind, achievement_key, achieved_at, match_id)
                  SELECT ?, 'feat', ?, ?, ?
                  WHERE EXISTS (SELECT 1 FROM match_reward_ledger WHERE idempotency_key = ? AND apply_nonce = ?)`,
            params: [targetProfileId, featKey, now, ev.matchId, idemKey, applyNonce],
          });
        }

        const posterStartIdx = coreStatements.length;
        for (const pid of projectedNewly.posters) {
          coreStatements.push({
            sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at)
                  SELECT ?, 'poster', ?, 'unlock', ?
                  WHERE EXISTS (SELECT 1 FROM match_reward_ledger WHERE idempotency_key = ? AND apply_nonce = ?)`,
            params: [targetProfileId, pid, now, idemKey, applyNonce],
          });
        }
        const boardStartIdx = coreStatements.length;
        for (const bid of projectedNewly.boards) {
          coreStatements.push({
            sql: `INSERT OR IGNORE INTO profile_cosmetics (profile_id, item_type, item_id, source, granted_at)
                  SELECT ?, 'board', ?, 'unlock', ?
                  WHERE EXISTS (SELECT 1 FROM match_reward_ledger WHERE idempotency_key = ? AND apply_nonce = ?)`,
            params: [targetProfileId, bid, now, idemKey, applyNonce],
          });
        }

        const batchResults = await this.runBatch(coreStatements);
        if (!batchResults[0] || batchResults[0].changes !== 1) {
          return null;
        }

        const grantedPosters: string[] = [];
        for (let i = 0; i < projectedNewly.posters.length; i++) {
          if ((batchResults[posterStartIdx + i]?.changes ?? 0) > 0) {
            grantedPosters.push(projectedNewly.posters[i]);
          }
        }
        const grantedBoards: string[] = [];
        for (let i = 0; i < projectedNewly.boards.length; i++) {
          if ((batchResults[boardStartIdx + i]?.changes ?? 0) > 0) {
            grantedBoards.push(projectedNewly.boards[i]);
          }
        }

        return {
          profileId: targetProfileId,
          newPosters: grantedPosters,
          newBoards: grantedBoards,
        };
      });

      return applied;
    } catch (err) {
      // Best-effort record attempt & error on the still-'pending' ledger row so recovery/retry can replay cleanly
      const errText = (err instanceof Error ? err.message : String(err)).slice(0, 240);
      try {
        await this.db.run(
          `UPDATE match_reward_ledger
           SET attempts = attempts + 1, last_error = ?
           WHERE idempotency_key = ? AND status = 'pending'`,
          [errText, idemKey],
        );
      } catch {
        // ignore secondary failure
      }
      throw err;
    }
  }

  /**
   * Authoritative server-side match reward settlement (S3):
   * 1. Persists a durable 'pending' ledger record with full event payload per (matchId, profileId).
   * 2. Atomically credits stats, achievements, cosmetics, and marks ledger 'applied' (rolling back cleanly on any failure).
   * 3. Follows merged_into_profile_id if a guest merged before late match settlement arrived.
   */
  async applyMatchRewards(events: readonly MatchParticipantRewardEvent[]): Promise<
    Array<{ profileId: string; newPosters: string[]; newBoards: string[] }>
  > {
    await this.ensureSchema();
    const now = this.now();
    const grantedSummary: Array<{ profileId: string; newPosters: string[]; newBoards: string[] }> = [];
    let firstError: unknown = null;

    for (const ev of events) {
      if (!ev.profileId) continue;
      const targetProfileId = await this.resolveActiveProfileId(ev.profileId);
      if (!targetProfileId) continue;

      // Keyed by original matchId + original profileId so replays & retries map to the same ledger entry
      const idemKey = `${ev.matchId}:${ev.profileId}:match_settle`;
      await this.db.run(
        `INSERT OR IGNORE INTO match_reward_ledger
         (idempotency_key, profile_id, match_id, event_type, payload_json, status, attempts, applied_at, apply_nonce, last_error, created_at)
         VALUES (?, ?, ?, 'match_settle', ?, 'pending', 0, NULL, NULL, NULL, ?)`,
        [idemKey, targetProfileId, ev.matchId, JSON.stringify(ev), now],
      );

      try {
        const res = await this.settleSingleMatchReward(idemKey, ev, targetProfileId);
        if (res) grantedSummary.push(res);
      } catch (err) {
        if (!firstError) firstError = err;
      }
    }

    if (firstError) {
      throw firstError;
    }
    return grantedSummary;
  }

  /**
   * Replays any 'pending' match reward ledger entries left behind by transient DB errors or unclean shutdowns.
   */
  async retryPendingMatchRewards(limit = 50): Promise<number> {
    await this.ensureSchema();
    const pending = await this.db.all<{
      idempotency_key: string;
      profile_id: string;
      payload_json: string;
    }>(
      `SELECT idempotency_key, profile_id, payload_json
       FROM match_reward_ledger
       WHERE status = 'pending'
       ORDER BY created_at ASC
       LIMIT ?`,
      [limit],
    );
    let settled = 0;
    for (const row of pending) {
      try {
        const ev = JSON.parse(row.payload_json) as MatchParticipantRewardEvent;
        const targetProfileId = await this.resolveActiveProfileId(row.profile_id);
        if (!targetProfileId) continue;
        const res = await this.settleSingleMatchReward(row.idempotency_key, ev, targetProfileId);
        if (res) settled++;
      } catch {
        // leave pending for next retry cycle
      }
    }
    return settled;
  }

  async getPendingRewardCount(): Promise<number> {
    await this.ensureSchema();
    const row = await this.db.first<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM match_reward_ledger WHERE status = 'pending'`,
    );
    return Number(row?.cnt ?? 0);
  }
}
