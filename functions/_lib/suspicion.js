import { utcDay, shiftDay } from "./http.js";

// Tunable anti-solver weights and thresholds. All score components are summed and clamped to 0–100.
export const SUSPICION_CONFIG = {
    flagThreshold: 60,            // score >= 60 -> status 'flagged'

    // Optimal-path play: humans rarely sustain near-shortest BFS paths to apples.
    pathEffMinApples: 15,         // require at least 15 measured apple legs
    pathEffHighMedian: 0.97,      // median efficiency >= 0.97 ...
    pathEffHighWeight: 35,        //   ... contributes +35
    pathEffMidMedian: 0.92,       // also >= 0.92 (or share of >=0.98 legs >= 0.92) ...
    pathEffShareMid: 0.92,        // share of near-optimal (>=0.98) legs >= 0.92 ...
    pathEffMidWeight: 25,         //   ... adds +25 (tuned from 20 so pure 1.0-optimal BFS solvers hit 60)

    // Turning on the last tick before a collision (scripted frame-perfect dodging).
    lastChanceMinTurns: 40,
    lastChanceShare: 0.25,
    lastChanceWeight: 20,

    // Many consecutive turns exactly 1 tick apart (inhuman micro-adjust frequency).
    oneTickTurnShareThreshold: 0.3,
    oneTickTurnWeight: 15,

    // Score outlier vs approved ('ok') runs over the trailing 7 days (baseline cached 10 min).
    baselineWindowDays: 7,
    baselineCacheSec: 600,
    baselineMinRuns: 50,
    baselineP99Multiplier: 1,     // score must exceed 7-day p99 ...
    baselineMaxMultiplier: 1.5,   // ... and exceed 1.5× the 7-day max
    scoreOutlierWeight: 25,       // note: uses daily score (sprint runs have NULL score -> rule skipped)

    // Trusted players penalty offset (reduces suspicion).
    trustedDelta: -30
};

// Pure synchronous combination of replay features into { score, reasons }.
export function scoreSuspicion(features, opts) {
    const cfg = SUSPICION_CONFIG;
    const options = opts || {};
    const f = features || {};
    const reasons = [];
    let score = 0;

    const eff = f.pathEfficiency || {};
    const median = Number(eff.median) || 0;
    const share = Number(eff.share) || 0;
    const apples = Number(eff.apples) || 0;

    if (apples >= cfg.pathEffMinApples && median >= cfg.pathEffHighMedian) {
        score += cfg.pathEffHighWeight;
        reasons.push(`median path efficiency ${median}`);
    }
    if (apples >= cfg.pathEffMinApples && (median >= cfg.pathEffMidMedian || share >= cfg.pathEffShareMid)) {
        score += cfg.pathEffMidWeight;
        reasons.push(`optimal path share ${share}`);
    }

    const turns = Number(f.turns) || 0;
    if (turns >= cfg.lastChanceMinTurns && (Number(f.lastChanceTurns) || 0) >= cfg.lastChanceShare) {
        score += cfg.lastChanceWeight;
        reasons.push("last-chance turns");
    }
    if (turns >= 10 && (Number(f.oneTickTurnShare) || 0) > cfg.oneTickTurnShareThreshold) {
        score += cfg.oneTickTurnWeight;
        reasons.push("1-tick turn bursts");
    }

    const base = options.baseline;
    if (
        base &&
        base.ready &&
        base.count >= cfg.baselineMinRuns &&
        base.p99 !== null &&
        base.max !== null &&
        options.score !== undefined &&
        options.score !== null &&
        options.score > base.p99 * cfg.baselineP99Multiplier &&
        options.score > base.max * cfg.baselineMaxMultiplier
    ) {
        score += cfg.scoreOutlierWeight;
        reasons.push("score above 7d baseline");
    }

    if (options.trusted) {
        score += cfg.trustedDelta;
        reasons.push("trusted player");
    }

    const clamped = Math.max(0, Math.min(100, Math.round(score)));
    return { score: clamped, reasons: reasons };
}

// Fetches (and caches for 10 minutes in Cache API) the 7-day score baseline for a mode.
export async function loadScoreBaseline(env, mode, requestUrl) {
    if (mode !== "daily" || !env || !env.DB) {
        return null;
    }
    const origin = requestUrl ? new URL(requestUrl).origin : "https://applegeese.com";
    const today = utcDay(0);
    const startDay = shiftDay(today, -(SUSPICION_CONFIG.baselineWindowDays - 1));
    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const cacheKey = new Request(`${origin}/__suspicion_baseline/${mode}/${today}`, { method: "GET" });

    if (cache) {
        try {
            const hit = await cache.match(cacheKey);
            if (hit) return await hit.json();
        } catch (e) {
            // Cache API optional.
        }
    }

    const res = await env.DB.prepare(
        `SELECT score FROM runs
         WHERE mode = ? AND status = 'ok' AND score IS NOT NULL AND day >= ? AND day <= ?
         ORDER BY score ASC`
    ).bind(mode, startDay, today).all();
    const scores = (res.results || []).map((r) => Number(r.score)).filter((n) => isFinite(n)).sort((a, b) => a - b);
    const n = scores.length;
    const baseline = {
        count: n,
        ready: n >= SUSPICION_CONFIG.baselineMinRuns,
        p99: n ? scores[Math.min(n - 1, Math.ceil(n * 0.99) - 1)] : null,
        max: n ? scores[n - 1] : null
    };

    if (cache) {
        try {
            await cache.put(cacheKey, new Response(JSON.stringify(baseline), {
                status: 200,
                headers: {
                    "Content-Type": "application/json",
                    "Cache-Control": `public, max-age=${SUSPICION_CONFIG.baselineCacheSec}, s-maxage=${SUSPICION_CONFIG.baselineCacheSec}`
                }
            }));
        } catch (e) {
            // Cache write best-effort.
        }
    }
    return baseline;
}
