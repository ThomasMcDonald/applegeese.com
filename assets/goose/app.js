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
    var DIR_QUEUE_MAX = 2;
    var TURN_GRACE_MS = 90;
    var RESTART_LOCKOUT_MS = 250;
    var COMBO_WINDOW_MS = 4000;
    var SHARE_ORIGIN = "https://applegeese.com/";

    var SCHEME_ORDER = ["blood", "rosepine", "dawn", "paper", "catppuccin", "gruvbox", "tokyonight"];
    var SCHEME_LABEL = {
        blood: "Blood",
        rosepine: "Rosé Pine",
        dawn: "Rosé Pine Dawn",
        paper: "Paper",
        catppuccin: "Catppuccin Mocha",
        gruvbox: "Gruvbox",
        tokyonight: "Tokyo Night"
    };
    var SCHEME_SHORT = {
        blood: "blood",
        rosepine: "rosé pine",
        dawn: "dawn",
        paper: "paper",
        catppuccin: "catppuccin",
        gruvbox: "gruvbox",
        tokyonight: "tokyo night"
    };
    var SCHEME_GROUND = {
        blood: "#0a0a0a",
        rosepine: "#191724",
        dawn: "#faf4ed",
        paper: "#f4f2ef",
        catppuccin: "#1e1e2e",
        gruvbox: "#282828",
        tokyonight: "#1a1b26"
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
        paper: "paper",
        catppuccin: "catppuccin",
        "catppuccin mocha": "catppuccin",
        "catppuccin-mocha": "catppuccin",
        mocha: "catppuccin",
        gruvbox: "gruvbox",
        tokyonight: "tokyonight",
        "tokyo night": "tokyonight",
        "tokyo-night": "tokyonight"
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
        },
        catppuccin: {
            plumes: [
                "203, 166, 247",
                "243, 139, 168",
                "137, 180, 250",
                "203, 166, 247",
                "137, 180, 250"
            ],
            glow: "203, 166, 247",
            ring: "137, 180, 250",
            base: 0.24,
            pulse: 0.2
        },
        gruvbox: {
            plumes: [
                "254, 128, 25",
                "251, 73, 52",
                "250, 189, 47",
                "254, 128, 25",
                "251, 73, 52"
            ],
            glow: "254, 128, 25",
            ring: "250, 189, 47",
            base: 0.22,
            pulse: 0.2
        },
        tokyonight: {
            plumes: [
                "122, 162, 247",
                "187, 154, 247",
                "247, 118, 142",
                "122, 162, 247",
                "187, 154, 247"
            ],
            glow: "122, 162, 247",
            ring: "187, 154, 247",
            base: 0.24,
            pulse: 0.2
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
        },
        daily: {
            hint: "seeded orchard · walls end the run",
            highKey: "gooseGameDailyBest",
            todayKey: "gooseGameDailyToday"
        }
    };

    var DAILY_ANCHOR_UTC = Date.UTC(2026, 11, 28);
    var DAILY_BEST_PREFIX = "gooseGameDailyBest_";
    var DAILY_GHOST_PREFIX = "gooseGameDailyGhost_";
    var DAILY_DONE_KEY = "gooseGameDailyCompleted";
    var BEST_GHOST_PREFIX = "gooseGameBestGhost_";
    var MAX_GHOST_BYTES = 400;
    var HONK_COOLDOWN_MS = 450;

    var STYLE_ORDER = ["classic", "hollow", "stripe", "crown"];
    var STYLE_META = {
        classic: { label: "classic", condition: "" },
        hollow: { label: "hollow", condition: "neck 15" },
        stripe: { label: "stripe", condition: "×3 combo" },
        crown: { label: "crown", condition: "beat target/ghost" }
    };

    var GHOST_DIR_INDEX = { up: 0, right: 1, down: 2, left: 3 };
    var GHOST_INDEX_DIR = ["up", "right", "down", "left"];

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
    var dailyDay = utcDayKey(0);
    var linkGhostData = null;
    var linkGhostDay = null;
    var linkGhostBeat = null;
    var lastHonkAtMs = -10000;
    var challengeTarget = null;
    var lastRunBeatTarget = false;
    var targetBeatAnnounced = false;
    var ghostOn = store.get("gooseGameGhost", "false") === "true";
    var padOn = store.get("gooseGamePad", "false") === "true";
    var gameOverShownAt = 0;
    var musicOn = store.get("applegeeseMusic", "false") === "true";
    var sfxOn = store.get("applegeeseSfx", "true") === "true";
    var screen = "opening";

    (function readChallengeParams() {
        try {
            var params = new URLSearchParams(window.location.search);
            var m = params.get("mode");
            var rawDay = params.get("day");
            var hasValidDay = rawDay !== null && isValidDayString(rawDay);
            if (hasValidDay) {
                dailyDay = rawDay;
            }
            if (m && Object.prototype.hasOwnProperty.call(MODES, m)) {
                mode = m;
            } else if (hasValidDay) {
                mode = "daily";
            }
            var rawBeat = params.get("beat");
            if (rawBeat !== null && /^\d+$/.test(rawBeat)) {
                var parsedBeat = Number(rawBeat);
                if (
                    isFinite(parsedBeat) &&
                    Math.floor(parsedBeat) === parsedBeat &&
                    parsedBeat > 0 &&
                    parsedBeat <= 9007199254740991
                ) {
                    challengeTarget = parsedBeat;
                }
            }
            if (mode === "daily") {
                var rawGhost = params.get("ghost");
                if (rawGhost) {
                    var decodedGhost = decodeGhostToken(rawGhost);
                    if (decodedGhost) {
                        linkGhostData = decodedGhost;
                        linkGhostDay = dailyDay;
                        linkGhostBeat = challengeTarget;
                        ghostOn = true;
                        store.set("gooseGameGhost", "true");
                    }
                }
            }
        } catch (error) {
            // Ignore malformed query strings.
        }
    })();

    var colors = {};
    var highScores = {
        classic: 0,
        wrapped: 0,
        timed: 0,
        daily: 0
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

    function mulberry32(seed) {
        var a = seed >>> 0;
        return function () {
            a = (a + 0x6d2b79f5) | 0;
            var t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function nextRandom(g) {
        if (g.rng) {
            return g.rng();
        }
        return mulberry32(g.rngState)();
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

    function isValidDayString(value) {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }
        var d = new Date(value + "T00:00:00Z");
        return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
    }

    function dailyNumberForDay(day) {
        var ts = Date.parse(day + "T00:00:00Z");
        return Math.floor((ts - DAILY_ANCHOR_UTC) / 86400000) + 1;
    }

    function dailySubtitleText(day) {
        var months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
        var parts = day.split("-");
        var monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
        var dayNum = parseInt(parts[2], 10) || 1;
        return "daily #" + dailyNumberForDay(day) + " · " +
            months[monthIdx] + " " + String(dayNum).padStart(2, "0");
    }

    function dailyBestKey(day) {
        return DAILY_BEST_PREFIX + day;
    }

    function modeHighKey(targetMode) {
        return targetMode === "daily"
            ? dailyBestKey(dailyDay)
            : MODES[targetMode].highKey;
    }

    function modeTodayKey(targetMode) {
        return targetMode === "daily"
            ? "gooseGameDailyToday_" + dailyDay
            : MODES[targetMode].todayKey;
    }

    function readDailyCompleted() {
        try {
            var raw = store.get(DAILY_DONE_KEY, "{}");
            var parsed = JSON.parse(raw);
            return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        } catch (error) {
            return {};
        }
    }

    function dailyStreakInfo() {
        var done = readDailyCompleted();
        var todayDone = Boolean(done[utcDayKey(0)]);
        var startOffset = todayDone ? 0 : -1;
        var count = 0;
        while (count < 500 && done[utcDayKey(startOffset - count)]) {
            count++;
        }
        return { count: count, todayDone: todayDone, map: done };
    }

    function renderDailyStrip() {
        var info = dailyStreakInfo();
        var dotsEl = $("dailyDots");
        dotsEl.replaceChildren();
        for (var offset = -6; offset <= 0; offset++) {
            var day = utcDayKey(offset);
            var isDone = Boolean(info.map[day]);
            var dot = document.createElement("span");
            dot.className = "daily-dot" + (isDone ? " done" : "") +
                (offset === 0 && !isDone ? " today-pulse" : "");
            dot.setAttribute("aria-hidden", "true");
            dot.title = day + (isDone ? " · completed" : " · unplayed");
            dotsEl.appendChild(dot);
        }
        setText($("dailyStreakLabel"), info.count + "d streak");
        $("dailyDots").setAttribute(
            "aria-label",
            "Last 7 UTC days: " + info.count + " day streak"
        );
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

        document.querySelectorAll("[data-palette-trigger]").forEach(function (btn) {
            btn.innerHTML = ICON.palette;
            btn.setAttribute("aria-label", "Colour scheme: " + SCHEME_LABEL[scheme]);
            btn.setAttribute("title", "Colour scheme: " + SCHEME_LABEL[scheme]);
        });
        syncSchemeMenuChecks();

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

    /* ---------- palette dropdown ---------- */

    var schemeMenuOpen = false;
    var lastPaletteTrigger = null;

    function buildSchemeMenu() {
        var menuEl = $("schemeMenu");
        menuEl.replaceChildren();
        SCHEME_ORDER.forEach(function (id) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "scheme-option dropdown-option";
            btn.id = "schemeOpt-" + id;
            btn.setAttribute("role", "menuitemradio");
            btn.setAttribute("data-scheme-id", id);
            btn.setAttribute("aria-checked", id === scheme ? "true" : "false");

            var sw = document.createElement("span");
            sw.className = "scheme-swatch sw-" + id;
            sw.setAttribute("aria-hidden", "true");

            var label = document.createElement("span");
            label.className = "scheme-option-label";
            label.textContent = SCHEME_SHORT[id];

            var check = document.createElement("span");
            check.className = "scheme-check";
            check.setAttribute("aria-hidden", "true");
            check.textContent = id === scheme ? "✓" : "";

            btn.appendChild(sw);
            btn.appendChild(label);
            btn.appendChild(check);

            btn.addEventListener("click", function () {
                applyScheme(id);
                closeSchemeMenu(true);
            });
            menuEl.appendChild(btn);
        });
        syncSchemeMenuChecks();
    }

    function syncSchemeMenuChecks() {
        var menuEl = $("schemeMenu");
        if (!menuEl) {
            return;
        }
        menuEl.querySelectorAll(".scheme-option").forEach(function (btn) {
            var active = btn.getAttribute("data-scheme-id") === scheme;
            btn.setAttribute("aria-checked", active ? "true" : "false");
            btn.classList.toggle("active", active);
            var check = btn.querySelector(".scheme-check");
            if (check) {
                check.textContent = active ? "✓" : "";
            }
        });
    }

    function positionSchemeMenu(trigger) {
        var menuEl = $("schemeMenu");
        var appRect = appEl.getBoundingClientRect();
        var rect = trigger.getBoundingClientRect();
        var menuW = menuEl.offsetWidth || 188;
        var menuH = menuEl.offsetHeight || 266;
        var left = Math.round(rect.right - appRect.left - menuW);
        left = Math.max(8, Math.min(appEl.clientWidth - menuW - 8, left));
        var top = Math.round(rect.bottom - appRect.top + 6);
        if (top + menuH > appEl.clientHeight - 8) {
            top = Math.max(8, Math.round(rect.top - appRect.top - menuH - 6));
        }
        menuEl.style.left = left + "px";
        menuEl.style.top = top + "px";
    }

    function openSchemeMenu(trigger) {
        var menuEl = $("schemeMenu");
        closeStyleMenu(false);
        lastPaletteTrigger = trigger;
        syncSchemeMenuChecks();
        schemeMenuOpen = true;
        menuEl.hidden = false;
        positionSchemeMenu(trigger);

        document.querySelectorAll("[data-palette-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-expanded", btn === trigger ? "true" : "false");
        });

        if (screen === "play" && game && !paused && !runOver) {
            setPaused(true);
        }

        var activeOpt = menuEl.querySelector('[data-scheme-id="' + scheme + '"]') ||
            menuEl.querySelector(".scheme-option");
        if (activeOpt) {
            try {
                activeOpt.focus({ preventScroll: true });
            } catch (error) {
                activeOpt.focus();
            }
        }
    }

    function closeSchemeMenu(restoreFocus) {
        var menuEl = $("schemeMenu");
        var wasOpen = schemeMenuOpen;
        schemeMenuOpen = false;
        if (menuEl) {
            menuEl.hidden = true;
        }
        document.querySelectorAll("[data-palette-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-expanded", "false");
        });
        if (
            restoreFocus &&
            wasOpen &&
            lastPaletteTrigger &&
            lastPaletteTrigger.getClientRects().length > 0
        ) {
            try {
                lastPaletteTrigger.focus({ preventScroll: true });
            } catch (error) {
                lastPaletteTrigger.focus();
            }
        }
    }

    function toggleSchemeMenu(trigger) {
        if (schemeMenuOpen && lastPaletteTrigger === trigger) {
            closeSchemeMenu(true);
        } else {
            openSchemeMenu(trigger);
        }
    }

    /* ---------- goose styles & style dropdown ---------- */

    function loadUnlockedStyles() {
        var list = ["classic"];
        try {
            var raw = JSON.parse(store.get("gooseGameUnlockedStyles", "[]"));
            if (Array.isArray(raw)) {
                raw.forEach(function (id) {
                    if (STYLE_ORDER.indexOf(id) >= 0 && list.indexOf(id) < 0) {
                        list.push(id);
                    }
                });
            }
        } catch (error) {
            // Default to classic only.
        }
        list.sort(function (a, b) { return STYLE_ORDER.indexOf(a) - STYLE_ORDER.indexOf(b); });
        return list;
    }

    var unlockedStyles = loadUnlockedStyles();
    var selectedStyle = (function () {
        var saved = store.get("gooseGameStyle", "classic");
        return STYLE_ORDER.indexOf(saved) >= 0 && unlockedStyles.indexOf(saved) >= 0
            ? saved
            : "classic";
    })();
    var styleMenuOpen = false;
    var lastStyleTrigger = null;

    function isStyleUnlocked(id) {
        return unlockedStyles.indexOf(id) >= 0;
    }

    function saveStyles() {
        store.set("gooseGameUnlockedStyles", JSON.stringify(unlockedStyles));
        store.set("gooseGameStyle", selectedStyle);
    }

    function unlockStyle(id) {
        if (STYLE_ORDER.indexOf(id) < 0 || isStyleUnlocked(id)) {
            return false;
        }
        unlockedStyles.push(id);
        unlockedStyles.sort(function (a, b) { return STYLE_ORDER.indexOf(a) - STYLE_ORDER.indexOf(b); });
        saveStyles();
        if (game && Array.isArray(game.newUnlocks) && game.newUnlocks.indexOf(id) < 0) {
            game.newUnlocks.push(id);
        }
        syncStyleMenu();
        return true;
    }

    function buildStyleMenu() {
        var menuEl = $("styleMenu");
        if (!menuEl) {
            return;
        }
        menuEl.replaceChildren();
        STYLE_ORDER.forEach(function (id) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "style-option dropdown-option";
            btn.id = "styleOpt-" + id;
            btn.setAttribute("role", "menuitemradio");
            btn.setAttribute("data-style-id", id);

            var mini = document.createElement("span");
            mini.className = "style-mini style-preview-" + id;
            mini.setAttribute("aria-hidden", "true");

            var label = document.createElement("span");
            label.className = "style-option-label";
            label.textContent = STYLE_META[id].label;

            var cond = document.createElement("span");
            cond.className = "style-condition";

            var check = document.createElement("span");
            check.className = "style-check";
            check.setAttribute("aria-hidden", "true");

            btn.appendChild(mini);
            btn.appendChild(label);
            btn.appendChild(cond);
            btn.appendChild(check);

            btn.addEventListener("click", function () {
                if (!isStyleUnlocked(id)) {
                    return;
                }
                selectedStyle = id;
                saveStyles();
                syncStyleMenu();
                closeStyleMenu(true);
                if (game) {
                    drawBoard();
                }
            });
            menuEl.appendChild(btn);
        });
        syncStyleMenu();
    }

    function syncStyleMenu() {
        var menuEl = $("styleMenu");
        if (menuEl) {
            menuEl.querySelectorAll(".style-option").forEach(function (btn) {
                var id = btn.getAttribute("data-style-id");
                var unlocked = isStyleUnlocked(id);
                var selected = selectedStyle === id;
                btn.setAttribute("aria-checked", selected ? "true" : "false");
                btn.setAttribute("aria-disabled", unlocked ? "false" : "true");
                btn.classList.toggle("locked", !unlocked);
                btn.classList.toggle("active", selected);
                var cond = btn.querySelector(".style-condition");
                var check = btn.querySelector(".style-check");
                if (cond) {
                    cond.textContent = unlocked ? "" : STYLE_META[id].condition;
                }
                if (check) {
                    check.textContent = selected ? "✓" : "";
                }
            });
        }

        document.querySelectorAll("[data-style-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-label", "Goose style: " + STYLE_META[selectedStyle].label);
            btn.setAttribute("title", "Goose style: " + STYLE_META[selectedStyle].label);
            var dots = btn.querySelectorAll(".style-dots i");
            STYLE_ORDER.forEach(function (id, idx) {
                if (!dots[idx]) {
                    return;
                }
                var cls = "";
                if (isStyleUnlocked(id)) {
                    cls += " unlocked";
                }
                if (selectedStyle === id) {
                    cls += " selected";
                }
                dots[idx].className = cls.trim();
            });
        });
    }

    function positionStyleMenu(trigger) {
        var menuEl = $("styleMenu");
        var appRect = appEl.getBoundingClientRect();
        var rect = trigger.getBoundingClientRect();
        var menuW = menuEl.offsetWidth || 226;
        var menuH = menuEl.offsetHeight || 158;
        var left = Math.round(rect.right - appRect.left - menuW);
        left = Math.max(8, Math.min(appEl.clientWidth - menuW - 8, left));
        var top = Math.round(rect.bottom - appRect.top + 6);
        if (top + menuH > appEl.clientHeight - 8) {
            top = Math.max(8, Math.round(rect.top - appRect.top - menuH - 6));
        }
        menuEl.style.left = left + "px";
        menuEl.style.top = top + "px";
    }

    function openStyleMenu(trigger) {
        var menuEl = $("styleMenu");
        closeSchemeMenu(false);
        lastStyleTrigger = trigger;
        syncStyleMenu();
        styleMenuOpen = true;
        menuEl.hidden = false;
        positionStyleMenu(trigger);

        document.querySelectorAll("[data-style-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-expanded", btn === trigger ? "true" : "false");
        });

        if (screen === "play" && game && !paused && !runOver) {
            setPaused(true);
        }

        var activeOpt = menuEl.querySelector('[data-style-id="' + selectedStyle + '"]') ||
            menuEl.querySelector(".style-option");
        if (activeOpt) {
            try {
                activeOpt.focus({ preventScroll: true });
            } catch (error) {
                activeOpt.focus();
            }
        }
    }

    function closeStyleMenu(restoreFocus) {
        var menuEl = $("styleMenu");
        var wasOpen = styleMenuOpen;
        styleMenuOpen = false;
        if (menuEl) {
            menuEl.hidden = true;
        }
        document.querySelectorAll("[data-style-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-expanded", "false");
        });
        if (
            restoreFocus &&
            wasOpen &&
            lastStyleTrigger &&
            lastStyleTrigger.getClientRects().length > 0
        ) {
            try {
                lastStyleTrigger.focus({ preventScroll: true });
            } catch (error) {
                lastStyleTrigger.focus();
            }
        }
    }

    function toggleStyleMenu(trigger) {
        if (styleMenuOpen && lastStyleTrigger === trigger) {
            closeStyleMenu(true);
        } else {
            openStyleMenu(trigger);
        }
    }

    function anyDropdownOpen() {
        return schemeMenuOpen || styleMenuOpen;
    }

    function activeDropdownEl() {
        if (schemeMenuOpen) {
            return $("schemeMenu");
        }
        if (styleMenuOpen) {
            return $("styleMenu");
        }
        return null;
    }

    function focusDropdownOption(offset, menuEl) {
        if (!menuEl) {
            return;
        }
        var options = Array.prototype.slice.call(menuEl.querySelectorAll(".dropdown-option"));
        if (!options.length) {
            return;
        }
        var idx = options.indexOf(document.activeElement);
        if (offset === "first") {
            idx = 0;
        } else if (offset === "last") {
            idx = options.length - 1;
        } else if (idx < 0) {
            idx = 0;
        } else {
            idx = (idx + offset + options.length) % options.length;
        }
        try {
            options[idx].focus({ preventScroll: true });
        } catch (error) {
            options[idx].focus();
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

            if (!q.soft) {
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
            }
        });

        lastInkPaint = now;
        return blooms.length > 0;
    }

    function addBloomAt(x, y, strength, soft) {
        blooms.push({
            x: x,
            y: y,
            t0: performance.now(),
            strength: strength || 1,
            soft: Boolean(soft)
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
    var limiterNode = null;
    var masterGainNode = null;
    var hatFilterNode = null;
    var bassFilterBus = null;
    var leadFilterBus = null;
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
                try {
                    audioCtx = new Ctx({ latencyHint: "playback" });
                } catch (optError) {
                    audioCtx = new Ctx();
                }

                // Shared master limiter so overlapping kick, bass, hats and SFX never clip.
                limiterNode = audioCtx.createDynamicsCompressor();
                limiterNode.threshold.value = -12;
                limiterNode.knee.value = 18;
                limiterNode.ratio.value = 6;
                limiterNode.attack.value = 0.005;
                limiterNode.release.value = 0.15;

                masterGainNode = audioCtx.createGain();
                masterGainNode.gain.value = 0.8;

                sfxBus = audioCtx.createGain();
                sfxBus.gain.value = 0.9;
                sfxBus.connect(limiterNode);

                musicBus = audioCtx.createGain();
                musicBus.gain.value = 0;
                musicBus.connect(limiterNode);

                limiterNode.connect(masterGainNode);
                masterGainNode.connect(audioCtx.destination);

                // Shared filter nodes reused across notes (zero per-16th filter allocation/disconnect).
                hatFilterNode = audioCtx.createBiquadFilter();
                hatFilterNode.type = "highpass";
                hatFilterNode.frequency.value = 7600;
                hatFilterNode.connect(musicBus);

                bassFilterBus = audioCtx.createBiquadFilter();
                bassFilterBus.type = "lowpass";
                bassFilterBus.frequency.value = 680;
                bassFilterBus.connect(musicBus);

                leadFilterBus = audioCtx.createBiquadFilter();
                leadFilterBus.type = "lowpass";
                leadFilterBus.frequency.value = 1700;
                leadFilterBus.connect(musicBus);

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
            var t0 = Math.max(audioCtx.currentTime + 0.015, when);
            var dur = opts.dur || 0.15;
            var attack = Math.max(0.006, opts.attack || 0.006);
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
            gain.gain.linearRampToValueAtTime(opts.gain || 0.05, t0 + attack);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            gain.gain.linearRampToValueAtTime(0, t0 + dur + 0.015);

            // Per-note filters only for occasional SFX; music bass/lead pass shared filter buses as dest.
            if (opts.filter && dest === sfxBus) {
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
            osc.stop(t0 + dur + 0.025);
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
            attack: 0.008
        });
    }

    function seqHat(ac, when, gainValue, dur, cutoff) {
        if (!noiseBuffer || !hatFilterNode) {
            return;
        }
        try {
            var t0 = Math.max(ac.currentTime + 0.015, when);
            var src = ac.createBufferSource();
            src.buffer = noiseBuffer;
            var gain = ac.createGain();
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(gainValue, t0 + 0.006);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            gain.gain.linearRampToValueAtTime(0, t0 + dur + 0.015);
            // Envelope gain per note feeding the single shared highpass filter (never disconnected).
            src.connect(gain);
            gain.connect(hatFilterNode);
            src.start(t0);
            src.stop(t0 + dur + 0.025);
            src.onended = function () {
                src.disconnect();
                gain.disconnect();
            };
        } catch (error) {
            // Ignore audio node failures.
        }
    }

    function seqBass(when, note, dur, gainVal) {
        synthTone(bassFilterBus || musicBus, when, {
            freq: midiHz(note),
            dur: dur,
            type: "triangle",
            gain: gainVal || 0.11,
            attack: 0.008
        });
    }

    function seqLead(when, note, dur) {
        synthTone(leadFilterBus || musicBus, when, {
            freq: midiHz(note),
            dur: dur,
            type: "square",
            gain: 0.032,
            attack: 0.006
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

    function isDoubleTime() {
        if (!game || screen !== "play" || paused || runOver) {
            return false;
        }
        if (game.combo >= 3 && game.comboTimerMs > 0) {
            return true;
        }
        return mode === "timed" && timeLeftMs > 0 && timeLeftMs <= 10000;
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
        if (beat.nextNote < ac.currentTime) {
            beat.nextNote = ac.currentTime + 0.05;
        }

        var neckLevel = screen === "play" && game ? game.goose.length : 1;
        var doubleTime = isDoubleTime();

        while (beat.nextNote < ac.currentTime + 0.25) {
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

            // Adaptive layers: kick+bass at neck 1-5, hats from neck 6, lead from neck 12.
            if (doubleTime) {
                seqHat(ac, when, s16 % 2 === 1 ? 0.04 : 0.022, 0.03, 7800);
            } else if (neckLevel >= 6) {
                if (s16 % 4 === 2) {
                    seqHat(ac, when, 0.042, 0.05, 7200);
                } else if (s16 % 2 === 1) {
                    seqHat(ac, when, 0.016, 0.026, 8800);
                }
            }

            var hasBassStep = Object.prototype.hasOwnProperty.call(BASS_OFFSETS, String(s16));
            if (hasBassStep) {
                var offset = BASS_OFFSETS[s16];
                if (s16 === 14 && bar === 3) {
                    offset = 12;
                }
                seqBass(when, BAR_ROOTS[bar] + offset, STEP_SEC * (doubleTime ? 0.95 : 1.7));
            } else if (doubleTime) {
                seqBass(when, BAR_ROOTS[bar], STEP_SEC * 0.85, 0.05);
            }

            if (neckLevel >= 12 && LEAD_NOTES[s64]) {
                seqLead(when, LEAD_NOTES[s64], STEP_SEC * (doubleTime ? 0.65 : 1.3));
            }

            beat.step = (step + 1) % 64;
            beat.nextNote += STEP_SEC;
        }

        beat.timer = window.setTimeout(tickSequencer, 50);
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
            var t0 = Math.max(ac.currentTime + 0.015, ac.currentTime);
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

    function playGameHonkSound() {
        if (!sfxOn || document.hidden) {
            return;
        }
        var ac = getAudio();
        if (!ac || !sfxBus) {
            return;
        }
        try {
            var t0 = Math.max(ac.currentTime + 0.015, ac.currentTime);
            var filter = ac.createBiquadFilter();
            filter.type = "bandpass";
            filter.Q.setValueAtTime(4.2, t0);
            filter.frequency.setValueAtTime(920, t0);
            filter.frequency.exponentialRampToValueAtTime(680, t0 + 0.24);

            var gain = ac.createGain();
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(0.13, t0 + 0.012);
            gain.gain.setValueAtTime(0.1, t0 + 0.15);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

            var osc1 = ac.createOscillator();
            osc1.type = "sawtooth";
            osc1.frequency.setValueAtTime(440, t0);
            osc1.frequency.exponentialRampToValueAtTime(275, t0 + 0.24);

            var osc2 = ac.createOscillator();
            osc2.type = "square";
            osc2.frequency.setValueAtTime(648, t0);
            osc2.frequency.exponentialRampToValueAtTime(396, t0 + 0.24);

            osc1.connect(filter);
            osc2.connect(filter);
            filter.connect(gain);
            gain.connect(sfxBus);

            osc1.start(t0);
            osc2.start(t0);
            osc1.stop(t0 + 0.29);
            osc2.stop(t0 + 0.29);
            osc1.onended = function () {
                osc1.disconnect();
                osc2.disconnect();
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
        closeSchemeMenu(false);
        closeStyleMenu(false);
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
            var raw = store.get(modeTodayKey(targetMode), "");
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
            highScores[key] = readNumber(modeHighKey(key));
        });
    }

    function refreshMenu() {
        var isDaily = mode === "daily";
        var week = $("week");
        var dailyStrip = $("dailyStrip");
        var sub = $("dailySubtitle");

        week.hidden = isDaily;
        dailyStrip.hidden = !isDaily;
        sub.hidden = !isDaily;

        if (isDaily) {
            refreshHighScores();
            var todayUtc = utcDayKey(0);
            var info = dailyStreakInfo();
            setText($("bestVal"), readNumber(dailyBestKey(dailyDay)));
            setText($("todayVal"), readNumber(dailyBestKey(todayUtc)));
            setText($("streakVal"), info.count);
            setText(sub, dailySubtitleText(dailyDay));
            setText($("hint"), MODES.daily.hint);
            renderDailyStrip();
        } else {
            var record = readRecord(mode);
            var map = daysFromRecord(record);
            var todayKey = utcDayKey(0);
            var todayScore = map[todayKey] || 0;
            var streak = streakFromDays(map).count;

            setText($("bestVal"), highScores[mode] || 0);
            setText($("todayVal"), todayScore);
            setText($("streakVal"), streak);
            setText($("hint"), MODES[mode].hint);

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
        }

        document.querySelectorAll(".tab").forEach(function (tab) {
            tab.setAttribute(
                "aria-pressed",
                tab.getAttribute("data-mode") === mode ? "true" : "false"
            );
        });

        syncStyleMenu();
        updateTargetPills();
        syncToggles();
    }

    function updateTargetPills() {
        var menuPill = $("menuTarget");
        var hudPill = $("hudTarget");
        if (challengeTarget === null) {
            menuPill.hidden = true;
            hudPill.hidden = true;
            return;
        }
        menuPill.hidden = false;
        hudPill.hidden = false;
        var label = "beat " + challengeTarget;
        var beatenLabel = "✓ beat " + challengeTarget;
        var hudBeaten = Boolean(game && !runOver && screen === "play" && game.score > challengeTarget);

        setText(hudPill, hudBeaten ? beatenLabel : label);
        hudPill.classList.toggle("beaten", hudBeaten);
        setText(menuPill, lastRunBeatTarget ? beatenLabel : label);
        menuPill.classList.toggle("beaten", lastRunBeatTarget);
        syncStatusStackVisibility();
    }

    function syncStatusStackVisibility() {
        var stack = $("hudStatusStack");
        if (!stack) {
            return;
        }
        stack.hidden = $("hudTarget").hidden && $("ghostStatus").hidden;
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
        if (mode === "daily") {
            var key = dailyBestKey(dailyDay);
            var beforeBest = readNumber(key);
            var bestVal = Math.max(beforeBest, scoreValue);
            store.set(key, String(bestVal));
            highScores.daily = readNumber(dailyBestKey(utcDayKey(0)));
            if (dailyDay === utcDayKey(0)) {
                highScores.daily = bestVal;
            }

            var completed = readDailyCompleted();
            completed[dailyDay] = true;
            var cutoffDay = utcDayKey(-90);
            Object.keys(completed).forEach(function (k) {
                if (k < cutoffDay) {
                    delete completed[k];
                }
            });
            store.set(DAILY_DONE_KEY, JSON.stringify(completed));

            if (scoreValue > beforeBest && scoreValue > 0 && g) {
                store.set(DAILY_GHOST_PREFIX + dailyDay, JSON.stringify({
                    score: scoreValue,
                    token: encodeGhostToken(g)
                }));
            }

            return {
                best: bestVal,
                today: readNumber(dailyBestKey(utcDayKey(0))),
                streak: dailyStreakInfo().count,
                isNewHigh: scoreValue > beforeBest,
                isNewToday: scoreValue > beforeBest
            };
        }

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
            if (scoreValue > 0 && g) {
                store.set(BEST_GHOST_PREFIX + mode, JSON.stringify({
                    score: scoreValue,
                    token: encodeGhostToken(g)
                }));
            }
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

        syncPadToggle();
        syncPauseButton();
    }

    function syncPadUI() {
        $("dpad").hidden = !padOn;
    }

    function syncPadToggle() {
        var btn = $("padToggle");
        if (!btn) {
            return;
        }
        var icon = '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="2" width="4" height="12"/><rect x="2" y="6" width="12" height="4"/></svg>';
        btn.innerHTML = icon + '<span class="toggle-text">pad ' + (padOn ? "on" : "off") + "</span>";
        btn.setAttribute("aria-pressed", String(padOn));
        var label = "Touch pad " + (padOn ? "on" : "off");
        btn.setAttribute("aria-label", label);
        btn.setAttribute("title", label);
        syncPadUI();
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

    function isTightPocket(g, x, y, bodySet) {
        var dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
        var blocked = 0;
        for (var i = 0; i < dirs.length; i++) {
            var nx = x + dirs[i][0];
            var ny = y + dirs[i][1];
            if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
                if (mode !== "wrapped") {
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

    function appleCandidateCells(g, cells) {
        if (!cells.length) {
            return cells;
        }
        var bodySet = Object.create(null);
        g.goose.forEach(function (seg) {
            bodySet[seg.x + "," + seg.y] = true;
        });

        // Prefer cells that are not tight 1-cell dead-end pockets (3+ wall/body neighbours).
        var openCells = cells.filter(function (c) {
            return !isTightPocket(g, c.x, c.y, bodySet);
        });
        var pool = openCells.length ? openCells : cells;

        // Prefer not spawning directly ahead of the goose head's immediate next tick.
        var nextDir = g.dirQueue && g.dirQueue.length ? g.dirQueue[0] : g.dir;
        var v = DIRS[nextDir] || DIRS.right;
        var ax = g.goose[0].x + v.x;
        var ay = g.goose[0].y + v.y;
        if (mode === "wrapped") {
            ax = (ax + GRID) % GRID;
            ay = (ay + GRID) % GRID;
        }
        var noAhead = pool.filter(function (c) {
            return !(c.x === ax && c.y === ay);
        });
        return noAhead.length ? noAhead : pool;
    }

    function spawnApple(g) {
        if (g.apples.length >= 3) {
            return;
        }
        var cells = appleCandidateCells(g, freeCells(g));
        if (!cells.length) {
            return;
        }
        // Pure deterministic filter fed through seeded mulberry32 PRNG (daily stays identical everywhere).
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

    /* ---------- compact ghost encoding (tickDelta, dir + apple ticks) ---------- */

    function varintBytes(value) {
        var out = [];
        var v = Math.max(0, Math.floor(value)) >>> 0;
        do {
            var byte = v & 0x7f;
            v >>>= 7;
            if (v > 0) {
                byte |= 0x80;
            }
            out.push(byte);
        } while (v > 0);
        return out;
    }

    function bytesToBase64Url(bytes) {
        var bin = "";
        for (var i = 0; i < bytes.length; i++) {
            bin += String.fromCharCode(bytes[i]);
        }
        return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    }

    function base64UrlToBytes(token) {
        if (typeof token !== "string" || token.length === 0 || token.length > 1024 || !/^[A-Za-z0-9\-_]+$/.test(token)) {
            return null;
        }
        var b64 = token.replace(/-/g, "+").replace(/_/g, "/");
        while (b64.length % 4 !== 0) {
            b64 += "=";
        }
        var bin = atob(b64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return bytes;
    }

    function encodeGhostToken(g) {
        if (!g) {
            return "";
        }
        var endTick = Math.max(0, g.completedTicks || 0);
        var initialInterval = Math.max(20, Math.min(1000, g.initialIntervalMs || Math.round(g.stepIntervalMs || 100)));
        var turns = g.turnEvents || [];
        var apples = g.appleEvents || [];
        var speeds = g.speedEvents || [];

        // Pack all three event streams under a safe byte cap (~400 bytes) at clean segment boundaries.
        var byteBudget = MAX_GHOST_BYTES - 18;
        var turnSegs = turns.map(function (ev) {
            return varintBytes(ev.delta).concat([GHOST_DIR_INDEX[ev.dir] !== undefined ? GHOST_DIR_INDEX[ev.dir] : 1]);
        });
        var appleSegs = apples.map(function (ev) {
            return varintBytes(ev.delta).concat([ev.golden ? 1 : 0]);
        });
        var speedSegs = speeds.map(function (ev) {
            return varintBytes(ev.delta).concat(varintBytes(ev.intervalMs));
        });

        var streams = [turnSegs, appleSegs, speedSegs];
        var chosen = [[], [], []];
        var used = 0;
        var progress = true;
        while (progress) {
            progress = false;
            for (var stIdx = 0; stIdx < 3; stIdx++) {
                var list = streams[stIdx];
                var idx = chosen[stIdx].length;
                if (idx < list.length) {
                    var len = list[idx].length;
                    if (used + len <= byteBudget) {
                        chosen[stIdx].push(list[idx]);
                        used += len;
                        progress = true;
                    }
                }
            }
        }

        var out = [2].concat(varintBytes(initialInterval), varintBytes(endTick));
        out = out.concat(varintBytes(chosen[0].length));
        chosen[0].forEach(function (seg) { out = out.concat(seg); });
        out = out.concat(varintBytes(chosen[1].length));
        chosen[1].forEach(function (seg) { out = out.concat(seg); });
        out = out.concat(varintBytes(chosen[2].length));
        chosen[2].forEach(function (seg) { out = out.concat(seg); });

        // Hard cap guarantee so URLs stay compact and reliable.
        var capped = out.slice(0, MAX_GHOST_BYTES);
        return bytesToBase64Url(new Uint8Array(capped));
    }

    function decodeGhostToken(token) {
        try {
            var bytes = base64UrlToBytes(token);
            if (!bytes || bytes.length < 5 || bytes.length > MAX_GHOST_BYTES + 40) {
                return null;
            }
            var pos = 0;
            function readVarint() {
                var result = 0;
                var shift = 0;
                for (var n = 0; n < 5; n++) {
                    if (pos >= bytes.length) {
                        throw new Error("eof");
                    }
                    var b = bytes[pos++];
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

            var version = bytes[pos++];
            if (version !== 1 && version !== 2) {
                return null;
            }
            var initialIntervalMs = version === 2 ? readVarint() : 100;
            var endTick = readVarint();
            var turnCount = readVarint();
            if (turnCount > 600) {
                return null;
            }
            var turns = [];
            var tTick = 0;
            for (var i = 0; i < turnCount; i++) {
                var dt = readVarint();
                if (pos >= bytes.length) {
                    return null;
                }
                var dirCode = bytes[pos++];
                if (dirCode > 3) {
                    return null;
                }
                tTick += dt;
                turns.push({ tick: tTick, dir: GHOST_INDEX_DIR[dirCode] });
            }

            var appleCount = readVarint();
            if (appleCount > 600) {
                return null;
            }
            var apples = [];
            var aTick = 0;
            for (var j = 0; j < appleCount; j++) {
                var adt = readVarint();
                if (pos >= bytes.length) {
                    return null;
                }
                var flag = bytes[pos++];
                aTick += adt;
                apples.push({ tick: aTick, golden: (flag & 1) === 1 });
            }

            var speeds = [];
            if (version === 2 && pos < bytes.length) {
                var speedCount = readVarint();
                if (speedCount > 600) {
                    return null;
                }
                var sTick = 0;
                for (var m = 0; m < speedCount; m++) {
                    var sdt = readVarint();
                    var intMs = readVarint();
                    sTick += sdt;
                    speeds.push({ tick: sTick, intervalMs: intMs });
                }
            }

            return {
                version: version,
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

    // Reconstruct exact cumulative step timestamps times[i] from stepIntervalMs segments.
    function buildGhostTrack(decoded, wrapMode, targetScore) {
        var startX = Math.floor(GRID * 0.25);
        var startY = Math.floor(GRID / 2);
        var turns = decoded.turns || [];
        var apples = decoded.apples || [];
        var speeds = decoded.speeds || [];
        var endTick = Math.max(0, Math.min(20000, decoded.endTick || 0));

        var path = [{ x: startX, y: startY }];
        var lengths = [1];
        var dirs = ["right"];
        var times = [0];
        var scoreTrack = [0];
        var body = [{ x: startX, y: startY }];
        var curDir = "right";
        var turnIdx = 0;
        var appleIdx = 0;
        var spdIdx = 0;
        var intervalMs = Math.max(20, Math.min(1000, decoded.initialIntervalMs || 100));
        var ghostScore = 0;
        var endTime = 0;

        for (var k = 0; k < endTick; k++) {
            while (spdIdx < speeds.length && speeds[spdIdx].tick <= k) {
                intervalMs = Math.max(20, Math.min(1000, speeds[spdIdx].intervalMs));
                spdIdx++;
            }
            while (turnIdx < turns.length && turns[turnIdx].tick <= k) {
                curDir = turns[turnIdx].dir;
                turnIdx++;
            }

            var v = DIRS[curDir] || DIRS.right;
            var nx = body[0].x + v.x;
            var ny = body[0].y + v.y;
            var dead = false;
            if (wrapMode) {
                nx = (nx + GRID) % GRID;
                ny = (ny + GRID) % GRID;
            } else if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
                dead = true;
            }
            if (!dead && body.slice(0, -1).some(function (seg) { return seg.x === nx && seg.y === ny; })) {
                dead = true;
            }

            var nextElapsed = times[times.length - 1] + intervalMs;
            if (dead) {
                endTime = nextElapsed;
                break;
            }

            while (appleIdx < apples.length && apples[appleIdx].tick < k) {
                appleIdx++;
            }
            var ate = false;
            body.unshift({ x: nx, y: ny });
            if (appleIdx < apples.length && apples[appleIdx].tick === k) {
                ate = true;
                ghostScore += (apples[appleIdx].golden ? 25 : 10) + body.length * 5;
                appleIdx++;
            }
            if (!ate) {
                body.pop();
            }

            times.push(nextElapsed);
            path.push({ x: nx, y: ny });
            lengths.push(body.length);
            dirs.push(curDir);
            scoreTrack.push(ghostScore);
        }

        if (!endTime) {
            endTime = times[times.length - 1] || 0;
        }

        return {
            path: path,
            lengths: lengths,
            times: times,
            dirs: dirs,
            scoreTrack: scoreTrack,
            cursor: 0,
            endTime: endTime,
            score: 0,
            targetScore: Number(targetScore) || 0,
            out: false
        };
    }


    function selectGhostTokenForRun() {
        if (!ghostOn) {
            return null;
        }
        if (mode === "daily") {
            if (linkGhostData && linkGhostDay === dailyDay) {
                return { decoded: linkGhostData, score: linkGhostBeat || (challengeTarget || 0) };
            }
            try {
                var rawD = store.get(DAILY_GHOST_PREFIX + dailyDay, "");
                if (!rawD) {
                    return null;
                }
                var parsedD = JSON.parse(rawD);
                var decD = parsedD && decodeGhostToken(parsedD.token);
                return decD ? { decoded: decD, score: Number(parsedD.score) || 0 } : null;
            } catch (error) {
                return null;
            }
        }
        try {
            var raw = store.get(BEST_GHOST_PREFIX + mode, "");
            if (!raw) {
                return null;
            }
            var parsed = JSON.parse(raw);
            var dec = parsed && decodeGhostToken(parsed.token);
            return dec ? { decoded: dec, score: Number(parsed.score) || 0 } : null;
        } catch (error) {
            return null;
        }
    }

    function makeGhostReplayState(pick, runMode) {
        if (!pick || !pick.decoded) {
            return null;
        }
        return buildGhostTrack(pick.decoded, runMode === "wrapped", pick.score);
    }

    // Unified elapsed-time playback path for both local personal-best and URL daily ghosts.
    function getGhostSegments(g) {
        if (!g || !ghostOn) {
            return null;
        }
        var ghost = g.ghostReplay;
        if (!ghost || ghost.out || !ghost.path || !ghost.path.length || !ghost.times) {
            return null;
        }

        var cursor = ghost.cursor || 0;
        while (cursor + 1 < ghost.times.length && ghost.times[cursor + 1] <= g.elapsedMs) {
            cursor++;
        }
        ghost.cursor = cursor;

        if (ghost.scoreTrack && ghost.scoreTrack[cursor] !== undefined) {
            ghost.score = ghost.scoreTrack[cursor];
        }

        if (ghost.times.length > 1 && g.elapsedMs >= ghost.endTime) {
            ghost.out = true;
            return null;
        }

        var len = Math.max(1, ghost.lengths[cursor] || 1);
        var segs = [];
        for (var k = 0; k < len && cursor - k >= 0; k++) {
            segs.push(ghost.path[cursor - k]);
        }
        return {
            segs: segs,
            dir: (ghost.dirs && ghost.dirs[cursor]) || "right",
            ghost: ghost
        };
    }

    function makeGame() {
        var startX = Math.floor(GRID * 0.25);
        var startY = Math.floor(GRID / 2);
        // Fixed 20x20 logical grid across all viewports. Daily seed hashes the UTC day string only.
        var seed = mode === "daily"
            ? hashString(dailyDay)
            : hashString(utcDayKey(0) + "|" + mode);

        var g = {
            goose: [{ x: startX, y: startY }],
            dir: "right",
            dirQueue: [],
            grace: null,
            lastGraceCell: null,
            apples: [],
            powerups: [],
            active: { speed: 0, shield: 0, rainbow: 0 },
            score: 0,
            speed: 1,
            combo: 1,
            comboTimerMs: 0,
            goldenEaten: 0,
            redEaten: 0,
            completedTicks: 0,
            lastTurnTick: 0,
            lastAppleTick: 0,
            turnEvents: [],
            appleEvents: [],
            speedEvents: [],
            lastSpeedEventTick: 0,
            initialIntervalMs: 100,
            lastSampledIntervalMs: 100,
            honkFlashMs: 0,
            shockwaves: [],
            newUnlocks: [],
            ghostReplay: null,
            rng: mulberry32(seed),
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
            over: false
        };

        spawnApple(g);
        spawnApple(g);
        spawnApple(g);
        g.ghostReplay = makeGhostReplayState(selectGhostTokenForRun(), mode);
        return g;
    }

    function wouldLethallyCollide(g, dirName) {
        var v = DIRS[dirName] || DIRS.right;
        var nx = g.goose[0].x + v.x;
        var ny = g.goose[0].y + v.y;
        var out = nx < 0 || ny < 0 || nx >= GRID || ny >= GRID;

        if (out) {
            if (mode === "wrapped") {
                nx = (nx + GRID) % GRID;
                ny = (ny + GRID) % GRID;
            } else if (g.active.shield <= 0) {
                return true;
            }
        }

        if (g.active.shield <= 0) {
            var hitBody = g.goose.slice(0, -1).some(function (seg) {
                return seg.x === nx && seg.y === ny;
            });
            if (hitBody) {
                return true;
            }
        }
        return false;
    }

    function isSafeGraceTurn(g, directionName) {
        if (directionName === OPPOSITE[g.dir] || directionName === g.dir) {
            return false;
        }
        return !wouldLethallyCollide(g, directionName);
    }

    function turn(directionName) {
        if (!game || paused || runOver || screen !== "play" || !DIRS[directionName]) {
            return;
        }

        // Last-millisecond grace rescue: only a valid non-colliding turn saves and cancels grace.
        if (game.grace && game.grace.active) {
            if (isSafeGraceTurn(game, directionName)) {
                game.dir = directionName;
                game.dirQueue = [];
                game.grace = null;
                game.stepAccMs = game.stepIntervalMs;
            }
            return;
        }

        // Compare against last queued direction (or current moving direction if queue empty).
        var last = game.dirQueue.length
            ? game.dirQueue[game.dirQueue.length - 1]
            : game.dir;
        var a = DIRS[last];
        var b = DIRS[directionName];
        var same = a.x === b.x && a.y === b.y;
        var reverse = a.x === -b.x && a.y === -b.y;

        if (same || reverse || game.dirQueue.length >= DIR_QUEUE_MAX) {
            return;
        }
        game.dirQueue.push(directionName);
    }

    function spawnBurst(g, cx, cy, colorKey, count, opts) {
        opts = opts || {};
        var lifeSec = opts.life || 0.45;
        var amount = count;
        for (var i = 0; i < amount; i++) {
            var jitterSpread = opts.spread !== undefined ? opts.spread : 0.5;
            var angle = (Math.PI * 2 * i) / Math.max(1, amount) + (Math.random() - 0.5) * jitterSpread;
            var speedMin = opts.speedMin !== undefined ? opts.speedMin : 1.8;
            var speedRand = opts.speedRand !== undefined ? opts.speedRand : 3.4;
            var speed = reduceMotion ? 0 : speedMin + Math.random() * speedRand;
            var posJitter = opts.jitter || 0;
            g.particles.push({
                x: cx + (Math.random() - 0.5) * posJitter,
                y: cy + (Math.random() - 0.5) * posJitter,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                drag: opts.drag !== undefined ? opts.drag : 2.4,
                life: lifeSec,
                maxLife: lifeSec,
                sizeRatio: opts.sizeRatio || 0.13,
                colorKey: colorKey
            });
        }
    }

    function spawnGooseExplosion(g) {
        g.particles = [];
        g.shieldFlashMs = 0;
        if (reduceMotion || !g.goose.length) {
            return;
        }

        var sumX = 0;
        var sumY = 0;
        g.goose.forEach(function (seg) {
            sumX += seg.x + 0.5;
            sumY += seg.y + 0.5;
        });
        var cx = sumX / g.goose.length;
        var cy = sumY / g.goose.length;
        var quadrants = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

        // Shatter every goose segment into 4 smaller squares.
        g.goose.forEach(function (seg, i) {
            quadrants.forEach(function (q) {
                var px = seg.x + 0.5 + q[0] * 0.2;
                var py = seg.y + 0.5 + q[1] * 0.2;
                var dx = px - cx;
                var dy = py - cy;
                var baseAngle = (dx === 0 && dy === 0)
                    ? Math.random() * Math.PI * 2
                    : Math.atan2(dy, dx);
                var angle = baseAngle + (Math.random() - 0.5) * 0.85;
                var speed = 3.0 + Math.random() * 5.5;

                g.particles.push({
                    x: px,
                    y: py,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    drag: 2.9,
                    life: 1.1,
                    maxLife: 1.1,
                    sizeRatio: 0.27,
                    colorKey: i === 0 ? (q[0] === q[1] ? "accent" : "beak") : "goose"
                });
            });
        });
    }

    function updateParticles(g, dtSec) {
        g.particles.forEach(function (p) {
            var dragFactor = Math.exp(-(p.drag !== undefined ? p.drag : 2.4) * dtSec);
            p.vx *= dragFactor;
            p.vy *= dragFactor;
            p.x += p.vx * dtSec;
            p.y += p.vy * dtSec;
            p.life -= dtSec;
        });
        g.particles = g.particles.filter(function (p) {
            return p.life > 0;
        });
    }

    function buzzEat() {
        if (reduceMotion || typeof navigator.vibrate !== "function") {
            return;
        }
        try {
            navigator.vibrate(10);
        } catch (error) {
            // Haptics are optional.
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

    function sampleSpeedChange(g) {
        var rounded = Math.round(g.stepIntervalMs);
        if (g.completedTicks > 0 && rounded !== g.lastSampledIntervalMs) {
            g.speedEvents.push({
                tick: g.completedTicks,
                delta: Math.max(0, g.completedTicks - (g.lastSpeedEventTick || 0)),
                intervalMs: rounded
            });
            g.lastSpeedEventTick = g.completedTicks;
            g.lastSampledIntervalMs = rounded;
        }
    }

    function stepGame(stepTimeMs) {
        var g = game;
        if (!g || g.over) {
            return;
        }
        sampleSpeedChange(g);

        var dirBeforeQueue = g.dir;
        if (g.dirQueue.length) {
            g.dir = g.dirQueue.shift();
        }
        if (g.dir !== dirBeforeQueue) {
            g.turnEvents.push({
                delta: Math.max(0, g.completedTicks - g.lastTurnTick),
                dir: g.dir
            });
            g.lastTurnTick = g.completedTicks;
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
                    g.dirQueue = [];
                    g.completedTicks += 1;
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
                g.combo = g.comboTimerMs > 0 ? Math.min(5, g.combo + 1) : 1;
                g.comboTimerMs = COMBO_WINDOW_MS;
                if (g.combo >= 3) {
                    unlockStyle("stripe");
                }
                g.appleEvents.push({
                    delta: Math.max(0, g.completedTicks - g.lastAppleTick),
                    golden: apple.golden
                });
                g.lastAppleTick = g.completedTicks;
                var comboMultiplier = g.combo;
                var rainbowMultiplier = g.active.rainbow > 0 ? 2 : 1;
                var basePoints = apple.golden ? 25 : 10;
                g.score += basePoints * comboMultiplier * rainbowMultiplier + g.goose.length * 5;
                if (apple.golden) {
                    g.goldenEaten += 1;
                } else {
                    g.redEaten += 1;
                }
                g.apples.splice(i, 1);
                eaten = true;
                spawnBurst(g, head.x + 0.5, head.y + 0.5, apple.golden ? "golden" : "apple", 10, {
                    life: 0.6,
                    speedMin: 2.2,
                    speedRand: 4.4,
                    jitter: 0.2,
                    sizeRatio: 0.14,
                    spread: 0.7
                });
                playSfx(apple.golden ? "golden" : "eat");
                buzzEat();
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

        if (g.goose.length >= 15) {
            unlockStyle("hollow");
        }
        recomputeSpeed(g);
        recordGhostStep(g, head, stepTimeMs);
        g.completedTicks += 1;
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
        if (!g || g.over || runOver || paused || anyDropdownOpen()) {
            return;
        }

        var dt = Math.min(Math.max(0, rawDt), 250);

        // g.elapsedMs advances strictly from rAF delta time while actively playing (never tied to tick rate).
        g.elapsedMs += dt;

        if (mode === "timed") {
            timeLeftMs -= dt;
            if (timeLeftMs <= 0) {
                timeLeftMs = 0;
                endRun("time");
                return;
            }
        }

        if (g.grace && g.grace.active) {
            g.grace.remainingMs -= dt;
            g.stepAccMs = g.stepIntervalMs;
            updateParticles(g, dt / 1000);
            if (g.grace.remainingMs <= 0) {
                g.grace = null;
                endRun("crash");
            }
            return;
        }

        if (g.comboTimerMs > 0) {
            g.comboTimerMs = Math.max(0, g.comboTimerMs - dt);
            if (g.comboTimerMs === 0) {
                g.combo = 1;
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
        while (g.stepAccMs >= g.stepIntervalMs && steps < 8 && !g.over && !runOver) {
            var nextDir = g.dirQueue.length ? g.dirQueue[0] : g.dir;
            if (wouldLethallyCollide(g, nextDir)) {
                var headNow = g.goose[0];
                var cellKey = headNow.x + "," + headNow.y;
                g.stepAccMs = g.stepIntervalMs;
                if (g.lastGraceCell !== cellKey) {
                    g.lastGraceCell = cellKey;
                    g.grace = { active: true, remainingMs: TURN_GRACE_MS, cellKey: cellKey };
                    g.dirQueue = [];
                    break;
                }
                g.stepAccMs = 0;
                endRun("crash");
                break;
            }
            g.stepAccMs -= g.stepIntervalMs;
            if (g.stepAccMs < 0) {
                g.stepAccMs = 0;
            }
            var stepTime = g.elapsedMs - g.stepAccMs;
            stepGame(stepTime);
            steps++;
        }
        if (g.stepAccMs > g.stepIntervalMs * 4) {
            g.stepAccMs = g.stepIntervalMs;
        }

        updateParticles(g, dt / 1000);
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
        var style = (!isGhost && selectedStyle) ? selectedStyle : "classic";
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

            var segColor;
            if (isGhost) {
                segColor = colors.goose;
            } else if (rainbowActive && style !== "hollow") {
                segColor = colors.rainbow[(i + phase) % colors.rainbow.length];
            } else {
                segColor = colors.goose;
            }

            if (style === "hollow" && !head) {
                // 2px-stroked hollow neck squares with a solid head.
                boardCtx.strokeStyle = segColor;
                boardCtx.lineWidth = 2;
                boardCtx.strokeRect(px + 1, py + 1, Math.max(1, size - 2), Math.max(1, size - 2));
            } else if (style === "stripe" && !head && i % 2 === 1) {
                // Alternating body and accent-tinted neck squares.
                boardCtx.fillStyle = withAlpha(colors.accent, 0.62);
                boardCtx.fillRect(px, py, size, size);
                boardCtx.strokeStyle = colors.accent;
                boardCtx.lineWidth = 1;
                boardCtx.strokeRect(px + 0.5, py + 0.5, Math.max(1, size - 1), Math.max(1, size - 1));
            } else {
                boardCtx.fillStyle = segColor;
                boardCtx.fillRect(px, py, size, size);
                boardCtx.strokeStyle = style === "stripe" ? segColor : colors.gooseEdge;
                boardCtx.lineWidth = Math.max(1, s * (head ? 0.07 : 0.05));
                boardCtx.strokeRect(px + 0.5, py + 0.5, Math.max(1, size - 1), Math.max(1, size - 1));
            }
        }

        var hx = segs[0].x * s + s / 2;
        var hy = segs[0].y * s + s / 2;
        var v = DIRS[dir] || DIRS.right;

        boardCtx.translate(hx, hy);
        boardCtx.rotate(v.angle);

        boardCtx.fillStyle = colors.beak;
        boardCtx.beginPath();
        boardCtx.moveTo(s * 0.46, 0);
        boardCtx.lineTo(s * 0.16, -s * 0.17);
        boardCtx.lineTo(s * 0.16, s * 0.17);
        boardCtx.closePath();
        boardCtx.fill();

        var eye = Math.max(2, Math.round(s * 0.11));
        var eyeX = -s * 0.03 - eye / 2;
        boardCtx.fillStyle = colors.eye;
        boardCtx.fillRect(eyeX, -s * 0.22 - eye / 2, eye, eye);
        boardCtx.fillRect(eyeX, s * 0.22 - eye / 2, eye, eye);

        if (!isGhost && game && game.honkFlashMs > 0) {
            boardCtx.globalAlpha = Math.min(1, game.honkFlashMs / 260) * 0.85;
            boardCtx.fillStyle = colors.golden;
            boardCtx.fillRect(s * 0.12, -s * 0.13, s * 0.24, s * 0.26);
        }

        boardCtx.restore();

        if (!isGhost && style === "crown") {
            // Crisp square-pixel crown above the head.
            var u = Math.max(2, Math.round(s * 0.11));
            var crownW = u * 5;
            var cx0 = Math.round(segs[0].x * s + (s - crownW) / 2);
            var cy0 = Math.max(1, Math.round(segs[0].y * s + 1));
            boardCtx.save();
            boardCtx.globalAlpha = alpha;
            boardCtx.fillStyle = colors.golden;
            // 5-unit wide base row and 3 prong squares.
            boardCtx.fillRect(cx0, cy0 + u, crownW, u);
            boardCtx.fillRect(cx0, cy0, u, u);
            boardCtx.fillRect(cx0 + u * 2, cy0, u, u);
            boardCtx.fillRect(cx0 + u * 4, cy0, u, u);
            boardCtx.restore();
        }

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

    function drawGhostReplayOutline(st, s) {
        if (!st || !st.segs || !st.segs.length) {
            return;
        }
        boardCtx.save();
        boardCtx.lineWidth = Math.max(1, Math.round(s * 0.07));

        // Faint square outlines (~35% opacity) so the player's goose stays crisp.
        for (var i = st.segs.length - 1; i >= 0; i--) {
            var head = i === 0;
            var inset = Math.max(2, Math.round(s * (head ? 0.14 : 0.18)));
            var px = st.segs[i].x * s + inset + 0.5;
            var py = st.segs[i].y * s + inset + 0.5;
            var size = Math.max(2, Math.round(s - inset * 2) - 1);

            boardCtx.globalAlpha = head ? 0.5 : 0.34;
            boardCtx.strokeStyle = head ? colors.accent : colors.muted;
            boardCtx.strokeRect(px, py, size, size);

            if (head) {
                var v = DIRS[st.dir] || DIRS.right;
                var cx = st.segs[0].x * s + s / 2;
                var cy = st.segs[0].y * s + s / 2;
                boardCtx.save();
                boardCtx.translate(cx, cy);
                boardCtx.rotate(v.angle);
                boardCtx.fillStyle = colors.beak;
                boardCtx.beginPath();
                boardCtx.moveTo(s * 0.42, 0);
                boardCtx.lineTo(s * 0.2, -s * 0.11);
                boardCtx.lineTo(s * 0.2, s * 0.11);
                boardCtx.closePath();
                boardCtx.fill();

                var eye = Math.max(1.5, Math.round(s * 0.09));
                boardCtx.fillStyle = colors.accent;
                boardCtx.fillRect(-s * 0.02 - eye / 2, -s * 0.2 - eye / 2, eye, eye);
                boardCtx.fillRect(-s * 0.02 - eye / 2, s * 0.2 - eye / 2, eye, eye);
                boardCtx.restore();
            }
        }
        boardCtx.restore();
    }

    function drawHonkShockwaves(g, s) {
        if (!g.shockwaves || !g.shockwaves.length || reduceMotion) {
            return;
        }
        boardCtx.save();
        boardCtx.strokeStyle = colors.accent;
        boardCtx.lineWidth = 1;
        g.shockwaves.forEach(function (w) {
            var progress = Math.min(1, Math.max(0, 1 - w.lifeMs / w.maxMs));
            var half = s * (0.32 + progress * 3.2);
            var cx = w.x * s;
            var cy = w.y * s;
            boardCtx.globalAlpha = Math.pow(1 - progress, 1.4) * 0.95;
            var side = Math.max(2, Math.round(half * 2) - 1);
            boardCtx.strokeRect(Math.round(cx - side / 2) + 0.5, Math.round(cy - side / 2) + 0.5, side, side);
        });
        boardCtx.restore();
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
            var size = Math.max(2, Math.round(s * (p.sizeRatio || 0.13)));
            boardCtx.save();
            boardCtx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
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

        var ghostDraw = (!runOver && !game.over && ghostOn) ? getGhostSegments(game) : null;
        if (ghostDraw) {
            drawGhostReplayOutline(ghostDraw, s);
        }

        drawPowerups(game, s);

        game.apples.forEach(function (apple) {
            drawAppleAt(apple.x * s, apple.y * s, s, apple.golden);
        });

        if (!runOver && !game.over) {
            drawGooseShape(
                game.goose,
                game.dir,
                s,
                1,
                false,
                game.active.rainbow > 0
            );
            drawActivePowerupIndicators(game);
        }
        drawHonkShockwaves(game, s);
        drawParticles(game, s);
    }

    /* ---------- run lifecycle, HUD & beat pulse ---------- */

    var game = null;
    var paused = false;
    var runOver = false;
    var timeLeftMs = TIME_LIMIT_MS;
    var result = { score: 0, neck: 1, golden: 0, red: 0, mode: "classic" };
    var overParticlesCleaned = false;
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

        var showCombo = game.combo > 1 && game.comboTimerMs > 0 && !runOver;
        $("comboVal").hidden = !showCombo;
        if (showCombo) {
            setText($("comboVal"), "×" + game.combo);
        }

        if (
            challengeTarget !== null &&
            game.score > challengeTarget &&
            !targetBeatAnnounced &&
            !runOver
        ) {
            targetBeatAnnounced = true;
            var hp = $("hudTarget");
            hp.classList.remove("pulse");
            void hp.offsetWidth;
            hp.classList.add("pulse");
        }
        checkRunMilestones();
        updateGhostStatusHud();
        updateTargetPills();
    }

    function updateGhostStatusHud() {
        var el = $("ghostStatus");
        var st = game && game.ghostReplay;
        if (!el) {
            return;
        }
        if (!st || !ghostOn || runOver || !game || game.over) {
            el.hidden = true;
        } else {
            getGhostSegments(game); // syncs cursor, score and out state against g.elapsedMs
            el.hidden = false;
            setText(el, st.out ? "ghost out" : "ghost · " + Math.round(st.score));
            el.classList.toggle("ghost-out", Boolean(st.out));
        }
        syncStatusStackVisibility();
    }

    function checkRunMilestones() {
        if (!game || game.over) {
            return;
        }
        if (game.goose.length >= 15) {
            unlockStyle("hollow");
        }
        if (game.combo >= 3 && game.comboTimerMs > 0) {
            unlockStyle("stripe");
        }
        if (challengeTarget !== null && game.score > challengeTarget) {
            unlockStyle("crown");
        }
        if (game.ghostReplay && game.ghostReplay.targetScore > 0 && game.score > game.ghostReplay.targetScore) {
            unlockStyle("crown");
        }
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
        game.dirQueue = [];
        paused = false;
        runOver = false;
        timeLeftMs = TIME_LIMIT_MS;
        swipe = null;
        targetBeatAnnounced = false;
        lastRunBeatTarget = false;
        overParticlesCleaned = false;
        $("hudTarget").classList.remove("pulse");
        $("overUnlock").hidden = true;
        $("overUnlock").textContent = "";
        $("paused").hidden = true;
        resetCopyButton();

        syncPauseButton();
        showView("play");
        syncPadUI();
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
        closeSchemeMenu(false);
        closeStyleMenu(false);
        checkRunMilestones();
        runOver = true;
        game.over = true;
        game.dirQueue = [];
        game.grace = null;
        paused = false;
        syncPauseButton();

        result = {
            score: game.score,
            neck: game.goose.length,
            golden: game.goldenEaten || 0,
            red: game.redEaten || 0,
            mode: mode,
            day: mode === "daily" ? dailyDay : null,
            ghostToken: encodeGhostToken(game)
        };
        lastRunBeatTarget = challengeTarget !== null && result.score > challengeTarget;
        overParticlesCleaned = false;

        var summary = commitRun(result.score, game);
        highScores[mode] = summary.best;

        setText($("overLabel"), reason === "time" ? "time's up" : "game over");

        var challengeEl = $("overChallenge");
        if (challengeTarget !== null) {
            challengeEl.hidden = false;
            var beatIt = result.score > challengeTarget;
            setText(
                challengeEl,
                beatIt
                    ? "✓ beat " + challengeTarget + " — target beaten"
                    : "fell short of " + challengeTarget + " by " + Math.max(0, challengeTarget - result.score)
            );
            challengeEl.classList.toggle("beaten", beatIt);
        } else {
            challengeEl.hidden = true;
            challengeEl.classList.remove("beaten");
        }

        setText($("shareCardHead"), shareCardHeadText());

        var unlockEl = $("overUnlock");
        if (game.newUnlocks && game.newUnlocks.length) {
            unlockEl.hidden = false;
            var unlockLabels = game.newUnlocks.map(function (id) { return STYLE_META[id].label; });
            setText(unlockEl, "unlocked · " + unlockLabels.join(", "));
        } else {
            unlockEl.hidden = true;
            unlockEl.textContent = "";
        }
        setText(
            $("shareCardStats"),
            "score " + result.score + " · neck " + result.neck + " · golden " + result.golden
        );
        setText($("shareUrl"), challengeShareUrl());
        $("shareCard").setAttribute(
            "aria-label",
            "Run summary: score " + result.score + ", neck " + result.neck +
                ", " + result.golden + " golden apples"
        );

        var gridEl = $("shareGrid");
        var rows = buildShareGridLines();
        gridEl.replaceChildren();
        rows.forEach(function (line) {
            var rowEl = document.createElement("div");
            rowEl.className = "emoji-grid-row";
            rowEl.textContent = line;
            gridEl.appendChild(rowEl);
        });

        resetCopyButton();
        updateTargetPills();

        spawnGooseExplosion(game);
        drawBoard();
        playSfx("over");
        showView("over");
        gameOverShownAt = performance.now();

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
        game.dirQueue = [];
        game.grace = null;
        swipe = null;
        syncPauseButton();
        if (paused && !automatic) {
            playSfx("pause");
        }
        syncMusic();
    }

    /* ---------- sharing ---------- */

    function challengeShareUrl() {
        if ((result.mode || mode) === "daily") {
            return SHARE_ORIGIN + "?mode=daily&day=" + (result.day || dailyDay) +
                "&beat=" + Math.max(0, Math.round(result.score || 0)) +
                "&ghost=" + (result.ghostToken || "");
        }
        return SHARE_ORIGIN + "?mode=" + encodeURIComponent(result.mode || mode) +
            "&beat=" + Math.max(0, Math.round(result.score || 0));
    }

    function buildShareGridLines() {
        var neckCount = Math.min(6, Math.max(1, Math.ceil((result.neck || 1) / 3)));
        var tokens = [];
        var i;
        for (i = 0; i < neckCount; i++) {
            tokens.push("🪿");
        }
        for (i = 0; i < (result.red || 0); i++) {
            tokens.push("🟥");
        }
        for (i = 0; i < (result.golden || 0); i++) {
            tokens.push("🟨");
        }

        var slots = [];
        for (i = 0; i < 20; i++) {
            slots.push(tokens[i] || "⬛");
        }

        var lines = [];
        for (var row = 0; row < 4; row++) {
            lines.push(slots.slice(row * 5, row * 5 + 5).join(""));
        }
        return lines;
    }

    function shareCardHeadText() {
        if ((result.mode || mode) === "daily") {
            return "applegeese · daily #" + dailyNumberForDay(result.day || dailyDay);
        }
        return "applegeese · " + (result.mode || mode);
    }

    function shareCardStatsText() {
        return "score " + result.score + " · neck " + result.neck + " · golden " + result.golden;
    }

    function shareTextBody() {
        return [shareCardHeadText(), shareCardStatsText()].concat(buildShareGridLines()).join("\n");
    }

    function fullShareText() {
        return shareTextBody() + "\n" + challengeShareUrl();
    }

    function fallbackCopyText(text) {
        try {
            var ta = document.createElement("textarea");
            ta.value = text;
            ta.setAttribute("readonly", "");
            ta.style.position = "fixed";
            ta.style.left = "-9999px";
            ta.style.top = "0";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            var ok = document.execCommand("copy");
            document.body.removeChild(ta);
            return Promise.resolve(Boolean(ok));
        } catch (error) {
            return Promise.resolve(false);
        }
    }

    function copyTextAsync(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            return navigator.clipboard.writeText(text).then(function () {
                return true;
            }, function () {
                return fallbackCopyText(text);
            });
        }
        return fallbackCopyText(text);
    }

    function flashShareNote(message) {
        window.clearTimeout(shareNoteTimer);
        $("shareNote").textContent = message;
        shareNoteTimer = window.setTimeout(function () {
            $("shareNote").textContent = "";
        }, 2200);
    }

    function resetCopyButton() {
        window.clearTimeout(shareNoteTimer);
        var btn = $("copyResultBtn");
        btn.textContent = "copy result";
        btn.classList.remove("copied");
        $("shareNote").textContent = "";
    }

    function copyResult() {
        return copyTextAsync(fullShareText()).then(function (ok) {
            if (!ok) {
                flashShareNote("select card text to copy");
                return;
            }
            window.clearTimeout(shareNoteTimer);
            var btn = $("copyResultBtn");
            btn.textContent = "copied";
            btn.classList.add("copied");
            $("shareNote").textContent = "copied";
            shareNoteTimer = window.setTimeout(function () {
                btn.textContent = "copy result";
                btn.classList.remove("copied");
                $("shareNote").textContent = "";
            }, 1600);
        });
    }

    function nativeShare() {
        if (navigator.share) {
            navigator.share({
                title: shareCardHeadText(),
                text: shareTextBody(),
                url: challengeShareUrl()
            }).catch(function (error) {
                if (!error || error.name !== "AbortError") {
                    copyResult();
                }
            });
            return;
        }
        copyResult();
    }

    function openShareIntent(url) {
        window.open(url, "_blank", "noopener,noreferrer");
    }

    function shareToX() {
        openShareIntent(
            "https://twitter.com/intent/tweet?text=" + encodeURIComponent(fullShareText())
        );
    }

    function shareToBluesky() {
        openShareIntent(
            "https://bsky.app/intent/compose?text=" + encodeURIComponent(fullShareText())
        );
    }

    function nudgeGoldenApples() {
        if (!game || !game.goose.length) {
            return;
        }
        var hx = game.goose[0].x;
        var hy = game.goose[0].y;
        var occupied = Object.create(null);

        game.goose.forEach(function (seg) {
            occupied[seg.x + "," + seg.y] = true;
        });
        game.apples.forEach(function (a) {
            occupied[a.x + "," + a.y] = true;
        });
        game.powerups.forEach(function (p) {
            occupied[p.x + "," + p.y] = true;
        });

        game.apples.forEach(function (a) {
            if (!a.golden) {
                return;
            }
            var oldDist = Math.abs(a.x - hx) + Math.abs(a.y - hy);
            if (oldDist > 4 || oldDist === 0) {
                return;
            }
            var dx = hx - a.x;
            var dy = hy - a.y;
            var steps = [];
            if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) {
                steps.push({ x: dx > 0 ? 1 : -1, y: 0 });
            }
            if (dy !== 0) {
                steps.push({ x: 0, y: dy > 0 ? 1 : -1 });
            }
            if (dx !== 0 && Math.abs(dx) < Math.abs(dy)) {
                steps.unshift({ x: dx > 0 ? 1 : -1, y: 0 });
            }

            for (var i = 0; i < steps.length; i++) {
                var nx = a.x + steps[i].x;
                var ny = a.y + steps[i].y;
                if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
                    continue;
                }
                var newDist = Math.abs(nx - hx) + Math.abs(ny - hy);
                if (newDist >= oldDist || occupied[nx + "," + ny]) {
                    continue;
                }
                delete occupied[a.x + "," + a.y];
                a.x = nx;
                a.y = ny;
                occupied[nx + "," + ny] = true;
                // Tiny 4-square accent sparkle on the nudged golden apple.
                spawnBurst(game, nx + 0.5, ny + 0.5, "accent", 4, {
                    life: 0.42,
                    speedMin: 1.5,
                    speedRand: 2.5,
                    sizeRatio: 0.11,
                    drag: 3
                });
                break;
            }
        });
    }

    function triggerHonk() {
        if (screen !== "play" || !game || runOver || game.over) {
            return;
        }
        var nowMs = performance.now();
        if (nowMs - lastHonkAtMs < HONK_COOLDOWN_MS) {
            return;
        }
        lastHonkAtMs = nowMs;

        playGameHonkSound();
        game.honkFlashMs = 260;

        var head = game.goose[0];
        if (!reduceMotion) {
            game.shockwaves.push({
                x: head.x + 0.5,
                y: head.y + 0.5,
                lifeMs: 450,
                maxMs: 450
            });
            if (game.shockwaves.length > 4) {
                game.shockwaves.shift();
            }

            // Soft radial ripple/impulse in persistent background ink plumes.
            var rect = boardCanvas.getBoundingClientRect();
            var appRect = appEl.getBoundingClientRect();
            var cellCss = rect.width / GRID;
            var ix = rect.left - appRect.left + (head.x + 0.5) * cellCss;
            var iy = rect.top - appRect.top + (head.y + 0.5) * cellCss;
            addBloomAt(ix, iy, 0.95, true);
        }

        nudgeGoldenApples();

        var btn = $("honkBtn");
        btn.classList.add("honk-fired");
        window.setTimeout(function () {
            btn.classList.remove("honk-fired");
        }, 260);
        drawBoard();
    }

    function updateHonkEffects(rawDt) {
        if (!game || runOver || document.hidden) {
            return;
        }
        var dt = Math.min(Math.max(0, rawDt), 100);
        if (game.honkFlashMs > 0) {
            game.honkFlashMs = Math.max(0, game.honkFlashMs - dt);
        }
        if (game.shockwaves && game.shockwaves.length) {
            game.shockwaves.forEach(function (w) {
                w.lifeMs -= dt;
            });
            game.shockwaves = game.shockwaves.filter(function (w) {
                return w.lifeMs > 0;
            });
        }
    }

    /* ---------- input & events ---------- */


    var swipe = null;

    boardWrap.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) {
            return;
        }
        if (swipe || anyDropdownOpen()) {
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
            !runOver &&
            !anyDropdownOpen()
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

        var ddEl = activeDropdownEl();
        if (ddEl) {
            if (key === "Escape") {
                e.preventDefault();
                if (schemeMenuOpen) {
                    closeSchemeMenu(true);
                } else {
                    closeStyleMenu(true);
                }
                return;
            }
            if (key === " " || e.code === "Space") {
                // Space must never resume the game while a dropdown is open.
                e.preventDefault();
                if (!e.repeat) {
                    var focused = document.activeElement;
                    if (
                        focused &&
                        focused.classList &&
                        focused.classList.contains("dropdown-option") &&
                        ddEl.contains(focused)
                    ) {
                        focused.click();
                    }
                }
                return;
            }
            if (key === "ArrowDown") {
                e.preventDefault();
                focusDropdownOption(1, ddEl);
                return;
            }
            if (key === "ArrowUp") {
                e.preventDefault();
                focusDropdownOption(-1, ddEl);
                return;
            }
            if (key === "Home" || key === "End") {
                e.preventDefault();
                focusDropdownOption(key === "Home" ? "first" : "last", ddEl);
                return;
            }
            if (key !== "Tab" && key !== "Enter") {
                return;
            }
        }

        if (anyDropdownOpen()) {
            return;
        }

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
            if (lower === "h") {
                e.preventDefault();
                if (!e.repeat) {
                    triggerHonk();
                }
                return;
            }
            if (key === "Escape" || lower === "p") {
                e.preventDefault();
                if (!e.repeat) {
                    setPaused(!paused);
                }
                return;
            }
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

        if (screen === "over") {
            if (key === " " || e.code === "Space" || key === "Enter" || lower === "r") {
                e.preventDefault();
                if (!e.repeat && performance.now() - gameOverShownAt >= RESTART_LOCKOUT_MS) {
                    startRun();
                }
            }
            return;
        }

        if (key === "Enter" && !e.repeat) {
            var tag = e.target && e.target.tagName;
            var isInteractive = tag === "BUTTON" || tag === "A" || tag === "INPUT";
            if (!isInteractive && screen === "menu") {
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

    function pauseForInterruption() {
        if (screen === "play" && game && !paused && !runOver) {
            setPaused(true, true);
        }
        stopSequencer();
        if (audioCtx && audioCtx.state === "running") {
            try {
                audioCtx.suspend().catch(function () {});
            } catch (error) {
                // Ignore audio suspend failures.
            }
        }
    }

    document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
            pauseForInterruption();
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

    window.addEventListener("blur", pauseForInterruption);
    window.addEventListener("focus", function () {
        lastFrame = performance.now();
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
        if (reduceMotion && game && runOver) {
            game.particles = [];
            drawBoard();
        }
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
            updateHonkEffects(rawDt);
            if (!paused && !runOver && !document.hidden && !anyDropdownOpen()) {
                updatePlaying(rawDt);
                if (screen === "play") {
                    drawBoard();
                }
            } else if (!runOver && (game.honkFlashMs > 0 || (game.shockwaves && game.shockwaves.length))) {
                drawBoard();
            }
            updateHud();
        } else if (screen === "over" && game) {
            if (game.particles.length > 0) {
                updateParticles(game, Math.min(Math.max(0, rawDt), 250) / 1000);
                drawBoard();
            } else if (!overParticlesCleaned) {
                drawBoard();
                overParticlesCleaned = true;
            }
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

    document.querySelectorAll("[data-palette-trigger]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            toggleSchemeMenu(btn);
        });
    });

    document.querySelectorAll("[data-style-trigger]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            toggleStyleMenu(btn);
        });
    });

    document.addEventListener("pointerdown", function (e) {
        var target = e.target;
        if (schemeMenuOpen) {
            var menuEl = $("schemeMenu");
            if (
                !menuEl.contains(target) &&
                !(target.closest && target.closest("[data-palette-trigger]"))
            ) {
                closeSchemeMenu(false);
            }
        }
        if (styleMenuOpen) {
            var styleEl = $("styleMenu");
            if (
                !styleEl.contains(target) &&
                !(target.closest && target.closest("[data-style-trigger]"))
            ) {
                closeStyleMenu(false);
            }
        }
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
    $("againBtn").addEventListener("click", function () {
        if (performance.now() - gameOverShownAt >= RESTART_LOCKOUT_MS) {
            startRun();
        }
    });
    $("menuLink").addEventListener("click", function (e) {
        e.preventDefault();
        showView("menu");
    });
    $("pauseBtn").addEventListener("click", function () {
        setPaused(!paused);
    });
    $("honkBtn").addEventListener("click", triggerHonk);

    $("ghostToggle").addEventListener("click", function () {
        ghostOn = !ghostOn;
        store.set("gooseGameGhost", String(ghostOn));
        syncToggles();
    });
    $("musicToggle").addEventListener("click", toggleMusic);
    $("hudMusic").addEventListener("click", toggleMusic);
    $("sfxToggle").addEventListener("click", toggleSfx);
    $("hudSfx").addEventListener("click", toggleSfx);
    $("padToggle").addEventListener("click", function () {
        padOn = !padOn;
        store.set("gooseGamePad", String(padOn));
        syncPadToggle();
        if (game) {
            fitBoard();
        }
    });

    document.querySelectorAll("#dpad [data-pad-dir]").forEach(function (btn) {
        var dirName = btn.getAttribute("data-pad-dir");
        btn.addEventListener("pointerdown", function (e) {
            e.preventDefault();
            btn.classList.add("pressed");
            turn(dirName);
        });
        ["pointerup", "pointerleave", "pointercancel"].forEach(function (type) {
            btn.addEventListener(type, function () {
                btn.classList.remove("pressed");
            });
        });
    });

    $("play").addEventListener("touchmove", function (e) {
        if (e.cancelable) {
            e.preventDefault();
        }
    }, { passive: false });

    $("copyResultBtn").addEventListener("click", copyResult);
    $("shareBtn").addEventListener("click", nativeShare);
    $("xBtn").addEventListener("click", shareToX);
    $("bskyBtn").addEventListener("click", shareToBluesky);

    function registerServiceWorker() {
        if (!("serviceWorker" in navigator) || !window.isSecureContext) {
            return;
        }
        var doRegister = function () {
            try {
                navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {});
            } catch (error) {
                // Service worker registration is optional.
            }
        };
        if (document.readyState === "complete") {
            doRegister();
        } else {
            window.addEventListener("load", doRegister, { once: true });
        }
    }

    buildSchemeMenu();
    buildStyleMenu();
    syncStyleMenu();
    syncPadToggle();
    refreshHighScores();
    fitInk();
    applyScheme(scheme);
    syncToggles();
    installAudioUnlock();
    showView("opening");
    paintInk(performance.now());
    registerServiceWorker();
    window.requestAnimationFrame(frame);
})();
