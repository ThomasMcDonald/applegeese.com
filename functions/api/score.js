import { json, ipHash } from "../_lib/http.js";
import { replay } from "../../assets/goose/sim.js";

const MAX_BODY_BYTES = 32 * 1024;
const MAX_INPUTS = 6000;
const MAX_POSTS_PER_DAY = 40;
const EXPECTED_ORIGIN = "https://applegeese.com";
const EXPECTED_ACTION = "leaderboard";
const DEFAULT_HOSTNAMES = "applegeese.com,www.applegeese.com";

// Small 3-letter offensive blocklist (checked after uppercase format match).
const TAG_BLOCKLIST = new Set([
    "ASS", "CUM", "FCK", "FUC", "FUK", "JIZ", "KKK", "SHT", "TIT", "WTF", "SEX", "GFY", "NIG"
]);

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function randomId() {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
        out += BASE32_ALPHABET[bytes[i] & 31];
    }
    return out;
}

function utcDay(offsetDays) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (offsetDays || 0)));
    return d.toISOString().slice(0, 10);
}

function isRealDayString(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + "T00:00:00Z");
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validShape(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    if (body.mode !== "daily" && body.mode !== "sprint") return false;
    if (!isRealDayString(body.day)) return false;
    const today = utcDay(0);
    const yesterday = utcDay(-1);
    if (body.day !== today && body.day !== yesterday) return false;
    if (typeof body.tag !== "string" || !/^[A-Z0-9]{3}$/.test(body.tag) || TAG_BLOCKLIST.has(body.tag)) return false;
    if (!Array.isArray(body.inputs) || body.inputs.length > MAX_INPUTS) return false;

    let prevTick = -1;
    for (let i = 0; i < body.inputs.length; i++) {
        const e = body.inputs[i];
        if (
            !Array.isArray(e) ||
            e.length !== 2 ||
            !Number.isInteger(e[0]) ||
            e[0] < 0 ||
            e[0] > 100000000 ||
            !Number.isInteger(e[1]) ||
            e[1] < 0 ||
            e[1] > 3 ||
            e[0] <= prevTick
        ) {
            return false;
        }
        prevTick = e[0];
    }

    if (typeof body.ghost !== "string" || body.ghost.length > 600 || !/^[A-Za-z0-9_-]*$/.test(body.ghost)) {
        return false;
    }
    if (typeof body.turnstile !== "string" || body.turnstile.length === 0 || body.turnstile.length > 2048) {
        return false;
    }
    return true;
}

async function verifyTurnstile(request, env, token) {
    if (!env.TURNSTILE_SECRET) return false;
    const expectedHostnames = new Set(
        String(env.TURNSTILE_HOSTNAMES || DEFAULT_HOSTNAMES)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
    );
    if (!expectedHostnames.size) return false;

    const params = new URLSearchParams({
        secret: env.TURNSTILE_SECRET,
        response: token
    });
    const clientIp = request.headers.get("CF-Connecting-IP") || "";
    if (clientIp) params.set("remoteip", clientIp);

    let result;
    try {
        const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            signal: AbortSignal.timeout(10000),
            body: params
        });
        if (!r.ok) return false;
        result = await r.json();
    } catch (e) {
        return false;
    }

    if (!result || result.success !== true) return false;
    // Official testing keys omit action and set metadata.result_with_testing_key on Cloudflare's side.
    const isOfficialTestResult = Boolean(result.metadata && result.metadata.result_with_testing_key === true);
    if (!isOfficialTestResult && result.action !== EXPECTED_ACTION) return false;
    if (!expectedHostnames.has(result.hostname)) return false;
    return true;
}

export async function onRequest(context) {
    const { request, env } = context;

    // 1. Cheap transport / origin / size checks (strict order).
    if (request.method !== "POST") {
        return json({ ok: false, error: "method not allowed" }, 405);
    }
    if (request.headers.get("Origin") !== EXPECTED_ORIGIN) {
        return json({ ok: false, error: "forbidden" }, 403);
    }
    const ct = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (ct !== "application/json") {
        return json({ ok: false, error: "content type must be application/json" }, 415);
    }
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
        return json({ ok: false, error: "payload too large" }, 413);
    }

    let rawBytes;
    try {
        rawBytes = await request.arrayBuffer();
    } catch (e) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (rawBytes.byteLength > MAX_BODY_BYTES) {
        return json({ ok: false, error: "payload too large" }, 413);
    }

    let body;
    try {
        body = JSON.parse(new TextDecoder().decode(rawBytes));
    } catch (e) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    // 2. Body shape validation.
    if (!validShape(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }

    if (!env.DB || !env.TURNSTILE_SECRET || !env.IP_SALT) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    // 3. Turnstile server-side siteverify (single-use token).
    const turnstileOk = await verifyTurnstile(request, env, body.turnstile);
    if (!turnstileOk) {
        return json({ ok: false, error: "verification failed" }, 403);
    }

    // 4. Server-side deterministic replay using our own seed (ignore any client score/time).
    const simResult = replay({ mode: body.mode, day: body.day, inputs: body.inputs });
    if (!simResult || !simResult.ok) {
        return json({ ok: false, error: "invalid run" }, 400);
    }
    if (body.mode === "sprint" && !simResult.sprintCompleted) {
        return json({ ok: false, error: "sprint not complete" }, 400);
    }

    const scoreVal = body.mode === "daily" ? simResult.score : null;
    const timeMsVal = body.mode === "sprint" ? Math.round(simResult.simTimeMs) : null;
    const neckVal = simResult.neck;
    const nowMs = Date.now();

    try {
        const hash = await ipHash(request, env, body.day);

        // 5. Cap submissions per ip_hash per board per day at 40.
        const subRow = await env.DB.prepare(
            `INSERT INTO submissions (mode, day, ip_hash, count) VALUES (?, ?, ?, 1)
             ON CONFLICT(mode, day, ip_hash) DO UPDATE SET count = count + 1
             RETURNING count`
        ).bind(body.mode, body.day, hash).first();
        if (subRow && Number(subRow.count) > MAX_POSTS_PER_DAY) {
            return json({ ok: false, error: "rate limited" }, 429);
        }

        // 6. Best-only upsert on (mode, day, ip_hash).
        let insertedId = null;
        for (let attempt = 0; attempt < 4 && !insertedId; attempt++) {
            const candidateId = randomId();
            try {
                await env.DB.prepare(
                    `INSERT INTO runs (id, mode, day, tag, score, time_ms, neck, ghost, ip_hash, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON CONFLICT(mode, day, ip_hash) DO UPDATE SET
                         tag = excluded.tag,
                         score = excluded.score,
                         time_ms = excluded.time_ms,
                         neck = excluded.neck,
                         ghost = excluded.ghost,
                         created_at = excluded.created_at
                     WHERE (runs.mode = 'daily' AND excluded.score > runs.score)
                        OR (runs.mode = 'sprint' AND excluded.time_ms < runs.time_ms)`
                ).bind(
                    candidateId,
                    body.mode,
                    body.day,
                    body.tag,
                    scoreVal,
                    timeMsVal,
                    neckVal,
                    body.ghost,
                    hash,
                    nowMs
                ).run();
                insertedId = candidateId;
            } catch (err) {
                const msg = String(err && err.message || "");
                if (msg.includes("runs.id")) continue; // rare id collision -> retry
                throw err;
            }
        }

        const stored = await env.DB.prepare(
            `SELECT id, score, time_ms, neck, created_at FROM runs WHERE mode = ? AND day = ? AND ip_hash = ? LIMIT 1`
        ).bind(body.mode, body.day, hash).first();
        if (!stored) {
            return json({ ok: false, error: "server error" }, 500);
        }

        let rankRow;
        if (body.mode === "daily") {
            rankRow = await env.DB.prepare(
                `SELECT COUNT(*) + 1 AS rank FROM runs
                 WHERE mode = ? AND day = ? AND (score > ? OR (score = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`
            ).bind(
                body.mode, body.day,
                stored.score, stored.score,
                stored.created_at, stored.created_at, stored.id
            ).first();
        } else {
            rankRow = await env.DB.prepare(
                `SELECT COUNT(*) + 1 AS rank FROM runs
                 WHERE mode = ? AND day = ? AND (time_ms < ? OR (time_ms = ? AND (created_at < ? OR (created_at = ? AND id < ?))))`
            ).bind(
                body.mode, body.day,
                stored.time_ms, stored.time_ms,
                stored.created_at, stored.created_at, stored.id
            ).first();
        }

        const rank = rankRow && rankRow.rank ? Number(rankRow.rank) : 1;
        if (body.mode === "daily") {
            return json({ ok: true, rank: rank, id: stored.id, score: Number(stored.score) });
        }
        return json({ ok: true, rank: rank, id: stored.id, timeMs: Number(stored.time_ms) });
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
