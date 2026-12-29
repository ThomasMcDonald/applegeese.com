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

const SUPPORTED_MODES = ["classic", "daily", "wrapped", "timed", "sprint"];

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
            if (sim.mode !== "wrapped") {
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
    if (sim.mode === "wrapped") {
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

function recomputeSpeed(sim) {
    let baseSpeed = 1 + Math.floor(sim.score / 100) * 0.5;
    if (sim.active.speed > 0) {
        baseSpeed *= 1.5;
    }
    sim.speed = Math.min(5, baseSpeed);
    sim.stepIntervalMs = Math.max(50, 100 / Math.sqrt(sim.speed));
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
        if (sim.mode === "wrapped") {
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
    const rounded = Math.round(sim.stepIntervalMs);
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
        if (sim.mode === "wrapped") {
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
        appleSpawnMs: 0,
        powerupSpawnMs: 2000,
        rngState: seed,
        over: false,
        reason: null,
        fx: []
    };

    recomputeSpeed(sim);
    spawnApple(sim);
    spawnApple(sim);
    spawnApple(sim);
    return sim;
}

export function stepSim(sim, inputDir) {
    if (!sim || sim.over) {
        return sim;
    }

    sim.fx = [];
    const tickIndex = sim.ticks;
    sim.ticks = tickIndex + 1;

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
        if (sim.apples.length < 3) {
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
        if (sim.mode === "wrapped") {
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
    for (let i = 0; i < sim.apples.length; i++) {
        const apple = sim.apples[i];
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

    if (!ateApple) {
        sim.goose.pop();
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

    const failResult = function (sim, reason) {
        return {
            ok: false,
            reason: reason,
            score: sim ? sim.score : 0,
            neck: sim && sim.goose ? sim.goose.length : 0,
            apples: sim ? sim.applesEaten : 0,
            ticks: sim ? sim.ticks : 0,
            simTimeMs: sim ? sim.simTimeMs : 0,
            sprintCompleted: Boolean(sim && sim.sprintCompleted)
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

    const sim = createSim({ mode: mode, day: day });
    let idx = 0;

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
        stepSim(sim, inputDir);
    }

    // Any unconsumed input targeted a tick beyond the end of the run.
    if (idx < inputs.length) {
        return failResult(sim, "inputs_after_end");
    }

    return {
        ok: true,
        reason: sim.reason || "complete",
        score: sim.score,
        neck: sim.goose.length,
        apples: sim.applesEaten,
        ticks: sim.ticks,
        simTimeMs: sim.simTimeMs,
        sprintCompleted: Boolean(sim.sprintCompleted)
    };
}
