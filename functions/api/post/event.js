import {
    json,
    ipHash,
    playerHash,
    isValidPlayerId,
    parseJsonPost,
    utcDay,
    shiftDay
} from "../../_lib/http.js";

const MAX_EVENTS = 40;
const MAX_BODY_BYTES = 4 * 1024;
const MAX_POSTS_PER_DAY = 30;

const MODE_DIMS = ["classic", "daily", "wrapped", "timed", "sprint"];
const ALLOWED_DIMS = {
    session: ["direct", "r-link", "ghost-link", "pwa"],
    run_start: MODE_DIMS,
    run_end: MODE_DIMS,
    sprint_complete: [""],
    post: ["daily", "sprint"],
    post_fail: ["turnstile", "verification", "offline", "rate limited", "bad request", "other", ""],
    share: ["native", "copy", "x", "bluesky", "result-text"],
    trace_save: [""],
    race_start: ["leaderboard", "r-link", "ghost-link", "rival"],
    lb_open: ["daily", "sprint", "weekly"],
    mode_unlock: MODE_DIMS,
    theme: ["blood", "rosepine", "dawn", "paper", "catppuccin", "gruvbox", "tokyonight"],
    pwa_install: [""]
};

function sanitizeCountry(cf) {
    const c = cf && typeof cf.country === "string" ? cf.country.toUpperCase() : "";
    return /^[A-Z]{2}$/.test(c) ? c : null;
}

export async function onRequest(context) {
    const { request, env } = context;

    // Same Origin and size checks as other write endpoints (max 4 KB); no Turnstile.
    const parsed = await parseJsonPost(request, env, MAX_BODY_BYTES);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!isValidPlayerId(body.player)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (body.device !== "touch" && body.device !== "desktop") {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!Array.isArray(body.events) || body.events.length > MAX_EVENTS) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!env.DB || !env.IP_SALT) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    // Allowlist-filter events and dims; clamp counts to 1–50 and merge duplicates.
    const merged = new Map();
    for (let i = 0; i < body.events.length; i++) {
        const item = body.events[i];
        if (!Array.isArray(item) || item.length < 2) continue;
        const e = typeof item[0] === "string" ? item[0] : "";
        const d = typeof item[1] === "string" ? item[1].slice(0, 32) : "";
        if (!Object.prototype.hasOwnProperty.call(ALLOWED_DIMS, e)) continue;
        if (ALLOWED_DIMS[e].indexOf(d) === -1) continue;
        let c = Number(item[2]);
        if (!isFinite(c)) c = 1;
        c = Math.max(1, Math.min(50, Math.floor(c)));
        const key = e + "\u0000" + d;
        const prev = merged.get(key);
        merged.set(key, prev !== undefined ? Math.min(50, prev + c) : c);
    }

    if (!merged.size) {
        return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    }

    const day = utcDay(0);
    try {
        const hash = await ipHash(request, env, day);

        // Cap 30 event posts per ip_hash per day (submissions-style counter, separate 'events' key).
        const subRow = await env.DB.prepare(
            `INSERT INTO submissions (mode, day, ip_hash, count) VALUES ('events', ?, ?, 1)
             ON CONFLICT(mode, day, ip_hash) DO UPDATE SET count = count + 1
             RETURNING count`
        ).bind(day, hash).first();
        if (subRow && Number(subRow.count) > MAX_POSTS_PER_DAY) {
            return json({ ok: false, error: "rate limited" }, 429);
        }

        const pHash = await playerHash(body.player, env);
        const nowMs = Date.now();
        const country = sanitizeCountry(request.cf);

        const statements = [];
        for (const [key, count] of merged.entries()) {
            const sep = key.indexOf("\u0000");
            const e = key.slice(0, sep);
            const d = key.slice(sep + 1);
            statements.push(
                env.DB.prepare(
                    `INSERT INTO event_counts (day, event, dim, device, count) VALUES (?, ?, ?, ?, ?)
                     ON CONFLICT(day, event, dim, device) DO UPDATE SET count = count + excluded.count`
                ).bind(day, e, d, body.device, count)
            );
        }

        statements.push(
            env.DB.prepare(
                `INSERT OR IGNORE INTO daily_players (day, player_hash, first_seen, device, country)
                 VALUES (?, ?, ?, ?, ?)`
            ).bind(day, pHash, nowMs, body.device, country)
        );
        statements.push(
            env.DB.prepare(
                `INSERT OR IGNORE INTO players (player_hash, first_day) VALUES (?, ?)`
            ).bind(pHash, day)
        );

        // Opportunistically drop daily_players rows older than 60 days (1% of requests).
        if (Math.random() < 0.01) {
            statements.push(
                env.DB.prepare(`DELETE FROM daily_players WHERE day < ?`).bind(shiftDay(day, -60))
            );
        }

        await env.DB.batch(statements);
        return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
