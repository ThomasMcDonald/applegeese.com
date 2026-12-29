import {
    json,
    ipHash,
    playerHash,
    isValidPlayerId,
    parseJsonPost,
    isRealDayString,
    utcDay,
    rankForRun
} from "../../_lib/http.js";
import { isBlockedTagStatic, blockedTagQuery } from "../../_lib/blocklist.js";
import { verifyTicket } from "../../_lib/tickets.js";
import { scoreSuspicion, loadScoreBaseline, SUSPICION_CONFIG } from "../../_lib/suspicion.js";
import { sendFlagAlert, cleanupUsedTickets } from "../../_lib/moderation.js";
import { replay, encodeGhostToken, rulesVersionForBoardDay } from "../../../assets/goose/sim.js";

const MAX_INPUTS = 6000;
const MAX_POSTS_PER_DAY = 40;
const EXPECTED_ACTION = "leaderboard";
const DEFAULT_HOSTNAMES = "applegeese.com,www.applegeese.com";
const TEST_KEY_HOSTNAMES = new Set(["example.com", "localhost", "127.0.0.1"]);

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

function validShape(body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    if (body.mode !== "daily" && body.mode !== "sprint") return false;
    if (!isRealDayString(body.day)) return false;
    const today = utcDay(0);
    const yesterday = utcDay(-1);
    const tomorrow = utcDay(1);
    const boardRulesVersion = rulesVersionForBoardDay(body.mode, body.day);
    const dayAllowed = body.day === today || body.day === yesterday || (body.day === tomorrow && boardRulesVersion === 2);
    if (!dayAllowed) return false;
    // Rules version: v1 boards before V2_CUTOVER_DAY only accept v1 runs (omitted rulesVersion = legacy v1 client);
    // v2 boards on/after V2_CUTOVER_DAY only accept runs posted with rulesVersion === 2.
    if (body.rulesVersion !== undefined && body.rulesVersion !== null && body.rulesVersion !== 1 && body.rulesVersion !== 2) {
        return false;
    }
    const postedRulesVersion = body.rulesVersion === undefined || body.rulesVersion === null ? 1 : body.rulesVersion;
    if (postedRulesVersion !== boardRulesVersion) return false;
    if (typeof body.tag !== "string" || !/^[A-Z0-9]{3}$/.test(body.tag)) return false;
    if (!isValidPlayerId(body.player)) return false;
    if (typeof body.ticket !== "string" || body.ticket.length < 20 || body.ticket.length > 1024) return false;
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

    // Ghosts are built on the server from replay; body.ghost is never trusted.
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
    const isOfficialTestResult = Boolean(result.metadata && result.metadata.result_with_testing_key === true);
    if (!isOfficialTestResult && result.action !== EXPECTED_ACTION) return false;
    if (!expectedHostnames.has(result.hostname)) {
        if (!isOfficialTestResult || !TEST_KEY_HOSTNAMES.has(result.hostname)) return false;
    }
    return true;
}

export async function onRequest(context) {
    const { request, env } = context;

    // 1. Transport / Origin / size checks (shared allowlist).
    const parsed = await parseJsonPost(request, env);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    // 2. Body shape + static blocklist (with leetspeak normalisation).
    if (!validShape(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (isBlockedTagStatic(body.tag)) {
        return json({ ok: false, error: "tag not allowed" }, 400);
    }

    if (!env.DB || !env.TURNSTILE_SECRET || !env.IP_SALT || !env.TICKET_SECRET) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    // 4. Admin-managed blocked_tags check.
    try {
        const btRow = await blockedTagQuery(env.DB, body.tag).first();
        if (btRow) {
            return json({ ok: false, error: "tag not allowed" }, 400);
        }
    } catch (e) {
        // Fall through on non-fatal lookup failure.
    }

    // 3. Ticket signature / mode-day / 2-hour age check (local HMAC before network Turnstile).
    const tCheck = await verifyTicket(env, body.ticket, body.mode, body.day, Date.now());
    if (!tCheck.ok) {
        return json({ ok: false, error: tCheck.error || "bad ticket" }, tCheck.error === "unavailable" ? 503 : 400);
    }

    // 5. Turnstile siteverify (single-use token).
    const turnstileOk = await verifyTurnstile(request, env, body.turnstile);
    if (!turnstileOk) {
        return json({ ok: false, error: "verification failed" }, 403);
    }

    // 6. Deterministic server replay using the rules version the run was posted with (validated to board cutover).
    const rulesVersionVal = rulesVersionForBoardDay(body.mode, body.day);
    const simResult = replay({ mode: body.mode, day: body.day, inputs: body.inputs, rulesVersion: rulesVersionVal });
    if (!simResult || !simResult.ok) {
        return json({ ok: false, error: "invalid run" }, 400);
    }
    if (body.mode === "sprint" && !simResult.sprintCompleted) {
        return json({ ok: false, error: "sprint not complete" }, 400);
    }

    // 7. Proof of elapsed time: wall time since run start must cover sim time.
    const nowMs = Date.now();
    if (nowMs - tCheck.issuedAt < simResult.simTimeMs * 0.9) {
        return json({ ok: false, error: "too fast" }, 400);
    }

    const scoreVal = body.mode === "daily" ? simResult.score : null;
    const timeMsVal = body.mode === "sprint" ? Math.round(simResult.simTimeMs) : null;
    const neckVal = simResult.neck;
    const ghostToken = encodeGhostToken(simResult);

    try {
        const hash = await ipHash(request, env, body.day);
        const pHash = await playerHash(body.player, env);

        // 8. Single-use ticket nonce claim (atomic INSERT OR IGNORE).
        const claim = await env.DB.prepare(
            `INSERT OR IGNORE INTO used_tickets (nonce, day) VALUES (?, ?)`
        ).bind(tCheck.nonce, body.day).run();
        if (!claim || !claim.meta || Number(claim.meta.changes) < 1) {
            return json({ ok: false, error: "bad ticket" }, 400);
        }

        // 9. Keep the 40-posts-per-board-per-day cap per ip_hash.
        const subRow = await env.DB.prepare(
            `INSERT INTO submissions (mode, day, ip_hash, count) VALUES (?, ?, ?, 1)
             ON CONFLICT(mode, day, ip_hash) DO UPDATE SET count = count + 1
             RETURNING count`
        ).bind(body.mode, body.day, hash).first();
        if (subRow && Number(subRow.count) > MAX_POSTS_PER_DAY) {
            return json({ ok: false, error: "rate limited" }, 429);
        }

        // 10. Quiet bans + trusted players in one batch lookup.
        const banAndTrust = await env.DB.batch([
            env.DB.prepare(
                `SELECT kind FROM bans
                 WHERE ((kind = 'player' AND hash = ?) OR (kind = 'ip' AND hash = ?))
                   AND (until IS NULL OR until > ?)
                 LIMIT 1`
            ).bind(pHash, hash, nowMs),
            env.DB.prepare(`SELECT player_hash FROM trusted_players WHERE player_hash = ? LIMIT 1`).bind(pHash)
        ]);
        const banned = Boolean(banAndTrust[0] && banAndTrust[0].results && banAndTrust[0].results.length);
        const trusted = Boolean(banAndTrust[1] && banAndTrust[1].results && banAndTrust[1].results.length);

        // 11. Suspicion score (baseline from Cache API, 10 min TTL).
        let baseline = null;
        try {
            baseline = await loadScoreBaseline(env, body.mode, request.url);
        } catch (baselineErr) {
            baseline = null;
        }
        const sus = scoreSuspicion(simResult.features, {
            score: scoreVal,
            baseline: baseline,
            trusted: trusted
        });
        const status = banned ? "hidden" : (sus.score >= SUSPICION_CONFIG.flagThreshold ? "flagged" : "ok");
        const featuresJson = JSON.stringify(simResult.features || {});

        // 12. Best-only upsert on (mode, day, player_hash). Manual/ban 'hidden' stays hidden.
        let insertedId = null;
        for (let attempt = 0; attempt < 4 && !insertedId; attempt++) {
            const candidateId = randomId();
            try {
                await env.DB.prepare(
                    `INSERT INTO runs (id, mode, day, tag, score, time_ms, neck, ghost, ip_hash, player_hash, created_at, updated_at, suspicion, features, status, rules_version)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON CONFLICT(mode, day, player_hash) DO UPDATE SET
                         tag = excluded.tag,
                         score = excluded.score,
                         time_ms = excluded.time_ms,
                         neck = excluded.neck,
                         ghost = excluded.ghost,
                         created_at = excluded.created_at,
                         updated_at = excluded.updated_at,
                         suspicion = excluded.suspicion,
                         features = excluded.features,
                         status = CASE WHEN runs.status = 'hidden' THEN 'hidden' ELSE excluded.status END,
                         rules_version = excluded.rules_version`
                ).bind(
                        candidateId,
                        body.mode,
                        body.day,
                        body.tag,
                        scoreVal,
                        timeMsVal,
                        neckVal,
                        ghostToken,
                        hash,
                        pHash,
                        nowMs,
                        nowMs,
                        sus.score,
                        featuresJson,
                        status,
                        rulesVersionVal
                    ).run();
                insertedId = candidateId;
            } catch (err) {
                const msg = String(err && err.message || "");
                if (msg.includes("runs.id")) continue;
                throw err;
            }
        }

        const stored = await env.DB.prepare(
            `SELECT id, tag, score, time_ms, neck, created_at, updated_at, status FROM runs
             WHERE mode = ? AND day = ? AND player_hash = ? LIMIT 1`
        ).bind(body.mode, body.day, pHash).first();
        if (!stored) {
            return json({ ok: false, error: "server error" }, 500);
        }

        // Rank among public 'ok' runs: exact rank for ok runs, rank-as-if-visible for hidden/banned.
        const rank = await rankForRun(env.DB, {
            mode: body.mode,
            day: body.day,
            score: stored.score,
            time_ms: stored.time_ms,
            created_at: stored.created_at,
            id: stored.id
        });

        // Opportunistic cleanup of used_tickets older than 2 days (5% of posts, non-blocking).
        if (Math.random() < 0.05 && context && typeof context.waitUntil === "function") {
            cleanupUsedTickets(context, env);
        }

        if (stored.status === "flagged") {
            if (env.MOD_WEBHOOK_URL && context && typeof context.waitUntil === "function") {
                context.waitUntil(sendFlagAlert(context, env, {
                    id: stored.id,
                    mode: body.mode,
                    day: body.day,
                    tag: stored.tag,
                    score: stored.score,
                    time_ms: stored.time_ms,
                    created_at: stored.created_at
                }, sus.score));
            }
            return json({
                ok: true,
                status: "review",
                rulesVersion: rulesVersionVal,
                id: stored.id,
                score: stored.score !== null ? Number(stored.score) : undefined,
                timeMs: stored.time_ms !== null ? Number(stored.time_ms) : undefined
            });
        }

        // Normal and quietly hidden (banned) posts both get a believable response — never reveal bans.
        if (body.mode === "daily") {
            return json({
                ok: true,
                rank: rank,
                rulesVersion: rulesVersionVal,
                id: stored.id,
                score: Number(stored.score),
                neck: Number(stored.neck),
                updatedAt: Number(stored.updated_at)
            });
        }
        return json({
            ok: true,
            rank: rank,
            rulesVersion: rulesVersionVal,
            id: stored.id,
            timeMs: Number(stored.time_ms),
            neck: Number(stored.neck),
            updatedAt: Number(stored.updated_at)
        });
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
