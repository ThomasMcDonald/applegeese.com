// Static 3-letter offensive blocklist plus leetspeak normalisation.
// Normalise: uppercase, then map 0→O, 1→I, 3→E, 4→A, 5→S, 7→T, 8→B.
export const LEET_MAP = {
    "0": "O",
    "1": "I",
    "3": "E",
    "4": "A",
    "5": "S",
    "7": "T",
    "8": "B"
};

export const TAG_BLOCKLIST = new Set([
    "ASS", "CUM", "FCK", "FUC", "FUK", "JIZ", "KKK", "SHT", "TIT", "WTF", "SEX", "GFY", "NIG",
    "FAG", "FGT", "CNT", "DCK", "DIC", "DIK", "COK", "COC", "KOK", "CUN", "KUM", "SUX", "SOB",
    "BCH", "BTC", "HOR", "HUR", "SLT", "SKT", "THO", "TH0", "JIZ", "JZZ", "GAY", "LBG", "NGR",
    "NGA", "NZI", "NAZ", "SSS", "PDF", "PED", "RAP", "RPE", "MOL", "VAG", "PNS", "PNI", "PUS",
    "TIT", "TOY", "KYS", "KIL", "DIE", "MUR", "KFR", "HIT", "HIV", "AIDS"
]);

export function normalizeTag(tag) {
    return String(tag || "")
        .toUpperCase()
        .replace(/[0134578]/g, (ch) => LEET_MAP[ch] || ch);
}

export function isBlockedTagStatic(tag) {
    const raw = String(tag || "").toUpperCase();
    const norm = normalizeTag(raw);
    return TAG_BLOCKLIST.has(raw) || TAG_BLOCKLIST.has(norm);
}

// Check against admin-managed blocked_tags table (stores both raw and normalised forms).
export function blockedTagQuery(db, tag) {
    const raw = String(tag || "").toUpperCase();
    const norm = normalizeTag(raw);
    return db.prepare(
        `SELECT tag FROM blocked_tags WHERE tag IN (?, ?) LIMIT 1`
    ).bind(raw, norm);
}
