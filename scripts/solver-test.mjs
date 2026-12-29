// Anti-solver self-test: plays the day's seed with a greedy BFS solver bot to the nearest apple,
// obtains a real run ticket from /api/post/start, waits out the real simulated duration, and posts
// through /api/post/score to confirm the server flags it (suspicion >= 60 -> status "review").
//
// Usage:
//   node scripts/solver-test.mjs [baseUrl] [mode] [day]
// Defaults: baseUrl http://localhost:8788, mode daily, day today (UTC).
// Requires local server configured with TURNSTILE_SECRET=1x0000000000000000000000000000000AA
// (Cloudflare's test secret; override TURNSTILE_TOKEN env to supply a real widget token).

import {
    DIRS,
    OPPOSITE,
    createSim,
    rulesVersionForBoardDay,
    stepSim,
    replay,
    encodeGhostToken
} from "../assets/goose/sim.js";
import { scoreSuspicion } from "../functions/_lib/suspicion.js";

const baseUrl = (process.argv[2] || process.env.BASE_URL || "http://localhost:8788").replace(/\/+$/, "");
const mode = process.argv[3] || process.env.MODE || "daily";
const today = new Date().toISOString().slice(0, 10);
const day = process.argv[4] || process.env.DAY || today;
const origin = new URL(baseUrl).origin;
const turnstileToken = process.env.TURNSTILE_TOKEN || "XXXX.DUMMY.TOKEN.XXXX";
const tag = (process.env.TAG || "BOT").toUpperCase().slice(0, 3);

function makePlayerId() {
    if (process.env.PLAYER_ID) return process.env.PLAYER_ID;
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const player = makePlayerId();

// Greedy BFS to nearest reachable apple (avoids walls and body segments).
function bfsDirectionToApple(sim) {
    const G = 16;
    const start = sim.goose[0].y * G + sim.goose[0].x;
    const targets = new Set(sim.apples.map((a) => a.y * G + a.x));
    if (!targets.size) return null;

    const blocked = new Uint8Array(G * G);
    for (let i = 1; i < sim.goose.length - 1; i++) {
        const s = sim.goose[i];
        blocked[s.y * G + s.x] = 1;
    }

    const prev = new Int16Array(G * G).fill(-1);
    const seen = new Uint8Array(G * G);
    const queue = new Int16Array(G * G);
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    let found = -1;

    while (head < tail && found === -1) {
        const cur = queue[head++];
        const cx = cur % G;
        const cy = (cur - cx) / G;
        for (const name of Object.keys(DIRS)) {
            const v = DIRS[name];
            const nx = cx + v.x;
            const ny = cy + v.y;
            if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue;
            const ni = ny * G + nx;
            if (seen[ni] || (blocked[ni] && !targets.has(ni))) continue;
            seen[ni] = 1;
            prev[ni] = cur;
            if (targets.has(ni)) {
                found = ni;
                break;
            }
            queue[tail++] = ni;
        }
    }

    if (found === -1) {
        // Survive: pick any safe direction if boxed in.
        for (const name of Object.keys(DIRS)) {
            if (name !== OPPOSITE[sim.dir]) {
                const v = DIRS[name];
                const nx = sim.goose[0].x + v.x;
                const ny = sim.goose[0].y + v.y;
                if (nx >= 0 && ny >= 0 && nx < G && ny < G && !blocked[ny * G + nx]) return name;
            }
        }
        return null;
    }

    let node = found;
    while (prev[node] !== -1 && prev[node] !== start) node = prev[node];
    const fx = node % G;
    const fy = (node - fx) / G;
    const dx = fx - sim.goose[0].x;
    const dy = fy - sim.goose[0].y;
    if (dx === 1) return "right";
    if (dx === -1) return "left";
    if (dy === 1) return "down";
    if (dy === -1) return "up";
    return null;
}

const DIR_INDEX = { up: 0, right: 1, down: 2, left: 3 };

async function main() {
    // 1. Request run ticket first (so issuedAt marks the start of elapsed wall time).
    const startRes = await fetch(`${baseUrl}/api/post/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": origin },
        body: JSON.stringify({ mode, day, player })
    });
    const startData = await startRes.json().catch(() => null);
    if (!startRes.ok || !startData || !startData.ticket) {
        throw new Error(`ticket request failed (${startRes.status}): ${JSON.stringify(startData)}`);
    }
    const ticket = startData.ticket;
    const issuedAt = startData.issuedAt || Date.now();

    // 2. Simulate BFS solver locally to collect exact turn inputs.
    const runRulesVersion = rulesVersionForBoardDay(mode, day);
    const sim = createSim({ mode, day, rulesVersion: runRulesVersion });
    const inputs = [];
    let lastAppliedDir = sim.dir;
    while (!sim.over && sim.ticks < 20000) {
        if (mode === "sprint" && sim.sprintCompleted) break;
        if (mode === "daily" && sim.applesEaten >= 120) break;
        const nextDir = bfsDirectionToApple(sim);
        const beforeLen = sim.inputs.length;
        stepSim(sim, nextDir === sim.dir ? null : nextDir);
        if (sim.inputs.length > beforeLen) {
            const lastIn = sim.inputs[sim.inputs.length - 1];
            inputs.push([lastIn[0], lastIn[1]]);
            lastAppliedDir = nextDir;
        }
        if (!nextDir && sim.over) break;
    }
    if (!sim.over && mode !== "sprint") {
        while (!sim.over && sim.ticks < 24000) stepSim(sim, null);
    }

    const rep = replay({ mode, day, inputs, rulesVersion: runRulesVersion });
    if (!rep.ok) {
        throw new Error("local solver replay failed: " + rep.reason);
    }

    // 3. Wait out the real simulated duration (+ small safety margin over 0.9 threshold).
    const targetElapsedMs = Math.ceil(rep.simTimeMs * 1.05) + 800;
    const alreadyElapsed = Date.now() - issuedAt;
    const waitMs = Math.max(0, targetElapsedMs - alreadyElapsed);
    console.log(
        `Solver prepared ${mode} ${day}: apples=${rep.apples} score=${rep.score} simTime=${(rep.simTimeMs / 1000).toFixed(2)}s; ` +
        `waiting ${(waitMs / 1000).toFixed(1)}s of real time for ticket…`
    );
    await new Promise((r) => setTimeout(r, waitMs));

    // 4. Post through the local API with the valid ticket.
    const scoreRes = await fetch(`${baseUrl}/api/post/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": origin },
        body: JSON.stringify({
            mode,
            day,
            tag,
            player,
            ticket,
            inputs,
            rulesVersion: runRulesVersion,
            turnstile: turnstileToken
        })
    });
    const scoreData = await scoreRes.json().catch(() => null);
    const localSus = scoreSuspicion(rep.features, {});
    const flagged = Boolean(scoreRes.ok && scoreData && scoreData.ok && scoreData.status === "review");

    console.log(`POST /api/post/score -> HTTP ${scoreRes.status}:`, JSON.stringify(scoreData));
    console.log("Replay features:", JSON.stringify(rep.features));
    console.log("Base suspicion estimate (no baseline/trust):", localSus.score, localSus.reasons);
    console.log(flagged ? "RESULT: solver run FLAGGED (under review) ✓" : "RESULT: solver run NOT flagged ✗");
    process.exitCode = flagged ? 0 : 1;
}

main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
