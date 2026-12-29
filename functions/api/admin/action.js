import { json } from "../../_lib/http.js";
import { requireAdmin, adminJsonHeaders } from "../../_lib/admin.js";
import { normalizeTag } from "../../_lib/blocklist.js";

const ALLOWED_ACTIONS = new Set([
    "approve",
    "hide",
    "ban-player",
    "ban-ip",
    "trust-player",
    "rename-tag",
    "block-tag"
]);

async function readAdminBody(request) {
    if (request.method !== "POST") return { ok: false, status: 405 };
    const ct = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (ct !== "application/json") return { ok: false, status: 415 };
    const raw = await request.arrayBuffer();
    if (raw.byteLength > 16 * 1024) return { ok: false, status: 413 };
    try {
        return { ok: true, body: JSON.parse(new TextDecoder().decode(raw)) };
    } catch (e) {
        return { ok: false, status: 400 };
    }
}

export async function onRequest(context) {
    const { request, env } = context;
    const denied = await requireAdmin(request, env);
    if (denied) return denied;
    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503, adminJsonHeaders());
    }

    const parsed = await readAdminBody(request);
    if (!parsed.ok) return json({ ok: false, error: "bad request" }, parsed.status, adminJsonHeaders());
    const body = parsed.body;
    if (!body || typeof body !== "object" || typeof body.action !== "string" || !ALLOWED_ACTIONS.has(body.action)) {
        return json({ ok: false, error: "bad request" }, 400, adminJsonHeaders());
    }

    const action = body.action;
    const nowMs = Date.now();
    const db = env.DB;

    try {
        // block-tag: body.tag (explicit tag) or a run's tag when body.id is a run id.
        if (action === "block-tag") {
            let tagToBlock = typeof body.tag === "string" ? body.tag.trim().toUpperCase() : "";
            let runId = null;
            if (typeof body.id === "string" && /^[A-Z2-7]{8}$/.test(body.id)) {
                const r = await db.prepare(`SELECT id, tag FROM runs WHERE id = ? LIMIT 1`).bind(body.id).first();
                if (r) {
                    runId = r.id;
                    if (!tagToBlock) tagToBlock = String(r.tag || "").toUpperCase();
                }
            } else if (!tagToBlock && typeof body.id === "string") {
                tagToBlock = body.id.trim().toUpperCase();
            }
            const norm = normalizeTag(tagToBlock).replace(/[^A-Z0-9]/g, "");
            if (!norm || norm.length < 2 || norm.length > 12) {
                return json({ ok: false, error: "bad tag" }, 400, adminJsonHeaders());
            }
            const rawClean = tagToBlock.replace(/[^A-Z0-9]/g, "").slice(0, 12);
            const stmts = [
                db.prepare(`INSERT OR IGNORE INTO blocked_tags (tag, created_at) VALUES (?, ?)`).bind(norm, nowMs)
            ];
            if (rawClean && rawClean !== norm && rawClean.length >= 2) {
                stmts.push(db.prepare(`INSERT OR IGNORE INTO blocked_tags (tag, created_at) VALUES (?, ?)`).bind(rawClean, nowMs));
            }
            stmts.push(
                db.prepare(`INSERT INTO mod_log (action, run_id, at) VALUES ('block-tag', ?, ?)`).bind(runId, nowMs)
            );
            await db.batch(stmts);
            return json({ ok: true }, 200, adminJsonHeaders());
        }

        if (typeof body.id !== "string" || !/^[A-Z2-7]{8}$/.test(body.id)) {
            return json({ ok: false, error: "bad request" }, 400, adminJsonHeaders());
        }
        const run = await db.prepare(
            `SELECT id, day, tag, player_hash, ip_hash, status FROM runs WHERE id = ? LIMIT 1`
        ).bind(body.id).first();
        if (!run) {
            return json({ ok: false, error: "not found" }, 404, adminJsonHeaders());
        }

        const stmts = [];
        const logStmt = () => db.prepare(`INSERT INTO mod_log (action, run_id, at) VALUES (?, ?, ?)`).bind(action, run.id, nowMs);

        if (action === "approve" || action === "hide") {
            const nextStatus = action === "approve" ? "ok" : "hidden";
            stmts.push(
                db.prepare(`UPDATE runs SET status = ?, updated_at = ? WHERE id = ?`).bind(nextStatus, nowMs, run.id),
                db.prepare(`UPDATE shares SET status = ? WHERE run_id = ?`).bind(nextStatus, run.id),
                db.prepare(`DELETE FROM cards WHERE id = ?`).bind(run.id)
            );
        } else if (action === "rename-tag") {
            stmts.push(
                db.prepare(`UPDATE runs SET tag = '???', updated_at = ? WHERE id = ?`).bind(nowMs, run.id),
                db.prepare(`DELETE FROM cards WHERE id = ?`).bind(run.id)
            );
        } else if (action === "ban-player") {
            stmts.push(
                db.prepare(
                    `INSERT OR REPLACE INTO bans (kind, hash, reason, until, created_at) VALUES ('player', ?, ?, NULL, ?)`
                ).bind(run.player_hash, "admin ban-player", nowMs),
                db.prepare(`UPDATE runs SET status = 'hidden', updated_at = ? WHERE player_hash = ? AND day = ?`).bind(nowMs, run.player_hash, run.day),
                db.prepare(`DELETE FROM cards WHERE id IN (SELECT id FROM runs WHERE player_hash = ? AND day = ?)`).bind(run.player_hash, run.day),
                db.prepare(`UPDATE shares SET status = 'hidden' WHERE run_id IN (SELECT id FROM runs WHERE player_hash = ? AND day = ?)`).bind(run.player_hash, run.day)
            );
        } else if (action === "ban-ip") {
            stmts.push(
                db.prepare(
                    `INSERT OR REPLACE INTO bans (kind, hash, reason, until, created_at) VALUES ('ip', ?, ?, NULL, ?)`
                ).bind(run.ip_hash, "admin ban-ip", nowMs),
                db.prepare(
                    `UPDATE runs SET status = 'hidden', updated_at = ? WHERE (player_hash = ? OR ip_hash = ?) AND day = ?`
                ).bind(nowMs, run.player_hash, run.ip_hash, run.day),
                db.prepare(
                    `DELETE FROM cards WHERE id IN (SELECT id FROM runs WHERE (player_hash = ? OR ip_hash = ?) AND day = ?)`
                ).bind(run.player_hash, run.ip_hash, run.day),
                db.prepare(
                    `UPDATE shares SET status = 'hidden' WHERE run_id IN (SELECT id FROM runs WHERE (player_hash = ? OR ip_hash = ?) AND day = ?)`
                ).bind(run.player_hash, run.ip_hash, run.day)
            );
        } else if (action === "trust-player") {
            stmts.push(
                db.prepare(`INSERT OR REPLACE INTO trusted_players (player_hash, created_at) VALUES (?, ?)`).bind(run.player_hash, nowMs)
            );
        }

        stmts.push(logStmt());
        await db.batch(stmts);
        return json({ ok: true }, 200, adminJsonHeaders());
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500, adminJsonHeaders());
    }
}
