CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    mode TEXT CHECK (mode IN ('daily','sprint')),
    day TEXT,
    tag TEXT,
    score INTEGER,
    time_ms INTEGER,
    neck INTEGER,
    ghost TEXT,
    ip_hash TEXT,
    created_at INTEGER,
    UNIQUE (mode, day, ip_hash)
);

CREATE INDEX IF NOT EXISTS idx_runs_daily_board
    ON runs (mode, day, score DESC, created_at);

CREATE INDEX IF NOT EXISTS idx_runs_sprint_board
    ON runs (mode, day, time_ms ASC, created_at);

CREATE TABLE IF NOT EXISTS submissions (
    mode TEXT NOT NULL,
    day TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (mode, day, ip_hash)
);
