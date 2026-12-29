import { json, dailyNumberForDay, rankForRun } from "../_lib/http.js";
import { drawCardPng } from "../_lib/card.js";

const PNG_HEADERS = {
    "Content-Type": "image/png",
    "Cache-Control": "public, max-age=86400"
};

function blobToBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (Array.isArray(value)) return new Uint8Array(value);
    return new Uint8Array(0);
}

export async function onRequest(context) {
    const { request, env, params } = context;
    if (request.method !== "GET" && request.method !== "HEAD") {
        return json({ ok: false, error: "method not allowed" }, 405);
    }

    let id = params && typeof params.id === "string" ? params.id : "";
    if (id.slice(-4).toLowerCase() === ".png") id = id.slice(0, -4);
    if (!/^[A-Z2-7]{8}$/.test(id)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        const row = await env.DB.prepare(
            `SELECT id, mode, day, tag, score, time_ms, neck, ghost, created_at, updated_at, status
             FROM runs WHERE id = ? LIMIT 1`
        ).bind(id).first();
        if (!row || row.status !== "ok") {
            // Non-public runs drop their cached card rows and return 404 immediately.
            try { await env.DB.prepare(`DELETE FROM cards WHERE id = ?`).bind(id).run(); } catch (e) {}
            return json({ ok: false, error: "not found" }, 404);
        }

        const v = Number(row.updated_at || 0);

        // 1. Serve cached PNG from D1 if (id, v) already drawn.
        const cached = await env.DB.prepare(
            `SELECT png FROM cards WHERE id = ? AND v = ? LIMIT 1`
        ).bind(id, v).first();
        if (cached && cached.png) {
            const bytes = blobToBytes(cached.png);
            if (bytes.byteLength > 8) {
                return new Response(request.method === "HEAD" ? null : bytes, {
                    status: 200,
                    headers: { ...PNG_HEADERS, "X-Card-Source": "db" }
                });
            }
        }

        // 2. Draw once from run data + stored ghost, then store in cards.
        const rank = await rankForRun(env.DB, {
            mode: row.mode,
            day: row.day,
            score: row.score,
            time_ms: row.time_ms,
            created_at: row.created_at,
            id: row.id
        });

        const card = await drawCardPng({
            mode: row.mode,
            day: row.day,
            tag: row.tag,
            score: row.score,
            timeMs: row.time_ms,
            neck: row.neck,
            rank: rank,
            dailyNumber: dailyNumberForDay(row.day),
            ghost: row.ghost
        });

        const pngBytes = card.png;
        const ab = pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength);
        try {
            await env.DB.batch([
                env.DB.prepare(
                    `INSERT OR REPLACE INTO cards (id, v, png, created_at) VALUES (?, ?, ?, ?)`
                ).bind(id, v, ab, Date.now()),
                env.DB.prepare(`DELETE FROM cards WHERE id = ? AND v != ?`).bind(id, v)
            ]);
        } catch (cacheErr) {
            // Persisting the card cache is best-effort; never fail a rendered PNG.
        }

        return new Response(request.method === "HEAD" ? null : pngBytes, {
            status: 200,
            headers: {
                ...PNG_HEADERS,
                "X-Card-Source": "render",
                "Server-Timing": `card-draw;dur=${card.drawMs.toFixed(2)}, card-encode;dur=${card.encodeMs.toFixed(2)}, card-total;dur=${card.totalMs.toFixed(2)}`
            }
        });
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
