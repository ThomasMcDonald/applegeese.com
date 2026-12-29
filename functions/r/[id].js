import { utcDay, dailyNumberForDay, formatSprintPrecise, rankForRun } from "../_lib/http.js";

const BOT_UA_RE = /twitterbot|facebookexternalhit|slackbot|discordbot|imessage|whatsapp|telegrambot|linkedinbot|pinterest|applebot|googlebot|bingbot|bot\b|crawler|spider/i;

function viewerKind(request) {
    const ua = request.headers.get("User-Agent") || "";
    return BOT_UA_RE.test(ua) ? "crawler" : "human";
}

const CANONICAL_ORIGIN = "https://applegeese.com";
const CACHE_SECONDS = 300;
const MONTHS_SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function metaContent(value) {
    return {
        element(el) {
            el.setAttribute("content", value);
        }
    };
}

export async function onRequest(context) {
    const { request, env, params } = context;
    if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
    }

    const url = new URL(request.url);
    const rawId = params && typeof params.id === "string" ? params.id : "";
    const idValid = /^[A-Z2-7]{8}$/.test(rawId);

    // Count r_view server-side (human vs crawler UA) without blocking the page response.
    if (request.method === "GET" && env.DB) {
        const kind = viewerKind(request);
        const day = utcDay(0);
        context.waitUntil(
            env.DB.prepare(
                `INSERT INTO event_counts (day, event, dim, device, count) VALUES (?, 'r_view', ?, '', 1)
                 ON CONFLICT(day, event, dim, device) DO UPDATE SET count = count + 1`
            ).bind(day, kind).run().catch(() => undefined)
        );
    }

    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const cacheKey = new Request(`${url.origin}/r/${encodeURIComponent(rawId)}`, { method: "GET" });
    if (cache) {
        try {
            const hit = await cache.match(cacheKey);
            if (hit) return hit;
        } catch (e) {
            // Edge cache optional.
        }
    }

    const assetResponse = await env.ASSETS.fetch(new URL("/", request.url));

    // Shared response finisher: 5-minute cache lifetime on the HTML and edge cache keyed on id.
    const finish = (response) => {
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`);
        headers.delete("ETag");
        headers.delete("Content-Length");
        const out = new Response(request.method === "HEAD" ? null : response.body, {
            status: response.status || 200,
            headers
        });
        if (cache) {
            context.waitUntil(cache.put(cacheKey, out.clone()).catch(() => undefined));
        }
        return out;
    };

    if (!idValid || !env.DB) {
        return finish(assetResponse);
    }

    let row = null;
    let rank = 1;
    try {
        row = await env.DB.prepare(
            `SELECT id, mode, day, tag, score, time_ms, neck, created_at, updated_at
             FROM runs WHERE id = ? AND status = 'ok' LIMIT 1`
        ).bind(rawId).first();
        if (row) {
            rank = await rankForRun(env.DB, {
                mode: row.mode,
                day: row.day,
                score: row.score,
                time_ms: row.time_ms,
                created_at: row.created_at,
                id: row.id
            });
        }
    } catch (e) {
        row = null;
    }

    // Unknown id: normal homepage unchanged (static card).
    if (!row) {
        return finish(assetResponse);
    }

    const isSprint = row.mode === "sprint";
    const tag = String(row.tag || "???").toUpperCase();
    const titleText = isSprint
        ? `${tag} is #${rank} on applegeese sprint · ${formatSprintPrecise(row.time_ms)}`
        : `${tag} is #${rank} on applegeese daily #${dailyNumberForDay(row.day)} · ${Number(row.score || 0)}`;

    let descriptionText;
    if (row.day === utcDay(0)) {
        descriptionText = "Race their ghost on today's board.";
    } else {
        const monthIdx = Math.max(0, Math.min(11, parseInt(String(row.day).slice(5, 7), 10) - 1));
        const dayNum = parseInt(String(row.day).slice(8, 10), 10) || 1;
        descriptionText = `Race their ghost on the ${MONTHS_SHORT[monthIdx]} ${dayNum} board.`;
    }

    const imageUrl = `${CANONICAL_ORIGIN}/og/${rawId}.png?v=${Number(row.updated_at || 0)}`;
    const pageUrl = `${CANONICAL_ORIGIN}/r/${rawId}`;

    const rewriter = new HTMLRewriter()
        .on("title", {
            element(el) {
                el.setInnerContent(titleText);
            }
        })
        .on('meta[property="og:title"]', metaContent(titleText))
        .on('meta[name="twitter:title"]', metaContent(titleText))
        .on('meta[property="og:description"]', metaContent(descriptionText))
        .on('meta[name="twitter:description"]', metaContent(descriptionText))
        .on('meta[property="og:image"]', metaContent(imageUrl))
        .on('meta[name="twitter:image"]', metaContent(imageUrl))
        .on('meta[property="og:image:width"]', metaContent("1200"))
        .on('meta[property="og:image:height"]', metaContent("630"))
        .on('meta[property="og:image:alt"]', metaContent(titleText))
        .on('meta[name="twitter:image:alt"]', metaContent(titleText))
        .on('meta[name="twitter:card"]', metaContent("summary_large_image"))
        .on('meta[property="og:url"]', metaContent(pageUrl));

    const transformed = rewriter.transform(assetResponse);
    return finish(transformed);
}
