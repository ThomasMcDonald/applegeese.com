import { writeFile } from "node:fs/promises";
import path from "node:path";
import {
    DIRS,
    OPPOSITE,
    GRID,
    createSim,
    stepSim,
    replay,
    encodeGhostToken,
    wouldCollide
} from "../assets/goose/sim.js";
import { drawCardPng, buildPathFromGhost } from "../functions/_lib/card.js";
import { dailyNumberForDay } from "../functions/_lib/http.js";

const outPath = process.argv[2] || "card-preview.png";
const mode = process.argv[3] === "sprint" ? "sprint" : "daily";
const day = process.argv[4] || "2026-12-29";
const tag = (process.argv[5] || "TOM").toUpperCase().slice(0, 3);

// Deterministic apple-seeking bot so the preview is reproducible.
let rngState = 20261229;
function nextRand() {
    rngState = (rngState + 0x6d2b79f5) | 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const sim = createSim({ mode, day });
while (!sim.over && sim.ticks < 25000) {
    const h = sim.goose[0];
    const candidates = [];
    for (const name of Object.keys(DIRS)) {
        if (name === OPPOSITE[sim.dir]) continue;
        if (wouldCollide(sim, name)) continue;
        const v = DIRS[name];
        const nx = h.x + v.x;
        const ny = h.y + v.y;
        let bestDist = 999;
        for (const a of sim.apples) {
            bestDist = Math.min(bestDist, Math.abs(a.x - nx) + Math.abs(a.y - ny));
        }
        // Small space preference near board centre so the goose doesn't hug walls.
        const centerPenalty = (Math.abs(nx - 7.5) + Math.abs(ny - 7.5)) * 0.25;
        candidates.push({ name, cost: bestDist + centerPenalty + nextRand() * 2.5 });
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const pick = candidates.length ? candidates[0].name : null;
    stepSim(sim, pick === sim.dir ? null : pick);
}

const rep = replay({ mode, day, inputs: sim.inputs });
if (!rep.ok) {
    throw new Error("sample replay failed: " + rep.reason);
}

const token = encodeGhostToken(rep);
const { path: runPath, apples } = buildPathFromGhost(mode, day, token);

const result = await drawCardPng({
    mode,
    day,
    tag,
    score: rep.score,
    timeMs: Math.round(rep.simTimeMs),
    neck: rep.neck,
    rank: 1,
    dailyNumber: dailyNumberForDay(day),
    path: runPath,
    apples
});

await writeFile(path.resolve(outPath), result.png);
console.log(
    `Wrote ${outPath} (${result.png.length} bytes, ${mode} ${day}, score ${rep.score}, ` +
    `time ${(rep.simTimeMs / 1000).toFixed(2)}s, path ${runPath.length} cells, apples ${apples.length}, grid ${GRID}x${GRID})`
);
console.log(
    `Timing: draw ${result.drawMs.toFixed(2)} ms + encode ${result.encodeMs.toFixed(2)} ms = ` +
    `${result.totalMs.toFixed(2)} ms total`
);
