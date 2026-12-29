CREATE TABLE IF NOT EXISTS event_counts (
    day TEXT NOT NULL,
    event TEXT NOT NULL,
    dim TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT '',
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, event, dim, device)
);

CREATE TABLE IF NOT EXISTS daily_players (
    day TEXT NOT NULL,
    player_hash TEXT NOT NULL,
    first_seen INTEGER NOT NULL,
    device TEXT,
    country TEXT,
    PRIMARY KEY (day, player_hash)
);

CREATE TABLE IF NOT EXISTS players (
    player_hash TEXT PRIMARY KEY,
    first_day TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_counts_day_event
    ON event_counts (day, event);

CREATE INDEX IF NOT EXISTS idx_daily_players_player_day
    ON daily_players (player_hash, day);

CREATE INDEX IF NOT EXISTS idx_players_first_day
    ON players (first_day);
