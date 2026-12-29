import { json, ipHash, playerHash, isValidPlayerId, parseJsonPost, utcDay } from "../../_lib/http.js";
import { sendFlagAlert } from "../../_lib/moderation.js";

const MAX_REPORTS_PER_DAY = 10;
const ALLOWED_REASONS = new Set(["cheating", "offensive tag"]);

export async function onRequest(context) {
    const { request, env } = context;

    const parsed = await parseJsonPost(request, env, 4096);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (typeof body.id !== "string" || !/^[A-Z2-7]{8}$/.test(body.id)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (typeof body.reason !== "string" || !ALLOWED_REASONS.has(body.reason)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!isValidPlayerId(body.player)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!env.DB || !env.IP_SALT) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        const day = utcDay(0);
        const ipHashVal = await ipHash(request, env, day);
        const pHash = await playerHash(body.player, env);

        // Cap 10 reports per ip_hash per day (submissions-style counter).
        const subRow = await env.DB.prepare(
            `INSERT INTO submissions (mode, day, ip_hash, count) VALUES ('reports', ?, ?, 1)
             ON CONFLICT(mode, day, ip_hash) DO UPDATE SET count = count + 1
             RETURNING count`
        ).bind(day, ipHashVal).first();
        if (subRow && Number(subRow.count) > MAX_REPORTS_PER_DAY) {
            return json({ ok: false, error: "rate limited" }, 429);
        }

        const run = await env.DB.prepare(
            `SELECT id, mode, day, tag, score, time_ms, neck, created_at, player_hash, status
             FROM runs WHERE id = ? LIMIT 1`
        ).bind(body.id).first();
        if (!run) {
            return json({ ok: false, error: "not found" }, 404);
        }
        // Ignore self-reports without inserting.
        if (run.player_hash === pHash) {
            return json({ ok: true, reported: false }, 200);
        }

        const ins = await env.DB.prepare(
            `INSERT OR IGNORE INTO reports (run_id, player_hash, reason, created_at) VALUES (?, ?, ?, ?)`
        ).bind(run.id, pHash, body.reason, Date.now()).run();
        const inserted = Boolean(ins && ins.meta && Number(ins.meta.changes) > 0);

        if (inserted) {
            const counts = await env.DB.prepare(
                `SELECT COUNT(*) AS total,
                        SUM(CASE WHEN reason = 'offensive tag' THEN 1 ELSE 0 END) AS offensive
                 FROM reports WHERE run_id = ?`
            ).bind(run.id).first();
            const total = counts ? Number(counts.total || 0) : 0;
            const offensive = counts ? Number(counts.offensive || 0) : 0;

            const shouldFlag = total >= 3 && run.status !== "flagged";
            const maskTag = offensive >= 2 && run.tag !== "???";
            if (shouldFlag || maskTag) {
                const nowMs = Date.now();
                const statements = [
                    env.DB.prepare(
                        `UPDATE runs SET
                            tag = CASE WHEN ? = 1 THEN '???' ELSE tag END,
                            status = CASE WHEN ? = 1 THEN 'flagged' ELSE status END,
                            updated_at = ?
                         WHERE id = ?`
                    ).bind(maskTag ? 1 : 0, shouldFlag ? 1 : 0, nowMs, run.id),
                    env.DB.prepare(`DELETE FROM cards WHERE id = ?`).bind(run.id)
                ];
                if (shouldFlag) {
                    statements.push(
                        env.DB.prepare(`UPDATE shares SET status = 'flagged' WHERE run_id = ?`).bind(run.id)
                    );
                }
                await env.DB.batch(statements);

                if (shouldFlag && env.MOD_WEBHOOK_URL && typeof context.waitUntil === "function") {
                    context.waitUntil(sendFlagAlert(context, env, run, 60));
                }
            }
        }

        return json({ ok: true, reported: inserted }, 200);
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
