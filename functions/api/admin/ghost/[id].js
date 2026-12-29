import { json } from "../../../_lib/http.js";
import { requireAdmin, adminJsonHeaders } from "../../../_lib/admin.js";

// Admin-only ghost fetch that works for flagged and hidden runs too.
export async function onRequest(context) {
    const { request, env, params } = context;
    if (request.method !== "GET") {
        return json({ ok: false, error: "method not allowed" }, 405, adminJsonHeaders());
    }
    const denied = await requireAdmin(request, env);
    if (denied) return denied;
    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503, adminJsonHeaders());
    }

    const id = params && typeof params.id === "string" ? params.id : "";
    if (!/^[A-Z2-7]{8}$/.test(id)) {
        return json({ ok: false, error: "bad request" }, 400, adminJsonHeaders());
    }

    try {
        const row = await env.DB.prepare(
            `SELECT id, mode, day, ghost, updated_at, status FROM runs WHERE id = ? LIMIT 1`
        ).bind(id).first();
        if (!row) {
            return json({ ok: false, error: "not found" }, 404, adminJsonHeaders());
        }
        return json({
            id: String(row.id),
            mode: row.mode,
            day: row.day,
            ghost: String(row.ghost || ""),
            v: Number(row.updated_at || 0),
            status: row.status
        }, 200, adminJsonHeaders());
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500, adminJsonHeaders());
    }
}
