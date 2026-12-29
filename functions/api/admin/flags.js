import { json } from "../../_lib/http.js";
import { requireAdmin, adminJsonHeaders } from "../../_lib/admin.js";

export async function onRequest(context) {
    const { request, env } = context;
    if (request.method !== "GET") {
        return json({ ok: false, error: "method not allowed" }, 405, adminJsonHeaders());
    }
    const denied = await requireAdmin(request, env);
    if (denied) return denied;
    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503, adminJsonHeaders());
    }

    try {
        const res = await env.DB.prepare(
            `SELECT r.id, r.mode, r.day, r.tag, r.score, r.time_ms, r.neck, r.suspicion, r.features, r.status, r.updated_at,
                    (SELECT COUNT(*) FROM reports rp WHERE rp.run_id = r.id) AS reports,
                    (SELECT COUNT(*) FROM reports rp WHERE rp.run_id = r.id AND rp.reason = 'offensive tag') AS tag_reports,
                    CASE WHEN r.mode = 'daily' THEN
                        (SELECT COUNT(*) + 1 FROM runs r2 WHERE r2.mode = r.mode AND r2.day = r.day AND r2.status = 'ok' AND
                            (r2.score > r.score OR (r2.score = r.score AND (r2.created_at < r.created_at OR (r2.created_at = r.created_at AND r2.id < r.id)))))
                    ELSE
                        (SELECT COUNT(*) + 1 FROM runs r2 WHERE r2.mode = r.mode AND r2.day = r.day AND r2.status = 'ok' AND
                            (r2.time_ms < r.time_ms OR (r2.time_ms = r.time_ms AND (r2.created_at < r.created_at OR (r2.created_at = r.created_at AND r2.id < r.id)))))
                    END AS would_rank
             FROM runs r
             WHERE r.status = 'flagged'
             ORDER BY (CASE WHEN would_rank <= 10 THEN 0 ELSE 1 END) ASC, r.updated_at DESC
             LIMIT 100`
        ).all();

        const flags = (res.results || []).map((r) => {
            let features = {};
            try {
                features = r.features ? JSON.parse(String(r.features)) : {};
            } catch (e) {
                features = {};
            }
            return {
                id: String(r.id),
                mode: String(r.mode),
                day: String(r.day),
                tag: String(r.tag || ""),
                score: r.score !== null ? Number(r.score) : null,
                timeMs: r.time_ms !== null ? Number(r.time_ms) : null,
                neck: r.neck !== null ? Number(r.neck) : null,
                suspicion: r.suspicion !== null ? Number(r.suspicion) : 0,
                features: features,
                status: String(r.status || "flagged"),
                reports: Number(r.reports || 0),
                tagReports: Number(r.tag_reports || 0),
                wouldRank: Number(r.would_rank || 1),
                updatedAt: Number(r.updated_at || 0)
            };
        });

        const btRes = await env.DB.prepare(
            `SELECT tag FROM blocked_tags ORDER BY tag ASC LIMIT 100`
        ).all();
        const blockedTags = (btRes.results || []).map((r) => String(r.tag));

        return json({ ok: true, flags: flags, blockedTags: blockedTags }, 200, adminJsonHeaders());
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500, adminJsonHeaders());
    }
}
