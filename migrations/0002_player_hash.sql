CREATE TABLE runs_new (
    id TEXT PRIMARY KEY,
    mode TEXT CHECK (mode IN ('daily','sprint')),
    day TEXT,
    tag TEXT,
    score INTEGER,
    time_ms INTEGER,
    neck INTEGER,
    ghost TEXT,
    ip_hash TEXT,
    player_hash TEXT NOT NULL,
    created_at INTEGER,
    updated_at INTEGER NOT NULL,
    UNIQUE (mode, day, player_hash)
);

INSERT INTO runs_new (id, mode, day, tag, score, time_ms, neck, ghost, ip_hash, player_hash, created_at, updated_at)
SELECT id, mode, day, tag, score, time_ms, neck, ghost, ip_hash, ip_hash, created_at, created_at
FROM runs;

DROP TABLE runs;
ALTER TABLE runs_new RENAME TO runs;

CREATE INDEX IF NOT EXISTS idx_runs_daily_board
    ON runs (mode, day, score DESC, created_at);

CREATE INDEX IF NOT EXISTS idx_runs_sprint_board
    ON runs (mode, day, time_ms ASC, created_at);

CREATE INDEX IF NOT EXISTS idx_runs_player_board
    ON runs (mode, day, player_hash);
