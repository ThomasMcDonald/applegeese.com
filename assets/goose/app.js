(function () {
    "use strict";

    var inkRootCanvas = document.getElementById("ink");
    var boardRootCanvas = document.getElementById("board");
    if (!inkRootCanvas || !boardRootCanvas || !inkRootCanvas.getContext || !boardRootCanvas.getContext) {
        return;
    }

    var $ = function (id) {
        return document.getElementById(id);
    };

    var GRID = 20;
    var TIME_LIMIT_MS = 60000;
    var MAX_GHOST_STEPS = 6000;
    var POWERUP_TYPES = ["speed", "shield", "rainbow"];
    var POWERUP_DURATION = { speed: 5000, shield: 10000, rainbow: 4000 };
    var POWERUP_PICKUP_LIFE_MS = 12000;
    var POWERUP_SPAWN_EVERY_MS = 12000;
    var APPLE_SPAWN_EVERY_MS = 1500;
    var BPM = 112;
    var STEP_SEC = 60 / BPM / 4;
    var KICK_INTERVAL_MS = 60000 / BPM;
    var SWIPE_THRESHOLD = 24;
    var TAP_MAX_DISTANCE = 14;
    var TAP_MAX_DURATION = 400;

    var SCHEME_ORDER = ["blood", "rosepine", "dawn", "paper"];
    var SCHEME_LABEL = {
        blood: "Blood",
        rosepine: "Rosé Pine",
        dawn: "Rosé Pine Dawn",
        paper: "Paper"
    };
    var SCHEME_GROUND = {
        blood: "#0a0a0a",
        rosepine: "#191724",
        dawn: "#faf4ed",
        paper: "#f4f2ef"
    };
    var SCHEME_ALIASES = {
        blood: "blood",
        rosepine: "rosepine",
        "rose-pine": "rosepine",
        "rose pine": "rosepine",
        "rosé pine": "rosepine",
        dawn: "dawn",
        "rosé pine dawn": "dawn",
        "rose pine dawn": "dawn",
        "rose-pine-dawn": "dawn",
        "rosepine-dawn": "dawn",
        paper: "paper"
    };

    var INK_PALETTES = {
        blood: {
            plumes: [
                "132, 16, 36",
                "92, 12, 26",
                "168, 24, 48",
                "104, 12, 28",
                "148, 20, 42"
            ],
            glow: "220, 31, 58",
            ring: "220, 31, 58",
            base: 0.34,
            pulse: 0.26
        },
        rosepine: {
            plumes: [
                "235, 111, 146",
                "196, 167, 231",
                "49, 116, 143",
                "235, 111, 146",
                "49, 116, 143"
            ],
            glow: "235, 111, 146",
            ring: "196, 167, 231",
            base: 0.27,
            pulse: 0.22
        },
        dawn: {
            plumes: [
                "180, 99, 122",
                "144, 122, 169",
                "180, 99, 122",
                "144, 122, 169",
                "180, 99, 122"
            ],
            glow: "180, 99, 122",
            ring: "144, 122, 169",
            base: 0.17,
            pulse: 0.15
        },
        paper: {
            plumes: [
                "214, 52, 76",
                "220, 31, 58",
                "198, 48, 72",
                "220, 31, 58",
                "214, 52, 76"
            ],
            glow: "220, 31, 58",
            ring: "220, 31, 58",
            base: 0.12,
            pulse: 0.12
        }
    };

    var MODES = {
        classic: {
            hint: "walls end the run",
            highKey: "gooseGameHighScore",
            todayKey: "gooseGameTodayScore"
        },
        wrapped: {
            hint: "exit one side, enter the other",
            highKey: "gooseGameHighScoreWrapped",
            todayKey: "gooseGameTodayScoreWrapped"
        },
        timed: {
            hint: "score as much as you can in 60s",
            highKey: "gooseGameHighScoreTimed",
            todayKey: "gooseGameTodayScoreTimed"
        }
    };

    var DIRS = {
        up: { x: 0, y: -1, angle: -Math.PI / 2 },
        down: { x: 0, y: 1, angle: Math.PI / 2 },
        left: { x: -1, y: 0, angle: Math.PI },
        right: { x: 1, y: 0, angle: 0 }
    };
    var OPPOSITE = {
        up: "down",
        down: "up",
        left: "right",
        right: "left"
    };
    var DIR_CODE = { up: "u", down: "d", left: "l", right: "r" };
    var CODE_DIR = { u: "up", d: "down", l: "left", r: "right" };

    var store = {
        get: function (key, fallback) {
            try {
                var value = window.localStorage.getItem(key);
                return value === null ? fallback : value;
            } catch (error) {
                return fallback;
            }
        },
        set: function (key, value) {
            try {
                window.localStorage.setItem(key, value);
                return true;
            } catch (error) {
                return false;
            }
        }
    };

    var reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    var coarsePointerQuery = window.matchMedia("(pointer: coarse)");
    var reduceMotion = reduceMotionQuery.matches;

    function normalizeScheme(value) {
        var key = String(value || "").trim().toLowerCase();
        return SCHEME_ALIASES[key] || "blood";
    }

    var scheme = normalizeScheme(store.get("applegeeseScheme", "blood"));
    var mode = "classic";
    var ghostOn = store.get("gooseGameGhost", "false") === "true";
    var musicOn = store.get("applegeeseMusic", "true") === "true";
    var sfxOn = store.get("applegeeseSfx", "true") === "true";
    var screen = "opening";

    var colors = {};
    var highScores = {
        classic: 0,
        wrapped: 0,
        timed: 0
    };

    /* ---------- helpers ---------- */

    function setText(el, value) {
        var text = String(value);
        if (el && el.textContent !== text) {
            el.textContent = text;
        }
    }

    function cssVar(name) {
        return getComputedStyle(document.documentElement)
            .getPropertyValue(name)
            .trim();
    }

    function refreshColors() {
        var map = {
            ground: "--ground",
            surface: "--surface",
            line: "--line",
            text: "--text",
            muted: "--muted",
            accent: "--accent",
            goose: "--goose",
            gooseEdge: "--goose-edge",
            beak: "--beak",
            eye: "--eye",
            apple: "--apple",
            appleShine: "--apple-shine",
            golden: "--golden",
            goldenShine: "--golden-shine",
            grid: "--grid",
            wrap: "--wrap",
            pwSpeed: "--pw-speed",
            pwShield: "--pw-shield",
            pwRainbow: "--pw-rainbow",
            rb0: "--rb-0",
            rb1: "--rb-1",
            rb2: "--rb-2",
            rb3: "--rb-3"
        };
        Object.keys(map).forEach(function (key) {
            colors[key] = cssVar(map[key]);
        });
        colors.rainbow = [
            colors.rb0,
            colors.rb1,
            colors.rb2,
            colors.rb3
        ];
    }

    function withAlpha(color, alpha) {
        if (color && color.charAt(0) === "#") {
            var hex = color.slice(1);
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) +
                    hex.charAt(1) + hex.charAt(1) +
                    hex.charAt(2) + hex.charAt(2);
            }
            var num = parseInt(hex, 16);
            if (!isNaN(num)) {
                var r = (num >> 16) & 255;
                var g = (num >> 8) & 255;
                var b = num & 255;
                return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
            }
        }
        return color;
    }

    function hashString(value) {
        var hash = 2166136261;
        for (var i = 0; i < value.length; i++) {
            hash ^= value.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    }

    function nextRandom(g) {
        var t = (g.rngState + 0x6d2b79f5) | 0;
        g.rngState = t >>> 0;
        t = Math.imul(t ^ (t >>> 15), 1 | t);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    function utcDayKey(offsetDays) {
        var now = new Date();
        var day = new Date(Date.UTC(
            now.getUTCFullYear(),
            now.getUTCMonth(),
            now.getUTCDate() + (offsetDays || 0)
        ));
        return day.toISOString().slice(0, 10);
    }

    /* ---------- icons ---------- */

    function svg(inner) {
        return '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + inner + "</svg>";
    }

    var ICON = {
        back: svg('<path d="M13 8H3.5"/><path d="M7.5 3.5 3 8l4.5 4.5"/>'),
        music: svg('<path d="M6 12.2V3.4l7-1.4v8.6"/><circle cx="4.3" cy="12.3" r="1.7"/><circle cx="11.3" cy="10.7" r="1.7"/>'),
        musicOff: svg('<path d="M6 12.2V3.4l7-1.4v8.6"/><circle cx="4.3" cy="12.3" r="1.7"/><circle cx="11.3" cy="10.7" r="1.7"/><path d="M2.2 13.8 13.8 2.2"/>'),
        sfx: svg('<path d="M2.4 6.1h2.5L8.4 3.3v9.4L4.9 9.9H2.4z"/><path d="M10.7 5.6a3.2 3.2 0 0 1 0 4.8"/>'),
        sfxOff: svg('<path d="M2.4 6.1h2.5L8.4 3.3v9.4L4.9 9.9H2.4z"/><path d="M2.2 13.8 13.8 2.2"/>'),
        pause: svg('<path d="M5.4 3.2v9.6"/><path d="M10.6 3.2v9.6"/>'),
        resume: svg('<path d="M5 3.2v9.6L13 8z"/>'),
        ghost: svg('<path d="M3.2 13.2V7.2a4.8 4.8 0 0 1 9.6 0v6l-1.6-1.2-1.6 1.2-1.6-1.2-1.6 1.2-1.6-1.2z"/><path d="M6.3 7.1h.01M9.7 7.1h.01"/>'),
        palette: svg('<rect x="2.5" y="2.5" width="11" height="11"/><path d="M8 2.5v11"/><path d="M8 8h5.5"/>')
    };

    /* ---------- colour schemes ---------- */

    function applyScheme(id) {
        scheme = normalizeScheme(id);
        document.documentElement.setAttribute("data-scheme", scheme);
        store.set("applegeeseScheme", scheme);

        var metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
            metaTheme.setAttribute("content", SCHEME_GROUND[scheme]);
        }

        var metaColorScheme = document.querySelector('meta[name="color-scheme"]');
        if (metaColorScheme) {
            metaColorScheme.setAttribute(
                "content",
                scheme === "dawn" || scheme === "paper" ? "light" : "dark"
            );
        }

        var nextScheme = SCHEME_ORDER[
            (SCHEME_ORDER.indexOf(scheme) + 1) % SCHEME_ORDER.length
        ];
        document.querySelectorAll("[data-cycle-scheme]").forEach(function (btn) {
            btn.innerHTML = ICON.palette;
            btn.setAttribute(
                "aria-label",
                "Colour scheme: " + SCHEME_LABEL[scheme] +
                    ". Switch to " + SCHEME_LABEL[nextScheme]
            );
            btn.setAttribute("title", "Colour scheme: " + SCHEME_LABEL[scheme]);
        });

        var boardBox = $("boardBox");
        var scoreMetric = $("scoreMetric");
        boardBox.classList.remove("kick-a", "kick-b");
        scoreMetric.classList.remove("kick-a", "kick-b");

        refreshColors();
        paintInk(performance.now());
        inkDirty = true;
        if (game) {
            drawBoard();
        }
    }

    /* ---------- drifting ink canvas ---------- */

    var appEl = $("app");
    var inkCanvas = inkRootCanvas;
    var inkCtx = inkCanvas.getContext("2d");
    if (!inkCtx) {
        return;
    }
    var blooms = [];
    var inkDirty = true;
    var inkEpoch = performance.now();
    var lastInkPaint = 0;

    var PLUMES = [
        { x: 0.3, y: 0.58, rx: 0.46, ry: 0.34, ax: 0.06, ay: 0.05, sx: 0.11, sy: 0.08, ph: 0.0, a: 1 },
        { x: 0.68, y: 0.36, rx: 0.4, ry: 0.46, ax: 0.07, ay: 0.06, sx: 0.08, sy: 0.1, ph: 2.1, a: 0.85 },
        { x: 0.52, y: 0.82, rx: 0.52, ry: 0.3, ax: 0.08, ay: 0.04, sx: 0.06, sy: 0.07, ph: 4.2, a: 0.75 },
        { x: 0.16, y: 0.2, rx: 0.34, ry: 0.3, ax: 0.05, ay: 0.06, sx: 0.09, sy: 0.06, ph: 1.3, a: 0.6 },
        { x: 0.86, y: 0.74, rx: 0.36, ry: 0.34, ax: 0.05, ay: 0.05, sx: 0.07, sy: 0.09, ph: 3.4, a: 0.65 }
    ];

    function fitInk() {
        var w = appEl.clientWidth || window.innerWidth;
        var h = appEl.clientHeight || window.innerHeight;
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var targetW = Math.round(w * dpr);
        var targetH = Math.round(h * dpr);
        if (inkCanvas.width !== targetW || inkCanvas.height !== targetH) {
            inkCanvas.width = targetW;
            inkCanvas.height = targetH;
        }
        inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        inkDirty = true;
    }

    function drawBlob(cx, cy, rx, ry, rgb, alpha) {
        if (alpha <= 0.001 || rx <= 0 || ry <= 0) {
            return;
        }
        inkCtx.save();
        inkCtx.translate(cx, cy);
        inkCtx.scale(Math.max(1, rx), Math.max(1, ry));
        var grad = inkCtx.createRadialGradient(0, 0, 0, 0, 0, 1);
        grad.addColorStop(0, "rgba(" + rgb + ", " + alpha.toFixed(4) + ")");
        grad.addColorStop(0.5, "rgba(" + rgb + ", " + (alpha * 0.5).toFixed(4) + ")");
        grad.addColorStop(0.8, "rgba(" + rgb + ", " + (alpha * 0.16).toFixed(4) + ")");
        grad.addColorStop(1, "rgba(" + rgb + ", 0)");
        inkCtx.fillStyle = grad;
        inkCtx.beginPath();
        inkCtx.arc(0, 0, 1, 0, Math.PI * 2);
        inkCtx.fill();
        inkCtx.restore();
    }

    function paintInk(now) {
        var w = appEl.clientWidth || window.innerWidth;
        var h = appEl.clientHeight || window.innerHeight;
        if (!w || !h) {
            return false;
        }
        var unit = Math.min(w, h);
        var pal = INK_PALETTES[scheme];
        var t = reduceMotion ? 0 : (now - inkEpoch) / 1000;

        inkCtx.fillStyle = colors.ground || SCHEME_GROUND[scheme];
        inkCtx.fillRect(0, 0, w, h);

        blooms = blooms.filter(function (q) {
            return now - q.t0 < 3000;
        });

        PLUMES.forEach(function (pl, pi) {
            var cx = (pl.x + Math.sin(t * pl.sx + pl.ph) * pl.ax) * w;
            var cy = (pl.y + Math.cos(t * pl.sy + pl.ph * 1.7) * pl.ay) * h;
            var breathe = 1 + 0.08 * Math.sin(t * 0.23 + pl.ph);
            var lift = 0;

            blooms.forEach(function (q) {
                var age = (now - q.t0) / 1000;
                var k = Math.min(1, age / 3);
                var reach = reduceMotion
                    ? unit * 0.24
                    : (0.04 + 0.68 * (1 - Math.pow(1 - k, 2))) * unit * 1.4;
                var width = (0.12 + 0.2 * k) * unit;
                var dist = Math.hypot(cx - q.x, cy - q.y) - reach;
                var falloff = width > 0 ? dist / width : 0;
                var strength = reduceMotion
                    ? Math.pow(1 - k, 1.6)
                    : Math.pow(1 - k, 1.3);
                lift += Math.exp(-falloff * falloff) * strength * q.strength;
            });

            lift = 1 - Math.exp(-lift);
            var alpha = Math.min(0.8, pal.base * pl.a * (1 + lift * 1.25));
            drawBlob(
                cx,
                cy,
                pl.rx * w * breathe,
                pl.ry * h * breathe,
                pal.plumes[pi % pal.plumes.length],
                alpha
            );
        });

        blooms.forEach(function (q) {
            var age = (now - q.t0) / 1000;
            var k = Math.min(1, age / 3);
            var fade = Math.pow(1 - k, 1.6) * Math.min(1, age / 0.14);
            var ease = 1 - Math.pow(1 - k, 3);
            var rad = reduceMotion
                ? unit * 0.14 * q.strength
                : unit * (0.05 + 0.24 * ease) * Math.sqrt(q.strength);

            drawBlob(q.x, q.y, rad, rad * 0.92, pal.glow, pal.pulse * fade * q.strength);

            var ringProgress = reduceMotion ? 1 : Math.min(1, age / 1.8);
            var ringEase = 1 - Math.pow(1 - ringProgress, 3);
            var ringRadius = unit * (0.03 + 0.3 * ringEase) * q.strength;
            var ringAlpha = (reduceMotion ? 0.12 * (1 - age / 3) : 0.16 * fade);

            inkCtx.save();
            inkCtx.strokeStyle = "rgba(" + pal.ring + ", " + ringAlpha.toFixed(4) + ")";
            inkCtx.lineWidth = 1.5;
            inkCtx.beginPath();
            inkCtx.arc(q.x, q.y, Math.max(1, ringRadius), 0, Math.PI * 2);
            inkCtx.stroke();
            inkCtx.strokeStyle = "rgba(" + pal.ring + ", " + (ringAlpha * 0.4).toFixed(4) + ")";
            inkCtx.lineWidth = 8;
            inkCtx.beginPath();
            inkCtx.arc(q.x, q.y, Math.max(4, ringRadius * 0.96), 0, Math.PI * 2);
            inkCtx.stroke();
            inkCtx.restore();
        });

        lastInkPaint = now;
        return blooms.length > 0;
    }

    function addBloomAt(x, y, strength) {
        blooms.push({
            x: x,
            y: y,
            t0: performance.now(),
            strength: strength || 1
        });
        if (blooms.length > 8) {
            blooms.shift();
        }
        inkDirty = true;
        if (reduceMotion) {
            paintInk(performance.now());
        }
    }

    function addBloomForElement(el, strength) {
        var rect = el.getBoundingClientRect();
        var appRect = appEl.getBoundingClientRect();
        addBloomAt(
            rect.left - appRect.left + rect.width / 2,
            rect.top - appRect.top + rect.height / 2,
            strength
        );
    }

    /* ---------- Web Audio synth & 112 BPM sequencer ---------- */

    var audioCtx = null;
    var sfxBus = null;
    var musicBus = null;
    var musicBusOpen = false;
    var noiseBuffer = null;

    var beat = {
        timer: 0,
        step: 0,
        nextNote: 0,
        kickTimes: []
    };

    var BAR_ROOTS = [45, 41, 43, 40];
    var BASS_OFFSETS = { 0: 0, 3: 0, 6: 12, 8: 0, 11: 7, 14: 0 };
    var LEAD_NOTES = [
        69, 0, 72, 0, 76, 0, 74, 72, 69, 0, 67, 0, 64, 0, 67, 0,
        69, 0, 72, 0, 77, 0, 76, 72, 69, 0, 65, 0, 69, 72, 0, 0,
        67, 0, 71, 0, 74, 0, 79, 0, 76, 0, 74, 71, 67, 0, 71, 0,
        68, 0, 71, 0, 76, 0, 74, 71, 68, 0, 64, 0, 71, 0, 76, 0
    ];

    function midiHz(note) {
        return 440 * Math.pow(2, (note - 69) / 12);
    }

    function getAudio() {
        try {
            if (!audioCtx) {
                var Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) {
                    return null;
                }
                audioCtx = new Ctx();

                sfxBus = audioCtx.createGain();
                sfxBus.gain.value = 0.9;
                sfxBus.connect(audioCtx.destination);

                musicBus = audioCtx.createGain();
                musicBus.gain.value = 0;
                musicBus.connect(audioCtx.destination);

                audioCtx.addEventListener("statechange", function () {
                    if (audioCtx && audioCtx.state === "running" && musicShouldSound()) {
                        syncMusic();
                    }
                });

                noiseBuffer = audioCtx.createBuffer(
                    1,
                    Math.floor(audioCtx.sampleRate * 0.3),
                    audioCtx.sampleRate
                );
                var data = noiseBuffer.getChannelData(0);
                for (var i = 0; i < data.length; i++) {
                    data[i] = Math.random() * 2 - 1;
                }
            }
            if (audioCtx.state === "suspended" && !document.hidden) {
                audioCtx.resume().catch(function () {});
            }
            return audioCtx;
        } catch (error) {
            return null;
        }
    }

    var unlockEvents = ["pointerdown", "touchstart", "keydown"];

    function removeAudioUnlock() {
        unlockEvents.forEach(function (type) {
            window.removeEventListener(type, handleAudioUnlock, true);
        });
    }

    function handleAudioUnlock() {
        if (!musicOn && !sfxOn) {
            return;
        }
        var ac = getAudio();
        if (!ac) {
            removeAudioUnlock();
            return;
        }
        if (ac.state === "running") {
            if (musicOn) {
                syncMusic();
            }
            removeAudioUnlock();
            return;
        }
        ac.resume().then(function () {
            if (musicOn) {
                syncMusic();
            }
            if (audioCtx && audioCtx.state === "running") {
                removeAudioUnlock();
            }
        }).catch(function () {});
    }

    function installAudioUnlock() {
        unlockEvents.forEach(function (type) {
            window.addEventListener(type, handleAudioUnlock, { capture: true, passive: true });
        });
    }

    function synthTone(dest, when, opts) {
        if (!audioCtx || !dest) {
            return;
        }
        try {
            var t0 = Math.max(audioCtx.currentTime, when);
            var dur = opts.dur || 0.15;
            var osc = audioCtx.createOscillator();
            var gain = audioCtx.createGain();
            var filter = null;
            var tail = gain;

            osc.type = opts.type || "sine";
            osc.frequency.setValueAtTime(opts.freq, t0);
            if (opts.to) {
                osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
            }

            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(opts.gain || 0.05, t0 + (opts.attack || 0.004));
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

            if (opts.filter) {
                filter = audioCtx.createBiquadFilter();
                filter.type = "lowpass";
                filter.frequency.setValueAtTime(opts.filter, t0);
                if (opts.filterTo) {
                    filter.frequency.exponentialRampToValueAtTime(opts.filterTo, t0 + dur);
                }
                osc.connect(filter);
                filter.connect(gain);
            } else {
                osc.connect(gain);
            }

            tail.connect(dest);
            osc.start(t0);
            osc.stop(t0 + dur + 0.03);
            osc.onended = function () {
                osc.disconnect();
                gain.disconnect();
                if (filter) {
                    filter.disconnect();
                }
            };
        } catch (error) {
            // Audio can be unavailable or interrupted; gameplay never depends on it.
        }
    }

    function seqKick(ac, when) {
        synthTone(musicBus, when, {
            freq: 152,
            to: 43,
            dur: 0.2,
            type: "sine",
            gain: 0.3,
            attack: 0.003
        });
    }

    function seqHat(ac, when, gainValue, dur, cutoff) {
        if (!noiseBuffer) {
            return;
        }
        try {
            var t0 = Math.max(ac.currentTime, when);
            var src = ac.createBufferSource();
            src.buffer = noiseBuffer;
            var filter = ac.createBiquadFilter();
            filter.type = "highpass";
            filter.frequency.setValueAtTime(cutoff, t0);
            var gain = ac.createGain();
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(gainValue, t0 + 0.003);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(musicBus);
            src.start(t0);
            src.stop(t0 + dur + 0.02);
            src.onended = function () {
                src.disconnect();
                filter.disconnect();
                gain.disconnect();
            };
        } catch (error) {
            // Ignore audio node failures.
        }
    }

    function seqBass(when, note, dur) {
        synthTone(musicBus, when, {
            freq: midiHz(note),
            dur: dur,
            type: "triangle",
            gain: 0.11,
            attack: 0.008,
            filter: 680
        });
    }

    function seqLead(when, note, dur) {
        synthTone(musicBus, when, {
            freq: midiHz(note),
            dur: dur,
            type: "square",
            gain: 0.032,
            attack: 0.006,
            filter: 2100,
            filterTo: 1300
        });
    }

    function openMusicBus() {
        if (!audioCtx || !musicBus || musicBusOpen) {
            return;
        }
        var now = audioCtx.currentTime;
        musicBusOpen = true;
        musicBus.gain.cancelScheduledValues(now);
        musicBus.gain.setTargetAtTime(0.85, now, 0.03);
    }

    function closeMusicBus() {
        if (!audioCtx || !musicBus || !musicBusOpen) {
            return;
        }
        var now = audioCtx.currentTime;
        musicBusOpen = false;
        musicBus.gain.cancelScheduledValues(now);
        musicBus.gain.setTargetAtTime(0, now, 0.02);
        musicBus.gain.setValueAtTime(0, now + 0.12);
    }

    function stopSequencer() {
        if (beat.timer) {
            window.clearTimeout(beat.timer);
            beat.timer = 0;
        }
        beat.kickTimes.length = 0;
        closeMusicBus();
        stopBeatPulse();
    }

    function musicShouldSound() {
        if (!musicOn || document.hidden) {
            return false;
        }
        return !(screen === "play" && paused);
    }

    function tickSequencer() {
        if (!musicShouldSound()) {
            beat.timer = 0;
            closeMusicBus();
            return;
        }

        var ac = getAudio();
        if (!ac) {
            beat.timer = 0;
            return;
        }

        if (ac.state !== "running") {
            beat.nextNote = ac.currentTime + 0.06;
            beat.timer = window.setTimeout(tickSequencer, 80);
            return;
        }

        openMusicBus();
        if (beat.nextNote < ac.currentTime - 0.2) {
            beat.nextNote = ac.currentTime + 0.05;
        }

        while (beat.nextNote < ac.currentTime + 0.12) {
            var step = beat.step;
            var s64 = step % 64;
            var s16 = s64 % 16;
            var bar = Math.floor(s64 / 16) % 4;
            var when = beat.nextNote;

            if (step % 4 === 0) {
                seqKick(ac, when);
                beat.kickTimes.push(when);
                if (beat.kickTimes.length > 32) {
                    beat.kickTimes.shift();
                }
            }

            if (s16 % 4 === 2) {
                seqHat(ac, when, 0.042, 0.05, 7200);
            } else if (s16 % 2 === 1) {
                seqHat(ac, when, 0.016, 0.026, 8800);
            }

            if (Object.prototype.hasOwnProperty.call(BASS_OFFSETS, String(s16))) {
                var offset = BASS_OFFSETS[s16];
                if (s16 === 14 && bar === 3) {
                    offset = 12;
                }
                seqBass(when, BAR_ROOTS[bar] + offset, STEP_SEC * 1.7);
            }

            if (LEAD_NOTES[s64]) {
                seqLead(when, LEAD_NOTES[s64], STEP_SEC * 1.3);
            }

            beat.step = (step + 1) % 64;
            beat.nextNote += STEP_SEC;
        }

        beat.timer = window.setTimeout(tickSequencer, 25);
    }

    function syncMusic() {
        if (!musicShouldSound()) {
            stopSequencer();
            return;
        }
        var ac = getAudio();
        if (!ac) {
            return;
        }
        openMusicBus();
        if (!beat.timer) {
            beat.step = 0;
            beat.nextNote = ac.currentTime + 0.06;
            beat.kickTimes.length = 0;
            tickSequencer();
        }
    }

    function musicIsAudible() {
        return Boolean(
            musicOn &&
            musicShouldSound() &&
            audioCtx &&
            audioCtx.state === "running" &&
            musicBusOpen
        );
    }

    function playBlip() {
        if (!sfxOn || document.hidden) {
            return;
        }
        var ac = getAudio();
        if (!ac) {
            return;
        }
        synthTone(sfxBus, ac.currentTime, {
            freq: 420,
            to: 780,
            dur: 0.15,
            type: "sine",
            gain: 0.07
        });
        synthTone(sfxBus, ac.currentTime + 0.01, {
            freq: 630,
            to: 1140,
            dur: 0.1,
            type: "triangle",
            gain: 0.024
        });
    }

    function playHonkSound(index) {
        if (!sfxOn || document.hidden) {
            return;
        }
        var ac = getAudio();
        if (!ac || !sfxBus) {
            return;
        }
        try {
            var t0 = ac.currentTime + 0.005;
            var base = [196, 220, 185][index % 3];

            var filter = ac.createBiquadFilter();
            filter.type = "lowpass";
            filter.Q.setValueAtTime(3.2, t0);
            filter.frequency.setValueAtTime(940, t0);
            filter.frequency.exponentialRampToValueAtTime(520, t0 + 0.26);

            var gain = ac.createGain();
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(0.11, t0 + 0.024);
            gain.gain.setValueAtTime(0.085, t0 + 0.14);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.29);

            var osc = ac.createOscillator();
            osc.type = "sawtooth";
            osc.frequency.setValueAtTime(base * 1.02, t0);
            osc.frequency.linearRampToValueAtTime(base * 1.12, t0 + 0.045);
            osc.frequency.exponentialRampToValueAtTime(base * 0.94, t0 + 0.27);

            var sub = ac.createOscillator();
            sub.type = "triangle";
            sub.frequency.setValueAtTime(base, t0);
            sub.frequency.exponentialRampToValueAtTime(base * 0.94, t0 + 0.27);

            var subGain = ac.createGain();
            subGain.gain.setValueAtTime(0.5, t0);

            osc.connect(filter);
            sub.connect(subGain);
            subGain.connect(filter);
            filter.connect(gain);
            gain.connect(sfxBus);

            osc.start(t0);
            sub.start(t0);
            osc.stop(t0 + 0.31);
            sub.stop(t0 + 0.31);
            osc.onended = function () {
                osc.disconnect();
                sub.disconnect();
                subGain.disconnect();
                filter.disconnect();
                gain.disconnect();
            };
        } catch (error) {
            // Ignore audio node failures.
        }
    }

    function playSfx(kind) {
        if (!sfxOn || document.hidden) {
            return;
        }
        var ac = getAudio();
        if (!ac) {
            return;
        }
        var now = ac.currentTime;
        if (kind === "eat") {
            synthTone(sfxBus, now, { freq: 520, to: 880, dur: 0.11, gain: 0.06, type: "triangle" });
        } else if (kind === "golden") {
            synthTone(sfxBus, now, { freq: 660, to: 1320, dur: 0.17, gain: 0.06, type: "triangle" });
            synthTone(sfxBus, now + 0.06, { freq: 990, dur: 0.14, gain: 0.03, type: "sine" });
        } else if (kind === "power") {
            synthTone(sfxBus, now, { freq: 440, to: 480, dur: 0.09, gain: 0.05, type: "triangle" });
            synthTone(sfxBus, now + 0.055, { freq: 554, dur: 0.1, gain: 0.05, type: "triangle" });
            synthTone(sfxBus, now + 0.11, { freq: 659, dur: 0.15, gain: 0.05, type: "triangle" });
        } else if (kind === "shield") {
            synthTone(sfxBus, now, { freq: 880, to: 440, dur: 0.2, gain: 0.06, type: "triangle" });
            synthTone(sfxBus, now, { freq: 1320, to: 1100, dur: 0.12, gain: 0.025, type: "sine" });
        } else if (kind === "pause") {
            synthTone(sfxBus, now, { freq: 440, to: 330, dur: 0.07, gain: 0.03, type: "sine" });
        } else if (kind === "over") {
            synthTone(sfxBus, now, { freq: 220, to: 65, dur: 0.42, gain: 0.07, type: "triangle" });
            synthTone(sfxBus, now + 0.03, { freq: 110, to: 55, dur: 0.38, gain: 0.025, type: "sawtooth", filter: 500 });
        }
    }

    /* ---------- views ---------- */

    var views = {
        opening: $("opening"),
        menu: $("menu"),
        play: $("play"),
        over: $("over")
    };

    var pillTimer = 0;
    var feedTimers = [];
    var leaveTimers = [];
    var pillRevealed = false;
    var openingPhase = "idle";
    var leavingOpening = false;

    function clearOpeningTimers() {
        window.clearTimeout(pillTimer);
        pillTimer = 0;
        feedTimers.forEach(window.clearTimeout);
        leaveTimers.forEach(window.clearTimeout);
        feedTimers = [];
        leaveTimers = [];
    }

    function revealPill() {
        pillRevealed = true;
        $("pillNav").classList.add("shown");
        window.clearTimeout(pillTimer);
        pillTimer = 0;
    }

    function resetOpening() {
        clearOpeningTimers();
        leavingOpening = false;
        openingPhase = "idle";
        $("opening").classList.remove("leaving");
        $("row").classList.remove("rush");
        $("apple").classList.remove("pulse", "eaten");

        document.querySelectorAll(".goose-btn").forEach(function (btn) {
            btn.querySelector(".goose-pop").classList.remove("pop");
            btn.querySelector(".goose").classList.remove("peck");
            btn.querySelectorAll(".honk").forEach(function (label) {
                label.remove();
            });
        });

        window.clearTimeout(pillTimer);
        if (pillRevealed) {
            $("pillNav").classList.add("shown");
            pillTimer = 0;
        } else {
            $("pillNav").classList.remove("shown");
            pillTimer = window.setTimeout(revealPill, 15000);
        }
    }

    function feedApple() {
        if (screen !== "opening" || leavingOpening || openingPhase !== "idle") {
            return;
        }
        openingPhase = "feeding";
        feedTimers.forEach(window.clearTimeout);
        feedTimers = [];

        addBloomForElement($("appleBtn"), 1.25);
        playBlip();
        revealPill();

        $("row").classList.add("rush");
        $("apple").classList.add("pulse");

        feedTimers.push(window.setTimeout(function () {
            if (screen !== "opening" || leavingOpening) {
                return;
            }
            $("apple").classList.remove("pulse");
            $("apple").classList.add("eaten");
            document.querySelectorAll(".goose").forEach(function (goose) {
                goose.classList.add("peck");
            });
        }, reduceMotion ? 80 : 380));

        feedTimers.push(window.setTimeout(function () {
            if (screen !== "opening" || leavingOpening) {
                return;
            }
            $("row").classList.remove("rush");
            $("apple").classList.remove("eaten");
            document.querySelectorAll(".goose").forEach(function (goose) {
                goose.classList.remove("peck");
            });
        }, reduceMotion ? 220 : 1180));

        feedTimers.push(window.setTimeout(function () {
            if (screen !== "opening" || leavingOpening) {
                return;
            }
            openingPhase = "idle";
        }, reduceMotion ? 320 : 1560));
    }

    function honkGoose(btn) {
        if (screen !== "opening" || leavingOpening) {
            return;
        }
        leavingOpening = true;
        openingPhase = "leaving";

        feedTimers.forEach(window.clearTimeout);
        feedTimers = [];
        $("row").classList.remove("rush");
        $("apple").classList.remove("pulse", "eaten");
        document.querySelectorAll(".goose").forEach(function (goose) {
            goose.classList.remove("peck");
        });

        addBloomForElement(btn, 1.2);
        playHonkSound(Number(btn.getAttribute("data-goose")) || 0);

        var pop = btn.querySelector(".goose-pop");
        pop.classList.remove("pop");
        void pop.offsetWidth;
        pop.classList.add("pop");

        var stamp = document.createElement("span");
        stamp.className = "honk";
        stamp.setAttribute("aria-hidden", "true");
        stamp.textContent = "honk";
        btn.appendChild(stamp);

        // Deliberately do not reveal the pill on a goose click.
        leaveTimers.push(window.setTimeout(function () {
            if (screen === "opening") {
                $("opening").classList.add("leaving");
            }
        }, reduceMotion ? 40 : 280));

        leaveTimers.push(window.setTimeout(function () {
            if (screen === "opening") {
                showView("menu");
            }
        }, reduceMotion ? 140 : 720));
    }

    function showView(name) {
        screen = name;
        if (name !== "opening") {
            clearOpeningTimers();
        }

        Object.keys(views).forEach(function (key) {
            var visible = key === name || (name === "over" && key === "play");
            views[key].hidden = !visible;
            views[key].inert = key !== name;
            views[key].classList.remove("in");
        });

        var el = views[name];
        void el.offsetWidth;
        if (name !== "opening") {
            el.classList.add("in");
        }

        if (name === "menu") {
            var rising = el.querySelectorAll(".rise");
            rising.forEach(function (node) {
                node.classList.remove("rise");
            });
            void el.offsetWidth;
            rising.forEach(function (node) {
                node.classList.add("rise");
            });
            refreshMenu();
        }

        if (name === "opening") {
            resetOpening();
        }

        syncMusic();
    }

    /* ---------- scores, streak, history ---------- */

    function readNumber(key) {
        var value = parseInt(store.get(key, "0"), 10);
        return isNaN(value) || value < 0 ? 0 : value;
    }

    function readRecord(targetMode) {
        try {
            var raw = store.get(MODES[targetMode].todayKey, "");
            if (!raw) {
                return {};
            }
            var parsed = JSON.parse(raw);
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch (error) {
            return {};
        }
    }

    function daysFromRecord(record) {
        var map = Object.create(null);

        if (record.days && typeof record.days === "object") {
            Object.keys(record.days).forEach(function (day) {
                var score = parseInt(record.days[day], 10) || 0;
                if (score > 0) {
                    map[day] = Math.max(map[day] || 0, score);
                }
            });
        }

        if (Array.isArray(record.history)) {
            record.history.forEach(function (entry) {
                if (entry && typeof entry.day === "string") {
                    var score = parseInt(entry.score, 10) || 0;
                    if (score > 0) {
                        map[entry.day] = Math.max(map[entry.day] || 0, score);
                    }
                }
            });
        }

        if (typeof record.day === "string") {
            var bestToday = parseInt(record.score, 10) || 0;
            if (bestToday > 0) {
                map[record.day] = Math.max(map[record.day] || 0, bestToday);
            }
        }

        return map;
    }

    function streakFromDays(map) {
        var today = utcDayKey(0);
        var startOffset = (map[today] || 0) > 0 ? 0 : -1;
        var count = 0;

        while (count < 500 && (map[utcDayKey(startOffset - count)] || 0) > 0) {
            count++;
        }

        return {
            count: count,
            lastDay: count > 0 ? utcDayKey(startOffset - count + 1) : ""
        };
    }

    function refreshHighScores() {
        Object.keys(MODES).forEach(function (key) {
            highScores[key] = readNumber(MODES[key].highKey);
        });
    }

    function refreshMenu() {
        var record = readRecord(mode);
        var map = daysFromRecord(record);
        var todayKey = utcDayKey(0);
        var todayScore = map[todayKey] || 0;
        var streak = streakFromDays(map).count;

        setText($("bestVal"), highScores[mode] || 0);
        setText($("todayVal"), todayScore);
        setText($("streakVal"), streak);
        setText($("hint"), MODES[mode].hint);

        var week = $("week");
        week.replaceChildren();
        var activeCount = 0;
        var labels = [];

        for (var offset = -6; offset <= 0; offset++) {
            var day = utcDayKey(offset);
            var dayScore = map[day] || 0;
            var sq = document.createElement("span");
            sq.className = "sq";
            if (dayScore > 0) {
                sq.className += " on";
                activeCount++;
            }
            if (offset === 0) {
                sq.className += " today";
            }
            sq.setAttribute("aria-hidden", "true");
            sq.title = day + ": " + dayScore;
            week.appendChild(sq);
            labels.push(day.slice(5) + " " + (dayScore > 0 ? dayScore : "–"));
        }

        week.setAttribute(
            "aria-label",
            "Last 7 days (" + activeCount + " active): " + labels.join(", ")
        );

        document.querySelectorAll(".tab").forEach(function (tab) {
            tab.setAttribute(
                "aria-pressed",
                tab.getAttribute("data-mode") === mode ? "true" : "false"
            );
        });

        syncToggles();
    }

    function copyGhostFields(target, source, todayKey) {
        if (source && source.day === todayKey && Array.isArray(source.path) && source.path.length) {
            target.pv = source.pv;
            target.path = source.path;
            target.lengths = source.lengths;
            target.times = source.times;
            target.dirs = source.dirs;
            if (source.gridW) {
                target.gridW = source.gridW;
            }
            if (source.gridH) {
                target.gridH = source.gridH;
            }
        }
    }

    function commitRun(scoreValue, g) {
        var today = utcDayKey(0);
        var cutoff = utcDayKey(-120);
        var record = readRecord(mode);
        var map = daysFromRecord(record);
        var highBefore = readNumber(MODES[mode].highKey);
        var todayBefore = map[today] || 0;
        var isNewHigh = scoreValue > highBefore;
        var isNewToday = scoreValue > todayBefore;

        if (isNewHigh) {
            store.set(MODES[mode].highKey, String(scoreValue));
            highScores[mode] = scoreValue;
        }

        if (scoreValue > 0 || map[today]) {
            map[today] = Math.max(todayBefore, scoreValue);
        }

        var days = Object.create(null);
        Object.keys(map).forEach(function (day) {
            if (day >= cutoff && day <= today) {
                days[day] = map[day];
            }
        });
        days[today] = map[today] || 0;
        if (!days[today]) {
            delete days[today];
        }

        var streakInfo = streakFromDays(days);
        var history = [];
        for (var offset = -6; offset <= 0; offset++) {
            var dayKey = utcDayKey(offset);
            history.push({ day: dayKey, score: days[dayKey] || 0 });
        }

        var payload = {
            day: today,
            score: days[today] || 0,
            days: days,
            history: history,
            streak: streakInfo.count,
            lastStreakDay: streakInfo.lastDay || record.lastStreakDay || ""
        };

        if (isNewToday && scoreValue > 0 && g && g.path.length > 1) {
            payload.pv = 2;
            payload.path = g.path.map(function (point) {
                return {
                    x: Math.round((point.x / GRID) * 10000) / 10000,
                    y: Math.round((point.y / GRID) * 10000) / 10000
                };
            });
            payload.lengths = g.lengths.slice();
            payload.times = g.times.slice();
            payload.dirs = g.dirs.slice();
        } else {
            copyGhostFields(payload, record, today);
        }

        if (!store.set(MODES[mode].todayKey, JSON.stringify(payload))) {
            var slim = {
                day: payload.day,
                score: payload.score,
                history: payload.history,
                streak: payload.streak,
                lastStreakDay: payload.lastStreakDay
            };
            store.set(MODES[mode].todayKey, JSON.stringify(slim));
        }

        return {
            best: Math.max(highBefore, scoreValue),
            today: payload.score,
            streak: streakInfo.count,
            isNewHigh: isNewHigh,
            isNewToday: isNewToday
        };
    }

    /* ---------- toggles & scheme controls ---------- */

    function syncPauseButton() {
        var btn = $("pauseBtn");
        btn.innerHTML = paused ? ICON.resume : ICON.pause;
        btn.setAttribute("aria-pressed", String(paused));
        btn.setAttribute("aria-label", paused ? "Resume" : "Pause");
        btn.setAttribute("title", paused ? "Resume" : "Pause");
    }

    function syncToggles() {
        var ghostBtn = $("ghostToggle");
        ghostBtn.innerHTML = ICON.ghost + '<span class="toggle-text">ghost ' + (ghostOn ? "on" : "off") + "</span>";
        ghostBtn.setAttribute("aria-pressed", String(ghostOn));
        ghostBtn.setAttribute("aria-label", "Ghost " + (ghostOn ? "on" : "off"));
        ghostBtn.setAttribute("title", "Ghost " + (ghostOn ? "on" : "off"));

        [
            ["musicToggle", musicOn, "music"],
            ["hudMusic", musicOn, "music"],
            ["sfxToggle", sfxOn, "sfx"],
            ["hudSfx", sfxOn, "sfx"]
        ].forEach(function (row) {
            var btn = $(row[0]);
            var on = row[1];
            var kind = row[2];
            var icon = kind === "music"
                ? (on ? ICON.music : ICON.musicOff)
                : (on ? ICON.sfx : ICON.sfxOff);
            var label = kind === "music"
                ? "Music " + (on ? "on" : "off")
                : "Sound effects " + (on ? "on" : "off");

            if (row[0].indexOf("Toggle") >= 0) {
                btn.innerHTML = icon + '<span class="toggle-text">' + kind + " " + (on ? "on" : "off") + "</span>";
            } else {
                btn.innerHTML = icon;
            }
            btn.setAttribute("aria-pressed", String(on));
            btn.setAttribute("aria-label", label);
            btn.setAttribute("title", label);
        });

        syncPauseButton();
    }

    function toggleMusic() {
        musicOn = !musicOn;
        store.set("applegeeseMusic", String(musicOn));
        syncToggles();
        // Called synchronously from a click gesture so Web Audio unlocks cleanly.
        syncMusic();
    }

    function toggleSfx() {
        sfxOn = !sfxOn;
        store.set("applegeeseSfx", String(sfxOn));
        syncToggles();
        if (sfxOn) {
            playSfx("eat");
        }
    }

    /* ---------- game state & simulation ---------- */

    function freeCells(g) {
        var used = new Uint8Array(GRID * GRID);
        g.goose.forEach(function (c) {
            used[c.y * GRID + c.x] = 1;
        });
        g.apples.forEach(function (a) {
            used[a.y * GRID + a.x] = 1;
        });
        g.powerups.forEach(function (p) {
            used[p.y * GRID + p.x] = 1;
        });

        var cells = [];
        for (var i = 0; i < used.length; i++) {
            if (!used[i]) {
                cells.push({ x: i % GRID, y: Math.floor(i / GRID) });
            }
        }
        return cells;
    }

    function spawnApple(g) {
        if (g.apples.length >= 3) {
            return;
        }
        var cells = freeCells(g);
        if (!cells.length) {
            return;
        }
        var cell = cells[Math.floor(nextRandom(g) * cells.length)];
        g.apples.push({
            x: cell.x,
            y: cell.y,
            golden: nextRandom(g) < 0.15
        });
    }

    function spawnPowerup(g) {
        if (g.powerups.length >= 2) {
            return;
        }
        var cells = freeCells(g);
        if (!cells.length) {
            return;
        }
        var cell = cells[Math.floor(nextRandom(g) * cells.length)];
        var type = POWERUP_TYPES[Math.floor(nextRandom(g) * POWERUP_TYPES.length)];
        g.powerups.push({
            x: cell.x,
            y: cell.y,
            type: type,
            lifeMs: POWERUP_PICKUP_LIFE_MS,
            maxLifeMs: POWERUP_PICKUP_LIFE_MS,
            ageMs: 0
        });
    }

    function recomputeSpeed(g) {
        var baseSpeed = 1 + Math.floor(g.score / 100) * 0.5;
        if (g.active.speed > 0) {
            baseSpeed *= 1.5;
        }
        g.speed = Math.min(5, baseSpeed);
        g.stepIntervalMs = Math.max(50, 100 / Math.sqrt(g.speed));
    }

    function buildGhost(g) {
        var record = readRecord(mode);
        var today = utcDayKey(0);
        var hasTodayBest = record.day === today ||
            Boolean(record.days && record.days[today] > 0);

        if (!hasTodayBest || !Array.isArray(record.path) || record.path.length < 2) {
            return null;
        }

        var points = [];
        record.path.forEach(function (p) {
            if (!p || typeof p.x !== "number" || typeof p.y !== "number") {
                return;
            }
            var x;
            var y;
            if (record.pv === 2) {
                x = Math.floor(p.x * GRID);
                y = Math.floor(p.y * GRID);
            } else if (record.gridW > 0 && record.gridH > 0) {
                x = Math.floor((p.x * GRID) / record.gridW);
                y = Math.floor((p.y * GRID) / record.gridH);
            } else {
                x = Math.floor(p.x);
                y = Math.floor(p.y);
            }
            points.push({
                x: Math.max(0, Math.min(GRID - 1, x)),
                y: Math.max(0, Math.min(GRID - 1, y))
            });
        });

        if (points.length < 2) {
            return null;
        }

        var lengths = points.map(function (_, i) {
            var value = Array.isArray(record.lengths) ? parseInt(record.lengths[i], 10) : 1;
            return Math.min(200, Math.max(1, isNaN(value) ? 1 : value));
        });

        var times = [];
        var prevTime = 0;
        for (var ti = 0; ti < points.length; ti++) {
            var value = Array.isArray(record.times) ? Number(record.times[ti]) : NaN;
            if (!isFinite(value)) {
                value = ti * 110;
            }
            prevTime = Math.max(prevTime, Math.round(value));
            times.push(prevTime);
        }

        var dirs = null;
        if (Array.isArray(record.dirs) && record.dirs.length === points.length) {
            dirs = record.dirs.map(function (code) {
                return CODE_DIR[code] || null;
            });
        }

        return {
            path: points,
            lengths: lengths,
            times: times,
            dirs: dirs,
            cursor: 0,
            done: false
        };
    }

    function makeGame() {
        var startX = Math.floor(GRID * 0.25);
        var startY = Math.floor(GRID / 2);
        // Seed depends only on UTC day and mode, never viewport or grid dimensions.
        var seed = hashString(utcDayKey(0) + "|" + mode);

        var g = {
            goose: [{ x: startX, y: startY }],
            dir: "right",
            queue: [],
            apples: [],
            powerups: [],
            active: { speed: 0, shield: 0, rainbow: 0 },
            score: 0,
            speed: 1,
            rngState: seed,
            stepAccMs: 0,
            stepIntervalMs: 100,
            elapsedMs: 0,
            appleSpawnMs: 0,
            powerupSpawnMs: 2000,
            path: [{ x: startX, y: startY }],
            lengths: [1],
            times: [0],
            dirs: ["r"],
            particles: [],
            shieldFlashMs: 0,
            ghost: null,
            over: false
        };

        spawnApple(g);
        spawnApple(g);
        spawnApple(g);
        g.ghost = buildGhost(g);
        return g;
    }

    function turn(directionName) {
        if (!game || paused || runOver || screen !== "play" || !DIRS[directionName]) {
            return;
        }
        var last = game.queue.length
            ? game.queue[game.queue.length - 1]
            : game.dir;
        var a = DIRS[last];
        var b = DIRS[directionName];
        var same = a.x === b.x && a.y === b.y;
        var reverse = a.x === -b.x && a.y === -b.y;

        if (same || reverse || game.queue.length >= 2) {
            return;
        }
        game.queue.push(directionName);
    }

    function spawnBurst(g, cx, cy, colorKey, count) {
        var amount = reduceMotion ? Math.min(4, count) : count;
        for (var i = 0; i < amount; i++) {
            var angle = (Math.PI * 2 * i) / Math.max(1, amount) + nextRandom(g) * 0.5;
            var speed = reduceMotion ? 0 : 1.8 + nextRandom(g) * 3.4;
            g.particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.45,
                maxLife: 0.45,
                colorKey: colorKey
            });
        }
    }

    function findShieldEscape(g) {
        var dir = g.dir;
        var v = DIRS[dir];
        var left = { x: v.y, y: -v.x };
        var right = { x: -v.y, y: v.x };
        var back = DIRS[OPPOSITE[dir]];
        var candidates = [
            { name: vectorName(left), v: left },
            { name: vectorName(right), v: right },
            { name: OPPOSITE[dir], v: back }
        ];

        for (var i = 0; i < candidates.length; i++) {
            var c = candidates[i];
            if (!c.name) {
                continue;
            }
            var nx = g.goose[0].x + c.v.x;
            var ny = g.goose[0].y + c.v.y;
            if (mode === "wrapped") {
                nx = (nx + GRID) % GRID;
                ny = (ny + GRID) % GRID;
            } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
                continue;
            }
            var blocked = g.goose.slice(0, -1).some(function (seg) {
                return seg.x === nx && seg.y === ny;
            });
            if (!blocked) {
                return c.name;
            }
        }
        return null;
    }

    function vectorName(v) {
        if (v.x === 1) {
            return "right";
        }
        if (v.x === -1) {
            return "left";
        }
        if (v.y === -1) {
            return "up";
        }
        if (v.y === 1) {
            return "down";
        }
        return null;
    }

    function stepGame(stepTimeMs) {
        var g = game;
        if (!g || g.over) {
            return;
        }

        while (g.queue.length) {
            var candidate = g.queue.shift();
            if (candidate !== OPPOSITE[g.dir] && candidate !== g.dir) {
                g.dir = candidate;
                break;
            }
        }

        var vec = DIRS[g.dir];
        var head = {
            x: g.goose[0].x + vec.x,
            y: g.goose[0].y + vec.y
        };
        var outOfBounds = head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID;
        if (outOfBounds) {
            if (mode === "wrapped") {
                head.x = (head.x + GRID) % GRID;
                head.y = (head.y + GRID) % GRID;
            } else if (g.active.shield > 0) {
                g.active.shield = 0;
                head.x = (head.x + GRID) % GRID;
                head.y = (head.y + GRID) % GRID;
                g.shieldFlashMs = 500;
                playSfx("shield");
            } else {
                endRun("crash");
                return;
            }
        }

        var hitsBody = g.goose.slice(0, -1).some(function (seg) {
            return seg.x === head.x && seg.y === head.y;
        });
        if (hitsBody) {
            if (g.active.shield > 0) {
                g.active.shield = 0;
                g.shieldFlashMs = 500;
                playSfx("shield");
                var escapeDir = findShieldEscape(g);
                if (escapeDir) {
                    g.dir = escapeDir;
                    g.queue = [];
                    recordGhostStep(g, g.goose[0], stepTimeMs);
                    return;
                }
                // No adjacent escape cell: pass through once with the shield consumed.
            } else {
                endRun("crash");
                return;
            }
        }

        g.goose.unshift(head);
        var eaten = false;

        for (var i = 0; i < g.apples.length; i++) {
            var apple = g.apples[i];
            if (apple.x === head.x && apple.y === head.y) {
                var rainbowMultiplier = g.active.rainbow > 0 ? 2 : 1;
                var basePoints = apple.golden ? 25 : 10;
                g.score += basePoints * rainbowMultiplier + g.goose.length * 5;
                g.apples.splice(i, 1);
                eaten = true;
                spawnBurst(g, head.x + 0.5, head.y + 0.5, apple.golden ? "golden" : "apple", 12);
                playSfx(apple.golden ? "golden" : "eat");
                spawnApple(g);
                g.appleSpawnMs = 0;
                break;
            }
        }

        if (!eaten) {
            g.goose.pop();
        }

        for (var p = g.powerups.length - 1; p >= 0; p--) {
            var powerup = g.powerups[p];
            if (powerup.x === head.x && powerup.y === head.y) {
                g.active[powerup.type] = POWERUP_DURATION[powerup.type];
                g.score += 50;
                spawnBurst(g, head.x + 0.5, head.y + 0.5, "accent", 16);
                playSfx("power");
                g.powerups.splice(p, 1);
                break;
            }
        }

        recomputeSpeed(g);
        recordGhostStep(g, head, stepTimeMs);
    }

    function recordGhostStep(g, head, stepTimeMs) {
        if (g.path.length >= MAX_GHOST_STEPS) {
            return;
        }
        var lastTime = g.times[g.times.length - 1];
        g.path.push({ x: head.x, y: head.y });
        g.lengths.push(g.goose.length);
        g.times.push(Math.max(lastTime, Math.round(stepTimeMs)));
        g.dirs.push(DIR_CODE[g.dir] || "r");
    }

    function updatePlaying(rawDt) {
        var g = game;
        if (!g || g.over || runOver || paused) {
            return;
        }

        var dt = Math.min(Math.max(0, rawDt), 250);
        g.elapsedMs += dt;

        if (mode === "timed") {
            timeLeftMs -= dt;
            if (timeLeftMs <= 0) {
                timeLeftMs = 0;
                endRun("time");
                return;
            }
        }

        var speedBefore = g.active.speed > 0;
        POWERUP_TYPES.forEach(function (type) {
            if (g.active[type] > 0) {
                g.active[type] = Math.max(0, g.active[type] - dt);
            }
        });
        if (speedBefore !== (g.active.speed > 0)) {
            recomputeSpeed(g);
        }

        g.powerups.forEach(function (p) {
            p.lifeMs -= dt;
            p.ageMs += dt;
        });
        g.powerups = g.powerups.filter(function (p) {
            return p.lifeMs > 0;
        });

        g.appleSpawnMs += dt;
        while (g.appleSpawnMs >= APPLE_SPAWN_EVERY_MS) {
            g.appleSpawnMs -= APPLE_SPAWN_EVERY_MS;
            if (g.apples.length < 3) {
                spawnApple(g);
            }
        }

        g.powerupSpawnMs += dt;
        while (g.powerupSpawnMs >= POWERUP_SPAWN_EVERY_MS) {
            g.powerupSpawnMs -= POWERUP_SPAWN_EVERY_MS;
            if (g.powerups.length < 2) {
                spawnPowerup(g);
            }
        }

        if (g.shieldFlashMs > 0) {
            g.shieldFlashMs = Math.max(0, g.shieldFlashMs - dt);
        }

        g.stepAccMs += dt;
        var steps = 0;
        while (g.stepAccMs >= g.stepIntervalMs && steps < 8 && !g.over) {
            g.stepAccMs -= g.stepIntervalMs;
            var stepTime = g.elapsedMs - g.stepAccMs;
            stepGame(stepTime);
            steps++;
        }
        if (g.stepAccMs > g.stepIntervalMs * 4) {
            g.stepAccMs = g.stepIntervalMs;
        }

        var dtSec = dt / 1000;
        g.particles.forEach(function (p) {
            p.x += p.vx * dtSec;
            p.y += p.vy * dtSec;
            p.life -= dtSec;
        });
        g.particles = g.particles.filter(function (p) {
            return p.life > 0;
        });
    }

    /* ---------- board drawing ---------- */

    var boardCanvas = boardRootCanvas;
    var boardCtx = boardCanvas.getContext("2d");
    if (!boardCtx) {
        return;
    }
    var boardBox = $("boardBox");
    var boardWrap = $("boardWrap");
    var boardCssSize = 300;
    var boardDpr = 1;

    function fitBoard() {
        var availW = boardWrap.clientWidth;
        var availH = boardWrap.clientHeight;
        if (!availW || !availH) {
            return;
        }
        // Leave room for the 1px border and the 2px kick ring on all sides.
        var size = Math.max(96, Math.floor(Math.min(availW, availH)) - 6);
        boardCssSize = size;
        boardBox.style.width = size + "px";
        boardBox.style.height = size + "px";
        boardCanvas.style.width = size + "px";
        boardCanvas.style.height = size + "px";

        var dpr = Math.min(3, window.devicePixelRatio || 1);
        boardDpr = dpr;
        var pixelSize = Math.round(size * dpr);
        if (boardCanvas.width !== pixelSize || boardCanvas.height !== pixelSize) {
            boardCanvas.width = pixelSize;
            boardCanvas.height = pixelSize;
        }
        drawBoard();
    }

    function drawAppleAt(ax, ay, s, golden) {
        var inset = Math.max(2, Math.round(s * 0.18));
        var size = Math.max(2, Math.round(s - inset * 2));
        var ix = Math.round(ax + inset);
        var iy = Math.round(ay + inset);

        boardCtx.fillStyle = golden ? colors.golden : colors.apple;
        boardCtx.fillRect(ix, iy, size, size);

        var shine = Math.max(2, Math.round(s * 0.12));
        var off = Math.max(1, Math.round(s * 0.06));
        boardCtx.fillStyle = golden ? colors.goldenShine : colors.appleShine;
        boardCtx.fillRect(ix + off, iy + off, shine, shine);

        if (golden) {
            boardCtx.strokeStyle = colors.goldenShine;
            boardCtx.lineWidth = 1;
            boardCtx.strokeRect(ix + 0.5, iy + 0.5, size - 1, size - 1);
        }

        var stem = Math.max(1, Math.round(s * 0.09));
        boardCtx.fillStyle = colors.beak;
        boardCtx.fillRect(
            Math.round(ax + s / 2 - stem / 2),
            iy - stem,
            stem,
            stem
        );
    }

    function drawGooseShape(segs, dir, s, alpha, isGhost, rainbowActive) {
        if (!segs.length) {
            return;
        }
        boardCtx.save();
        boardCtx.globalAlpha = alpha;

        var phase = rainbowActive && game && !reduceMotion
            ? Math.floor(game.elapsedMs / 160)
            : 0;

        for (var i = segs.length - 1; i >= 0; i--) {
            var head = i === 0;
            var inset = head
                ? Math.max(1, Math.round(s * 0.1))
                : Math.max(1, Math.round(s * 0.14));
            var px = Math.round(segs[i].x * s + inset);
            var py = Math.round(segs[i].y * s + inset);
            var size = Math.max(2, Math.round(s - inset * 2));

            if (isGhost) {
                boardCtx.fillStyle = colors.goose;
            } else if (rainbowActive) {
                boardCtx.fillStyle = colors.rainbow[(i + phase) % colors.rainbow.length];
            } else {
                boardCtx.fillStyle = colors.goose;
            }
            boardCtx.fillRect(px, py, size, size);

            boardCtx.strokeStyle = colors.gooseEdge;
            boardCtx.lineWidth = Math.max(1, s * (head ? 0.07 : 0.05));
            boardCtx.strokeRect(px + 0.5, py + 0.5, Math.max(1, size - 1), Math.max(1, size - 1));
        }

        var hx = segs[0].x * s + s / 2;
        var hy = segs[0].y * s + s / 2;
        var v = DIRS[dir] || DIRS.right;

        boardCtx.translate(hx, hy);
        boardCtx.rotate(v.angle);

        // Triangular beak pointing along local +x (direction of travel).
        boardCtx.fillStyle = colors.beak;
        boardCtx.beginPath();
        boardCtx.moveTo(s * 0.46, 0);
        boardCtx.lineTo(s * 0.16, -s * 0.17);
        boardCtx.lineTo(s * 0.16, s * 0.17);
        boardCtx.closePath();
        boardCtx.fill();

        // Square eyes positioned symmetrically behind the bill.
        var eye = Math.max(2, Math.round(s * 0.11));
        var eyeX = -s * 0.03 - eye / 2;
        boardCtx.fillStyle = colors.eye;
        boardCtx.fillRect(eyeX, -s * 0.22 - eye / 2, eye, eye);
        boardCtx.fillRect(eyeX, s * 0.22 - eye / 2, eye, eye);

        boardCtx.restore();

        if (!isGhost && game && game.active.shield > 0) {
            boardCtx.save();
            boardCtx.strokeStyle = colors.pwShield;
            boardCtx.lineWidth = Math.max(1.5, s * 0.07);
            boardCtx.strokeRect(
                segs[0].x * s + 1,
                segs[0].y * s + 1,
                Math.max(2, s - 2),
                Math.max(2, s - 2)
            );
            boardCtx.restore();
        }
    }

    function powerColor(type) {
        if (type === "speed") {
            return colors.pwSpeed;
        }
        if (type === "shield") {
            return colors.pwShield;
        }
        return colors.pwRainbow;
    }

    function drawPowerGlyph(cx, cy, size, type, color) {
        var box = size * 0.88;
        var x = cx - box / 2;
        var y = cy - box / 2;

        boardCtx.save();
        boardCtx.strokeStyle = color;
        boardCtx.fillStyle = color;
        boardCtx.lineWidth = Math.max(1.2, size * 0.08);
        boardCtx.strokeRect(x, y, box, box);

        if (type === "speed") {
            boardCtx.beginPath();
            boardCtx.moveTo(cx + size * 0.08, cy - size * 0.28);
            boardCtx.lineTo(cx - size * 0.2, cy + size * 0.03);
            boardCtx.lineTo(cx - size * 0.02, cy + size * 0.03);
            boardCtx.lineTo(cx - size * 0.08, cy + size * 0.28);
            boardCtx.lineTo(cx + size * 0.2, cy - size * 0.04);
            boardCtx.lineTo(cx + size * 0.02, cy - size * 0.04);
            boardCtx.closePath();
            boardCtx.fill();
        } else if (type === "shield") {
            var w = size * 0.24;
            var h = size * 0.26;
            boardCtx.lineWidth = Math.max(1.2, size * 0.09);
            boardCtx.beginPath();
            boardCtx.moveTo(cx - w, cy - h);
            boardCtx.lineTo(cx + w, cy - h);
            boardCtx.lineTo(cx + w, cy + h * 0.25);
            boardCtx.lineTo(cx, cy + h * 1.15);
            boardCtx.lineTo(cx - w, cy + h * 0.25);
            boardCtx.closePath();
            boardCtx.stroke();
        } else {
            var barW = size * 0.42;
            var barH = Math.max(1, Math.round(size * 0.09));
            var gap = Math.max(2, size * 0.15);
            boardCtx.fillRect(cx - barW / 2, cy - gap - barH / 2, barW, barH);
            boardCtx.fillRect(cx - barW / 2, cy - barH / 2, barW, barH);
            boardCtx.fillRect(cx - barW / 2, cy + gap - barH / 2, barW, barH);
        }

        boardCtx.restore();
    }

    function drawPowerups(g, s) {
        g.powerups.forEach(function (p) {
            var color = powerColor(p.type);
            var cx = (p.x + 0.5) * s;
            var cy = (p.y + 0.5) * s;
            var pulse = reduceMotion ? 1 : 0.86 + 0.14 * Math.sin(p.ageMs * 0.006);

            boardCtx.save();
            boardCtx.globalAlpha = pulse;
            drawPowerGlyph(cx, cy, s * 0.74, p.type, color);
            boardCtx.restore();

            var fraction = Math.max(0, Math.min(1, p.lifeMs / p.maxLifeMs));
            var barW = s * 0.56;
            var barH = Math.max(1.5, s * 0.08);
            var bx = cx - barW / 2;
            var by = (p.y + 1) * s - barH * 1.8;

            boardCtx.fillStyle = withAlpha(color, 0.25);
            boardCtx.fillRect(bx, by, barW, barH);
            boardCtx.fillStyle = color;
            boardCtx.fillRect(bx, by, barW * fraction, barH);
        });
    }

    function drawActivePowerupIndicators(g) {
        var x = 6;
        var y = 6;
        var shown = 0;

        POWERUP_TYPES.forEach(function (type) {
            if (g.active[type] <= 0) {
                return;
            }
            var fraction = Math.max(0, Math.min(1, g.active[type] / POWERUP_DURATION[type]));
            var color = powerColor(type);

            boardCtx.save();
            boardCtx.globalAlpha = 0.88;
            boardCtx.fillStyle = colors.surface;
            boardCtx.fillRect(x - 2, y - 2, 22, 26);
            boardCtx.restore();

            drawPowerGlyph(x + 9, y + 8, 17, type, color);
            boardCtx.fillStyle = withAlpha(color, 0.25);
            boardCtx.fillRect(x, y + 20, 18, 2);
            boardCtx.fillStyle = color;
            boardCtx.fillRect(x, y + 20, 18 * fraction, 2);

            x += 26;
            shown++;
        });

        if (g.shieldFlashMs > 0) {
            boardCtx.save();
            boardCtx.globalAlpha = (g.shieldFlashMs / 500) * 0.55;
            boardCtx.strokeStyle = colors.pwShield;
            boardCtx.lineWidth = 3;
            boardCtx.strokeRect(2, 2, boardCssSize - 4, boardCssSize - 4);
            boardCtx.restore();
        }

        return shown;
    }

    function drawParticles(g, s) {
        g.particles.forEach(function (p) {
            var size = Math.max(2, Math.round(s * 0.13));
            boardCtx.save();
            boardCtx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.85;
            boardCtx.fillStyle = colors[p.colorKey] || colors.accent;
            boardCtx.fillRect(
                Math.round(p.x * s - size / 2),
                Math.round(p.y * s - size / 2),
                size,
                size
            );
            boardCtx.restore();
        });
    }

    function getGhostSegments(g) {
        var ghost = g.ghost;
        if (!ghostOn || !ghost || ghost.done || !ghost.path.length) {
            return null;
        }

        var t = g.elapsedMs;
        while (
            ghost.cursor + 1 < ghost.path.length &&
            ghost.times[ghost.cursor + 1] <= t
        ) {
            ghost.cursor++;
        }

        var lastIndex = ghost.path.length - 1;
        if (t > ghost.times[lastIndex] + 2000) {
            ghost.done = true;
            return null;
        }

        var index = ghost.cursor;
        var len = Math.max(1, ghost.lengths[index] || 1);
        var segs = [];
        for (var k = 0; k < len && index - k >= 0; k++) {
            segs.push(ghost.path[index - k]);
        }

        var dir = ghost.dirs && ghost.dirs[index];
        if (!dir) {
            dir = "right";
            if (segs.length > 1) {
                var dx = segs[0].x - segs[1].x;
                var dy = segs[0].y - segs[1].y;
                if (dx > GRID / 2) {
                    dx -= GRID;
                }
                if (dx < -GRID / 2) {
                    dx += GRID;
                }
                if (dy > GRID / 2) {
                    dy -= GRID;
                }
                if (dy < -GRID / 2) {
                    dy += GRID;
                }
                dir = dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : dy < 0 ? "up" : "right";
            }
        }

        return { segs: segs, dir: dir };
    }

    function drawBoard() {
        if (!game || !boardCssSize) {
            return;
        }
        var dpr = boardDpr || 1;
        var w = boardCanvas.width / dpr;
        var h = boardCanvas.height / dpr;
        var s = w / GRID;

        boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Solid scheme surface keeps gameplay crisp over the ink canvas.
        boardCtx.fillStyle = colors.surface;
        boardCtx.fillRect(0, 0, w, h);

        boardCtx.strokeStyle = colors.grid;
        boardCtx.lineWidth = 1;
        boardCtx.beginPath();
        for (var i = 1; i < GRID; i++) {
            var pos = Math.round(i * s) + 0.5;
            boardCtx.moveTo(pos, 0);
            boardCtx.lineTo(pos, h);
            boardCtx.moveTo(0, pos);
            boardCtx.lineTo(w, pos);
        }
        boardCtx.stroke();

        if (mode === "wrapped") {
            boardCtx.save();
            boardCtx.strokeStyle = colors.wrap;
            boardCtx.lineWidth = 1.5;
            boardCtx.setLineDash([s * 0.35, s * 0.35]);
            boardCtx.strokeRect(3, 3, w - 6, h - 6);
            boardCtx.restore();
        }

        if (ghostOn) {
            var ghost = getGhostSegments(game);
            if (ghost) {
                drawGooseShape(ghost.segs, ghost.dir, s, 0.28, true, false);
            }
        }

        drawPowerups(game, s);

        game.apples.forEach(function (apple) {
            drawAppleAt(apple.x * s, apple.y * s, s, apple.golden);
        });

        drawGooseShape(
            game.goose,
            game.dir,
            s,
            1,
            false,
            game.active.rainbow > 0
        );
        drawParticles(game, s);
        drawActivePowerupIndicators(game);
    }

    /* ---------- run lifecycle, HUD & beat pulse ---------- */

    var game = null;
    var paused = false;
    var runOver = false;
    var timeLeftMs = TIME_LIMIT_MS;
    var result = { score: 0, neck: 1 };
    var lastFrame = 0;
    var kickCount = 0;
    var visualBeatNext = 0;
    var visualBeatFromAudio = false;
    var shareNoteTimer = 0;

    function updateHud() {
        if (!game) {
            return;
        }
        setText($("scoreVal"), game.score);
        setText($("hudBest"), Math.max(highScores[mode] || 0, game.score));
        setText($("neckVal"), game.goose.length);
        $("timeMetric").hidden = mode !== "timed";
        setText($("timeVal"), Math.max(0, Math.ceil(timeLeftMs / 1000)));
    }

    function triggerBeatPulse() {
        kickCount++;
        var cls = kickCount % 2 === 0 ? "kick-a" : "kick-b";
        boardBox.classList.remove("kick-a", "kick-b");
        $("scoreMetric").classList.remove("kick-a", "kick-b");
        void boardBox.offsetWidth;
        boardBox.classList.add(cls);
        $("scoreMetric").classList.add(cls);
    }

    var beatPulseRunning = false;

    function stopBeatPulse() {
        if (beatPulseRunning) {
            boardBox.classList.remove("kick-a", "kick-b");
            $("scoreMetric").classList.remove("kick-a", "kick-b");
            beatPulseRunning = false;
        }
        visualBeatFromAudio = false;
        visualBeatNext = 0;
    }

    function updateVisualBeat(now) {
        var active = Boolean(
            musicOn &&
            screen === "play" &&
            game &&
            !paused &&
            !runOver &&
            !document.hidden &&
            boardCssSize
        );
        if (!active) {
            stopBeatPulse();
            return;
        }

        beatPulseRunning = true;
        if (musicIsAudible()) {
            visualBeatFromAudio = true;
            var due = false;
            while (beat.kickTimes.length && audioCtx.currentTime >= beat.kickTimes[0]) {
                beat.kickTimes.shift();
                due = true;
            }
            if (due) {
                triggerBeatPulse();
            }
            return;
        }

        if (visualBeatFromAudio || !visualBeatNext) {
            visualBeatFromAudio = false;
            visualBeatNext = now + 40;
        }

        var guard = 0;
        while (now >= visualBeatNext && guard < 2) {
            triggerBeatPulse();
            visualBeatNext += KICK_INTERVAL_MS;
            guard++;
        }
        if (now - visualBeatNext > KICK_INTERVAL_MS) {
            visualBeatNext = now + KICK_INTERVAL_MS;
        }
    }

    function startRun() {
        refreshHighScores();
        game = makeGame();
        paused = false;
        runOver = false;
        timeLeftMs = TIME_LIMIT_MS;
        swipe = null;
        $("paused").hidden = true;
        $("shareNote").textContent = "";
        window.clearTimeout(shareNoteTimer);

        syncPauseButton();
        showView("play");
        fitBoard();
        updateHud();
        drawBoard();

        visualBeatNext = performance.now() + 60;
        visualBeatFromAudio = false;
        lastFrame = performance.now();

        try {
            boardCanvas.focus({ preventScroll: true });
        } catch (error) {
            boardCanvas.focus();
        }
        syncMusic();
    }

    function endRun(reason) {
        if (runOver || !game) {
            return;
        }
        runOver = true;
        game.over = true;
        paused = false;
        syncPauseButton();

        result = {
            score: game.score,
            neck: game.goose.length
        };

        var summary = commitRun(result.score, game);
        highScores[mode] = summary.best;

        setText($("overLabel"), reason === "time" ? "time's up" : "game over");
        setText($("finalScore"), result.score);
        setText(
            $("overLine"),
            "neck " + result.neck +
                " · best " + summary.best +
                " · streak " + summary.streak
        );
        $("shareNote").textContent = "";

        var text = "I scored " + result.score +
            " in Goose Game (" + mode + ") with a neck of " + result.neck + ".";
        var site = "https://applegeese.com/";
        $("xLink").setAttribute(
            "href",
            "https://twitter.com/intent/tweet?text=" + encodeURIComponent(text + " " + site)
        );
        $("bskyLink").setAttribute(
            "href",
            "https://bsky.app/intent/compose?text=" + encodeURIComponent(text + "\n\n" + site)
        );

        drawBoard();
        playSfx("over");
        showView("over");

        try {
            $("againBtn").focus({ preventScroll: true });
        } catch (error) {
            // Focus is a progressive enhancement.
        }
    }

    function setPaused(value, automatic) {
        if (screen !== "play" || !game || runOver || paused === value) {
            return;
        }
        paused = value;
        $("paused").hidden = !paused;
        setText(
            $("pauseHint"),
            coarsePointerQuery.matches
                ? "tap the board to resume"
                : "space to resume"
        );
        game.queue = [];
        swipe = null;
        syncPauseButton();
        if (paused && !automatic) {
            playSfx("pause");
        }
        syncMusic();
    }

    /* ---------- sharing ---------- */

    function shareText() {
        return "I scored " + result.score +
            " in Goose Game (" + mode + ") with a neck of " + result.neck + ".";
    }

    function flashShareNote(message) {
        window.clearTimeout(shareNoteTimer);
        $("shareNote").textContent = message;
        shareNoteTimer = window.setTimeout(function () {
            $("shareNote").textContent = "";
        }, 2400);
    }

    function nativeShare() {
        var url = "https://applegeese.com/";
        if (navigator.share) {
            navigator.share({
                title: "Goose Game — AppleGeese",
                text: shareText(),
                url: url
            }).catch(function () {});
            return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(shareText() + " " + url).then(function () {
                flashShareNote("copied");
            }).catch(function () {
                flashShareNote("applegeese.com");
            });
        } else {
            flashShareNote("applegeese.com");
        }
    }

    /* ---------- input & events ---------- */

    var swipe = null;

    boardWrap.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) {
            return;
        }
        if (swipe) {
            return;
        }
        swipe = {
            id: e.pointerId,
            originX: e.clientX,
            originY: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            startedAt: performance.now(),
            steered: false
        };
        try {
            boardWrap.setPointerCapture(e.pointerId);
        } catch (error) {
            // Pointer capture is optional.
        }
    });

    boardWrap.addEventListener("pointermove", function (e) {
        if (!swipe || e.pointerId !== swipe.id) {
            return;
        }
        var dx = e.clientX - swipe.originX;
        var dy = e.clientY - swipe.originY;
        if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) {
            return;
        }
        if (!paused && !runOver) {
            turn(Math.abs(dx) > Math.abs(dy)
                ? (dx > 0 ? "right" : "left")
                : (dy > 0 ? "down" : "up"));
        }
        swipe.originX = e.clientX;
        swipe.originY = e.clientY;
        swipe.steered = true;
    });

    boardWrap.addEventListener("pointerup", function (e) {
        if (!swipe || e.pointerId !== swipe.id) {
            return;
        }
        var current = swipe;
        swipe = null;
        try {
            boardWrap.releasePointerCapture(e.pointerId);
        } catch (error) {
            // Already released.
        }
        var travelled = Math.hypot(
            e.clientX - current.startX,
            e.clientY - current.startY
        );
        var elapsed = performance.now() - current.startedAt;
        if (
            !current.steered &&
            travelled < TAP_MAX_DISTANCE &&
            elapsed < TAP_MAX_DURATION &&
            !runOver
        ) {
            setPaused(!paused);
        }
    });

    boardWrap.addEventListener("pointercancel", function (e) {
        if (swipe && e.pointerId === swipe.id) {
            swipe = null;
        }
    });

    window.addEventListener("keydown", function (e) {
        if (e.metaKey || e.ctrlKey || e.altKey) {
            return;
        }
        var key = e.key;
        var lower = key.length === 1 ? key.toLowerCase() : key;
        var map = {
            ArrowUp: "up",
            ArrowDown: "down",
            ArrowLeft: "left",
            ArrowRight: "right",
            w: "up",
            s: "down",
            a: "left",
            d: "right"
        };

        if (screen === "play") {
            if (key === " " || e.code === "Space") {
                e.preventDefault();
                if (!e.repeat) {
                    setPaused(!paused);
                }
                return;
            }
            if (map[key] || map[lower]) {
                e.preventDefault();
                if (!paused) {
                    turn(map[key] || map[lower]);
                }
            }
            return;
        }

        if (key === "Enter" && !e.repeat) {
            var tag = e.target && e.target.tagName;
            var isInteractive = tag === "BUTTON" || tag === "A" || tag === "INPUT";
            if (!isInteractive && (screen === "menu" || screen === "over")) {
                e.preventDefault();
                startRun();
            }
        }
    });

    var suspendTimer = 0;
    function suspendAudioSoon() {
        window.clearTimeout(suspendTimer);
        suspendTimer = window.setTimeout(function () {
            if (document.hidden && audioCtx && audioCtx.state === "running") {
                audioCtx.suspend().catch(function () {});
            }
        }, 140);
    }

    document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
            if (screen === "play" && !paused && !runOver) {
                setPaused(true, true);
            }
            stopSequencer();
            suspendAudioSoon();
        } else {
            window.clearTimeout(suspendTimer);
            refreshHighScores();
            if (screen === "menu") {
                refreshMenu();
            }
            lastFrame = performance.now();
            syncMusic();
        }
    });

    window.addEventListener("pagehide", function () {
        stopSequencer();
        if (audioCtx && audioCtx.state === "running") {
            audioCtx.suspend().catch(function () {});
        }
    });

    var resizeQueued = false;
    function queueResize() {
        if (resizeQueued) {
            return;
        }
        resizeQueued = true;
        window.requestAnimationFrame(function () {
            resizeQueued = false;
            fitInk();
            paintInk(performance.now());
            fitBoard();
        });
    }

    window.addEventListener("resize", queueResize);
    window.addEventListener("orientationchange", queueResize);
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", queueResize);
    }
    if (window.ResizeObserver) {
        new window.ResizeObserver(queueResize).observe(boardWrap);
    }

    var motionListener = function (e) {
        reduceMotion = e.matches;
        inkDirty = true;
        paintInk(performance.now());
        drawBoard();
    };
    if (reduceMotionQuery.addEventListener) {
        reduceMotionQuery.addEventListener("change", motionListener);
    } else if (reduceMotionQuery.addListener) {
        reduceMotionQuery.addListener(motionListener);
    }

    /* ---------- main frame loop ---------- */

    function frame(now) {
        var rawDt = lastFrame ? Math.min(1000, Math.max(0, now - lastFrame)) : 16.7;
        lastFrame = now;

        if (reduceMotion) {
            if (inkDirty || blooms.length) {
                var active = paintInk(now);
                inkDirty = active;
            }
        } else if (inkDirty || now - lastInkPaint >= 30) {
            paintInk(now);
            inkDirty = false;
        }

        updateVisualBeat(now);

        if (screen === "play" && game) {
            if (!paused && !runOver && !document.hidden) {
                updatePlaying(rawDt);
                drawBoard();
            }
            updateHud();
        }

        window.requestAnimationFrame(frame);
    }

    /* ---------- wiring ---------- */

    document.querySelectorAll(".goose-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
            honkGoose(btn);
        });
    });

    $("appleBtn").addEventListener("click", feedApple);
    $("pill").addEventListener("click", function () {
        if (screen === "opening" && !leavingOpening) {
            showView("menu");
        }
    });

    document.querySelectorAll("[data-go]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var target = btn.getAttribute("data-go");
            if (!views[target]) {
                return;
            }
            if (target !== "play" && target !== "over") {
                game = null;
                paused = false;
                runOver = false;
            }
            showView(target);
        });
    });

    document.querySelectorAll("[data-cycle-scheme]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var next = SCHEME_ORDER[
                (SCHEME_ORDER.indexOf(scheme) + 1) % SCHEME_ORDER.length
            ];
            applyScheme(next);
        });
    });

    document.querySelectorAll(".tab").forEach(function (tab) {
        tab.addEventListener("click", function () {
            var nextMode = tab.getAttribute("data-mode");
            if (MODES[nextMode]) {
                mode = nextMode;
                refreshMenu();
            }
        });
    });

    $("playBtn").addEventListener("click", startRun);
    $("againBtn").addEventListener("click", startRun);
    $("menuLink").addEventListener("click", function (e) {
        e.preventDefault();
        showView("menu");
    });
    $("pauseBtn").addEventListener("click", function () {
        setPaused(!paused);
    });

    $("ghostToggle").addEventListener("click", function () {
        ghostOn = !ghostOn;
        store.set("gooseGameGhost", String(ghostOn));
        syncToggles();
    });
    $("musicToggle").addEventListener("click", toggleMusic);
    $("hudMusic").addEventListener("click", toggleMusic);
    $("sfxToggle").addEventListener("click", toggleSfx);
    $("hudSfx").addEventListener("click", toggleSfx);

    $("shareBtn").addEventListener("click", nativeShare);

    refreshHighScores();
    fitInk();
    applyScheme(scheme);
    syncToggles();
    installAudioUnlock();
    showView("opening");
    paintInk(performance.now());
    window.requestAnimationFrame(frame);
})();
