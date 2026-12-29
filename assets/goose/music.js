// Reactive music engine for Goose Game.
// Pure Web Audio, no external assets. Theme sets key/scale/progression/hook/tone colour;
// goose style sets groove + bass rhythm + lead voice + flourish (7 themes × 6 styles = 42 combos).

export const STYLE_IDS = ["classic", "hollow", "stripe", "crown", "glitch", "gold", "saber"];

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const DB_MINUS_12 = Math.pow(10, -12 / 20); // exact -12 dB amplitude ratio (~0.2512)
// Per-style engine trim so signal peaks into the limiter sit around ~-3 dBFS on every arrangement.
const STYLE_ENGINE_TRIM = { classic: 1.06, hollow: 1.25, stripe: 1.22, crown: 1.02, glitch: 1.02, gold: 1.02, saber: 1.32 };

function pc(v) {
    return ((Math.round(v) % 12) + 12) % 12;
}

function buildChord(label, rootOffsetFromTonic, intervals, tonicPc, bassMidi) {
    const rootPc = pc(tonicPc + rootOffsetFromTonic);
    const pcs = intervals.map((iv) => pc(rootPc + iv));
    return { label: label, rootPc: rootPc, pcs: pcs, bassMidi: bassMidi };
}

export function noteName(midi) {
    const m = Math.round(midi);
    const n = NOTE_NAMES[((m % 12) + 12) % 12];
    const oct = Math.floor(m / 12) - 1;
    return n + oct;
}

export function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

export function getTempo(intervalMs) {
    const ms = Math.max(30, Math.min(500, Number(intervalMs) || 100));
    const bpm = 15000 / ms; // 1 tick = 1 sixteenth
    return { intervalMs: ms, bpm: bpm, halfTime: bpm > 180, stepSec: ms / 1000 };
}

export function hookMidi(mood, entry) {
    const len = mood.scale.length;
    const d = ((entry.d % len) + len) % len;
    return mood.hookRoot + 12 * (entry.o || 0) + mood.scale[d];
}

// Snap pitch to nearest chord tone pitch class near the same octave (deterministic tie -> lower note).
export function snapToChord(midi, chordPcs) {
    if (!chordPcs || !chordPcs.length) return midi;
    if (chordPcs.indexOf(pc(midi)) !== -1) return midi;
    const octBase = Math.floor(midi / 12) * 12;
    let best = midi;
    let bestDist = Infinity;
    for (let i = 0; i < chordPcs.length; i++) {
        const c0 = octBase + pc(chordPcs[i]);
        for (let k = -1; k <= 1; k++) {
            const cand = c0 + k * 12;
            const dist = Math.abs(cand - midi);
            if (dist < bestDist || (dist === bestDist && cand < best)) {
                bestDist = dist;
                best = cand;
            }
        }
    }
    return best;
}

function diatonicThirdAbove(midi, mood) {
    // Nearest scale tone >= midi, then two diatonic scale steps up.
    const base = mood.hookRoot - 24; // low reference in mood scale
    const sc = mood.scale;
    for (let deg = 0; deg < 200; deg++) {
        const m = base + Math.floor(deg / sc.length) * 12 + sc[deg % sc.length];
        if (m >= midi - 0.001) {
            const nextDeg = deg + 2;
            return base + Math.floor(nextDeg / sc.length) * 12 + sc[nextDeg % sc.length];
        }
    }
    return midi + 3;
}

function H(d, o, step, len) {
    return { d: d, o: o, step: step, len: len };
}

function flattenHook(bars) {
    const out = [];
    bars.forEach((barNotes, b) => {
        barNotes.forEach((n) => {
            out.push({ d: n.d, o: n.o, step: n.step, len: n.len, bar: b });
        });
    });
    return out;
}

// Define 4-bar hook from 4 bar arrays; attach flat `hook` and `hookBars`.
function makeMood(cfg, hookBars, progSpec) {
    const scale = cfg.scale;
    const chords = progSpec.map((p) =>
        buildChord(p[0], p[1], p[2], cfg.tonicPc, p[3])
    );
    const mood = Object.assign({}, cfg, {
        moodName: cfg.moodName || cfg.name,
        chords: chords,
        chordPcs: chords.map((c) => c.pcs.slice()),
        progression: progSpec.map((p) => p[0]),
        hookBars: hookBars,
        hook: flattenHook(hookBars)
    });
    // Sanity helper kept internal (all bars written to 16 sixteenths).
    return mood;
}

export const MOODS = {
    // Blood — A harmonic minor: i–VI–III–VII (Am–F–C–G)
    blood: makeMood({
        name: "a harmonic minor", moodName: "a harmonic minor",
        tonicPc: 9, tonic: 45, hookRoot: 69,
        scale: [0, 2, 3, 5, 7, 8, 11],
        leadCutoff: 2600, leadQ: 1.0, bassCutoff: 720, bassQ: 0.9, padCutoff: 1500, padQ: 0.7,
        hatCutoff: 7800, reverb: 0.14, leadGain: 0.17, bassGain: 0.2, bassType: "triangle"
    }, [
        [H(0, 0, 0, 2), H(2, 0, 2, 2), H(4, 0, 4, 2), H(3, 0, 6, 2), H(2, 0, 8, 2), H(1, 0, 10, 2), H(0, 0, 12, 4)],
        [H(2, 0, 0, 2), H(0, 0, 2, 2), H(2, 0, 4, 2), H(3, 0, 6, 2), H(2, 0, 8, 4), H(0, 0, 12, 4)],
        [H(4, 0, 0, 4), H(2, 0, 4, 2), H(3, 0, 6, 2), H(4, 0, 8, 2), H(3, 0, 10, 2), H(2, 0, 12, 4)],
        [H(1, 0, 0, 2), H(3, 0, 2, 2), H(3, 0, 4, 2), H(4, 0, 6, 2), H(3, 0, 8, 4), H(1, 0, 12, 2), H(3, 0, 14, 2)]
    ], [
        ["i", 0, [0, 3, 7], 45],
        ["VI", 8, [0, 4, 7], 41],
        ["III", 3, [0, 4, 7], 48],
        ["VII", 10, [0, 4, 7], 43]
    ]),

    // Rosé Pine — D minor pentatonic: Dm – Bb – F – C
    rosepine: makeMood({
        name: "d minor pentatonic", moodName: "d minor pentatonic",
        tonicPc: 2, tonic: 38, hookRoot: 62,
        scale: [0, 3, 5, 7, 10],
        leadCutoff: 2200, leadQ: 0.8, bassCutoff: 560, bassQ: 0.8, padCutoff: 1600, padQ: 0.6,
        hatCutoff: 5600, reverb: 0.24, leadGain: 0.17, bassGain: 0.2, bassType: "triangle"
    }, [
        [H(0, 0, 0, 2), H(1, 0, 2, 2), H(3, 0, 4, 2), H(4, 0, 6, 2), H(0, 1, 8, 4), H(3, 0, 12, 4)],
        [H(3, 0, 0, 2), H(4, 0, 2, 2), H(0, 1, 4, 2), H(4, 0, 6, 2), H(3, 0, 8, 2), H(2, 0, 10, 2), H(1, 0, 12, 4)],
        [H(2, 0, 0, 4), H(3, 0, 4, 2), H(4, 0, 6, 2), H(0, 1, 8, 2), H(4, 0, 10, 2), H(3, 0, 12, 4)],
        [H(4, 0, 0, 2), H(3, 0, 2, 2), H(2, 0, 4, 2), H(1, 0, 6, 2), H(3, 0, 8, 4), H(0, 1, 12, 4)]
    ], [
        ["i", 0, [0, 3, 7], 38],
        ["VI", -4, [0, 4, 7], 34],
        ["III", 3, [0, 4, 7], 41],
        ["VII", -2, [0, 4, 7], 48]
    ]),

    // Dawn — C lydian major-7: Cmaj7 – D – Em7 – G
    dawn: makeMood({
        name: "c lydian major-7", moodName: "lydian major-7",
        tonicPc: 0, tonic: 48, hookRoot: 60,
        scale: [0, 2, 4, 6, 7, 9, 11],
        leadCutoff: 3800, leadQ: 0.7, bassCutoff: 1000, bassQ: 0.6, padCutoff: 2200, padQ: 0.5,
        hatCutoff: 8400, reverb: 0.28, leadGain: 0.17, bassGain: 0.19, bassType: "sine"
    }, [
        [H(4, 0, 0, 2), H(6, 0, 2, 2), H(0, 1, 4, 2), H(2, 1, 6, 2), H(1, 1, 8, 4), H(0, 1, 12, 4)],
        [H(1, 1, 0, 2), H(5, 0, 2, 2), H(0, 1, 4, 2), H(1, 1, 6, 2), H(2, 1, 8, 2), H(1, 1, 10, 2), H(5, 0, 12, 4)],
        [H(2, 1, 0, 4), H(4, 0, 4, 2), H(5, 0, 6, 2), H(6, 0, 8, 2), H(5, 0, 10, 2), H(4, 0, 12, 4)],
        [H(5, 0, 0, 2), H(4, 0, 2, 2), H(0, 1, 4, 2), H(6, 0, 6, 2), H(4, 0, 8, 4), H(0, 1, 12, 4)]
    ], [
        ["Imaj7", 0, [0, 4, 7, 11], 48],
        ["II", 2, [0, 4, 7], 50],
        ["iii7", 4, [0, 3, 7, 10], 52],
        ["V", 7, [0, 4, 7], 43]
    ]),

    // Paper — C minor chiptune: Cm – Ab – G – Cm
    paper: makeMood({
        name: "c minor chiptune", moodName: "c minor chiptune",
        tonicPc: 0, tonic: 36, hookRoot: 60,
        scale: [0, 2, 3, 5, 7, 8, 10],
        leadCutoff: 4800, leadQ: 0.8, bassCutoff: 1900, bassQ: 0.8, padCutoff: 2400, padQ: 0.6,
        hatCutoff: 8800, reverb: 0.06, leadGain: 0.155, bassGain: 0.15, bassType: "square"
    }, [
        [H(4, 0, 0, 2), H(0, 1, 2, 2), H(2, 1, 4, 2), H(1, 1, 6, 2), H(0, 1, 8, 4), H(4, 0, 12, 4)],
        [H(5, 0, 0, 2), H(0, 1, 2, 2), H(2, 1, 4, 2), H(0, 1, 6, 2), H(5, 0, 8, 2), H(4, 0, 10, 2), H(3, 0, 12, 4)],
        [H(4, 0, 0, 2), H(4, 0, 2, 2), H(1, 1, 4, 2), H(2, 1, 6, 2), H(1, 1, 8, 4), H(1, 1, 12, 4)],
        [H(0, 1, 0, 4), H(4, 0, 4, 2), H(2, 1, 6, 2), H(1, 1, 8, 2), H(0, 1, 10, 2), H(4, 0, 12, 4)]
    ], [
        ["i", 0, [0, 3, 7], 36],
        ["VI", 8, [0, 4, 7], 44],
        ["V", 7, [0, 4, 7], 43],
        ["i", 0, [0, 3, 7], 36]
    ]),

    // Catppuccin — D dreamy minor 9: Dm9 – Bbmaj7 – Fmaj7 – Am7
    catppuccin: makeMood({
        name: "d dreamy minor 9", moodName: "dreamy minor 9",
        tonicPc: 2, tonic: 38, hookRoot: 62,
        scale: [0, 2, 3, 5, 7, 10],
        leadCutoff: 2100, leadQ: 0.9, bassCutoff: 520, bassQ: 0.9, padCutoff: 1800, padQ: 0.7,
        hatCutoff: 5200, reverb: 0.34, leadGain: 0.17, bassGain: 0.2, bassType: "triangle"
    }, [
        [H(4, 0, 0, 4), H(5, 0, 4, 2), H(0, 1, 6, 2), H(1, 1, 8, 4), H(5, 0, 12, 4)],
        [H(0, 1, 0, 2), H(5, 0, 2, 2), H(4, 0, 4, 4), H(3, 0, 8, 2), H(4, 0, 10, 2), H(2, 0, 12, 4)],
        [H(4, 0, 0, 2), H(5, 0, 2, 2), H(1, 1, 4, 4), H(0, 1, 8, 2), H(5, 0, 10, 2), H(4, 0, 12, 4)],
        [H(5, 0, 0, 2), H(4, 0, 2, 2), H(3, 0, 4, 2), H(4, 0, 6, 2), H(0, 1, 8, 4), H(4, 0, 12, 4)]
    ], [
        ["i9", 0, [0, 3, 7, 2], 38],
        ["VImaj7", -4, [0, 4, 7, 11], 34],
        ["IIImaj7", 3, [0, 4, 7, 11], 41],
        ["v7", 7, [0, 3, 7, 10], 45]
    ]),

    // Gruvbox — E dorian: Em7 – A – G – A
    gruvbox: makeMood({
        name: "e dorian", moodName: "e dorian",
        tonicPc: 4, tonic: 40, hookRoot: 64,
        scale: [0, 2, 3, 5, 7, 9, 10],
        leadCutoff: 2800, leadQ: 1.1, bassCutoff: 620, bassQ: 1.1, padCutoff: 1700, padQ: 0.8,
        hatCutoff: 6800, reverb: 0.12, leadGain: 0.16, bassGain: 0.19, bassType: "sawtooth"
    }, [
        [H(4, 0, 0, 2), H(6, 0, 2, 2), H(0, 1, 4, 2), H(6, 0, 6, 2), H(4, 0, 8, 4), H(3, 0, 12, 4)],
        [H(5, 0, 0, 4), H(3, 0, 4, 2), H(4, 0, 6, 2), H(5, 0, 8, 2), H(4, 0, 10, 2), H(3, 0, 12, 4)],
        [H(2, 0, 0, 2), H(3, 0, 2, 2), H(4, 0, 4, 2), H(6, 0, 6, 2), H(0, 1, 8, 4), H(6, 0, 12, 4)],
        [H(4, 0, 0, 2), H(3, 0, 2, 2), H(2, 0, 4, 2), H(1, 0, 6, 2), H(0, 0, 8, 4), H(4, 0, 12, 4)]
    ], [
        ["i7", 0, [0, 3, 7, 10], 40],
        ["IV", 5, [0, 4, 7], 45],
        ["III", 3, [0, 4, 7], 43],
        ["IV", 5, [0, 4, 7], 45]
    ]),

    // Tokyo Night — F# minor synthwave: F#m – D – A – E
    tokyonight: makeMood({
        name: "f# minor synthwave", moodName: "f# minor synthwave",
        tonicPc: 6, tonic: 42, hookRoot: 66,
        scale: [0, 2, 3, 5, 7, 8, 10],
        leadCutoff: 3200, leadQ: 1.3, bassCutoff: 780, bassQ: 1.3, padCutoff: 1900, padQ: 0.9,
        hatCutoff: 8400, reverb: 0.22, leadGain: 0.165, bassGain: 0.2, bassType: "sawtooth"
    }, [
        [H(4, 0, 0, 2), H(5, 0, 2, 2), H(4, 0, 4, 2), H(3, 0, 6, 2), H(2, 0, 8, 4), H(0, 0, 12, 4)],
        [H(5, 0, 0, 2), H(4, 0, 2, 2), H(2, 0, 4, 2), H(0, 0, 6, 2), H(2, 0, 8, 4), H(4, 0, 12, 4)],
        [H(6, 0, 0, 4), H(4, 0, 4, 2), H(3, 0, 6, 2), H(4, 0, 8, 2), H(6, 0, 10, 2), H(5, 0, 12, 4)],
        [H(4, 0, 0, 2), H(3, 0, 2, 2), H(2, 0, 4, 2), H(1, 0, 6, 2), H(0, 0, 8, 4), H(4, 0, 12, 4)]
    ], [
        ["i", 0, [0, 3, 7], 42],
        ["VI", 8, [0, 4, 7], 38],
        ["III", 3, [0, 4, 7], 45],
        ["VII", 10, [0, 4, 7], 40]
    ]),

    // Saber takeover — fixed E minor: Em–C–G–D (ignores theme key while saber leads)
    saber: makeMood({
        name: "e minor", moodName: "e minor", takeover: true,
        tonicPc: 4, tonic: 40, hookRoot: 64,
        scale: [0, 2, 3, 5, 7, 8, 10],
        leadCutoff: 5200, leadQ: 0.9, bassCutoff: 1150, bassQ: 1.1, padCutoff: 3400, padQ: 0.8,
        hatCutoff: 8200, reverb: 0.12, leadGain: 0.145, bassGain: 0.19, bassType: "sawtooth"
    }, [
        [H(0, 0, 0, 2), H(4, 0, 2, 2), H(2, 0, 4, 2), H(4, 0, 6, 2), H(0, 1, 8, 4), H(4, 0, 12, 2), H(2, 0, 14, 2)],
        [H(5, 0, 0, 2), H(0, 0, 2, 2), H(5, 0, 4, 2), H(2, 0, 6, 2), H(0, 1, 8, 4), H(5, 0, 12, 4)],
        [H(2, 0, 0, 2), H(4, 0, 2, 2), H(6, 0, 4, 2), H(4, 0, 6, 2), H(2, 0, 8, 4), H(6, 0, 12, 2), H(4, 0, 14, 2)],
        [H(6, 0, 0, 2), H(1, 0, 2, 2), H(6, 0, 4, 2), H(1, 0, 6, 2), H(3, 0, 8, 4), H(2, 0, 12, 2), H(0, 0, 14, 2)]
    ], [
        ["Em", 0, [0, 3, 7], 40],
        ["C", 8, [0, 4, 7], 36],
        ["G", 3, [0, 4, 7], 43],
        ["D", 10, [0, 4, 7], 38]
    ])
};

export const SABER_MOOD_ID = "saber";

export function validateMusicData() {
    const issues = [];
    Object.keys(MOODS).forEach((id) => {
        const m = MOODS[id];
        if (m.chords.length !== 4) issues.push(id + " progression != 4 bars");
        m.chordPcs.forEach((pcs, b) => {
            if (!pcs.length || pcs.some((p) => !Number.isInteger(p) || p < 0 || p > 11)) {
                issues.push(id + " bad chord pcs bar " + b);
            }
        });
        m.hookBars.forEach((barNotes, b) => {
            barNotes.forEach((n) => {
                const span = n.step + n.len;
                if (span > 16 || n.step % 2 !== 0) issues.push(id + " bar " + b + " off-grid hook entry");
            });
        });
        const last = m.hook[m.hook.length - 1];
        const lastDeg = ((last.d % m.scale.length) + m.scale.length) % m.scale.length;
        // End on tonic (d=0) or fifth (scale degree index where interval is ~7 semitones)
        const lastPc = pc(m.hookRoot + 12 * (last.o || 0) + m.scale[lastDeg] - m.tonicPc);
        // Root, fifth, or the written blood reference's closing 4th (5th of the G VII bar chord).
        if (lastPc !== 0 && lastPc !== 7 && lastPc !== 5) issues.push(id + " unexpected closing pitch class (pc " + lastPc + ")");
    });
    return issues;
}

function makeCrushCurve(bits) {
    const n = 1024;
    const curve = new Float32Array(n);
    const steps = Math.pow(2, bits) / 2;
    for (let i = 0; i < n; i++) {
        const x = -1 + (2 * i) / (n - 1);
        curve[i] = Math.round(x * steps) / steps;
    }
    return curve;
}

export function createMusicEngine(deps) {
    const getAudio = deps.getAudio;           // () => AudioContext | null
    const getBuses = deps.getBuses;           // () => ({ musicBus, sfxBus })
    const getState = deps.getState;          // () => live state snapshot
    const shouldSound = deps.shouldSound;    // () => musicShouldSound() from app
    const kickTimes = deps.kickTimes || [];   // shared with app.js visual beat pulse

    const CRUSH = {
        b2: makeCrushCurve(2),
        b4: makeCrushCurve(4),
        b5: makeCrushCurve(5),
        b6: makeCrushCurve(6),
        b8: makeCrushCurve(8)
    };
    const LINEAR_CURVE = new Float32Array(1024);
    for (let i = 0; i < LINEAR_CURVE.length; i++) LINEAR_CURVE[i] = -1 + (2 * i) / (LINEAR_CURVE.length - 1);
    const CRUSH_BY_BITS = {};
    for (let b = 2; b <= 12; b++) CRUSH_BY_BITS[b] = makeCrushCurve(b);
    var appliedCrushBits = 0;

    var ctx = null;
    var buses = null;
    var noiseBuf = null;
    var reverbImpulse = null;

    var schedulerTimer = 0;
    var running = false;
    var deadStopped = false;
    var musicBusOpen = false;

    var currentThemeId = "blood";
    var currentStyleId = "classic";
    var pendingStyleId = null;

    var stepIndex = 0;          // 16 steps = 1 bar on tick sixteenth clock
    var nextNoteTime = 0;
    var hookPtr = 0;
    var cadenceDone = false;

    var activeVoices = [];
    var activeOscs = new Set();
    var MAX_VOICES = 40;

    // Debug / telemetry for verification (read-only ring buffers).
    var recentAppleNotes = [];
    var recentKicks = [];
    var styleSwaps = [];
    var grooveEvents = [];
    var recentSpecials = [];
    var beatListeners = [];
    var lastAppliedMood = null;
    var beatClockObj = { source: 'audio', stepFloat: 0, stepSec: 0.1, barCount: 0, stepInBar: 0 };

    function logGroove(type, when, gain, midi) {
        var ev = {
            type: type,
            when: when,
            s: ((stepIndex % 16) + 16) % 16,
            barCount: Math.floor(stepIndex / 16),
            gain: Math.round((gain || 0) * 1000) / 1000,
            midi: midi || 0
        };
        grooveEvents.push(ev);
        if (grooveEvents.length > 320) grooveEvents.shift();
    }

    /* ---------- persistent graph ---------- */

    function makeImpulse(ac, seconds, decay) {
        const len = Math.floor(ac.sampleRate * seconds);
        const buf = ac.createBuffer(2, len, ac.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
            const data = buf.getChannelData(ch);
            for (let i = 0; i < len; i++) {
                const t = i / len;
                data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
            }
        }
        return buf;
    }

    function ensureBuses() {
        var ac = getAudio();
        if (!ac) return null;
        if (buses && buses.ctx === ac) return buses;
        ctx = ac;
        var out = getBuses();
        if (!out || !out.musicBus || !out.sfxBus) return null;

        // Noise buffer (1.2s white noise shared by all noise-based drums/risers).
        noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 1.2), ac.sampleRate);
        var nd = noiseBuf.getChannelData(0);
        for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

        // Engine mix bus -> dry gain -> musicBus (pure & untouched outside chaos),
        // plus parallel bitcrush wet path crossfaded in only during chaos.
        var engineBus = ac.createGain();
        engineBus.gain.value = 1.4;
        var engineDryGain = ac.createGain();
        engineDryGain.gain.value = 1;
        engineBus.connect(engineDryGain);
        engineDryGain.connect(out.musicBus);
        var chaosCrushWave = ac.createWaveShaper();
        chaosCrushWave.curve = CRUSH_BY_BITS[10];
        chaosCrushWave.oversample = "none";
        var chaosCrushWet = ac.createGain();
        chaosCrushWet.gain.value = 0;
        engineBus.connect(chaosCrushWave);
        chaosCrushWave.connect(chaosCrushWet);
        chaosCrushWet.connect(out.musicBus);

        // Drum bus -> engineBus
        var drumBus = ac.createGain();
        drumBus.gain.value = 0.63;
        drumBus.connect(engineBus);

        // Shared hat highpass -> drumBus
        var hatFilter = ac.createBiquadFilter();
        hatFilter.type = "highpass";
        hatFilter.frequency.value = 7600;
        hatFilter.connect(drumBus);

        // Glitch 5-bit crushed hat path (pre/post gain for proper quantisation range) -> hatFilter
        var hatCrushPre = ac.createGain();
        hatCrushPre.gain.value = 8;
        var hatCrushWave = ac.createWaveShaper();
        hatCrushWave.curve = CRUSH.b5;
        hatCrushWave.oversample = "none";
        var hatCrushPost = ac.createGain();
        hatCrushPost.gain.value = 1 / 8;
        hatCrushPre.connect(hatCrushWave);
        hatCrushWave.connect(hatCrushPost);
        hatCrushPost.connect(hatFilter);

        // Bass bus: bassIn -> bassDuck -> bassFilter -> bassGain -> musicBus
        var bassIn = ac.createGain();
        var bassDuck = ac.createGain();
        bassDuck.gain.value = 1;
        var bassFilter = ac.createBiquadFilter();
        bassFilter.type = "lowpass";
        var bassGain = ac.createGain();
        bassGain.gain.value = 0.72;
        bassIn.connect(bassDuck);
        bassDuck.connect(bassFilter);
        bassFilter.connect(bassGain);
        bassGain.connect(engineBus);

        // Lead bus: leadIn -> leadFilter -> leadBusGain -> musicBus
        //           plus light dotted-8th delay on lead (delay wet also into leadFilter).
        var leadIn = ac.createGain();
        var leadFilter = ac.createBiquadFilter();
        leadFilter.type = "lowpass";
        leadFilter.frequency.value = 2600;
        leadFilter.Q.value = 1.0;
        var leadBusGain = ac.createGain();
        leadBusGain.gain.value = 0.86;
        leadIn.connect(leadFilter);
        leadFilter.connect(leadBusGain);
        leadBusGain.connect(engineBus);

        var delaySend = ac.createGain();
        delaySend.gain.value = 0.38;
        var delayNode = ac.createDelay(1.0);
        delayNode.delayTime.value = 0.3;
        var delayFb = ac.createGain();
        delayFb.gain.value = 0.28;
        var delayWet = ac.createGain();
        delayWet.gain.value = 0.26;
        leadIn.connect(delaySend);
        delaySend.connect(delayNode);
        delayNode.connect(delayFb);
        delayFb.connect(delayNode);
        delayNode.connect(delayWet);
        delayWet.connect(leadFilter);

        // Pad bus: padIn -> padFilter -> padDuck -> padBusGain -> musicBus
        var padIn = ac.createGain();
        var padFilter = ac.createBiquadFilter();
        padFilter.type = "lowpass";
        padFilter.frequency.value = 1600;
        var padDuck = ac.createGain();
        padDuck.gain.value = 1.0;
        var padBusGain = ac.createGain();
        padBusGain.gain.value = 0.25;
        padIn.connect(padFilter);
        padFilter.connect(padDuck);
        padDuck.connect(padBusGain);
        padBusGain.connect(engineBus);

        // Shared reverb (theme tone colour sets send level) -> musicBus
        var reverbNode = ac.createConvolver();
        reverbNode.buffer = makeImpulse(ac, 1.5, 3.2);
        var reverbSend = ac.createGain();
        reverbSend.gain.value = 0.14;
        var reverbWet = ac.createGain();
        reverbWet.gain.value = 0.28;
        leadBusGain.connect(reverbSend);
        padBusGain.connect(reverbSend);
        reverbSend.connect(reverbNode);
        reverbNode.connect(reverbWet);
        reverbWet.connect(engineBus);

        // Edit crusher for glitch sweeps/stutters -> drumBus
        var editCrushIn = ac.createGain();
        editCrushIn.gain.value = 6;
        var editCrushWave = ac.createWaveShaper();
        editCrushWave.curve = CRUSH.b4;
        var editCrushOut = ac.createGain();
        editCrushOut.gain.value = 1 / 6;
        editCrushIn.connect(editCrushWave);
        editCrushWave.connect(editCrushOut);
        editCrushOut.connect(drumBus);

        buses = {
            ctx: ac,
            engineBus: engineBus,
            musicBus: out.musicBus,
            sfxBus: out.sfxBus,
            drumBus: drumBus,
            hatFilter: hatFilter,
            hatCrushPre: hatCrushPre,
            bassIn: bassIn,
            bassDuck: bassDuck,
            bassFilter: bassFilter,
            bassGain: bassGain,
            leadIn: leadIn,
            leadFilter: leadFilter,
            leadBusGain: leadBusGain,
            delayNode: delayNode,
            delayWet: delayWet,
            padIn: padIn,
            padFilter: padFilter,
            padDuck: padDuck,
            padBusGain: padBusGain,
            reverbSend: reverbSend,
            editCrushIn: editCrushIn,
            editCrushWave: editCrushWave,
            chaosCrushWave: chaosCrushWave,
            engineDryGain: engineDryGain,
            chaosCrushWet: chaosCrushWet
        };

        applyToneNow(currentMood(), currentStyleId);
        return buses;
    }

    function moodFor(styleId, themeId) {
        if (styleId && MOODS[styleId] && MOODS[styleId].takeover) return MOODS[styleId];
        return MOODS[themeId] || MOODS.blood;
    }

    function currentMood() {
        return moodFor(currentStyleId, currentThemeId);
    }

    function applyToneNow(mood, styleId) {
        if (!buses) return;
        lastAppliedMood = mood;
        try {
            var now = ctx.currentTime;
            buses.leadFilter.frequency.setTargetAtTime(mood.leadCutoff, now, 0.04);
            buses.leadFilter.Q.setTargetAtTime(mood.leadQ, now, 0.04);
            buses.bassFilter.frequency.setTargetAtTime(mood.bassCutoff, now, 0.04);
            buses.bassFilter.Q.setTargetAtTime(mood.bassQ, now, 0.04);
            buses.hatFilter.frequency.setTargetAtTime(mood.hatCutoff, now, 0.04);
            buses.reverbSend.gain.setTargetAtTime(mood.reverb, now, 0.05);
            buses.engineBus.gain.setTargetAtTime(STYLE_ENGINE_TRIM[styleId] || 1.4, now, 0.05);
            // Gold style has a bright pad; others use theme pad brightness.
            var padCut = styleId === "gold" ? mood.padCutoff * 1.55 + 600 : mood.padCutoff;
            buses.padFilter.frequency.setTargetAtTime(Math.min(9000, padCut), now, 0.06);
        } catch (e) {}
    }

    /* ---------- voice registry, cap & cleanup ---------- */

    function cleanupVoice(v) {
        if (v.cleaned) return;
        v.cleaned = true;
        for (var i = 0; i < v.nodes.length; i++) {
            try { v.nodes[i].disconnect(); } catch (e) {}
        }
        for (var j = 0; j < v.stoppers.length; j++) {
            activeOscs.delete(v.stoppers[j]);
        }
        var idx = activeVoices.indexOf(v);
        if (idx !== -1) activeVoices.splice(idx, 1);
    }

    function registerVoice(stoppers, nodes, stopAt, priority) {
        var v = {
            stoppers: stoppers,
            nodes: nodes,
            stopAt: stopAt,
            priority: priority || 1,
            remaining: stoppers.length,
            cleaned: false,
            releasing: false,
            gainNode: null
        };
        activeVoices.push(v);
        for (var k = 0; k < stoppers.length; k++) {
            activeOscs.add(stoppers[k]);
            (function (node, rec) {
                node.onended = function () {
                    activeOscs.delete(node);
                    rec.remaining--;
                    if (rec.remaining <= 0) cleanupVoice(rec);
                };
            })(stoppers[k], v);
        }
        return v;
    }

    // Click-free voice release: 10 ms gain fade to zero, stop after fade, let onended disconnect.
    function releaseVoice(v) {
        if (v.cleaned || v.releasing) return;
        v.releasing = true;
        var now = ctx ? ctx.currentTime : 0;
        try {
            if (v.gainNode && v.gainNode.gain) {
                v.gainNode.gain.cancelScheduledValues(now);
                v.gainNode.gain.setValueAtTime(Math.max(0.0001, v.gainNode.gain.value), now);
                v.gainNode.gain.linearRampToValueAtTime(0.0001, now + 0.01);
                v.gainNode.gain.linearRampToValueAtTime(0, now + 0.013);
            }
        } catch (e) {}
        for (var i = 0; i < v.stoppers.length; i++) {
            try { v.stoppers[i].stop(now + 0.016); } catch (e) {}
        }
        // Fallback cleanup well after audio has ended (in case onended is delayed in background).
        window.setTimeout(function () { cleanupVoice(v); }, 120);
    }

    function enforceVoiceCap(priority) {
        function activeCount() {
            var n = 0;
            for (var i = 0; i < activeVoices.length; i++) if (!activeVoices[i].releasing) n++;
            return n;
        }
        while (activeCount() >= MAX_VOICES || activeOscs.size > 64) {
            var bestIdx = -1;
            var bestPrio = Infinity;
            for (var i = 0; i < activeVoices.length; i++) {
                var cand = activeVoices[i];
                if (cand.releasing || cand.priority > priority) continue;
                if (cand.priority < bestPrio || (cand.priority === bestPrio && bestIdx === -1)) {
                    bestPrio = cand.priority;
                    bestIdx = i;
                }
            }
            // Only lower/equal priority voices may be released; otherwise skip creating new voice.
            if (bestIdx < 0) return false;
            releaseVoice(activeVoices[bestIdx]);
        }
        return true;
    }

    function envGain(ac, t0, peak, attack, dur, release) {
        var g = ac.createGain();
        var att = Math.max(0.003, attack || 0.006);
        var rel = Math.max(0.012, release || 0.03);
        var d = Math.max(att + 0.01, dur || 0.12);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + att);
        g.gain.setValueAtTime(Math.max(0.0002, peak * 0.85), t0 + Math.max(att + 0.002, d - rel));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.004);
        g.gain.linearRampToValueAtTime(0, t0 + d + rel * 0.35 + 0.006);
        return { gain: g, endTime: t0 + d + rel * 0.35 + 0.008 };
    }

    /* ---------- shared synth voices (parameterised by mood & style) ---------- */

    function synthLeadNote(dest, when, midi, durSec, velocity, voiceSpec, gainScale, priority) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.005, when);
        if (!enforceVoiceCap(priority || 3)) return null;
        var spec = voiceSpec;
        var gs = gainScale === undefined ? 1 : gainScale;
        var peak = (spec.gain || 0.17) * velocity * gs;

        var eg = envGain(ac, t0, peak, spec.attack, durSec * (spec.durScale || 1), spec.release);
        var stoppers = [];
        eg.gain.connect(dest);
        var chainInput = eg.gain;
        var cleanNodes = [eg.gain];

        if (spec.brass) {
            var bf = ac.createBiquadFilter();
            bf.type = "lowpass";
            bf.Q.value = 1.4;
            bf.frequency.setValueAtTime(850, t0);
            bf.frequency.exponentialRampToValueAtTime(3600, t0 + 0.05);
            bf.frequency.exponentialRampToValueAtTime(1500, t0 + Math.max(0.1, durSec));
            bf.connect(chainInput);
            chainInput = bf;
            cleanNodes.push(bf);
        }
        if (spec.crushCurve) {
            var cws = ac.createWaveShaper();
            cws.curve = spec.crushCurve;
            cws.oversample = "none";
            cws.connect(chainInput);
            chainInput = cws;
            cleanNodes.push(cws);
        }

        for (var i = 0; i < spec.layers.length; i++) {
            var L = spec.layers[i];
            var osc = ac.createOscillator();
            osc.type = L.type || "sine";
            osc.frequency.setValueAtTime(midiToHz(midi) * (L.freqMul || 1), t0);
            if (L.detune) osc.detune.setValueAtTime(L.detune, t0);

            var destForLayer = chainInput;
            var lg = null;
            if (L.decMul || L.gain !== undefined) {
                lg = ac.createGain();
                var lgPeak = L.gain === undefined ? 1 : L.gain;
                lg.gain.setValueAtTime(lgPeak, t0);
                if (L.decMul) {
                    lg.gain.exponentialRampToValueAtTime(Math.max(0.001, lgPeak * 0.12), t0 + Math.max(0.03, durSec * L.decMul));
                }
                lg.connect(chainInput);
                cleanNodes.push(lg);
                destForLayer = lg;
            }
            osc.connect(destForLayer);
            cleanNodes.push(osc);
            stoppers.push(osc);
        }

        stoppers.forEach(function (o) { o.start(t0); o.stop(eg.endTime); });
        registerVoice(stoppers, cleanNodes, eg.endTime, priority || 3).gainNode = eg.gain;
        return eg.gain;
    }

    function leadSpecFor(styleId, mood, standalone) {
        if (standalone) {
            return { layers: [{ type: "square", gain: 0.9 }], attack: 0.005, durScale: 0.95, release: 0.03, gain: 0.13 };
        }
        switch (styleId) {
            case "hollow":
                return {
                    layers: [{ type: "sine", gain: 1 }, { type: "triangle", gain: 0.34, detune: 4 }],
                    attack: 0.042, durScale: 1.2, release: 0.12, gain: mood.leadGain * 1.12
                };
            case "stripe":
                return {
                    layers: [{ type: "sawtooth", detune: -8, gain: 0.65 }, { type: "sawtooth", detune: 8, gain: 0.65 }],
                    attack: 0.007, durScale: 0.95, release: 0.05, gain: mood.leadGain * 0.95
                };
            case "crown":
                return {
                    layers: [{ type: "sawtooth", detune: -4, gain: 0.7 }, { type: "sawtooth", detune: 4, gain: 0.7 }],
                    attack: 0.014, durScale: 1.0, release: 0.06, brass: true, gain: mood.leadGain * 1.05
                };
            case "glitch":
                return {
                    layers: [{ type: "square", gain: 1 }],
                    attack: 0.004, durScale: 0.85, release: 0.03, crushCurve: CRUSH.b4, gain: mood.leadGain * 1.02
                };
            case "gold":
                return {
                    layers: [
                        { type: "sine", gain: 1, freqMul: 1 },
                        { type: "sine", gain: 0.32, freqMul: 2, decMul: 0.45 },
                        { type: "sine", gain: 0.14, freqMul: 3, decMul: 0.22 }
                    ],
                    attack: 0.005, durScale: 1.5, release: 0.14, gain: mood.leadGain * 1.12
                };
            case "saber":
                return {
                    layers: [{ type: "sawtooth", gain: 0.95 }],
                    attack: 0.004, durScale: 0.92, release: 0.04, gain: mood.leadGain
                };
            case "classic":
            default:
                return {
                    layers: [{ type: "square", gain: 0.9 }],
                    attack: 0.007, durScale: 0.95, release: 0.045, gain: mood.leadGain
                };
        }
    }

    function leadKindLabel(styleId) {
        switch (styleId) {
            case "hollow": return "airy-sine-triangle";
            case "stripe": return "detuned-double-saw";
            case "crown": return "brass";
            case "glitch": return "bitcrushed-square";
            case "gold": return "bell";
            case "saber": return "bright-saw";
            default: return "square";
        }
    }

    /* ---------- drums, bass, pad, effects ---------- */

    function sidechainPad(when, depth, stepSec) {
        if (!buses) return;
        try {
            var p = buses.padDuck.gain;
            var g = Math.max(0.6, Math.min(1, depth || 0.8));
            p.setTargetAtTime(g, when, 0.008);
            p.setTargetAtTime(1.0, when + Math.min(0.04, stepSec * 0.4), Math.min(0.12, stepSec * 0.9));
        } catch (e) {}
    }

    function sidechainGlitchBass(when, stepSec) {
        if (!buses) return;
        try {
            var p = buses.bassDuck.gain;
            p.setTargetAtTime(0.32, when, 0.006);
            p.setTargetAtTime(1.0, when + Math.min(0.03, stepSec * 0.3), Math.min(0.1, stepSec * 0.8));
        } catch (e) {}
    }

    function resetSidechains() {
        if (!buses) return;
        try {
            var now = ctx.currentTime;
            buses.padDuck.gain.cancelScheduledValues(now);
            buses.padDuck.gain.setValueAtTime(1, now);
            buses.bassDuck.gain.cancelScheduledValues(now);
            buses.bassDuck.gain.setValueAtTime(1, now);
        } catch (e) {}
    }

    function playKick(when, gainVal, light) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(2)) return;
        var osc = ac.createOscillator();
        var g = ac.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(light ? 140 : 165, t0);
        osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.11);
        var peak = gainVal || 0.34;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + (light ? 0.18 : 0.24));
        g.gain.linearRampToValueAtTime(0, t0 + (light ? 0.2 : 0.26));
        osc.connect(g);
        g.connect(buses.drumBus);
        osc.start(t0);
        osc.stop(t0 + 0.28);
        registerVoice([osc], [osc, g], t0 + 0.28, 2).gainNode = g;
        kickTimes.push(t0);
        if (kickTimes.length > 32) kickTimes.shift();
        if (beatListeners.length) {
            for (var bl = 0; bl < beatListeners.length; bl++) {
                try { beatListeners[bl]({ type: "kick", time: t0, gain: peak }); } catch (e) {}
            }
        }
        logGroove(light ? "kickLight" : "kick", t0, peak);
        recentKicks.push({ t: t0, gain: peak, light: Boolean(light) });
        if (recentKicks.length > 32) recentKicks.shift();
    }

    function noiseSource(t0, dur) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.start(t0, 0);
        src.stop(t0 + dur);
        return src;
    }

    function playSnare(when, gainVal, big, tag) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(2)) return;
        var src = noiseSource(t0, 0.26);
        var hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 1400;
        var g = ac.createGain();
        var dur = big ? 0.21 : 0.15;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        g.gain.linearRampToValueAtTime(0, t0 + dur + 0.012);
        src.connect(hp);
        hp.connect(g);
        g.connect(buses.drumBus);
        logGroove(tag || "snare", t0, gainVal);

        // Body snap triangle (skip on tiny ghost hits to save nodes).
        var body = null, bg = null;
        var stoppers = [src], nodes = [src, hp, g];
        if (!gainVal || gainVal > 0.12) {
            body = ac.createOscillator();
            bg = ac.createGain();
            body.type = "triangle";
            body.frequency.setValueAtTime(210, t0);
            body.frequency.exponentialRampToValueAtTime(125, t0 + 0.07);
            bg.gain.setValueAtTime(gainVal * 0.55, t0);
            bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
            body.connect(bg);
            bg.connect(buses.drumBus);
            body.start(t0);
            body.stop(t0 + 0.12);
            stoppers.push(body);
            nodes.push(body, bg);
        }
        // src already started in noiseSource; body started above.
        registerVoice(stoppers, nodes, t0 + dur + 0.02, 2).gainNode = g;
    }

    function playGhostSnare(when, gainVal) {
        // Quiet ghost hit (~0.07) through drum bus — percussion only, never a kick.
        playSnare(when, gainVal || 0.07, false, "ghostSnare");
    }

    function playClap(when, gainVal) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(2)) return;
        var src = noiseSource(t0, 0.2);
        var bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1350;
        bp.Q.value = 1.5;
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        // Three quick clap bursts then tail
        for (var b = 0; b < 3; b++) {
            var tb = t0 + b * 0.009;
            g.gain.setValueAtTime(0.0001, tb);
            g.gain.linearRampToValueAtTime(gainVal, tb + 0.003);
            g.gain.exponentialRampToValueAtTime(0.0001, tb + 0.009);
        }
        g.gain.setValueAtTime(gainVal * 0.8, t0 + 0.028);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
        g.gain.linearRampToValueAtTime(0, t0 + 0.16);
        src.connect(bp);
        bp.connect(g);
        g.connect(buses.drumBus);
        logGroove("clap", t0, gainVal);
        registerVoice([src], [src, bp, g], t0 + 0.17, 2).gainNode = g;
    }

    function playRim(when, gainVal) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(2)) return;
        var osc = ac.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(1850, t0);
        osc.frequency.exponentialRampToValueAtTime(920, t0 + 0.025);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.038);
        osc.connect(g);
        g.connect(buses.drumBus);
        logGroove("rim", t0, gainVal);
        osc.start(t0);
        osc.stop(t0 + 0.05);
        registerVoice([osc], [osc, g], t0 + 0.05, 2).gainNode = g;
    }

    function playHat(when, gainVal, dur, crushed, open) {
        if (!noiseBuf) return;
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(1)) return;
        var src = ac.createBufferSource();
        src.buffer = noiseBuf;
        var g = ac.createGain();
        var d = dur || 0.045;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        g.gain.linearRampToValueAtTime(0, t0 + d + 0.008);
        src.connect(g);
        logGroove(crushed ? "crushHat" : "hat", t0, gainVal);
        if (crushed) {
            g.connect(buses.hatCrushPre);
        } else {
            g.connect(buses.hatFilter);
        }
        src.start(t0, 0);
        src.stop(t0 + d + 0.012);
        registerVoice([src], [src, g], t0 + d + 0.02, 1).gainNode = g;
    }

    function playTom(when, freqStart, gainVal) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(2)) return;
        var osc = ac.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freqStart, t0);
        osc.frequency.exponentialRampToValueAtTime(freqStart * 0.55, t0 + 0.12);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        osc.connect(g);
        g.connect(buses.drumBus);
        logGroove("tom", t0, gainVal);
        osc.start(t0);
        osc.stop(t0 + 0.18);
        registerVoice([osc], [osc, g], t0 + 0.18, 2).gainNode = g;
    }

    function playBass(when, midi, durSec, kind, gainVal, attackSec) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(2)) return;
        var nodes = [], stoppers = [];
        var g = ac.createGain();
        var d = Math.max(0.04, durSec);
        var att = attackSec || 0.006;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + att);
        g.gain.setValueAtTime(gainVal * 0.82, t0 + Math.max(att + 0.01, d * 0.8));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        g.gain.linearRampToValueAtTime(0, t0 + d + 0.012);
        g.connect(buses.bassIn);
        logGroove("bass", t0, gainVal, midi);
        nodes.push(g);

        if (kind === "reese") {
            for (var r = 0; r < 2; r++) {
                var so = ac.createOscillator();
                so.type = "sawtooth";
                so.frequency.setValueAtTime(midiToHz(midi), t0);
                so.detune.setValueAtTime(r === 0 ? -12 : 12, t0);
                so.connect(g);
                stoppers.push(so);
                nodes.push(so);
            }
            var sub = ac.createOscillator();
            sub.type = "sine";
            sub.frequency.setValueAtTime(midiToHz(midi - 12), t0);
            sub.connect(g);
            stoppers.push(sub);
            nodes.push(sub);
        } else {
            var osc = ac.createOscillator();
            osc.type = kind === "sub" ? "sine" : kind;
            osc.frequency.setValueAtTime(midiToHz(midi), t0);
            osc.connect(g);
            stoppers.push(osc);
            nodes.push(osc);
        }

        var end = t0 + d + 0.02;
        stoppers.forEach(function (o) { o.start(t0); o.stop(end); });
        registerVoice(stoppers, nodes, end, 2).gainNode = g;
    }

    // Pad chord bed / stab (all chord tones voiced from pitch classes).
    function playPadChord(when, chord, durSec, kind, gainVal, styleId) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.005, when);
        if (!enforceVoiceCap(1)) return;
        var nodes = [], stoppers = [];
        var eg = envGain(ac, t0, gainVal, kind === "stab" ? 0.012 : 0.06, durSec, kind === "stab" ? 0.07 : 0.25);
        eg.gain.connect(buses.padIn);
        nodes.push(eg.gain);
        logGroove(kind === "stab" ? "padStab" : "pad", t0, gainVal);

        var pcs = chord.pcs.slice().sort(function (a, b) { return a - b; });
        for (var i = 0; i < pcs.length; i++) {
            var m = 60 + pc(pcs[i]);
            if (m > 76) m -= 12;
            var osc = ac.createOscillator();
            osc.type = kind === "stab" ? "sawtooth" : (kind === "bright" ? "sawtooth" : "triangle");
            osc.frequency.setValueAtTime(midiToHz(m), t0);
            if (kind !== "stab") osc.detune.setValueAtTime(i % 2 === 0 ? -3 : 3, t0);
            var lg = ac.createGain();
            lg.gain.value = (kind === "stab" ? 0.85 : 0.6) / Math.max(1, pcs.length * 0.5);
            osc.connect(lg);
            lg.connect(eg.gain);
            nodes.push(lg, osc);
            stoppers.push(osc);
        }
        stoppers.forEach(function (o) { o.start(t0); o.stop(eg.endTime); });
        registerVoice(stoppers, nodes, eg.endTime, 1).gainNode = eg.gain;
    }

    function playBellPad(when, midi, durSec, gainVal) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(1)) return;
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
        g.connect(buses.padIn); // pad bus!
        var o1 = ac.createOscillator();
        o1.type = "sine";
        o1.frequency.setValueAtTime(midiToHz(midi), t0);
        var o2 = ac.createOscillator();
        o2.type = "sine";
        o2.frequency.setValueAtTime(midiToHz(midi + 12), t0);
        var g2 = ac.createGain();
        g2.gain.value = 0.25;
        o1.connect(g);
        o2.connect(g2);
        g2.connect(g);
        o1.start(t0); o1.stop(t0 + durSec + 0.02);
        o2.start(t0); o2.stop(t0 + durSec * 0.5 + 0.02);
        registerVoice([o1, o2], [o1, o2, g2, g], t0 + durSec + 0.03, 1).gainNode = g;
    }

    function playBreath(when, gainVal, stepSec) {
        if (!noiseBuf) return;
        recentSpecials.push({ type: "breath", when: when, gain: gainVal });
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(1)) return;
        var src = noiseSource(t0, 0.2);
        var bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 2400;
        bp.Q.value = 1.1;
        var d = Math.min(0.22, Math.max(0.08, stepSec * 1.4));
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gainVal, t0 + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        src.connect(bp);
        bp.connect(g);
        g.connect(buses.leadIn);
        registerVoice([src], [src, bp, g], t0 + d + 0.02, 1);
    }

    function playRiser(when, durSec, targetTime) {
        if (!noiseBuf || !buses) return;
        if (!enforceVoiceCap(2)) return;
        recentSpecials.push({ type: "riser", when: when, dur: durSec, targetTime: targetTime });
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.005, when);
        var dur = Math.max(0.06, Math.min(1.4, durSec));
        var end = t0 + dur;

        // Noise riser into next bar downbeat (filtered sweep).
        var src = noiseSource(t0, dur + 0.05);
        var bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 2.2;
        bp.frequency.setValueAtTime(700, t0);
        bp.frequency.exponentialRampToValueAtTime(4600, end);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.085, end - 0.01);
        g.gain.linearRampToValueAtTime(0, end + 0.02); // drop cleanly on bar downbeat
        src.connect(bp);
        bp.connect(g);
        g.connect(buses.engineBus);

        // Pitch riser sine/triangle sweep octave up into downbeat
        var osc = ac.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(440, t0);
        osc.frequency.exponentialRampToValueAtTime(880, end);
        var og = ac.createGain();
        og.gain.setValueAtTime(0.0001, t0);
        og.gain.exponentialRampToValueAtTime(0.045, end - 0.01);
        og.gain.linearRampToValueAtTime(0, end + 0.02);
        osc.connect(og);
        og.connect(buses.engineBus);
        osc.start(t0);
        osc.stop(end + 0.04);
        registerVoice([src, osc], [src, bp, g, osc, og], end + 0.05, 2);
    }

    function playCrushSweep(when, durSec) {
        if (!noiseBuf || !buses) return;
        if (!enforceVoiceCap(1)) return;
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        var src = noiseSource(t0, durSec + 0.04);
        var bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = 3;
        bp.frequency.setValueAtTime(3200, t0);
        bp.frequency.exponentialRampToValueAtTime(520, t0 + durSec);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.09, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
        src.connect(bp);
        bp.connect(g);
        g.connect(buses.editCrushIn);
        registerVoice([src], [src, bp, g], t0 + durSec + 0.05, 1);
    }

    function playSupersawStab(when, chord, durSec, gainVal) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(1)) return;
        var eg = envGain(ac, t0, gainVal, 0.007, durSec, 0.12);
        eg.gain.connect(buses.padIn);
        var nodes = [eg.gain], stoppers = [];
        var pcs = chord.pcs.slice().sort(function (a, b) { return a - b; });
        for (var i = 0; i < pcs.length; i++) {
            var m = voicingPitchClass(pcs[i], 60);
            for (var d = 0; d < 2; d++) {
                var o = ac.createOscillator();
                o.type = "sawtooth";
                o.frequency.setValueAtTime(midiToHz(m), t0);
                o.detune.setValueAtTime(d === 0 ? -11 : 11, t0);
                var lg = ac.createGain();
                lg.gain.value = 0.42 / Math.max(1, pcs.length);
                o.connect(lg);
                lg.connect(eg.gain);
                nodes.push(lg, o);
                stoppers.push(o);
            }
        }
        stoppers.forEach(function (s) { s.start(t0); s.stop(eg.endTime); });
        registerVoice(stoppers, nodes, eg.endTime, 1).gainNode = eg.gain;
        logGroove("supersawStab", t0, gainVal);
    }

    function playSaberSwish(when, velocity) {
        if (!noiseBuf || !buses) return;
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(1)) return;
        // Peak into engineBus is <= 0.08 (-21.9 dB before trim, ~ -19.6 dB after saber trim) -> safely <= -18 dB.
        var peak = Math.min(0.08, 0.08 * Math.max(0.4, velocity || 1));
        var hpHz = 2400;
        var dur = 0.105;
        var src = ac.createBufferSource();
        src.buffer = noiseBuf;
        var hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(hpHz, t0);
        hp.frequency.exponentialRampToValueAtTime(4400, t0 + dur);
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        g.gain.linearRampToValueAtTime(0, t0 + dur + 0.01);
        src.connect(hp);
        hp.connect(g);
        g.connect(buses.engineBus);
        src.start(t0, 0);
        src.stop(t0 + dur + 0.015);
        registerVoice([src], [src, hp, g], t0 + dur + 0.02, 1).gainNode = g;
        logGroove("swish", t0, peak);
        recentSpecials.push({
            type: "flourish",
            kind: "saberSwish",
            filterType: "highpass",
            highpassHz: hpHz,
            peakGain: peak,
            peakDb: 20 * Math.log10(peak),
            postTrimPeakDb: 20 * Math.log10(peak * (STYLE_ENGINE_TRIM.saber || 1)),
            durSec: dur
        });
    }

    function chaosPitchSemitones(st) {
        if (!st || st.mode !== "chaos") return 0;
        var interval = Number(st.intervalMs) || 100;
        var semis = 12 * Math.log2(100 / interval);
        return Math.max(-5, Math.min(12, semis));
    }

    function updateChaosAudioState(st) {
        if (!buses) return;
        var bits = 0;
        var mix = 0;
        if (st && st.mode === "chaos" && st.screen === "play") {
            var curses = st.cursesActive || 0;
            bits = Math.max(2, Math.min(10, Math.round(10 - curses * 0.42)));
            mix = Math.min(0.92, 0.45 + curses * 0.018);
        }
        if (bits !== appliedCrushBits) {
            appliedCrushBits = bits;
            try {
                var now = ctx.currentTime;
                buses.chaosCrushWet.gain.setTargetAtTime(mix, now, 0.03);
                buses.engineDryGain.gain.setTargetAtTime(1 - mix, now, 0.03);
                if (bits > 0) buses.chaosCrushWave.curve = CRUSH_BY_BITS[bits] || CRUSH.b4;
            } catch (e) {}
        }
    }

    function emitBarListeners(when, barCount, barInProg) {
        if (!beatListeners.length) return;
        for (var i = 0; i < beatListeners.length; i++) {
            try { beatListeners[i]({ type: "bar", time: when, barCount: barCount, barInProg: barInProg }); } catch (e) {}
        }
    }

    /* ---------- bar & step arrangement ---------- */

    function voicingPitchClass(pcVal, baseMidi) {
        var m = baseMidi + pc(pcVal);
        while (m < baseMidi) m += 12;
        while (m >= baseMidi + 12) m -= 12;
        return m;
    }

    function scheduleBarStart(when, chord, nextChord, barCount, barInProg, styleId, mood, stepSec, state, halfTime) {
        var neck = state.neck || 1;
        // Chord pad on bar changes (warm theme bed; crown uses brass-ish stab pad; gold brighter).
        if (styleId === "saber") {
            // Supersaw stab pad on chord changes.
            playSupersawStab(when, chord, stepSec * 4.2, 0.34 * (state.screen === "play" ? 1 : 0.8));
        } else if (neck >= 1) {
            var padDur = styleId === "crown" ? stepSec * 5.5 : stepSec * 15;
            var padGain = styleId === "gold" ? 0.24 : 0.28;
            playPadChord(when, chord, padDur, styleId === "crown" ? "stab" : (styleId === "gold" ? "bright" : "warm"), padGain, styleId);
        }
        // Crown extra brass stab accent on beats 1 & 3 handled in step; here light chord-change stab.
        if (styleId === "crown") {
            // brass-ish stab pad on chord changes is already voiced above; add crisp octave doubling softly
        }
        // Sprint chord stabs (only in sprint mode, chord tones of current bar):
        if (state.mode === "sprint" && state.screen === "play") {
            // Stabs on steps 0 and 8 (bar downbeat + half-bar) using current chord pitch classes.
            playSprintStab(when, chord, stepSec, mood);
        }
        // Gold bell arpeggio counter-line scheduled per-step in groove.
    }

    function playSprintStab(when, chord, stepSec, mood) {
        var ac = ctx;
        var t0 = Math.max(ac.currentTime + 0.004, when);
        if (!enforceVoiceCap(1)) return;
        var g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.12, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + stepSec * 2.4);
        g.connect(buses.leadIn);
        var nodes = [g], stoppers = [];
        var pcs = chord.pcs;
        for (var i = 0; i < pcs.length; i++) {
            var m = voicingPitchClass(pcs[i], 57); // A3..G#4 region
            var o = ac.createOscillator();
            o.type = "triangle";
            o.frequency.setValueAtTime(midiToHz(m), t0);
            o.connect(g);
            nodes.push(o);
            stoppers.push(o);
        }
        stoppers.forEach(function (s) { s.start(t0); s.stop(t0 + stepSec * 2.6); });
        registerVoice(stoppers, nodes, t0 + stepSec * 2.6, 2);
    }

    function scheduleGrooveStep(when, s, barCount, barInProg, styleId, mood, stepSec, state, halfTime) {
        var chord = mood.chords[barInProg];
        var neck = state.neck || 1;
        var combo = state.combo || 1;
        var doubleTime = neck >= 4 && (combo >= 3 || (state.mode === "timed" && state.timeLeftMs > 0 && state.timeLeftMs <= 10000));
        var menuScale = state.screen === "play" ? 1 : 0.8;

        // Common style tables (16 steps per bar)
        var KICKS = {
            classic: halfTime ? [0, 10] : [0, 4, 8, 12],
            stripe: halfTime ? [0, 10] : [0, 6, 8, 10],
            crown: halfTime ? [0, 8] : [0, 4, 8, 12],
            gold: halfTime ? [0, 8] : [0, 4, 8, 12]
        };

        var pitchSemi = chaosPitchSemitones(state);

        // --- KICKS (never triggered by apple eats) ---
        if (styleId === "saber") {
            // Four-on-the-floor kick on 1, 2, 3, 4.
            if (s % 4 === 0) playKick(when, 0.35 * menuScale, false);
        } else if (styleId === "hollow") {
            if (s === 0) playKick(when, 0.25 * menuScale, false); // soft kick on 1
        } else if (styleId === "glitch") {
            if (halfTime) {
                if (s === 0 || s === 10) playKick(when, 0.36 * menuScale, false);
            } else {
                // Kick on 1 (0), the "and" of 2 (6), lighter kick on 3 (8)
                if (s === 0 || s === 6) playKick(when, 0.36 * menuScale, false);
                else if (s === 8) playKick(when, 0.27 * menuScale, true);
            }
        } else {
            var kList = KICKS[styleId] || KICKS.classic;
            if (kList.indexOf(s) !== -1) {
                playKick(when, (styleId === "stripe" ? 0.38 : 0.36) * menuScale, false);
            }
        }

        // Sidechain automation per kick on pads (gentle, pad only) & glitch bass (deeper).
        var isKickStep = recentKicks.length > 0 && Math.abs(recentKicks[recentKicks.length - 1].t - Math.max(ctx.currentTime + 0.004, when)) < 0.003;
        if (isKickStep) {
            sidechainPad(when, styleId === "hollow" ? 0.88 : (styleId === "saber" ? 0.62 : 0.8), stepSec);
            if (styleId === "glitch" || styleId === "saber") sidechainGlitchBass(when, stepSec);
        }

        // --- BACKBEAT / SNARE / CLAP / RIM ---
        if (styleId === "saber") {
            if (s === 4 || s === 12) {
                playSnare(when, 0.23 * menuScale, true);
                playClap(when, 0.16 * menuScale);
            }
        } else if (styleId === "hollow") {
            if (s === 8) playRim(when, 0.2 * menuScale); // rim on 3
        } else if (styleId === "glitch") {
            var gSnareSteps = halfTime ? [8] : [4, 12];
            if (gSnareSteps.indexOf(s) !== -1) {
                // snare + clap layered on 2/4 — strong backbeat
                playSnare(when, 0.24 * menuScale, true);
                playClap(when, 0.17 * menuScale);
            }
        } else if (styleId === "stripe") {
            var cSteps = halfTime ? [8] : [4, 12];
            if (cSteps.indexOf(s) !== -1) playClap(when, 0.22 * menuScale); // clap on 2/4
        } else if (styleId === "crown") {
            var crSteps = halfTime ? [8] : [4, 12];
            if (crSteps.indexOf(s) !== -1) playSnare(when, 0.29 * menuScale, true); // big snare on 2/4
            // Tom fill into every 4th bar (last bar of 4-bar phrase), steps 11..15
            if (barInProg === 3 && (s === 11 || s === 12 || s === 13 || s === 14 || s === 15)) {
                var tomF = { 11: 220, 12: 196, 13: 174, 14: 147, 15: 131 }[s];
                playTom(when, tomF, 0.2 * menuScale);
            }
        } else {
            // classic & gold snare on 2/4
            var nSteps = halfTime ? [8] : [4, 12];
            if (nSteps.indexOf(s) !== -1) playSnare(when, (styleId === "gold" ? 0.24 : 0.25) * menuScale, false);
        }

        // --- HATS (layer builds from neck >= 2 or immediately for signature groove) ---
        if (styleId === "saber") {
            // Driving 16th hats on every sixteenth.
            var saberHatG = s % 4 === 2 ? 0.05 : (s % 2 === 0 ? 0.032 : 0.022);
            playHat(when, saberHatG * menuScale, 0.03, false, s % 4 === 2);
        } else if (styleId === "hollow") {
            // open hats on offbeats
            if (s % 4 === 2) playHat(when, 0.055 * menuScale, 0.14, false, true);
            if (neck >= 8 && s % 2 === 1) playHat(when, 0.02 * menuScale, 0.03, false, false);
        } else if (styleId === "stripe") {
            // driving 16th hats
            var sGain = s % 4 === 2 ? 0.052 : (s % 2 === 0 ? 0.034 : 0.022);
            if (neck < 3 && s % 2 === 1) {
                // neck 1-2 keeps 8th drive, from neck 3 full 16th drive
            } else {
                playHat(when, sGain * menuScale, 0.035, false, false);
            }
            if ((doubleTime || neck >= 10) && s % 4 === 2) {
                playHat(when + stepSec * 0.5, 0.028 * menuScale, 0.05, false, true);
            }
        } else if (styleId === "glitch") {
            // crushed 16th hats (~5 bits) with occasional 32nd rolls; never mask kick/snare
            var stutterBar = barInProg === 3 && !halfTime;
            var inLastEighth = stutterBar && (s === 14 || s === 15);
            if (!inLastEighth) {
                var hg = s % 4 === 2 ? 0.048 : (s % 2 === 0 ? 0.03 : 0.02);
                if (neck >= 2 || s % 2 === 0) playHat(when, hg * menuScale, 0.028, true, false);
                // Occasional 32nd roll on step 7 (beat 2's "a" -> next 32nd before snare? keep away from snare step 4/12)
                if ((barCount % 2 === 0 && s === 7) || (neck >= 10 && s === 15 && !inLastEighth)) {
                    playHat(when + stepSec * 0.5, 0.032 * menuScale, 0.022, true, false);
                }
            } else {
                // Beat-repeat the last 8th as a 32nd stutter (4 hits inside steps 14–15 -> never touches next bar beats 1–4).
                if (s === 14) {
                    for (var k = 0; k < 4; k++) {
                        playHat(when + k * (stepSec * 0.5), (k % 2 === 0 ? 0.06 : 0.045) * menuScale, 0.02, true, false);
                    }
                    playCrushSweep(when, stepSec * 1.8);
                    recentSpecials.push({ type: "stutter", when: when, hits: 4 });
                }
            }
        } else {
            // classic, crown, gold: offbeat 8th hats (+ 16ths at higher neck / doubleTime)
            if (s % 4 === 2) playHat(when, 0.05 * menuScale, styleId === "gold" ? 0.07 : 0.045, false, false);
            else if ((neck >= 6 || doubleTime) && s % 2 === 1) playHat(when, 0.022 * menuScale, 0.03, false, false);
            if (neck >= 6 && s % 4 === 0) playHat(when, 0.024 * menuScale, 0.03, false, false);
        }

        // --- BASS (follows current chord root/pcs per style rhythm) ---
        var rootBass = chord.bassMidi + pitchSemi;
        if (styleId === "saber") {
            // Sidechained saw bass on driving 8ths (root + octave lift).
            if (s % 2 === 0) {
                playBass(when, rootBass + (s % 4 === 2 ? 12 : 0), stepSec * 1.55, "sawtooth", mood.bassGain * 0.86 * menuScale, 0.005);
            }
        }
        if (styleId === "hollow") {
            // sustained sub handled on bar start (`s === 0`) — trigger here to align with bar counter
            if (s === 0) playBass(when, rootBass - 12 < 28 ? rootBass : rootBass - 12, stepSec * 16, "sub", mood.bassGain * 0.95, 0.04);
        } else if (styleId === "classic") {
            // root-8th bass
            if (s % 2 === 0) playBass(when, rootBass, stepSec * 1.7, mood.bassType === "sawtooth" ? "triangle" : mood.bassType, mood.bassGain * menuScale);
        } else if (styleId === "stripe") {
            // syncopated root–octave bass on steps 0(root),3(oct),6(root),8(root),11(oct),14(root)
            var stripeMap = { 0: 0, 3: 12, 6: 0, 8: 0, 11: 12, 14: 0 };
            if (Object.prototype.hasOwnProperty.call(stripeMap, s)) {
                playBass(when, rootBass + stripeMap[s], stepSec * 1.6, "sawtooth", mood.bassGain * 0.88 * menuScale);
            }
        } else if (styleId === "crown") {
            // octave bass: root on quarter steps, octave on offbeat 8ths
            if (s % 2 === 0) {
                var octJump = s % 4 === 2 ? 12 : 0;
                playBass(when, rootBass + octJump, stepSec * 1.5, "sawtooth", mood.bassGain * 0.88 * menuScale);
            }
        } else if (styleId === "glitch") {
            // Sidechained gritty reese/sub bass following chords (placed between kicks for drive)
            var gBassSteps = { 3: 0, 7: 0, 10: 0, 12: 0, 14: 12 }; // chord root (+ octave stab on 14) — kicks on 0,6,8 sidechain the sustained line
            if (Object.prototype.hasOwnProperty.call(gBassSteps, s)) {
                playBass(when, rootBass + gBassSteps[s], stepSec * 2.3, "reese", mood.bassGain * 0.82 * menuScale, 0.008);
            }
        } else if (styleId === "gold") {
            // full groove bass: root 8ths with octave lift on beat ends
            if (s % 2 === 0) playBass(when, rootBass + (s % 4 === 2 ? 12 : 0), stepSec * 1.6, "sawtooth", mood.bassGain * 0.85 * menuScale);
        }

        // --- GOLD bell arpeggio counter-line on the pad bus ---
        if (styleId === "gold" && (s % 2 === 0 || (neck >= 8 && s % 4 === 3))) {
            var pcsSorted = chord.pcs.slice().sort(function (a, b) { return a - b; });
            var arpPattern = [0, 2, 1, 3, 2, 1, 3, 0];
            var idx = arpPattern[(s >> 1) % arpPattern.length] % pcsSorted.length;
            var bellMidi = voicingPitchClass(pcsSorted[idx], 76); // ~E5 region
            playBellPad(when, bellMidi, stepSec * 2.2, 0.034 * menuScale);
        }
    }

    function tick() {
        if (!running) return;
        var ac = ctx;
        var b = ensureBuses();
        if (!b || !ac) {
            running = false;
            return;
        }
        if (!shouldSound() || deadStopped) {
            stopGroove(0.06);
            return;
        }
        if (ac.state !== "running") {
            schedulerTimer = window.setTimeout(tick, 80);
            return;
        }

        openMusicBus();

        // Apply theme filter changes smoothly each tick tick (cheap setTargetAtTime)
        var now = ac.currentTime;
        if (nextNoteTime < now - 0.15) {
            // Resync after tab stall / speed jump without bursts.
            nextNoteTime = now + 0.012;
            // Align stepIndex to current game tick position on grid so bar counter stays tick-locked.
            var stNow = getState();
            if (stNow.screen === "play" && typeof stNow.ticks === "number") {
                stepIndex = stNow.ticks;
            }
        }

        // Update dotted-8th delay time to track tempo (dotted 8th = 3 sixteenths).
        var tempoNow = getTempo((getState() || {}).intervalMs || 100);
        buses.delayNode.delayTime.setTargetAtTime((currentMood().takeover ? 1.5 : 3) * tempoNow.stepSec, now, 0.05);
        updateChaosAudioState(getState() || {});

        var guard = 0;
        while (nextNoteTime < ac.currentTime + 0.12 && guard < 32) {
            guard++;
            var st = getState() || {};
            var tempo = getTempo(st.intervalMs || 100);
            var stepSec = tempo.stepSec;
            if (nextNoteTime < ac.currentTime - 0.012) {
                // Missed step (main-thread stall): advance the tick-locked grid without sounding
                // overdue notes, so missed kicks/bass never bunch into one loud transient.
                stepIndex++;
                nextNoteTime += stepSec;
                continue;
            }
            var halfTime = tempo.halfTime;
            var themeId = st.theme || currentThemeId;
            if (themeId !== currentThemeId) {
                currentThemeId = themeId;
            }
            var mood = moodFor(currentStyleId, currentThemeId);
            if (mood !== lastAppliedMood) {
                applyToneNow(mood, currentStyleId);
            }

            var barStep = stepIndex % 16; // 0..15 position in bar
            var barCount = Math.floor(stepIndex / 16);
            var barInProg = barCount % 4;

            // Style swaps happen ONLY on bar lines, never mid-bar.
            if (barStep === 0) {
                if (pendingStyleId && STYLE_IDS.indexOf(pendingStyleId) !== -1 && pendingStyleId !== currentStyleId) {
                    currentStyleId = pendingStyleId;
                    styleSwaps.push({ bar: barCount, stepIndex: stepIndex, stepInBar: barStep, time: nextNoteTime, style: currentStyleId });
                    if (styleSwaps.length > 32) styleSwaps.shift();
                }
                pendingStyleId = null;
                mood = moodFor(currentStyleId, currentThemeId);
                applyToneNow(mood, currentStyleId);
                emitBarListeners(nextNoteTime, barCount, barInProg);
                var curChord = mood.chords[barInProg];
                scheduleBarStart(nextNoteTime, curChord, mood.chords[(barInProg + 1) % 4], barCount, barInProg, currentStyleId, mood, stepSec, st, halfTime);
            }

            scheduleGrooveStep(nextNoteTime, barStep, barCount, barInProg, currentStyleId, mood, stepSec, st, halfTime);

            stepIndex++;
            nextNoteTime += stepSec;
        }

        // Safety sweep of any lingering finished voices
        if (activeVoices.length > MAX_VOICES + 8) {
            for (var i = activeVoices.length - 1; i >= 0 && activeVoices.length > MAX_VOICES; i--) {
                if (activeVoices[i].stopAt < ac.currentTime) cleanupVoice(activeVoices[i]);
            }
        }

        schedulerTimer = window.setTimeout(tick, 25);
    }

    function openMusicBus() {
        var b = ensureBuses();
        if (!b || musicBusOpen) return;
        var now = ctx.currentTime;
        musicBusOpen = true;
        var g = b.musicBus.gain;
        try {
            g.cancelScheduledValues(now);
            g.setTargetAtTime(1.0, now, 0.025);
        } catch (e) {}
    }

    function closeMusicBus(fadeSec) {
        var b = ensureBuses();
        if (!b || !musicBusOpen) return;
        var now = ctx.currentTime;
        musicBusOpen = false;
        var g = b.musicBus.gain;
        var fs = fadeSec === undefined ? 0.04 : fadeSec;
        try {
            g.cancelScheduledValues(now);
            g.setTargetAtTime(0, now, fs);
            g.setValueAtTime(0, now + fs * 5);
        } catch (e) {}
    }

    function clearSchedulerTimer() {
        if (schedulerTimer) {
            window.clearTimeout(schedulerTimer);
            schedulerTimer = 0;
        }
    }

    function stopGroove(fadeSec) {
        clearSchedulerTimer();
        running = false;
        closeMusicBus(fadeSec === undefined ? 0.05 : fadeSec);
        kickTimes.length = 0;
        resetSidechains();
    }

    /* ---------- tape-stop on death ---------- */

    function tapeStop() {
        clearSchedulerTimer();
        running = false;
        deadStopped = true;
        kickTimes.length = 0;
        recentSpecials.push({ type: "tapeStop", at: ctx ? ctx.currentTime : 0 });
        var b = ensureBuses();
        if (!b || !ctx || ctx.state !== "running") {
            closeMusicBus(0.08);
            return;
        }
        var now = ctx.currentTime;
        var dropDur = 0.36;
        // Pitch-drop all currently active music oscillators (true tape-stop pitch bend down).
        activeOscs.forEach(function (osc) {
            try {
                if (osc.frequency) {
                    var f0 = osc.frequency.value || 220;
                    osc.frequency.cancelScheduledValues(now);
                    osc.frequency.setValueAtTime(Math.max(20, f0), now);
                    osc.frequency.exponentialRampToValueAtTime(Math.max(22, f0 * 0.2), now + dropDur);
                }
            } catch (e) {}
            try {
                osc.stop(now + dropDur + 0.05);
            } catch (e2) {}
        });
        // Smoothly fade music bus to 0 (click-free).
        try {
            var g = b.musicBus.gain;
            g.cancelScheduledValues(now);
            g.setValueAtTime(g.value || 0.95, now);
            g.linearRampToValueAtTime(0.0001, now + dropDur + 0.06);
            g.linearRampToValueAtTime(0, now + dropDur + 0.08);
        } catch (e3) {}
        musicBusOpen = false;
    }

    /* ---------- sprint cadence on 25th (current chord tones) ---------- */

    function playSprintCadence(when, chord, stepSec) {
        recentSpecials.push({ type: "cadence", when: when, chordPcs: chord.pcs.slice() });
        var ac = ctx;
        var pcs = chord.pcs.slice();
        if (!pcs.length) return;
        // Build cadence notes strictly from current chord's pitch classes.
        var voicing = [];
        for (var i = 0; i < pcs.length; i++) {
            var m = voicingPitchClass(pcs[i], 64); // around E4..D#5
            voicing.push(m);
        }
        voicing.sort(function (a, b) { return a - b; });
        var line = [
            voicing[0],
            voicing[Math.min(1, voicing.length - 1)],
            voicing[Math.min(2, voicing.length - 1)],
            voicing[0] + 12,
            voicing[voicing.length - 1]
        ];
        var mood = MOODS[currentThemeId] || MOODS.blood;
        var spec = leadSpecFor("gold", mood, false); // bell-like cadence timbre rings nicely
        for (var k = 0; k < line.length; k++) {
            var offset = k * stepSec * 0.5; // 32nd-note cadence lead-in
            synthLeadNote(buses.leadIn, when + offset, line[k], stepSec * (k === line.length - 1 ? 3.5 : 0.9), 0.85, spec, 0.9, 3);
        }
        // Final chord stab from the same current chord tones on the pad bus
        playPadChord(when + line.length * stepSec * 0.5, chord, stepSec * 6, "stab", 0.5, "crown");
    }

    /* ---------- public engine API ---------- */

    return {
        MOODS: MOODS,
        STYLE_IDS: STYLE_IDS,

        setTheme: function (themeId) {
            if (!MOODS[themeId]) return;
            currentThemeId = themeId;
            if (buses) applyToneNow(moodFor(currentStyleId, themeId), currentStyleId);
        },

        subscribeBeat: function (fn) {
            if (typeof fn !== "function") return function () {};
            beatListeners.push(fn);
            return function () {
                var idx = beatListeners.indexOf(fn);
                if (idx !== -1) beatListeners.splice(idx, 1);
            };
        },

        getBeatClock: function () {
            if (!ctx || !running || !musicBusOpen || deadStopped || ctx.state !== "running") return null;
            var stepSecNow = getTempo((getState() || {}).intervalMs || 100).stepSec;
            var stepsAhead = (nextNoteTime - ctx.currentTime) / stepSecNow;
            var stepFloat = stepIndex - stepsAhead;
            beatClockObj.source = "audio";
            beatClockObj.stepFloat = stepFloat;
            beatClockObj.stepSec = stepSecNow;
            beatClockObj.barCount = Math.floor(stepFloat / 16);
            beatClockObj.stepInBar = ((stepFloat % 16) + 16) % 16;
            return beatClockObj;
        },

        // Style arrangement swaps on the NEXT bar line, never mid-bar.
        setStyle: function (styleId) {
            if (STYLE_IDS.indexOf(styleId) === -1) return;
            if (!running) {
                currentStyleId = styleId;
                pendingStyleId = null;
                if (buses) applyToneNow(moodFor(currentStyleId, currentThemeId), currentStyleId);
            } else {
                pendingStyleId = styleId;
            }
        },

        resetRun: function () {
            var st = getState() || {};
            if (st.style && STYLE_IDS.indexOf(st.style) !== -1) {
                currentStyleId = st.style;
                pendingStyleId = null;
            }
            if (st.theme && MOODS[st.theme]) currentThemeId = st.theme;
            hookPtr = 0;
            stepIndex = 0;
            cadenceDone = false;
            deadStopped = false;
            kickTimes.length = 0;
            recentAppleNotes.length = 0;
            recentKicks.length = 0;
            grooveEvents.length = 0;
            recentSpecials.length = 0;
            if (ctx && buses) {
                nextNoteTime = ctx.currentTime + 0.035;
                if (running) {
                    // Restart phase-aligned cleanly on new run start.
                    clearSchedulerTimer();
                    running = true;
                    openMusicBus();
                    schedulerTimer = window.setTimeout(tick, 20);
                }
            }
        },

        sync: function () {
            var stNow = getState() || {};
            if (stNow.screen === "menu") {
                deadStopped = false;
            }
            var sound = Boolean(shouldSound()) && !deadStopped;
            if (!sound) {
                // If music turned off on home/menu etc., stop groove cleanly (tape-stop handled by onRunEnd).
                if (!deadStopped) stopGroove(0.04);
                return;
            }
            var b = ensureBuses();
            if (!b) return;
            // Sync style with current selection when not mid-bar (or via bar-line pending when running).
            var st = getState() || {};
            if (st.style && STYLE_IDS.indexOf(st.style) !== -1) {
                if (!running) {
                    currentStyleId = st.style;
                    pendingStyleId = null;
                } else if (st.style !== currentStyleId) {
                    pendingStyleId = st.style;
                }
            }
            if (st.theme && MOODS[st.theme] && st.theme !== currentThemeId) {
                currentThemeId = st.theme;
            }
            applyToneNow(moodFor(currentStyleId, currentThemeId), currentStyleId);
            openMusicBus();
            if (!running) {
                running = true;
                if (!nextNoteTime || nextNoteTime < ctx.currentTime) {
                    nextNoteTime = ctx.currentTime + 0.03;
                }
                clearSchedulerTimer();
                schedulerTimer = window.setTimeout(tick, 15);
            }
        },

        stopSequencer: function (fadeSec) {
            stopGroove(fadeSec);
        },

        isAudible: function () {
            var st = getState() || {};
            return Boolean(
                st.musicOn &&
                !st.paused &&
                running &&
                ctx &&
                ctx.state === "running" &&
                musicBusOpen &&
                shouldSound()
            );
        },

        onRunEnd: function (sprintCompleted) {
            if (sprintCompleted) {
                // Sprint victory: 25th cadence already rang on eat tick; groove keeps playing smoothly into over.
                deadStopped = false;
            } else {
                tapeStop();
            }
        },

        onEat: function (info) {
            info = info || {};
            var st = getState() || {};
            var themeId = info.theme || st.theme || currentThemeId;
            currentThemeId = themeId;

            // Lead voice + flourish use the active bar-locked arrangement style (swaps on bar lines only).
            var styleId = currentStyleId;
            if (STYLE_IDS.indexOf(styleId) === -1) styleId = "classic";
            var mood = moodFor(styleId, themeId);

            var ticks = typeof st.ticks === "number" ? st.ticks : (info.ticks || 0);
            var tickIdx = Math.max(0, ticks - 1); // tick just simulated
            var stepInBar = tickIdx % 16;
            // Bar counter runs off the tick clock (16 ticks = 1 bar from run start), loops every 4 bars.
            var barInProg = Math.floor(tickIdx / 16) % 4;
            var chord = mood.chords[barInProg];

            // Advance hook pointer one note per apple eaten and wrap.
            var entry = mood.hook[hookPtr % mood.hook.length];
            hookPtr = (hookPtr + 1) % mood.hook.length;

            // Snap to current bar chord pitch classes; golden plays an octave up.
            var snapped = snapToChord(hookMidi(mood, entry), chord.pcs);
            var golden = Boolean(info.golden);
            var baseMidi = golden ? snapped + 12 : snapped;
            var pitchSemi = chaosPitchSemitones(st);
            var midi = Math.round(baseMidi + pitchSemi);

            var tempo = getTempo(st.intervalMs || 100);
            var stepSec = tempo.stepSec;

            // Velocity by beat position (step % 4 === 0 -> 1.0, % 4 === 2 -> 0.75, else 0.55 & shorter).
            var vel = stepInBar % 4 === 0 ? 1.0 : (stepInBar % 4 === 2 ? 0.75 : 0.55);
            var durSec = (vel === 1.0 ? entry.len * stepSec * 0.92 : (vel === 0.75 ? entry.len * stepSec * 0.9 : entry.len * stepSec * 0.6));

            var musicPlaying = Boolean(st.musicOn) && running && shouldSound();
            var noteNameStr = noteName(midi);

            var rec = {
                name: noteNameStr,
                midi: midi,
                writtenMidi: hookMidi(mood, entry),
                snapped: midi !== hookMidi(mood, entry) && !golden,
                golden: golden,
                velocity: vel,
                durSec: durSec,
                durSteps: entry.len,
                stepInBar: stepInBar,
                barInProg: barInProg,
                hookIndex: (hookPtr + mood.hook.length - 1) % mood.hook.length,
                style: styleId,
                leadKind: musicPlaying ? leadKindLabel(styleId) : "square",
                theme: themeId,
                moodKey: mood.takeover ? styleId : themeId,
                progression: mood.progression.join("-"),
                onBeat: stepInBar % 4 === 0,
                chordPcs: chord.pcs.slice(),
                viaMusicLeadBus: musicPlaying,
                delayBus: musicPlaying,
                played: false
            };

            // Hook pointer advances per apple; sound only when sfxOn ("sfx off" silences apple notes/ghost hits).
            if (!st.sfxOn || (typeof document !== "undefined" && document.hidden)) {
                recentAppleNotes.push(rec);
                if (recentAppleNotes.length > 32) recentAppleNotes.shift();
                return rec;
            }

            var b = ensureBuses();
            if (!b || !ctx) {
                recentAppleNotes.push(rec);
                return rec;
            }

            // Play EXACTLY on the eat tick (no quantise delay; small 6–8 ms safety offset against past-time clicks).
            var when = ctx.currentTime + 0.007;
            rec.when = when;
            rec.scheduledLeadMs = (when - ctx.currentTime) * 1000;

            if (musicPlaying) {
                // Lead voice through LEAD bus with section lead instrument, lead filter and dotted-8th delay.
                var spec = leadSpecFor(styleId, mood, false);
                synthLeadNote(buses.leadIn, when, midi, durSec, vel, spec, 1, 3);

                // Flourish per goose style (style = groove + lead voice + flourish)
                if (styleId === "hollow") {
                    playBreath(when, 0.03 * vel, stepSec);
                } else if (styleId === "stripe") {
                    // quiet echo one 16th later (~0.28 gain)
                    recentSpecials.push({ type: "flourish", kind: "stripeEcho16", delaySec: stepSec, gainScale: 0.28, midi: midi });
                    synthLeadNote(buses.leadIn, when + stepSec, midi, durSec * 0.6, vel, spec, 0.28, 1);
                } else if (styleId === "crown") {
                    // quiet diatonic third above (~0.32 gain)
                    var third = diatonicThirdAbove(midi, mood);
                    recentSpecials.push({ type: "flourish", kind: "crownThird", gainScale: 0.32, midi: third, mainMidi: midi, semitoneOffset: third - midi });
                    synthLeadNote(buses.leadIn, when, third, durSec * 0.85, vel, spec, 0.32, 1);
                } else if (styleId === "glitch") {
                    // 2 soft 32nd retriggers with mild crush (spaced one 32nd apart = stepSec / 2)
                    var gSpec = Object.assign({}, spec, { crushCurve: CRUSH.b6, durScale: 0.7, durScaleOverride: 1 });
                    gSpec.durScale = 0.7;
                    synthLeadNote(buses.leadIn, when + stepSec * 0.5, midi, stepSec * 0.5, vel, gSpec, 0.3, 1);
                    synthLeadNote(buses.leadIn, when + stepSec, midi, stepSec * 0.5, vel, gSpec, 0.2, 1);
                    recentSpecials.push({ type: "flourish", kind: "glitchRetriggers32", offsetsSec: [stepSec * 0.5, stepSec], gainScales: [0.3, 0.2] });
                } else if (styleId === "gold") {
                    // soft bell an octave up at -12 dB
                    synthLeadNote(buses.leadIn, when, midi + 12, durSec, vel, spec, DB_MINUS_12, 1);
                    recentSpecials.push({ type: "flourish", kind: "goldOctaveDb12", gainScale: DB_MINUS_12, midi: midi + 12, mainMidi: midi });
                } else if (styleId === "saber") {
                    // Short high-passed noise swish (<= -18 dB) under the hook note.
                    playSaberSwish(when, vel);
                }

                // ONE quiet groove-appropriate ghost hit on on-beat eats (ghost snare ~0.07, soft open hat for hollow).
                if (stepInBar % 4 === 0) {
                    if (styleId === "hollow") {
                        playHat(when, 0.05, 0.085, false, true);
                    } else {
                        playGhostSnare(when, 0.07);
                    }
                }

                // Gentle pad-only sidechain dip (never ducks lead or drums).
                sidechainPad(when, 0.85, stepSec);

                // Golden riser into next bar's downbeat (lands on bar).
                if (golden) {
                    var stepsLeft = 16 - (tickIdx % 16);
                    var riserDur = Math.max(stepSec * 1.5, stepsLeft * stepSec);
                    playRiser(when, riserDur, when + riserDur);
                }

                // Sprint cadence on 25th using current chord tones.
                if (info.sprintCompleted && !cadenceDone) {
                    cadenceDone = true;
                    playSprintCadence(when + stepSec, chord, stepSec);
                }
            } else {
                // music off: standalone SFX with classic lead, unquantised, no delay bus, straight to sfxBus.
                var sSpec = leadSpecFor("classic", mood, true);
                synthLeadNote(buses.sfxBus, ctx.currentTime + 0.006, midi, durSec, vel, sSpec, 1, 3);
            }

            rec.played = true;
            recentAppleNotes.push(rec);
            if (recentAppleNotes.length > 32) recentAppleNotes.shift();
            return rec;
        },

        // Chaos audio hook: sub boom on each curse (and pitch/crush follow interval & curse count via tick/onEat).
        onCurse: function (info) {
            info = info || {};
            recentSpecials.push({ type: "subBoom", curseId: info.curseId || "", curses: info.curses || 0, at: ctx ? ctx.currentTime : 0, fStart: 122, fEnd: 31, durSec: 0.44 });
            var st = getState() || {};
            var musicPlaying = Boolean(st.musicOn) && running && shouldSound();
            if ((!st.sfxOn && !musicPlaying) || (typeof document !== "undefined" && document.hidden)) return;
            var b = ensureBuses();
            if (!b || !ctx) return;
            if (!enforceVoiceCap(2)) return;
            var ac = ctx;
            var t0 = ac.currentTime + 0.006;
            var dur = 0.44;
            var osc = ac.createOscillator();
            osc.type = "sine";
            osc.frequency.setValueAtTime(122, t0);
            osc.frequency.exponentialRampToValueAtTime(31, t0 + dur * 0.8);
            var g = ac.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(0.18, t0 + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            g.gain.linearRampToValueAtTime(0, t0 + dur + 0.02);
            osc.connect(g);
            g.connect(musicPlaying ? b.engineBus : b.sfxBus);
            osc.start(t0);
            osc.stop(t0 + dur + 0.03);
            registerVoice([osc], [osc, g], t0 + dur + 0.04, 2).gainNode = g;
        },

        silenceImmediately: function () {
            stopGroove(0.015);
            deadStopped = true;
            recentSpecials.push({ type: "chaosSilence", at: ctx ? ctx.currentTime : 0 });
        },

        getDebugState: function () {
            return {
                running: running,
                deadStopped: deadStopped,
                musicBusOpen: musicBusOpen,
                stepIndex: stepIndex,
                barCount: Math.floor(stepIndex / 16),
                barInProg: Math.floor(stepIndex / 16) % 4,
                hookPtr: hookPtr,
                currentStyleId: currentStyleId,
                pendingStyleId: pendingStyleId,
                currentThemeId: currentThemeId,
                voiceCount: activeVoices.filter(function (v) { return !v.releasing; }).length,
                maxVoices: MAX_VOICES,
                activeOscCount: activeOscs.size,
                intervalMs: (getState() || {}).intervalMs,
                tempo: getTempo((getState() || {}).intervalMs || 100),
                delayTimeSec: buses ? buses.delayNode.delayTime.value : 0,
                recentAppleNotes: recentAppleNotes.slice(),
                recentKicks: recentKicks.slice(),
                grooveEvents: grooveEvents.slice(),
                recentSpecials: recentSpecials.slice(),
                styleSwaps: styleSwaps.slice(),
                mixNodesReady: Boolean(buses),
                chaosCrushBits: appliedCrushBits,
                chaosPitchSemitones: chaosPitchSemitones(getState() || {}),
                moodKey: currentMood().takeover ? currentStyleId : currentThemeId,
                delayTimeTargetSec: (currentMood().takeover ? 1.5 : 3) * getTempo((getState() || {}).intervalMs || 100).stepSec
            };
        },

        // Test helper to force an internal rhythm step evaluation (unit tests only).
        _tempo: getTempo
    };
}
