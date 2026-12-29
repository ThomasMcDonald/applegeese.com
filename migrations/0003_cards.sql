CREATE TABLE IF NOT EXISTS cards (
    id TEXT NOT NULL,
    v INTEGER NOT NULL,
    png BLOB NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (id, v)
);
