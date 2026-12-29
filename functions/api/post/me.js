import {
    json,
    playerHash,
    isValidPlayerId,
    parseJsonPost,
    isRealDayString,
    mondayForDay,
    shiftDay,
    rankForRun
} from "../../_lib/http.js";

export async function onRequest(context) {
    const { request, env } = context;

    // Same Origin and content checks as /api/post/score, no Turnstile, never cached.
    const parsed = await parseJsonPost(request, env);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!isValidPlayerId(body.player) || !isRealDayString(body.day)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!env.DB || !env.IP_SALT) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        const pHash = await playerHash(body.player, env);
        const day = body.day;

        // Daily run + rank among 'ok' runs; flagged -> status "review", hidden -> null (quiet).
        let daily = null;
        const dRow = await env.DB.prepare(
            `SELECT id, tag, score, neck, created_at, status FROM runs
             WHERE mode = 'daily' AND day = ? AND player_hash = ? LIMIT 1`
        ).bind(day, pHash).first();
        if (dRow && dRow.status !== "hidden") {
            if (dRow.status === "flagged") {
                daily = {
                    rank: null,
                    id: String(dRow.id),
                    score: Number(dRow.score),
                    neck: Number(dRow.neck),
                    tag: String(dRow.tag || ""),
                    status: "review"
                };
            } else {
                const rank = await rankForRun(env.DB, {
                    mode: "daily",
                    day: day,
                    score: dRow.score,
                    created_at: dRow.created_at,
                    id: dRow.id
                });
                daily = {
                    rank: rank,
                    id: String(dRow.id),
                    score: Number(dRow.score),
                    neck: Number(dRow.neck),
                    tag: String(dRow.tag || "")
                };
            }
        }

        let sprint = null;
        const sRow = await env.DB.prepare(
            `SELECT id, tag, time_ms, neck, created_at, status FROM runs
             WHERE mode = 'sprint' AND day = ? AND player_hash = ? LIMIT 1`
        ).bind(day, pHash).first();
        if (sRow && sRow.status !== "hidden") {
            if (sRow.status === "flagged") {
                sprint = {
                    rank: null,
                    id: String(sRow.id),
                    timeMs: Number(sRow.time_ms),
                    tag: String(sRow.tag || ""),
                    status: "review"
                };
            } else {
                const rank = await rankForRun(env.DB, {
                    mode: "sprint",
                    day: day,
                    time_ms: sRow.time_ms,
                    created_at: sRow.created_at,
                    id: sRow.id
                });
                sprint = {
                    rank: rank,
                    id: String(sRow.id),
                    timeMs: Number(sRow.time_ms),
                    tag: String(sRow.tag || "")
                };
            }
        }

        // Weekly best-5 totals from public 'ok' runs only.
        const monday = mondayForDay(day);
        const sunday = shiftDay(monday, 6);
        const weeklyRow = await env.DB.prepare(
            `WITH ranked AS (
                 SELECT player_hash, score,
                        ROW_NUMBER() OVER (PARTITION BY player_hash ORDER BY score DESC, day ASC) AS rn
                 FROM runs
                 WHERE mode = 'daily' AND status = 'ok' AND day BETWEEN ? AND ?
             ),
             totals AS (
                 SELECT player_hash, SUM(score) AS total, COUNT(*) AS days
                 FROM ranked
                 WHERE rn <= 5
                 GROUP BY player_hash
             ),
             ordered AS (
                 SELECT player_hash, total, days,
                        ROW_NUMBER() OVER (ORDER BY total DESC, days DESC, player_hash ASC) AS rnk
                 FROM totals
             )
             SELECT total, days, rnk FROM ordered WHERE player_hash = ? LIMIT 1`
        ).bind(monday, sunday, pHash).first();

        let weekly = null;
        if (weeklyRow) {
            const tagRow = await env.DB.prepare(
                `SELECT tag FROM runs WHERE mode = 'daily' AND status = 'ok' AND player_hash = ? AND day BETWEEN ? AND ?
                 ORDER BY day DESC, created_at DESC LIMIT 1`
            ).bind(pHash, monday, sunday).first();
            weekly = {
                rank: Number(weeklyRow.rnk),
                total: Number(weeklyRow.total),
                days: Number(weeklyRow.days),
                tag: String((tagRow && tagRow.tag) || (dRow && dRow.tag) || "")
            };
        }

        return json({ daily: daily, sprint: sprint, weekly: weekly }, 200);
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
