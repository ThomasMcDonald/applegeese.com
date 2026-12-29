import { json, utcDay, shiftDay } from "../../_lib/http.js";
import { requireAdmin, adminJsonHeaders } from "../../_lib/admin.js";

const MODES = ["classic", "daily", "wrapped", "timed", "sprint"];
const SHARE_DIMS = ["native", "copy", "x", "bluesky", "result-text"];
const RACE_DIMS = ["leaderboard", "r-link", "ghost-link", "rival"];

function emptyModeMap() {
    const out = {};
    MODES.forEach((m) => { out[m] = 0; });
    return out;
}

export async function onRequest(context) {
    const { request, env } = context;

    // Cloudflare Access check on every request (middleware also gates this route).
    const denied = await requireAdmin(request, env);
    if (denied) return denied;

    const url = new URL(request.url);
    let days = parseInt(url.searchParams.get("days") || "14", 10);
    if (!isFinite(days)) days = 14;
    days = Math.max(1, Math.min(60, days));

    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const cacheKey = new Request(`${url.origin}/api/admin/stats?days=${days}`, { method: "GET" });
    if (cache) {
        try {
            const hit = await cache.match(cacheKey);
            if (hit) {
                const h = new Headers(hit.headers);
                h.set("Cache-Control", "no-store");
                h.set("X-Robots-Tag", "noindex");
                return new Response(hit.body, { status: hit.status, headers: h });
            }
        } catch (e) {
            // Edge cache optional.
        }
    }

    if (!env.DB) {
        return json({ ok: false, error: "unavailable" }, 503, adminJsonHeaders());
    }

    const today = utcDay(0);
    const startDay = shiftDay(today, -(days - 1));

    try {
        const db = env.DB;
        const batchResults = await db.batch([
            db.prepare(
                `SELECT day, device, COUNT(*) AS n FROM daily_players
                 WHERE day BETWEEN ? AND ? GROUP BY day, device`
            ).bind(startDay, today),
            db.prepare(
                `SELECT first_day AS day, COUNT(*) AS n FROM players
                 WHERE first_day BETWEEN ? AND ? GROUP BY first_day`
            ).bind(startDay, today),
            db.prepare(
                `SELECT p.first_day AS cohort, COUNT(dp.player_hash) AS retained
                 FROM players p
                 JOIN daily_players dp ON dp.day = date(p.first_day, '+1 day') AND dp.player_hash = p.player_hash
                 WHERE p.first_day BETWEEN ? AND ?
                 GROUP BY p.first_day`
            ).bind(startDay, today),
            db.prepare(
                `SELECT p.first_day AS cohort, COUNT(dp.player_hash) AS retained
                 FROM players p
                 JOIN daily_players dp ON dp.day = date(p.first_day, '+7 day') AND dp.player_hash = p.player_hash
                 WHERE p.first_day BETWEEN ? AND ?
                 GROUP BY p.first_day`
            ).bind(startDay, today),
            db.prepare(
                `SELECT day, event, dim, SUM(count) AS total FROM event_counts
                 WHERE day BETWEEN ? AND ? GROUP BY day, event, dim`
            ).bind(startDay, today),
            db.prepare(
                `SELECT day, country, COUNT(*) AS n FROM daily_players
                 WHERE day BETWEEN ? AND ? AND country IS NOT NULL AND country != ''
                 GROUP BY day, country`
            ).bind(startDay, today)
        ]);

        const perDay = new Map();
        for (let i = 0; i < days; i++) {
            const d = shiftDay(startDay, i);
            perDay.set(d, {
                day: d,
                dau: 0,
                newPlayers: 0,
                returningPlayers: 0,
                d1Retention: null,
                d7Retention: null,
                runsByMode: emptyModeMap(),
                totalRuns: 0,
                avgRunsPerPlayer: 0,
                posts: 0,
                sharesByChannel: Object.fromEntries(SHARE_DIMS.map((k) => [k, 0])),
                raceStartsBySource: Object.fromEntries(RACE_DIMS.map((k) => [k, 0])),
                rView: { human: 0, crawler: 0 },
                pwaInstalls: 0,
                devices: { touch: 0, desktop: 0 },
                topCountries: [],
                topThemes: []
            });
        }

        const dauMap = new Map();
        const newMap = new Map();
        const d1RetMap = new Map();
        const d7RetMap = new Map();
        const countryMap = new Map();
        const themeMap = new Map();

        // 1. daily_players by day + device
        for (const r of (batchResults[0] && batchResults[0].results) || []) {
            const d = String(r.day);
            const cur = perDay.get(d);
            if (!cur) continue;
            const n = Number(r.n) || 0;
            dauMap.set(d, (dauMap.get(d) || 0) + n);
            if (r.device === "touch") cur.devices.touch += n;
            else if (r.device === "desktop") cur.devices.desktop += n;
        }

        // 2. new players by first_day
        for (const r of (batchResults[1] && batchResults[1].results) || []) {
            newMap.set(String(r.day), Number(r.n) || 0);
        }
        // 3 & 4. D1 / D7 retained cohort counts
        for (const r of (batchResults[2] && batchResults[2].results) || []) {
            d1RetMap.set(String(r.cohort), Number(r.retained) || 0);
        }
        for (const r of (batchResults[3] && batchResults[3].results) || []) {
            d7RetMap.set(String(r.cohort), Number(r.retained) || 0);
        }

        // 5. event_counts grouped by day/event/dim (summed over devices)
        for (const r of (batchResults[4] && batchResults[4].results) || []) {
            const cur = perDay.get(String(r.day));
            if (!cur) continue;
            const ev = String(r.event);
            const dim = String(r.dim || "");
            const total = Number(r.total) || 0;

            if (ev === "run_start") {
                if (Object.prototype.hasOwnProperty.call(cur.runsByMode, dim)) {
                    cur.runsByMode[dim] += total;
                }
                cur.totalRuns += total;
            } else if (ev === "post") {
                cur.posts += total;
            } else if (ev === "share") {
                if (Object.prototype.hasOwnProperty.call(cur.sharesByChannel, dim)) {
                    cur.sharesByChannel[dim] += total;
                }
            } else if (ev === "race_start") {
                if (Object.prototype.hasOwnProperty.call(cur.raceStartsBySource, dim)) {
                    cur.raceStartsBySource[dim] += total;
                }
            } else if (ev === "r_view") {
                if (dim === "human") cur.rView.human += total;
                else if (dim === "crawler") cur.rView.crawler += total;
            } else if (ev === "pwa_install") {
                cur.pwaInstalls += total;
            } else if (ev === "theme" && dim) {
                const m = themeMap.get(cur.day) || new Map();
                m.set(dim, (m.get(dim) || 0) + total);
                themeMap.set(cur.day, m);
            }
        }

        // 6. countries per day
        for (const r of (batchResults[5] && batchResults[5].results) || []) {
            const d = String(r.day);
            const arr = countryMap.get(d) || [];
            arr.push({ country: String(r.country), count: Number(r.n) || 0 });
            countryMap.set(d, arr);
        }

        const outDays = [];
        for (let i = 0; i < days; i++) {
            const d = shiftDay(startDay, i);
            const cur = perDay.get(d);
            const dau = dauMap.get(d) || 0;
            const fresh = newMap.get(d) || 0;
            cur.dau = dau;
            cur.newPlayers = fresh;
            cur.returningPlayers = Math.max(0, dau - fresh);

            if (fresh > 0 && shiftDay(d, 1) <= today) {
                cur.d1Retention = Math.round(((d1RetMap.get(d) || 0) / fresh) * 1000) / 1000;
            }
            if (fresh > 0 && shiftDay(d, 7) <= today) {
                cur.d7Retention = Math.round(((d7RetMap.get(d) || 0) / fresh) * 1000) / 1000;
            }
            cur.avgRunsPerPlayer = dau > 0 ? Math.round((cur.totalRuns / dau) * 100) / 100 : 0;

            const countries = (countryMap.get(d) || [])
                .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country))
                .slice(0, 5);
            cur.topCountries = countries;

            const themes = themeMap.get(d) || new Map();
            cur.topThemes = Array.from(themes.entries())
                .map(([theme, count]) => ({ theme, count }))
                .sort((a, b) => b.count - a.count || a.theme.localeCompare(b.theme));

            outDays.push(cur);
        }

        const payloadBody = { days: outDays, startDay: startDay, endDay: today, generatedAt: Date.now() };
        if (cache) {
            const cacheable = json(payloadBody, 200, { "Cache-Control": "public, max-age=300, s-maxage=300" });
            context.waitUntil(cache.put(cacheKey, cacheable).catch(() => undefined));
        }
        return json(payloadBody, 200, adminJsonHeaders());
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500, adminJsonHeaders());
    }
}
