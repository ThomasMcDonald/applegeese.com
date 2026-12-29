import { json } from "../../_lib/http.js";

export async function onRequest(context) {
    const { request, env, params } = context;
    if (request.method !== "GET") {
        return json({ ok: false, error: "method not allowed" }, 405);
    }

    const id = params && typeof params.id === "string" ? params.id : "";
    if (!/^[A-Z2-7]{8}$/.test(id)) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    const url = new URL(request.url);
    const vRaw = url.searchParams.get("v");
    if (vRaw !== null && !/^\d{1,16}$/.test(vRaw)) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    // Cache per (id, v): an improved run gets a new updated_at, so old cached ghosts are never reused for new v.
    const cacheKey = vRaw !== null
        ? new Request(`${url.origin}/api/ghost/${id}?v=${encodeURIComponent(vRaw)}`, { method: "GET" })
        : null;

    if (cache && cacheKey) {
        try {
            const hit = await cache.match(cacheKey);
            if (hit) return hit;
        } catch (e) {
            // Ignore cache read failures.
        }
    }

    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        const row = await env.DB.prepare(
            `SELECT mode, day, ghost, updated_at FROM runs WHERE id = ? AND status = 'ok' LIMIT 1`
        ).bind(id).first();
        if (!row) {
            return json({ ok: false, error: "not found" }, 404);
        }
        const payload = {
            mode: row.mode,
            day: row.day,
            ghost: String(row.ghost || ""),
            v: Number(row.updated_at || 0)
        };
        if (cacheKey) {
            const response = json(payload, 200, {
                "Cache-Control": "public, max-age=86400, s-maxage=86400"
            });
            if (cache) {
                context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined));
            }
            return response;
        }

        // Unversioned lookups (?race=<id>) always read fresh and are never edge-cached for a day.
        return json(payload, 200, { "Cache-Control": "no-store" });
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
