export const MAX_JSON_BODY_BYTES = 32 * 1024;
export const DEFAULT_ALLOWED_ORIGINS = "https://applegeese.com";
export const DAILY_ANCHOR_UTC = Date.UTC(2026, 11, 28);

export function json(data, status = 200, headers = {}) {
    const h = new Headers(headers || {});
    h.set("Content-Type", "application/json");
    if (!h.has("Cache-Control")) {
        h.set("Cache-Control", "no-store");
    }
    return new Response(JSON.stringify(data), { status: status || 200, headers: h });
}

export async function sha256Hex(value) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
    return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

export async function ipHash(request, env, day) {
    const ip = request.headers.get("CF-Connecting-IP") || "";
    const hex = await sha256Hex(`${ip}|${day}|${env.IP_SALT || ""}`);
    return hex.slice(0, 32);
}

export function isValidPlayerId(value) {
    return typeof value === "string" && /^[A-Za-z0-9_-]{22}$/.test(value);
}

export async function playerHash(player, env) {
    const hex = await sha256Hex(`${player}|${env.IP_SALT || ""}`);
    return hex.slice(0, 32);
}

export function allowedOrigins(env) {
    const raw = env && env.ALLOWED_ORIGINS ? String(env.ALLOWED_ORIGINS) : DEFAULT_ALLOWED_ORIGINS;
    return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

export function isAllowedOrigin(request, env) {
    const origin = request.headers.get("Origin");
    if (!origin) return false;
    return allowedOrigins(env).indexOf(origin) !== -1;
}

// Shared POST transport checks: method, allowed Origin, JSON content-type and byte size.
export async function parseJsonPost(request, env, maxBytes = MAX_JSON_BODY_BYTES) {
    if (request.method !== "POST") {
        return { ok: false, response: json({ ok: false, error: "method not allowed" }, 405) };
    }
    if (!isAllowedOrigin(request, env)) {
        return { ok: false, response: json({ ok: false, error: "forbidden" }, 403) };
    }
    const ct = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (ct !== "application/json") {
        return { ok: false, response: json({ ok: false, error: "content type must be application/json" }, 415) };
    }
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (isFinite(contentLength) && contentLength > maxBytes) {
        return { ok: false, response: json({ ok: false, error: "payload too large" }, 413) };
    }

    let rawBytes;
    try {
        rawBytes = await request.arrayBuffer();
    } catch (e) {
        return { ok: false, response: json({ ok: false, error: "bad request" }, 400) };
    }
    if (rawBytes.byteLength > maxBytes) {
        return { ok: false, response: json({ ok: false, error: "payload too large" }, 413) };
    }

    let body;
    try {
        body = JSON.parse(new TextDecoder().decode(rawBytes));
    } catch (e) {
        return { ok: false, response: json({ ok: false, error: "bad request" }, 400) };
    }
    return { ok: true, body };
}

export function utcDay(offsetDays) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (offsetDays || 0)));
    return d.toISOString().slice(0, 10);
}

export function shiftDay(day, offsetDays) {
    const d = new Date(day + "T00:00:00Z");
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (offsetDays || 0)))
        .toISOString()
        .slice(0, 10);
}

export function isRealDayString(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + "T00:00:00Z");
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// Monday of the UTC Monday–Sunday week containing `day`.
export function mondayForDay(day) {
    const d = new Date(day + "T00:00:00Z");
    const offset = (d.getUTCDay() + 6) % 7;
    return shiftDay(day, -offset);
}

export function isMonday(day) {
    return isRealDayString(day) && new Date(day + "T00:00:00Z").getUTCDay() === 1;
}

export function dailyNumberForDay(day) {
    return Math.floor((Date.parse(day + "T00:00:00Z") - DAILY_ANCHOR_UTC) / 86400000) + 1;
}

export function formatSprintPrecise(ms) {
    return (Math.max(0, Math.round(Number(ms) || 0)) / 1000).toFixed(2) + "s";
}

// Public leaderboard tie-break: daily score DESC, sprint time_ms ASC, then created_at ASC, id ASC.
// Only counts status = 'ok' runs, so for hidden/flagged rows it yields rank as if visible.
export async function rankForRun(db, row) {
    if (row.mode === "daily") {
        const r = await db.prepare(
            `SELECT COUNT(*) + 1 AS rank FROM runs
             WHERE mode = 'daily' AND day = ? AND status = 'ok' AND (score > ? OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`
        ).bind(row.day, row.score, row.score, row.created_at, row.created_at, row.id).first();
        return r && r.rank ? Number(r.rank) : 1;
    }
    const r = await db.prepare(
        `SELECT COUNT(*) + 1 AS rank FROM runs
         WHERE mode = 'sprint' AND day = ? AND status = 'ok' AND (time_ms < ? OR (time_ms = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`
    ).bind(row.day, row.time_ms, row.time_ms, row.created_at, row.created_at, row.id).first();
    return r && r.rank ? Number(r.rank) : 1;
}
