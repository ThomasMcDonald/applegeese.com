import { json, playerHash, isValidPlayerId, parseJsonPost } from "../../_lib/http.js";
import { randomId } from "../../_lib/moderation.js";

// Lightweight share registration (called fire-and-forget when a player shares/copies a run link).
export async function onRequest(context) {
    const { request, env } = context;

    const parsed = await parseJsonPost(request, env, 4096);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (typeof body.id !== "string" || !/^[A-Z2-7]{8}$/.test(body.id) || !isValidPlayerId(body.player)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!env.DB || !env.IP_SALT) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        const pHash = await playerHash(body.player, env);
        const run = await env.DB.prepare(
            `SELECT id, status, player_hash FROM runs WHERE id = ? LIMIT 1`
        ).bind(body.id).first();
        if (!run || run.player_hash !== pHash || run.status !== "ok") {
            return json({ ok: false }, 200);
        }

        const shareId = randomId();
        await env.DB.prepare(
            `INSERT OR IGNORE INTO shares (id, run_id, player_hash, created_at, status) VALUES (?, ?, ?, ?, 'ok')`
        ).bind(shareId, run.id, pHash, Date.now()).run();
        return json({ ok: true, id: shareId }, 200);
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
