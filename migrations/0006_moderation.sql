ALTER TABLE runs ADD COLUMN status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','flagged','hidden'));
ALTER TABLE runs ADD COLUMN suspicion INTEGER;
ALTER TABLE runs ADD COLUMN features TEXT;

CREATE TABLE IF NOT EXISTS shares (
    id TEXT PRIMARY KEY,
    run_id TEXT,
    player_hash TEXT,
    created_at INTEGER,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','flagged','hidden'))
);

DROP INDEX IF EXISTS idx_runs_daily_board;
DROP INDEX IF EXISTS idx_runs_sprint_board;

CREATE INDEX idx_runs_daily_board
    ON runs (mode, day, status, score DESC, created_at);

CREATE INDEX idx_runs_sprint_board
    ON runs (mode, day, status, time_ms ASC, created_at);

CREATE INDEX IF NOT EXISTS idx_runs_status_updated
    ON runs (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_shares_run_id
    ON shares (run_id);

CREATE TABLE IF NOT EXISTS used_tickets (
    nonce TEXT PRIMARY KEY,
    day TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_used_tickets_day
    ON used_tickets (day);

CREATE TABLE IF NOT EXISTS bans (
    kind TEXT CHECK (kind IN ('player','ip')),
    hash TEXT,
    reason TEXT,
    until INTEGER,
    created_at INTEGER,
    PRIMARY KEY (kind, hash)
);

CREATE TABLE IF NOT EXISTS reports (
    run_id TEXT NOT NULL,
    player_hash TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (run_id, player_hash)
);

CREATE INDEX IF NOT EXISTS idx_reports_run_reason
    ON reports (run_id, reason);

CREATE TABLE IF NOT EXISTS trusted_players (
    player_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS blocked_tags (
    tag TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mod_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    run_id TEXT,
    at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mod_log_at
    ON mod_log (at DESC);
