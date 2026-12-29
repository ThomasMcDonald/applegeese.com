import { json, utcDay, isRealDayString } from "../_lib/http.js";

export async function onRequest(context) {
    const { request, env } = context;
    if (request.method !== "GET") {
        return json({ ok: false, error: "method not allowed" }, 405);
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get("mode");
    const day = url.searchParams.get("day");
    const today = utcDay(0);
    const yesterday = utcDay(-1);
    const oldest = utcDay(-8);
    if ((mode !== "daily" && mode !== "sprint") || !isRealDayString(day) || day < oldest || day > today) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    // Today can change quickly; yesterday is final within a minute; older days never change.
    const maxAgeSec = day === today ? 30 : (day === yesterday ? 60 : 3600);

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
                `SELECT id, tag, score, neck, updated_at FROM runs
                 WHERE mode = 'daily' AND day = ? AND status = 'ok' ORDER BY score DESC, created_at ASC, id ASC LIMIT 10`
            ).bind(day).all();
            rows = (res.results || []).map((r, i) => ({
                rank: i + 1,
                tag: String(r.tag || ""),
                score: Number(r.score || 0),
                neck: Number(r.neck || 0),
                id: String(r.id),
                v: Number(r.updated_at || 0)
            }));
        } else {
            const res = await env.DB.prepare(
                `SELECT id, tag, time_ms, neck, updated_at FROM runs
                 WHERE mode = 'sprint' AND day = ? AND status = 'ok' ORDER BY time_ms ASC, created_at ASC, id ASC LIMIT 10`
            ).bind(day).all();
            rows = (res.results || []).map((r, i) => ({
                rank: i + 1,
                tag: String(r.tag || ""),
                timeMs: Number(r.time_ms || 0),
                neck: Number(r.neck || 0),
                id: String(r.id),
                v: Number(r.updated_at || 0)
            }));
        }

        const response = json(rows, 200, {
            "Cache-Control": `public, max-age=${maxAgeSec}, s-maxage=${maxAgeSec}`
        });
        if (cache) {
            context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined));
        }
        return response;
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
