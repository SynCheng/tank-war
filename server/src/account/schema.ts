export const ACCOUNT_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('guest', 'registered')),
    display_name TEXT NOT NULL DEFAULT '指挥官',
    equipped_poster_id TEXT NOT NULL DEFAULT 'tank_blueprint',
    equipped_board_id TEXT NOT NULL DEFAULT 'board_classic_blueprint',
    profile_version INTEGER NOT NULL DEFAULT 1,
    wins_total INTEGER NOT NULL DEFAULT 0,
    round_wins_total INTEGER NOT NULL DEFAULT 0,
    captures_total INTEGER NOT NULL DEFAULT 0,
    merged_into_profile_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
    username_norm TEXT NOT NULL UNIQUE,
    username_display TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    email_norm TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    pending_email_norm TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_accounts_email_norm ON accounts(email_norm)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('guest', 'auth')),
    remember_me INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_profile ON sessions(profile_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id)`,
  `CREATE TABLE IF NOT EXISTS profile_cosmetics (
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK (item_type IN ('poster', 'board')),
    item_id TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('default', 'unlock', 'redeem', 'guest_merge')),
    granted_at INTEGER NOT NULL,
    PRIMARY KEY (profile_id, item_type, item_id)
  )`,
  `CREATE TABLE IF NOT EXISTS profile_achievements (
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('award', 'feat')),
    achievement_key TEXT NOT NULL,
    achieved_at INTEGER NOT NULL,
    match_id TEXT,
    PRIMARY KEY (profile_id, kind, achievement_key)
  )`,
  `CREATE TABLE IF NOT EXISTS match_reward_ledger (
    idempotency_key TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    match_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied')),
    attempts INTEGER NOT NULL DEFAULT 0,
    applied_at INTEGER,
    apply_nonce TEXT,
    last_error TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_match_reward_ledger_status ON match_reward_ledger(status, created_at)`,
  `CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
    target_email TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  )`,
];
