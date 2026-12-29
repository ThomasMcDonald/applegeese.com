import { json } from "../_lib/http.js";

function isRealDayString(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + "T00:00:00Z");
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export async function onRequest(context) {
    const { request, env } = context;
    if (request.method !== "GET") {
        return json({ ok: false, error: "method not allowed" }, 405);
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get("mode");
    const day = url.searchParams.get("day");
    if ((mode !== "daily" && mode !== "sprint") || !isRealDayString(day)) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const cacheKey = new Request(`${url.origin}/api/leaderboard?mode=${mode}&day=${day}`, { method: "GET" });
    if (cache) {
        try {
            const hit = await cache.match(cacheKey);
            if (hit) return hit;
        } catch (e) {
            // Edge cache optional; fall through to DB.
        }
    }

    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        let rows;
        if (mode === "daily") {
            const res = await env.DB.prepare(
                `SELECT id, tag, score, neck, created_at FROM runs
                 WHERE mode = 'daily' AND day = ? ORDER BY score DESC, created_at ASC, id ASC LIMIT 10`
            ).bind(day).all();
            rows = (res.results || []).map((r, i) => ({
                rank: i + 1,
                tag: String(r.tag || ""),
                score: Number(r.score || 0),
                neck: Number(r.neck || 0),
                id: String(r.id)
            }));
        } else {
            const res = await env.DB.prepare(
                `SELECT id, tag, time_ms, neck, created_at FROM runs
                 WHERE mode = 'sprint' AND day = ? ORDER BY time_ms ASC, created_at ASC, id ASC LIMIT 10`
            ).bind(day).all();
            rows = (res.results || []).map((r, i) => ({
                rank: i + 1,
                tag: String(r.tag || ""),
                timeMs: Number(r.time_ms || 0),
                neck: Number(r.neck || 0),
                id: String(r.id)
            }));
        }

        const response = json(rows, 200, { "Cache-Control": "public, s-maxage=30" });
        if (cache) {
            context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined));
        }
        return response;
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
