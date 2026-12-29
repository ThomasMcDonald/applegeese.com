import { utcDay, shiftDay, dailyNumberForDay, formatSprintPrecise } from "./http.js";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function randomId() {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i++) out += BASE32_ALPHABET[bytes[i] & 31];
    return out;
}

export function randomHex32() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Rank a run would have on its public ('ok') board (as-if-visible for hidden/flagged runs).
export async function rankIfVisible(db, row) {
    if (row.mode === "daily") {
        const r = await db.prepare(
            `SELECT COUNT(*) + 1 AS rank FROM runs
             WHERE mode = 'daily' AND day = ? AND status = 'ok' AND
                 (score > ? OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`
        ).bind(row.day, row.score, row.score, row.created_at, row.created_at, row.id).first();
        return r && r.rank ? Number(r.rank) : 1;
    }
    const r = await db.prepare(
        `SELECT COUNT(*) + 1 AS rank FROM runs
         WHERE mode = 'sprint' AND day = ? AND status = 'ok' AND
             (time_ms < ? OR (time_ms = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`
    ).bind(row.day, row.time_ms, row.time_ms, row.created_at, row.created_at, row.id).first();
    return r && r.rank ? Number(r.rank) : 1;
}

// Builds D1 statements to change status (bumping updated_at, syncing shares.status, deleting cards).
export function statusChangeStatements(db, runId, status, nowMs = Date.now()) {
    return [
        db.prepare(`UPDATE runs SET status = ?, updated_at = ? WHERE id = ?`).bind(status, nowMs, runId),
        db.prepare(`UPDATE shares SET status = ? WHERE run_id = ?`).bind(status, runId),
        db.prepare(`DELETE FROM cards WHERE id = ?`).bind(runId)
    ];
}

// Optional Slack incoming-webhook alert: flagged runs that would have ranked top 10 (max 20/day).
export async function sendFlagAlert(context, env, runRow, suspicion) {
    try {
        if (!env || typeof env.MOD_WEBHOOK_URL !== "string" || !env.MOD_WEBHOOK_URL || !env.DB) return;
        const rank = await rankIfVisible(env.DB, runRow);
        if (rank > 10) return;

        const day = utcDay(0);
        const sub = await env.DB.prepare(
            `INSERT INTO submissions (mode, day, ip_hash, count) VALUES ('alerts', ?, 'global', 1)
             ON CONFLICT(mode, day, ip_hash) DO UPDATE SET count = count + 1
             RETURNING count`
        ).bind(day).first();
        if (sub && Number(sub.count) > 20) return;

        const tag = String(runRow.tag || "???");
        const boardLabel = runRow.mode === "sprint"
            ? `sprint · ${formatSprintPrecise(runRow.time_ms)}`
            : `daily #${dailyNumberForDay(runRow.day)} · ${Number(runRow.score || 0)}`;
        const message = `flagged: ${tag} · ${boardLabel} · suspicion ${Math.round(Number(suspicion) || 0)} · applegeese.com/admin`;
        await fetch(env.MOD_WEBHOOK_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: message }),
            signal: AbortSignal.timeout(8000)
        }).then(() => undefined).catch(() => undefined);
    } catch (e) {
        // Alerts are best-effort and never affect moderation or posting.
    }
}

export function cleanupUsedTickets(context, env) {
    try {
        if (!context || typeof context.waitUntil !== "function" || !env || !env.DB) return;
        const cutoff = shiftDay(utcDay(0), -2);
        context.waitUntil(
            env.DB.prepare(`DELETE FROM used_tickets WHERE day < ?`).bind(cutoff).run().catch(() => undefined)
        );
    } catch (e) {
        // Ignore cleanup scheduling failures.
    }
}
