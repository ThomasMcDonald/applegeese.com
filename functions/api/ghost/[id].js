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

    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const origin = new URL(request.url).origin;
    const cacheKey = new Request(`${origin}/api/ghost/${id}`, { method: "GET" });
    if (cache) {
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
            `SELECT mode, day, ghost FROM runs WHERE id = ? LIMIT 1`
        ).bind(id).first();
        if (!row) {
            return json({ ok: false, error: "not found" }, 404);
        }
        const response = json(
            { mode: row.mode, day: row.day, ghost: String(row.ghost || "") },
            200,
            { "Cache-Control": "public, max-age=86400, s-maxage=86400" }
        );
        if (cache) {
            context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined));
        }
        return response;
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
