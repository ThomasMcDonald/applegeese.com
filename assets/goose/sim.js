// Pure, deterministic shared Goose simulation (client + Cloudflare Pages Functions).
// Runs without browser globals, storage, wall-clock sources or ambient RNG: randomness comes
// only from the serializable mulberry32 state on sim.rngState and timers advance per tick interval.

export const GRID = 16;
export const TIME_LIMIT_MS = 60000;
export const SPRINT_APPLES = 25;
export const COMBO_WINDOW_MS = 4000;
export const APPLE_SPAWN_EVERY_MS = 1500;
export const POWERUP_SPAWN_EVERY_MS = 12000;
export const POWERUP_PICKUP_LIFE_MS = 12000;
export const POWERUP_TYPES = ["speed", "shield", "rainbow"];
export const POWERUP_DURATION = { speed: 5000, shield: 10000, rainbow: 4000 };
export const MAX_INPUT_TURNS = 6000;
export const MAX_GHOST_STEPS = 6000;
export const MAX_TRACE_POINTS = 100000;
export const MAX_SIM_TICKS = 25000;
export const MAX_GHOST_BYTES = 400;

const LEGACY_GHOST_GRID = 20;
const B64_URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export const SUPPORTED_MODES = ["classic", "daily", "wrapped", "timed", "sprint", "chaos"];
export const RULES_VERSION = 2;
// UTC day on which daily and sprint leaderboards switch from v1 rules to v2 rules.
// Boards before this day (including the current UTC day on release) stay on v1 rules.
export const V2_CUTOVER_DAY = "2026-12-30";
export const SPEED_TIER_INTERVALS_MS = [100, 94, 88, 83, 79, 75, 71, 68];

export function rulesVersionForBoardDay(mode, day) {
    if (mode === "daily" || mode === "sprint") {
        return String(day || "") >= V2_CUTOVER_DAY ? 2 : 1;
    }
    return RULES_VERSION;
}

export const CHAOS_GAMEPLAY_CURSES = ["speed", "wrapFlip", "extraApple", "driftApple", "mirror", "rottenBait"];
export const CHAOS_VISUAL_CURSES = [
    "hue", "rotate", "breathe", "wobble", "rainbow", "orbit", "ghostBoard",
    "rgb", "fisheye", "plusOne", "confetti", "kaleido", "crt"
];

export const CHAOS_CURSE_LABELS = {
    speed: "speed",
    wrapFlip: "wrap flip",
    extraApple: "extra apple",
    driftApple: "drift apple",
    mirror: "mirror",
    rottenBait: "rotten bait",
    hue: "hue cycle",
    rotate: "board spin",
    breathe: "breathe",
    wobble: "wobbly lines",
    rainbow: "rainbow trail",
    orbit: "tiny goose",
    ghostBoard: "ghost board",
    rgb: "rgb split",
    fisheye: "fisheye",
    plusOne: "+1 pops",
    confetti: "confetti",
    kaleido: "kaleidoscope",
    crt: "crt scanlines"
};

function shuffledCopy(list, rng) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = out[i];
        out[i] = out[j];
        out[j] = tmp;
    }
    return out;
}

export function buildChaosDeck(seed) {
    const s = seed >>> 0;
    const gp = shuffledCopy(CHAOS_GAMEPLAY_CURSES, mulberry32((s ^ 0x9e3779b9) >>> 0));
    const vis = shuffledCopy(CHAOS_VISUAL_CURSES, mulberry32((s ^ 0x85ebca6b) >>> 0));
    const deck = new Array(CHAOS_GAMEPLAY_CURSES.length + CHAOS_VISUAL_CURSES.length);
    const slotTaken = new Uint8Array(deck.length);
    // Gameplay curses land at most once per 3 apples and never back-to-back.
    for (let k = 0; k < gp.length; k++) {
        const slot = 2 + k * 3;
        slotTaken[slot] = 1;
        deck[slot] = { id: gp[k], kind: "gameplay", label: CHAOS_CURSE_LABELS[gp[k]] };
    }
    let vi = 0;
    for (let i = 0; i < deck.length; i++) {
        if (!slotTaken[i]) {
            const id = vis[vi++];
            deck[i] = { id: id, kind: "visual", label: CHAOS_CURSE_LABELS[id] };
        }
    }
    return deck;
}

function wrapsWalls(sim) {
    return sim.mode === "wrapped" || (sim.mode === "chaos" && Boolean(sim.chaosWrap));
}

export const DIRS = {
    up: { x: 0, y: -1, angle: -Math.PI / 2 },
    down: { x: 0, y: 1, angle: Math.PI / 2 },
    left: { x: -1, y: 0, angle: Math.PI },
    right: { x: 1, y: 0, angle: 0 }
};

export const OPPOSITE = {
    up: "down",
    down: "up",
    left: "right",
    right: "left"
};

export const DIR_CODE = { up: "u", down: "d", left: "l", right: "r" };
export const DIR_NUM = { up: 0, right: 1, down: 2, left: 3 };
export const DIR_FROM_NUM = ["up", "right", "down", "left"];

const CODE_TO_DIR = { u: "up", r: "right", d: "down", l: "left" };

export function hashString(value) {
    let hash = 2166136261;
    const str = String(value);
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

export function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6d2b79f5) | 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function seedFor(mode, day) {
    return mode === "daily" ? hashString(day) : hashString(day + "|" + mode);
}

function nextRandom(sim) {
    // Inline mulberry32 on sim.rngState so sim stays a plain serializable object.
    const a = (sim.rngState + 0x6d2b79f5) | 0;
    sim.rngState = a;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function normalizeDir(inputDir) {
    if (inputDir === null || inputDir === undefined || inputDir === "") {
        return null;
    }
    if (typeof inputDir === "number") {
        return Number.isInteger(inputDir) && inputDir >= 0 && inputDir <= 3
            ? DIR_FROM_NUM[inputDir]
            : null;
    }
    if (typeof inputDir === "string") {
        if (DIRS[inputDir]) {
            return inputDir;
        }
        const lower = inputDir.toLowerCase();
        return CODE_TO_DIR[lower] || (DIRS[lower] ? lower : null);
    }
    return null;
}

function freeCells(sim) {
    const used = new Uint8Array(GRID * GRID);
    sim.goose.forEach(function (c) {
        if (c.x >= 0 && c.y >= 0 && c.x < GRID && c.y < GRID) {
            used[c.y * GRID + c.x] = 1;
        }
    });
    sim.apples.forEach(function (a) {
        used[a.y * GRID + a.x] = 1;
    });
    sim.powerups.forEach(function (p) {
        used[p.y * GRID + p.x] = 1;
    });

    const cells = [];
    for (let i = 0; i < used.length; i++) {
        if (!used[i]) {
            cells.push({ x: i % GRID, y: Math.floor(i / GRID) });
        }
    }
    return cells;
}

function isTightPocket(sim, x, y, bodySet) {
    const offsets = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    let blocked = 0;
    for (let i = 0; i < offsets.length; i++) {
        const nx = x + offsets[i][0];
        const ny = y + offsets[i][1];
        if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
            if (!wrapsWalls(sim)) {
                blocked++;
            }
            continue;
        }
        if (bodySet[nx + "," + ny]) {
            blocked++;
        }
    }
    return blocked >= 3;
}

function appleCandidateCells(sim, cells) {
    if (!cells.length) {
        return cells;
    }
    const bodySet = Object.create(null);
    sim.goose.forEach(function (seg) {
        bodySet[seg.x + "," + seg.y] = true;
    });

    const openCells = cells.filter(function (c) {
        return !isTightPocket(sim, c.x, c.y, bodySet);
    });
    const pool = openCells.length ? openCells : cells;

    const v = DIRS[sim.dir] || DIRS.right;
    let ax = sim.goose[0].x + v.x;
    let ay = sim.goose[0].y + v.y;
    if (wrapsWalls(sim)) {
        ax = (ax + GRID) % GRID;
        ay = (ay + GRID) % GRID;
    }
    const noAhead = pool.filter(function (c) {
        return !(c.x === ax && c.y === ay);
    });
    return noAhead.length ? noAhead : pool;
}

function spawnApple(sim) {
    if (sim.apples.length >= 3) {
        return;
    }
    const cells = appleCandidateCells(sim, freeCells(sim));
    if (!cells.length) {
        return;
    }
    const cell = cells[Math.floor(nextRandom(sim) * cells.length)];
    const isGolden = nextRandom(sim) < 0.15;
    sim.apples.push({
        x: cell.x,
        y: cell.y,
        golden: sim.mode === "sprint" ? false : isGolden
    });
}

function spawnPowerup(sim) {
    if (sim.powerups.length >= 2) {
        return;
    }
    const cells = freeCells(sim);
    if (!cells.length) {
        return;
    }
    const cell = cells[Math.floor(nextRandom(sim) * cells.length)];
    const type = POWERUP_TYPES[Math.floor(nextRandom(sim) * POWERUP_TYPES.length)];
    sim.powerups.push({
        x: cell.x,
        y: cell.y,
        type: type,
        lifeMs: POWERUP_PICKUP_LIFE_MS,
        maxLifeMs: POWERUP_PICKUP_LIFE_MS,
        ageMs: 0
    });
}

function recomputeSpeedV1(sim) {
    // Exact v1 speed curve (score-driven) — retained unchanged for v1 runs and boards.
    let baseSpeed = 1 + Math.floor(sim.score / 100) * 0.5;
    if (sim.active.speed > 0) {
        baseSpeed *= 1.5;
    }
    sim.speed = Math.min(5, baseSpeed);
    if (sim.mode === "chaos") {
        sim.stepIntervalMs = Math.max(55, (100 / Math.sqrt(sim.speed)) * (sim.chaosSpeedMult || 1));
    } else {
        sim.stepIntervalMs = Math.max(50, 100 / Math.sqrt(sim.speed));
    }
}

function targetSpeedTierV2(sim) {
    const baseTier = Math.min(7, Math.floor((sim.applesEaten || 0) / 8));
    if (sim.mode === "chaos") {
        return Math.min(7, baseTier + (sim.chaosSpeedTierBonus || 0));
    }
    return baseTier;
}

function recomputeSpeedV2(sim) {
    // Pure from stored tier/boost flags: those only change on bar/beat lines in updateV2SpeedBeforeTick.
    const tier = Math.max(0, Math.min(7, sim.speedTier || 0));
    const tierMs = SPEED_TIER_INTERVALS_MS[tier];
    const intervalMs = sim.speedBoostApplied ? Math.max(55, tierMs * 0.8) : tierMs;
    sim.stepIntervalMs = intervalMs;
    sim.speed = 15000 / intervalMs / 150; // informational normalized tempo factor (not read by gameplay)
}

function recomputeSpeed(sim) {
    if (sim && sim.rulesVersion === 2) {
        recomputeSpeedV2(sim);
    } else {
        recomputeSpeedV1(sim);
    }
}

function updateV2SpeedBeforeTick(sim) {
    const prevTier = sim.speedTier || 0;
    // Tier changes only on bar lines (completedTicks % 16 === 0).
    if (sim.completedTicks % 16 === 0) {
        sim.speedTier = targetSpeedTierV2(sim);
    }
    // Speed power-up x0.8 applies/removes only on beat lines (tick % 4 === 0).
    if (sim.completedTicks % 4 === 0) {
        sim.speedBoostApplied = sim.active.speed > 0;
    }
    recomputeSpeedV2(sim);
    if (sim.speedTier > prevTier) {
        sim.fx.push({
            type: "tempoUp",
            tier: sim.speedTier,
            intervalMs: sim.stepIntervalMs,
            fromTier: prevTier
        });
    }
}

function countChaosApples(sim, bait) {
    let n = 0;
    for (let i = 0; i < sim.apples.length; i++) {
        if (Boolean(sim.apples[i].bait) === bait) n++;
    }
    return n;
}

function spawnChaosApple(sim, bait) {
    if (bait && countChaosApples(sim, true) >= 1) return;
    const cells = appleCandidateCells(sim, freeCells(sim));
    if (!cells.length) return;
    const cell = cells[Math.floor(nextRandom(sim) * cells.length)];
    if (bait) {
        sim.apples.push({ x: cell.x, y: cell.y, golden: false, bait: true });
    } else {
        const isGolden = nextRandom(sim) < 0.15;
        sim.apples.push({ x: cell.x, y: cell.y, golden: isGolden });
    }
}

function applyChaosCurseEffect(sim, id, intensify) {
    if (id === "speed") {
        if (sim.rulesVersion === 2) {
            // v2 chaos speed curse shifts tier index up by 1 (capped at top tier in targetSpeedTier),
            // applied on the next bar line so interval only changes on bar lines.
            sim.chaosSpeedTierBonus = (sim.chaosSpeedTierBonus || 0) + 1;
        } else {
            sim.chaosSpeedMult = Math.max(0.3, (sim.chaosSpeedMult || 1) * 0.96);
            recomputeSpeed(sim);
        }
    } else if (id === "wrapFlip") {
        sim.chaosWrap = !sim.chaosWrap;
    } else if (id === "extraApple") {
        sim.chaosTargetApples = Math.min(4, Math.max(2, (sim.chaosTargetApples || 1) + (intensify ? 1 : 1)));
        while (countChaosApples(sim, false) < sim.chaosTargetApples) {
            const before = sim.apples.length;
            spawnChaosApple(sim, false);
            if (sim.apples.length === before) break;
        }
    } else if (id === "driftApple") {
        sim.chaosDriftEvery = sim.chaosDriftEvery ? Math.max(3, sim.chaosDriftEvery - 2) : 8;
    } else if (id === "mirror") {
        sim.chaosMirror = true;
    } else if (id === "rottenBait") {
        sim.chaosBait = true;
        spawnChaosApple(sim, true);
    }
}

function applyNextChaosCurse(sim, ax, ay) {
    const deck = sim.chaosDeck;
    const idx = sim.curseIndex || 0;
    let curseId, label, intensify = false;
    if (idx < deck.length) {
        curseId = deck[idx].id;
        label = deck[idx].label;
    } else {
        intensify = true;
        const base = deck[(idx - deck.length) % deck.length];
        curseId = base.id;
        label = "intensify · " + base.label;
    }
    sim.curseStacks[curseId] = (sim.curseStacks[curseId] || 0) + 1;
    sim.curseIndex = idx + 1;
    sim.cursesActive = (sim.cursesActive || 0) + 1;
    sim.cursesSurvived = sim.cursesActive;
    sim.curseMultiplier = 1 + 0.25 * sim.cursesActive;
    applyChaosCurseEffect(sim, curseId, intensify);
    sim.lastCurseId = curseId;
    sim.lastCurseLabel = label;
    sim.curseHistory.push({ index: idx, id: curseId, label: label, intensify: intensify, tick: sim.completedTicks });
    sim.fx.push({
        type: "curse",
        curseId: curseId,
        label: label,
        intensify: intensify,
        curses: sim.cursesActive,
        x: ax,
        y: ay
    });
}

const CHAOS_DRIFT_DIRS = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

function driftChaosApples(sim) {
    const every = sim.chaosDriftEvery;
    if (!every || every <= 0) return;
    const group = Math.floor(sim.completedTicks / every);
    for (let i = 0; i < sim.apples.length; i++) {
        const a = sim.apples[i];
        for (let attempt = 0; attempt < 4; attempt++) {
            const d = CHAOS_DRIFT_DIRS[(group + i + attempt) % 4];
            const nx = (a.x + d.x + GRID) % GRID;
            const ny = (a.y + d.y + GRID) % GRID;
            let blocked = false;
            for (let g = 0; g < sim.goose.length; g++) {
                if (sim.goose[g].x === nx && sim.goose[g].y === ny) { blocked = true; break; }
            }
            if (!blocked) {
                for (let o = 0; o < sim.apples.length; o++) {
                    if (o !== i && sim.apples[o].x === nx && sim.apples[o].y === ny) { blocked = true; break; }
                }
            }
            if (!blocked) {
                a.x = nx;
                a.y = ny;
                break;
            }
        }
    }
}

function vectorName(v) {
    if (v.x === 1) return "right";
    if (v.x === -1) return "left";
    if (v.y === -1) return "up";
    if (v.y === 1) return "down";
    return null;
}

function findShieldEscape(sim) {
    const dir = sim.dir;
    const v = DIRS[dir];
    const left = { x: v.y, y: -v.x };
    const right = { x: -v.y, y: v.x };
    const back = DIRS[OPPOSITE[dir]];
    const candidates = [
        { name: vectorName(left), v: left },
        { name: vectorName(right), v: right },
        { name: OPPOSITE[dir], v: back }
    ];

    for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!c.name) continue;
        let nx = sim.goose[0].x + c.v.x;
        let ny = sim.goose[0].y + c.v.y;
        if (wrapsWalls(sim)) {
            nx = (nx + GRID) % GRID;
            ny = (ny + GRID) % GRID;
        } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
            continue;
        }
        const blocked = sim.goose.slice(0, -1).some(function (seg) {
            return seg.x === nx && seg.y === ny;
        });
        if (!blocked) {
            return c.name;
        }
    }
    return null;
}

function sampleSpeedChange(sim) {
    const rounded = sim && sim.rulesVersion === 2 ? sim.stepIntervalMs : Math.round(sim.stepIntervalMs);
    if (sim.completedTicks > 0 && rounded !== sim.lastSampledIntervalMs) {
        sim.speedEvents.push({
            tick: sim.completedTicks,
            delta: Math.max(0, sim.completedTicks - (sim.lastSpeedEventTick || 0)),
            intervalMs: rounded
        });
        sim.lastSpeedEventTick = sim.completedTicks;
        sim.lastSampledIntervalMs = rounded;
    }
}

function recordTurnEvent(sim, dirName) {
    sim.turnEvents.push({
        delta: Math.max(0, sim.completedTicks - sim.lastTurnTick),
        dir: dirName
    });
    sim.lastTurnTick = sim.completedTicks;
}

function recordGhostStep(sim, head) {
    if (sim.path.length >= MAX_GHOST_STEPS) {
        return;
    }
    const lastTime = sim.times[sim.times.length - 1];
    sim.path.push({ x: head.x, y: head.y });
    sim.lengths.push(sim.goose.length);
    sim.times.push(Math.max(lastTime, Math.round(sim.simTimeMs)));
    sim.dirs.push(DIR_CODE[sim.dir] || "r");
}

function finishSim(sim, reason) {
    sim.over = true;
    sim.reason = reason;
}

export function wouldCollide(sim, dirName) {
    if (!sim || !sim.goose || !sim.goose.length) {
        return false;
    }
    const dir = DIRS[dirName] ? dirName : sim.dir;
    const v = DIRS[dir] || DIRS.right;
    let nx = sim.goose[0].x + v.x;
    let ny = sim.goose[0].y + v.y;
    const out = nx < 0 || ny < 0 || nx >= GRID || ny >= GRID;

    if (out) {
        if (wrapsWalls(sim)) {
            nx = (nx + GRID) % GRID;
            ny = (ny + GRID) % GRID;
        } else if (sim.active.shield <= 0) {
            return true;
        }
    }

    if (sim.active.shield <= 0) {
        const hitBody = sim.goose.slice(0, -1).some(function (seg) {
            return seg.x === nx && seg.y === ny;
        });
        if (hitBody) {
            return true;
        }
    }
    return false;
}

export function createSim(options) {
    const opts = options || {};
    const mode = SUPPORTED_MODES.indexOf(opts.mode) >= 0 ? opts.mode : "classic";
    const day = String(opts.day === undefined || opts.day === null ? "" : opts.day);
    const rulesVersion = opts.rulesVersion === 1 ? 1 : (opts.rulesVersion === 2 ? 2 : RULES_VERSION);
    const seed = seedFor(mode, day);
    const startX = Math.floor(GRID * 0.25);
    const startY = Math.floor(GRID / 2);

    const sim = {
        mode: mode,
        day: mode === "daily" ? day : null,
        seedDay: day,
        goose: [{ x: startX, y: startY }],
        dir: "right",
        apples: [],
        powerups: [],
        active: { speed: 0, shield: 0, rainbow: 0 },
        score: 0,
        speed: 1,
        combo: 1,
        comboTimerMs: 0,
        flawlessChain: 0,
        goldenEaten: 0,
        redEaten: 0,
        applesEaten: 0,
        sprintCompleted: false,
        ticks: 0,
        completedTicks: 0,
        simTimeMs: 0,
        elapsedMs: 0,
        timeLeftMs: TIME_LIMIT_MS,
        lastTurnTick: 0,
        lastAppleTick: 0,
        turnEvents: [],
        appleEvents: [],
        speedEvents: [],
        lastSpeedEventTick: 0,
        initialIntervalMs: 100,
        lastSampledIntervalMs: 100,
        inputs: [],
        trace: [{ x: startX, y: startY }],
        traceApples: [],
        path: [{ x: startX, y: startY }],
        lengths: [1],
        times: [0],
        dirs: ["r"],
        stepIntervalMs: 100,
        rulesVersion: rulesVersion,
        speedTier: 0,
        speedBoostApplied: false,
        appleSpawnMs: 0,
        powerupSpawnMs: 2000,
        rngState: seed,
        over: false,
        reason: null,
        fx: []
    };

    if (mode === "chaos") {
        sim.chaosWrap = false;
        sim.chaosSpeedMult = 1;
        sim.chaosSpeedTierBonus = 0;
        sim.chaosTargetApples = 1;
        sim.chaosDriftEvery = 0;
        sim.chaosMirror = false;
        sim.chaosBait = false;
        sim.cursesActive = 0;
        sim.cursesSurvived = 0;
        sim.curseIndex = 0;
        sim.curseStacks = {};
        sim.curseHistory = [];
        sim.lastCurseId = null;
        sim.lastCurseLabel = "";
        sim.curseMultiplier = 1;
        sim.baitEaten = 0;
        sim.chaosDeck = buildChaosDeck(seed);
    }

    recomputeSpeed(sim);
    if (mode === "chaos") {
        spawnChaosApple(sim, false);
    } else {
        spawnApple(sim);
        spawnApple(sim);
        spawnApple(sim);
    }
    return sim;
}

export function stepSim(sim, inputDir) {
    if (!sim || sim.over) {
        return sim;
    }

    sim.fx = [];
    const tickIndex = sim.ticks;
    sim.ticks = tickIndex + 1;

    if (sim.rulesVersion === 2) {
        // v2 interval for this tick is decided before movement/timers using completedTicks boundaries.
        updateV2SpeedBeforeTick(sim);
    }

    // Apply direction turn at the tick it takes effect and record it in the full input log.
    const dirName = normalizeDir(inputDir);
    if (
        dirName &&
        dirName !== sim.dir &&
        dirName !== OPPOSITE[sim.dir] &&
        sim.inputs.length < MAX_INPUT_TURNS
    ) {
        sim.dir = dirName;
        sim.inputs.push([tickIndex, DIR_NUM[dirName]]);
        recordTurnEvent(sim, dirName);
    }

    // Current step interval advances sim time by exactly one tick.
    const dt = sim.stepIntervalMs;
    sampleSpeedChange(sim);
    sim.simTimeMs += dt;
    sim.elapsedMs = sim.simTimeMs;

    // Tick-based timers (sim time only, never frame dt).
    if (sim.mode === "timed") {
        sim.timeLeftMs = Math.max(0, sim.timeLeftMs - dt);
        if (sim.timeLeftMs <= 0) {
            sim.timeLeftMs = 0;
            finishSim(sim, "time");
            return sim;
        }
    }

    if (sim.comboTimerMs > 0) {
        sim.comboTimerMs = Math.max(0, sim.comboTimerMs - dt);
        if (sim.comboTimerMs === 0) {
            sim.combo = 1;
            sim.flawlessChain = 0;
        }
    }

    const speedBefore = sim.active.speed > 0;
    for (let t = 0; t < POWERUP_TYPES.length; t++) {
        const type = POWERUP_TYPES[t];
        if (sim.active[type] > 0) {
            sim.active[type] = Math.max(0, sim.active[type] - dt);
        }
    }
    if (speedBefore !== (sim.active.speed > 0)) {
        recomputeSpeed(sim);
    }

    for (let p = sim.powerups.length - 1; p >= 0; p--) {
        sim.powerups[p].lifeMs -= dt;
        sim.powerups[p].ageMs += dt;
        if (sim.powerups[p].lifeMs <= 0) {
            sim.powerups.splice(p, 1);
        }
    }

    sim.appleSpawnMs += dt;
    while (sim.appleSpawnMs >= APPLE_SPAWN_EVERY_MS) {
        sim.appleSpawnMs -= APPLE_SPAWN_EVERY_MS;
        if (sim.mode === "chaos") {
            if (countChaosApples(sim, false) < (sim.chaosTargetApples || 1)) {
                spawnChaosApple(sim, false);
            }
            if (sim.chaosBait) {
                spawnChaosApple(sim, true);
            }
        } else if (sim.apples.length < 3) {
            spawnApple(sim);
        }
    }

    sim.powerupSpawnMs += dt;
    while (sim.powerupSpawnMs >= POWERUP_SPAWN_EVERY_MS) {
        sim.powerupSpawnMs -= POWERUP_SPAWN_EVERY_MS;
        if (sim.powerups.length < 2) {
            spawnPowerup(sim);
        }
    }

    // Movement & walls / wrap.
    const vec = DIRS[sim.dir] || DIRS.right;
    const head = {
        x: sim.goose[0].x + vec.x,
        y: sim.goose[0].y + vec.y
    };
    const outOfBounds = head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID;
    if (outOfBounds) {
        if (wrapsWalls(sim)) {
            head.x = (head.x + GRID) % GRID;
            head.y = (head.y + GRID) % GRID;
        } else if (sim.active.shield > 0) {
            sim.active.shield = 0;
            head.x = (head.x + GRID) % GRID;
            head.y = (head.y + GRID) % GRID;
            sim.shieldSaves = (sim.shieldSaves || 0) + 1;
            sim.fx.push({ type: "shield", x: head.x + 0.5, y: head.y + 0.5 });
        } else {
            finishSim(sim, "crash");
            return sim;
        }
    }

    const hitsBody = sim.goose.slice(0, -1).some(function (seg) {
        return seg.x === head.x && seg.y === head.y;
    });
    if (hitsBody) {
        if (sim.active.shield > 0) {
            sim.active.shield = 0;
            sim.shieldSaves = (sim.shieldSaves || 0) + 1;
            sim.fx.push({ type: "shield", x: sim.goose[0].x + 0.5, y: sim.goose[0].y + 0.5 });
            const escapeDir = findShieldEscape(sim);
            if (escapeDir) {
                sim.dir = escapeDir;
                recordTurnEvent(sim, escapeDir);
                sim.completedTicks += 1;
                recordGhostStep(sim, sim.goose[0]);
                return sim;
            }
            // No adjacent escape cell: pass through once with shield consumed.
        } else {
            finishSim(sim, "crash");
            return sim;
        }
    }

    sim.goose.unshift(head);
    if (sim.trace.length < MAX_TRACE_POINTS) {
        sim.trace.push({ x: head.x, y: head.y });
    }

    let ateApple = false;
    let handledBait = false;
    for (let i = 0; i < sim.apples.length; i++) {
        const apple = sim.apples[i];
        if (apple.x === head.x && apple.y === head.y && sim.mode === "chaos" && apple.bait) {
            sim.apples.splice(i, 1);
            // Unshifted head above added 1 segment: trim 4 total for a net neck shrink of 3 (min length 1).
            sim.goose.length = Math.max(1, sim.goose.length - 4);
            sim.baitEaten = (sim.baitEaten || 0) + 1;
            sim.fx.push({ type: "bait", x: head.x, y: head.y });
            handledBait = true;
            if (sim.chaosBait) {
                spawnChaosApple(sim, true);
            }
            break;
        }
        if (apple.x === head.x && apple.y === head.y && sim.mode === "chaos") {
            sim.combo = sim.comboTimerMs > 0 ? Math.min(5, sim.combo + 1) : 1;
            sim.comboTimerMs = COMBO_WINDOW_MS;
            sim.flawlessChain = sim.combo >= 5 ? sim.flawlessChain + 1 : 0;
            sim.maxCombo = Math.max(sim.maxCombo || 1, sim.combo);
            sim.appleEvents.push({
                delta: Math.max(0, sim.completedTicks - sim.lastAppleTick),
                golden: Boolean(apple.golden)
            });
            sim.lastAppleTick = sim.completedTicks;
            applyNextChaosCurse(sim, apple.x, apple.y);
            const basePoints = apple.golden ? 25 : 10;
            sim.score += Math.round(basePoints * sim.curseMultiplier);
            if (apple.golden) {
                sim.goldenEaten += 1;
            } else {
                sim.redEaten += 1;
            }
            sim.applesEaten += 1;
            sim.apples.splice(i, 1);
            sim.traceApples.push({ x: apple.x, y: apple.y, golden: Boolean(apple.golden) });
            sim.fx.push({
                type: "eat",
                x: head.x,
                y: head.y,
                golden: Boolean(apple.golden),
                combo: sim.combo,
                curses: sim.cursesActive
            });
            ateApple = true;
            while (countChaosApples(sim, false) < (sim.chaosTargetApples || 1)) {
                const beforeLen = sim.apples.length;
                spawnChaosApple(sim, false);
                if (sim.apples.length === beforeLen) break;
            }
            sim.appleSpawnMs = 0;
            break;
        }
        if (apple.x === head.x && apple.y === head.y) {
            sim.combo = sim.comboTimerMs > 0 ? Math.min(5, sim.combo + 1) : 1;
            sim.comboTimerMs = COMBO_WINDOW_MS;
            sim.flawlessChain = sim.combo >= 5 ? sim.flawlessChain + 1 : 0;
            sim.maxCombo = Math.max(sim.maxCombo || 1, sim.combo);
            sim.appleEvents.push({
                delta: Math.max(0, sim.completedTicks - sim.lastAppleTick),
                golden: Boolean(apple.golden)
            });
            sim.lastAppleTick = sim.completedTicks;

            const rainbowMultiplier = sim.active.rainbow > 0 ? 2 : 1;
            const basePoints = apple.golden ? 25 : 10;
            sim.score += basePoints * sim.combo * rainbowMultiplier + sim.goose.length * 5;
            if (apple.golden) {
                sim.goldenEaten += 1;
            } else {
                sim.redEaten += 1;
            }
            sim.applesEaten += 1;
            sim.apples.splice(i, 1);
            sim.traceApples.push({ x: apple.x, y: apple.y, golden: Boolean(apple.golden) });
            sim.fx.push({
                type: "eat",
                x: head.x,
                y: head.y,
                golden: Boolean(apple.golden),
                combo: sim.combo
            });
            ateApple = true;

            if (sim.mode === "sprint" && sim.applesEaten >= SPRINT_APPLES) {
                sim.sprintCompleted = true;
                recomputeSpeed(sim);
                recordGhostStep(sim, head);
                sim.completedTicks += 1;
                finishSim(sim, "sprint");
                return sim;
            }

            spawnApple(sim);
            sim.appleSpawnMs = 0;
            break;
        }
    }

    if (!ateApple && !handledBait) {
        sim.goose.pop();
    }

    if (sim.mode === "chaos") {
        driftChaosApples(sim);
    }

    for (let p = sim.powerups.length - 1; p >= 0; p--) {
        const powerup = sim.powerups[p];
        if (powerup.x === head.x && powerup.y === head.y) {
            sim.active[powerup.type] = POWERUP_DURATION[powerup.type];
            sim.score += 50;
            sim.powerupsCollected = (sim.powerupsCollected || 0) + 1;
            sim.fx.push({ type: "power", x: head.x, y: head.y, powerupType: powerup.type });
            sim.powerups.splice(p, 1);
            break;
        }
    }

    recomputeSpeed(sim);
    recordGhostStep(sim, head);
    sim.completedTicks += 1;
    return sim;
}

export function replay(options) {
    const opts = options || {};
    const mode = opts.mode;
    const day = String(opts.day === undefined || opts.day === null ? "" : opts.day);
    const inputs = opts.inputs;
    const rulesVersion = opts.rulesVersion === 1 ? 1 : (opts.rulesVersion === 2 ? 2 : RULES_VERSION);

    const failResult = function (sim, reason) {
        return {
            ok: false,
            reason: reason,
            score: sim ? sim.score : 0,
            neck: sim && sim.goose ? sim.goose.length : 0,
            apples: sim ? sim.applesEaten : 0,
            ticks: sim ? sim.ticks : 0,
            completedTicks: sim ? sim.completedTicks : 0,
            initialIntervalMs: sim ? sim.initialIntervalMs : 100,
            turnEvents: sim ? sim.turnEvents : [],
            appleEvents: sim ? sim.appleEvents : [],
            speedEvents: sim ? sim.speedEvents : [],
            simTimeMs: sim ? sim.simTimeMs : 0,
            sprintCompleted: Boolean(sim && sim.sprintCompleted),
            rulesVersion: rulesVersion,
            features: null
        };
    };

    if (SUPPORTED_MODES.indexOf(mode) < 0) {
        return failResult(null, "invalid_mode");
    }
    if (!Array.isArray(inputs) || inputs.length > MAX_INPUT_TURNS) {
        return failResult(null, "invalid_inputs");
    }

    let lastTick = -1;
    for (let i = 0; i < inputs.length; i++) {
        const entry = inputs[i];
        if (
            !Array.isArray(entry) ||
            entry.length < 2 ||
            !Number.isInteger(entry[0]) ||
            entry[0] < 0 ||
            !Number.isInteger(entry[1]) ||
            entry[1] < 0 ||
            entry[1] > 3 ||
            entry[0] <= lastTick
        ) {
            return failResult(null, "invalid_inputs");
        }
        lastTick = entry[0];
    }

    const sim = createSim({ mode: mode, day: day, rulesVersion: rulesVersion });
    let idx = 0;
    const wrap = mode === "wrapped";
    const NCELLS = GRID * GRID;

    // Reused BFS scratch buffers (synchronous replay -> safe module-free per call, no per-apple allocation).
    const bfsDist = new Int16Array(NCELLS);
    const bfsSeen = new Uint8Array(NCELLS);
    const bfsQueue = new Int16Array(NCELLS);
    const legBlocked = new Uint8Array(NCELLS); // body cells (excluding head) at previous apple / run start
    let legHeadIdx = sim.goose[0].y * GRID + sim.goose[0].x;
    let legStartTick = 0;

    const effValues = [];
    let optimalCount = 0;
    let lastChanceCount = 0;
    let turnEventCount = 0;
    let turnTickSum = 0;
    let prevTurnTick = 0;
    let minTurnGap = Infinity;
    let gapPairs = 0;
    let oneTickGaps = 0;

    function bfsTo(fromIdx, toIdx, blocked) {
        if (fromIdx === toIdx) return 0;
        bfsSeen.fill(0);
        let head = 0;
        let tail = 0;
        bfsQueue[tail++] = fromIdx;
        bfsSeen[fromIdx] = 1;
        bfsDist[fromIdx] = 0;
        while (head < tail) {
            const cur = bfsQueue[head++];
            const cx = cur % GRID;
            const cy = (cur - cx) / GRID;
            const nd = bfsDist[cur] + 1;
            for (let d = 0; d < 4; d++) {
                const v = d === 0 ? DIRS.up : (d === 1 ? DIRS.right : (d === 2 ? DIRS.down : DIRS.left));
                let nx = cx + v.x;
                let ny = cy + v.y;
                if (wrap) {
                    nx = (nx + GRID) % GRID;
                    ny = (ny + GRID) % GRID;
                } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
                    continue;
                }
                const ni = ny * GRID + nx;
                if (ni === toIdx) return nd;
                if (bfsSeen[ni] || blocked[ni]) continue;
                bfsSeen[ni] = 1;
                bfsDist[ni] = nd;
                bfsQueue[tail++] = ni;
            }
        }
        return -1;
    }

    while (!sim.over) {
        if (sim.ticks >= MAX_SIM_TICKS) {
            return failResult(sim, "tick_limit");
        }
        let inputDir = null;
        if (idx < inputs.length) {
            const nextTick = inputs[idx][0];
            if (nextTick < sim.ticks) {
                return failResult(sim, "tick_order");
            }
            if (nextTick === sim.ticks) {
                inputDir = inputs[idx][1];
                idx++;
            }
        }

        const hxBefore = sim.goose[0].x;
        const hyBefore = sim.goose[0].y;
        const dirBefore = sim.dir;
        const turnsBefore = sim.turnEvents.length;
        const applesBefore = sim.appleEvents.length;

        stepSim(sim, inputDir);

        // Turn features from turns recorded during this tick (no extra pass).
        const turnsAfter = sim.turnEvents.length;
        if (turnsAfter > turnsBefore) {
            // Would continuing straight from pre-step head have collided on this tick?
            let straightBlocked = false;
            const vb = DIRS[dirBefore] || DIRS.right;
            let bx = hxBefore + vb.x;
            let by = hyBefore + vb.y;
            if (wrap) {
                bx = (bx + GRID) % GRID;
                by = (by + GRID) % GRID;
            } else if (bx < 0 || by < 0 || bx >= GRID || by >= GRID) {
                straightBlocked = sim.active.shield <= 0;
            }
            if (!straightBlocked && sim.active.shield <= 0) {
                // Check body cells other than current head (segments 1..end-1 footprint).
                for (let si = 1; si < sim.goose.length; si++) {
                    const seg = sim.goose[si];
                    if (seg.x === bx && seg.y === by) {
                        straightBlocked = true;
                        break;
                    }
                }
            }
            for (let t = turnsBefore; t < turnsAfter; t++) {
                turnEventCount++;
                turnTickSum += sim.turnEvents[t].delta;
                if (turnEventCount > 1) {
                    const gap = Math.max(0, turnTickSum - prevTurnTick);
                    gapPairs++;
                    if (gap < minTurnGap) minTurnGap = gap;
                    if (gap === 1) oneTickGaps++;
                }
                prevTurnTick = turnTickSum;
            }
            if (straightBlocked) {
                lastChanceCount += turnsAfter - turnsBefore;
            }
        }

        // Apple leg efficiency: BFS ticks from previous-apple head to eaten apple vs ticks taken.
        const applesAfter = sim.appleEvents.length;
        if (applesAfter > applesBefore) {
            for (let a = applesBefore; a < applesAfter; a++) {
                const eaten = sim.traceApples[sim.traceApples.length - (applesAfter - a)];
                const ticksTaken = Math.max(1, sim.completedTicks - legStartTick);
                if (eaten && sim.apples.length <= 3) {
                    const targetIdx = eaten.y * GRID + eaten.x;
                    const dist = bfsTo(legHeadIdx, targetIdx, legBlocked);
                    if (dist >= 0) {
                        const eff = dist / ticksTaken;
                        effValues.push(eff);
                        if (eff >= 0.98) optimalCount++;
                    }
                }
            }

            // Snapshot body for the next leg (excluding head cell).
            legBlocked.fill(0);
            for (let si = 1; si < sim.goose.length; si++) {
                const seg = sim.goose[si];
                if (seg.x >= 0 && seg.y >= 0 && seg.x < GRID && seg.y < GRID) {
                    legBlocked[seg.y * GRID + seg.x] = 1;
                }
            }
            legHeadIdx = sim.goose[0].y * GRID + sim.goose[0].x;
            legStartTick = sim.completedTicks;
        }
    }

    // Any unconsumed input targeted a tick beyond the end of the run.
    if (idx < inputs.length) {
        return failResult(sim, "inputs_after_end");
    }

    let medianEff = 0;
    if (effValues.length) {
        effValues.sort((a, b) => a - b);
        const mid = effValues.length >> 1;
        medianEff = effValues.length % 2 === 1
            ? effValues[mid]
            : (effValues[mid - 1] + effValues[mid]) / 2;
    }
    const round3 = function (n) { return Math.round(n * 1000) / 1000; };

    const features = {
        pathEfficiency: {
            median: round3(medianEff),
            share: round3(effValues.length ? optimalCount / effValues.length : 0),
            apples: effValues.length
        },
        lastChanceTurns: round3(sim.turnEvents.length > 0 ? lastChanceCount / Math.max(1, sim.turnEvents.length) : 0),
        minTurnGapTicks: minTurnGap === Infinity ? null : minTurnGap,
        oneTickTurnShare: round3(gapPairs > 0 ? oneTickGaps / gapPairs : 0),
        ticksPerApple: Math.round(((sim.applesEaten > 0 ? sim.ticks / sim.applesEaten : sim.ticks) || 0) * 100) / 100,
        turns: sim.turnEvents.length
    };

    return {
        ok: true,
        reason: sim.reason || "complete",
        score: sim.score,
        neck: sim.goose.length,
        apples: sim.applesEaten,
        ticks: sim.ticks,
        completedTicks: sim.completedTicks,
        initialIntervalMs: sim.initialIntervalMs,
        turnEvents: sim.turnEvents,
        appleEvents: sim.appleEvents,
        speedEvents: sim.speedEvents,
        simTimeMs: sim.simTimeMs,
        sprintCompleted: Boolean(sim.sprintCompleted),
        rulesVersion: sim.rulesVersion,
        features: features
    };
}

/* ---------- compact ghost token encoding / decoding (shared client + server) ---------- */

function varintBytes(value) {
    const out = [];
    let v = Math.max(0, Math.floor(value)) >>> 0;
    do {
        let byte = v & 0x7f;
        v >>>= 7;
        if (v > 0) {
            byte |= 0x80;
        }
        out.push(byte);
    } while (v > 0);
    return out;
}

function bytesToBase64Url(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
        const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        out += B64_URL_ALPHABET[b0 >> 2];
        out += B64_URL_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
        if (i + 1 < bytes.length) out += B64_URL_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)];
        if (i + 2 < bytes.length) out += B64_URL_ALPHABET[b2 & 63];
    }
    return out;
}

function base64UrlToBytes(token) {
    if (typeof token !== "string" || token.length === 0 || token.length > 1024 || !/^[A-Za-z0-9\-_]+$/.test(token)) {
        return null;
    }
    const out = [];
    let buffer = 0;
    let bits = 0;
    for (let i = 0; i < token.length; i++) {
        const idx = B64_URL_ALPHABET.indexOf(token[i]);
        if (idx < 0) return null;
        buffer = (buffer << 6) | idx;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push((buffer >> bits) & 0xff);
        }
    }
    return new Uint8Array(out);
}

export function encodeGhostToken(g) {
    if (!g) {
        return "";
    }
    const endTick = Math.max(0, g.completedTicks || 0);
    const initialInterval = Math.max(20, Math.min(1000, g.initialIntervalMs || Math.round(g.stepIntervalMs || 100)));
    const turns = g.turnEvents || [];
    const apples = g.appleEvents || [];
    const speeds = g.speedEvents || [];

    // Pack all three event streams under a safe byte cap (~400 bytes) at clean segment boundaries.
    const byteBudget = MAX_GHOST_BYTES - 22;
    const turnSegs = turns.map(function (ev) {
        const code = DIR_NUM[ev.dir];
        return varintBytes(ev.delta).concat([code !== undefined ? code : 1]);
    });
    const appleSegs = apples.map(function (ev) {
        return varintBytes(ev.delta).concat([ev.golden ? 1 : 0]);
    });
    const speedSegs = speeds.map(function (ev) {
        return varintBytes(ev.delta).concat(varintBytes(ev.intervalMs));
    });

    const streams = [turnSegs, appleSegs, speedSegs];
    const chosen = [[], [], []];
    let used = 0;
    let progress = true;
    while (progress) {
        progress = false;
        for (let stIdx = 0; stIdx < 3; stIdx++) {
            const list = streams[stIdx];
            const idx = chosen[stIdx].length;
            if (idx < list.length) {
                const len = list[idx].length;
                if (used + len <= byteBudget) {
                    chosen[stIdx].push(list[idx]);
                    used += len;
                    progress = true;
                }
            }
        }
    }

    // v4 header: [4, GRID, rulesVersion] then intervals/endTick and event streams.
    const rvByte = g.rulesVersion === 1 ? 1 : (g.rulesVersion === 2 ? 2 : RULES_VERSION);
    let out = [4, GRID, rvByte].concat(varintBytes(initialInterval), varintBytes(endTick));
    out = out.concat(varintBytes(chosen[0].length));
    chosen[0].forEach(function (seg) { out = out.concat(seg); });
    out = out.concat(varintBytes(chosen[1].length));
    chosen[1].forEach(function (seg) { out = out.concat(seg); });
    out = out.concat(varintBytes(chosen[2].length));
    chosen[2].forEach(function (seg) { out = out.concat(seg); });

    // Hard cap guarantee so URLs stay compact and reliable.
    const capped = out.slice(0, MAX_GHOST_BYTES);
    return bytesToBase64Url(new Uint8Array(capped));
}

export function decodeGhostToken(token) {
    try {
        const bytes = base64UrlToBytes(token);
        if (!bytes || bytes.length < 5 || bytes.length > MAX_GHOST_BYTES + 40) {
            return null;
        }
        let pos = 0;
        function readVarint() {
            let result = 0;
            let shift = 0;
            for (let n = 0; n < 5; n++) {
                if (pos >= bytes.length) {
                    throw new Error("eof");
                }
                const b = bytes[pos++];
                result += (b & 0x7f) * Math.pow(2, shift);
                if ((b & 0x80) === 0) {
                    if (result > 1000000000) {
                        throw new Error("range");
                    }
                    return Math.floor(result);
                }
                shift += 7;
            }
            throw new Error("varint");
        }

        const version = bytes[pos++];
        if (version !== 1 && version !== 2 && version !== 3 && version !== 4) {
            return null;
        }
        let tokenGrid = LEGACY_GHOST_GRID;
        let rulesVersion = 1; // v1–v3 tokens predate rules v2 -> always version 1 rules
        if (version >= 3) {
            if (pos >= bytes.length) {
                return null;
            }
            tokenGrid = bytes[pos++];
            if (tokenGrid <= 0 || tokenGrid > 64) {
                return null;
            }
        }
        if (version === 4) {
            if (pos >= bytes.length) {
                return null;
            }
            rulesVersion = bytes[pos++];
            if (rulesVersion !== 1 && rulesVersion !== 2) {
                return null;
            }
        }
        const initialIntervalMs = version >= 2 ? readVarint() : 100;
        const endTick = readVarint();
        const turnCount = readVarint();
        if (turnCount > 600) {
            return null;
        }
        const turns = [];
        let tTick = 0;
        for (let i = 0; i < turnCount; i++) {
            const dt = readVarint();
            if (pos >= bytes.length) {
                return null;
            }
            const dirCode = bytes[pos++];
            if (dirCode > 3) {
                return null;
            }
            tTick += dt;
            turns.push({ tick: tTick, dir: DIR_FROM_NUM[dirCode] });
        }

        const appleCount = readVarint();
        if (appleCount > 600) {
            return null;
        }
        const apples = [];
        let aTick = 0;
        for (let j = 0; j < appleCount; j++) {
            const adt = readVarint();
            if (pos >= bytes.length) {
                return null;
            }
            const flag = bytes[pos++];
            aTick += adt;
            apples.push({ tick: aTick, golden: (flag & 1) === 1 });
        }

        const speeds = [];
        if (version >= 2 && pos < bytes.length) {
            const speedCount = readVarint();
            if (speedCount > 600) {
                return null;
            }
            let sTick = 0;
            for (let m = 0; m < speedCount; m++) {
                const sdt = readVarint();
                const intMs = readVarint();
                sTick += sdt;
                speeds.push({ tick: sTick, intervalMs: intMs });
            }
        }

        return {
            version: version,
            grid: tokenGrid,
            rulesVersion: rulesVersion,
            initialIntervalMs: Math.max(20, Math.min(1000, initialIntervalMs || 100)),
            endTick: endTick,
            turns: turns,
            apples: apples,
            speeds: speeds
        };
    } catch (error) {
        return null;
    }
}
