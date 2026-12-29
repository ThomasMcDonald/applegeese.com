import { json, utcDay, mondayForDay, isMonday, shiftDay } from "../_lib/http.js";

export async function onRequest(context) {
    const { request, env } = context;
    if (request.method !== "GET") {
        return json({ ok: false, error: "method not allowed" }, 405);
    }

    const url = new URL(request.url);
    const week = url.searchParams.get("week");
    const currentMonday = mondayForDay(utcDay(0));
    const previousMonday = shiftDay(currentMonday, -7);
    if (!isMonday(week) || (week !== currentMonday && week !== previousMonday)) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const cacheKey = new Request(`${url.origin}/api/weekly?week=${week}`, { method: "GET" });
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
        const startDay = week;
        const endDay = shiftDay(week, 6); // Sunday
        const res = await env.DB.prepare(
            `SELECT agg.player_hash, agg.total, agg.days,
                    (SELECT r.tag FROM runs r
                     WHERE r.mode = 'daily' AND r.status = 'ok' AND r.day BETWEEN ? AND ? AND r.player_hash = agg.player_hash
                     ORDER BY r.day DESC, r.created_at DESC LIMIT 1) AS tag
             FROM (
                 SELECT player_hash, SUM(score) AS total, COUNT(*) AS days FROM (
                     SELECT player_hash, score,
                            ROW_NUMBER() OVER (PARTITION BY player_hash ORDER BY score DESC, day ASC) AS rn
                     FROM runs
                     WHERE mode = 'daily' AND status = 'ok' AND day BETWEEN ? AND ?
                 ) WHERE rn <= 5
                 GROUP BY player_hash
             ) agg
             ORDER BY agg.total DESC, agg.days DESC, agg.player_hash ASC
             LIMIT 10`
        ).bind(startDay, endDay, startDay, endDay).all();

        const rows = (res.results || []).map((r, i) => ({
            rank: i + 1,
            tag: String(r.tag || ""),
            total: Number(r.total || 0),
            days: Number(r.days || 0)
        }));

        const response = json(rows, 200, {
            "Cache-Control": "public, max-age=300, s-maxage=300"
        });
        if (cache) {
            context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined));
        }
        return response;
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
