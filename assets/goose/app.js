import {
    GRID,
    SPRINT_APPLES,
    POWERUP_TYPES,
    POWERUP_DURATION,
    DIRS,
    OPPOSITE,
    createSim,
    stepSim,
    replay,
    wouldCollide,
    encodeGhostToken,
    decodeGhostToken
} from "./sim.js";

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

    var GOLD_SPRINT_MS = 25000;
    var BPM = 112;
    var STEP_SEC = 60 / BPM / 4;
    var KICK_INTERVAL_MS = 60000 / BPM;
    var SWIPE_THRESHOLD = 14;
    var TAP_MAX_DISTANCE = 14;
    var TAP_MAX_DURATION = 400;
    var DIR_QUEUE_MAX = 2;
    var TURN_GRACE_MS = 90;
    var TOUCH_GRACE_WINDOW_MS = 8000;
    var RESTART_LOCKOUT_MS = 250;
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

    var MODE_ORDER = ["classic", "daily", "wrapped", "timed", "sprint"];
    var MODES = {
        classic: {
            hint: "walls end the run",
            desc: "walls end the run",
            highKey: "gooseGameHighScore",
            todayKey: "gooseGameTodayScore"
        },
        daily: {
            hint: "seeded orchard · walls end the run",
            desc: "seeded orchard · walls end the run",
            highKey: "gooseGameDailyBest",
            todayKey: "gooseGameDailyToday"
        },
        wrapped: {
            hint: "wrap around the edges",
            desc: "wrap around the edges",
            unlockHint: "finish 1 classic run to unlock",
            highKey: "gooseGameHighScoreWrapped",
            todayKey: "gooseGameTodayScoreWrapped"
        },
        timed: {
            hint: "60 seconds to score",
            desc: "60 seconds to score",
            unlockHint: "finish 1 daily run to unlock",
            highKey: "gooseGameHighScoreTimed",
            todayKey: "gooseGameTodayScoreTimed"
        },
        sprint: {
            hint: "25 apples · fastest time",
            desc: "25 apples · fastest time",
            unlockHint: "25 apples or neck 15 to unlock",
            highKey: "gooseGameSprintBestMs",
            todayKey: "gooseGameTodayScoreSprint"
        }
    };

    var DAILY_ANCHOR_UTC = Date.UTC(2026, 11, 28);
    var DAILY_BEST_PREFIX = "gooseGameDailyBest_";
    var DAILY_GHOST_PREFIX = "gooseGameDailyGhost_";
    var DAILY_DONE_KEY = "gooseGameDailyCompleted";
    var BEST_GHOST_PREFIX = "gooseGameBestGhost_";
    var HONK_COOLDOWN_MS = 450;

    var MODE_UNLOCK_KEY = "gooseGameUnlockedModes";
    var STATS_KEY = "gooseGameLifetimeStats";
    var SPRINT_BEST_KEY = "gooseGameSprintBestMs";
    var ACHIEVEMENTS_KEY = "gooseGameAchievements";

    var STYLE_ORDER = ["classic", "hollow", "stripe", "crown", "glitch", "gold"];
    var STYLE_META = {
        classic: { label: "classic", condition: "" },
        hollow: { label: "hollow", condition: "neck 20" },
        stripe: { label: "stripe", condition: "×4 combo" },
        crown: { label: "crown", condition: "beat challenge/ghost" },
        glitch: { label: "glitch", condition: "neck 40" },
        gold: { label: "gold", condition: "sprint < 25.0s" }
    };

    var ACHIEVEMENT_ORDER = [
        "century",
        "survivor",
        "flawlessChain",
        "weeklyGoose",
        "ghostHunter"
    ];
    var ACHIEVEMENT_META = {
        century: {
            name: "Century",
            target: 100,
            condition: "neck 100 in classic or wrapped"
        },
        survivor: {
            name: "Survivor",
            target: 500,
            condition: "score 500+ in any mode"
        },
        flawlessChain: {
            name: "Flawless Chain",
            target: 5,
            condition: "5 consecutive apples at ×5 combo"
        },
        weeklyGoose: {
            name: "Weekly Goose",
            target: 7,
            condition: "reach a 7-day daily streak"
        },
        ghostHunter: {
            name: "Ghost Hunter",
            target: 5,
            condition: "beat 5 shared ghost challenges"
        }
    };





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

    function readJsonStore(key, fallback) {
        try {
            var parsed = JSON.parse(store.get(key, ""));
            return parsed === null || parsed === undefined ? fallback : parsed;
        } catch (error) {
            return fallback;
        }
    }

    function cleanStatNumber(value, fallback) {
        var n = Number(value);
        return isFinite(n) && n >= 0 ? n : (fallback || 0);
    }

    function longestDailyStreakInMap(map) {
        if (!map || typeof map !== "object") {
            return 0;
        }
        var days = Object.keys(map).filter(function (day) {
            return isValidDayString(day) && Boolean(map[day]);
        }).sort();
        var best = 0;
        var run = 0;
        var prevTs = 0;
        days.forEach(function (day, idx) {
            var ts = Date.parse(day + "T00:00:00Z");
            if (idx > 0 && ts - prevTs === 86400000) {
                run += 1;
            } else {
                run = 1;
            }
            prevTs = ts;
            if (run > best) {
                best = run;
            }
        });
        return best;
    }

    function loadLifetimeStats() {
        var raw = readJsonStore(STATS_KEY, {});
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
            raw = {};
        }
        var legacySprintBest = cleanStatNumber(store.get(SPRINT_BEST_KEY, "0"), 0);
        var doneMap = readDailyCompleted();
        var bestRunScore = cleanStatNumber(raw.bestRunScore, 0);
        [MODES.classic.highKey, MODES.wrapped.highKey, MODES.timed.highKey].forEach(function (k) {
            bestRunScore = Math.max(bestRunScore, cleanStatNumber(store.get(k, "0"), 0));
        });
        return {
            apples: cleanStatNumber(raw.apples, 0),
            classicDailyApples: cleanStatNumber(raw.classicDailyApples, 0),
            longestNeck: Math.max(1, cleanStatNumber(raw.longestNeck, 1)),
            classicDailyBestNeck: Math.max(1, cleanStatNumber(raw.classicDailyBestNeck, 1)),
            classicWrappedBestNeck: Math.max(1, cleanStatNumber(raw.classicWrappedBestNeck, 1)),
            bestRunScore: bestRunScore,
            flawlessBest: cleanStatNumber(raw.flawlessBest, 0),
            honks: cleanStatNumber(raw.honks, 0),
            bestDailyStreak: Math.max(
                cleanStatNumber(raw.bestDailyStreak, 0),
                longestDailyStreakInMap(doneMap),
                dailyStreakInfo().count
            ),
            bestSprintMs: Math.max(cleanStatNumber(raw.bestSprintMs, 0), legacySprintBest),
            ghostWins: cleanStatNumber(raw.ghostWins, 0),
            ghostLosses: cleanStatNumber(raw.ghostLosses, 0),
            classicRuns: cleanStatNumber(raw.classicRuns, 0),
            dailyRuns: cleanStatNumber(raw.dailyRuns, 0)
        };
    }

    function saveLifetimeStats() {
        store.set(STATS_KEY, JSON.stringify(lifetimeStats));
        if (lifetimeStats.bestSprintMs > 0) {
            store.set(SPRINT_BEST_KEY, String(Math.round(lifetimeStats.bestSprintMs)));
        }
    }

    function loadUnlockedModes() {
        var list = ["classic", "daily"];
        var raw = readJsonStore(MODE_UNLOCK_KEY, []);
        if (Array.isArray(raw)) {
            raw.forEach(function (id) {
                if (MODE_ORDER.indexOf(id) >= 0 && list.indexOf(id) < 0) {
                    list.push(id);
                }
            });
        }
        list.sort(function (a, b) { return MODE_ORDER.indexOf(a) - MODE_ORDER.indexOf(b); });
        return list;
    }

    var lifetimeStats = loadLifetimeStats();
    var unlockedModes = loadUnlockedModes();
    saveLifetimeStats();
    store.set(MODE_UNLOCK_KEY, JSON.stringify(unlockedModes));

    function isModeUnlocked(id) {
        return id === "classic" || id === "daily" || unlockedModes.indexOf(id) >= 0;
    }

    function recordRunNotice(kind, text) {
        if (game && screen === "play" && !game.noticesFinalized) {
            if (!game.unlockNotices) {
                game.unlockNotices = [];
            }
            var exists = game.unlockNotices.some(function (item) {
                return item.text === text;
            });
            if (!exists) {
                game.unlockNotices.push({ kind: kind, text: text });
            }
        }
    }

    function unlockMode(id, announce) {
        if (!Object.prototype.hasOwnProperty.call(MODES, id) || isModeUnlocked(id)) {
            return false;
        }
        unlockedModes.push(id);
        unlockedModes.sort(function (a, b) { return MODE_ORDER.indexOf(a) - MODE_ORDER.indexOf(b); });
        store.set(MODE_UNLOCK_KEY, JSON.stringify(unlockedModes));
        track("mode_unlock", id);
        if (announce !== false) {
            recordRunNotice("mode", "mode unlocked · " + id);
        }
        return true;
    }

    function evaluateModeUnlocks(announce) {
        if (lifetimeStats.classicRuns >= 1) {
            unlockMode("wrapped", announce);
        }
        if (lifetimeStats.dailyRuns >= 1) {
            unlockMode("timed", announce);
        }
        if (lifetimeStats.classicDailyApples >= 25 || lifetimeStats.classicDailyBestNeck >= 15) {
            unlockMode("sprint", announce);
        }
    }

    function loadUnlockedAchievements() {
        var map = {};
        var raw = readJsonStore(ACHIEVEMENTS_KEY, {});
        if (Array.isArray(raw)) {
            raw.forEach(function (id) {
                if (ACHIEVEMENT_ORDER.indexOf(id) >= 0) {
                    map[id] = true;
                }
            });
        } else if (raw && typeof raw === "object") {
            ACHIEVEMENT_ORDER.forEach(function (id) {
                if (raw[id]) {
                    map[id] = true;
                }
            });
        }
        return map;
    }

    var unlockedAchievements = loadUnlockedAchievements();

    function saveAchievements() {
        store.set(ACHIEVEMENTS_KEY, JSON.stringify(unlockedAchievements));
    }

    function isAchievementUnlocked(id) {
        return Boolean(unlockedAchievements[id]);
    }

    function unlockAchievement(id, announce) {
        if (ACHIEVEMENT_ORDER.indexOf(id) < 0 || isAchievementUnlocked(id)) {
            return false;
        }
        unlockedAchievements[id] = true;
        saveAchievements();
        if (announce !== false) {
            recordRunNotice("achievement", "achievement unlocked · " + ACHIEVEMENT_META[id].name);
        }
        return true;
    }

    function achievementProgress(id) {
        var current = 0;
        if (id === "century") {
            current = lifetimeStats.classicWrappedBestNeck;
        } else if (id === "survivor") {
            current = lifetimeStats.bestRunScore;
        } else if (id === "flawlessChain") {
            current = lifetimeStats.flawlessBest;
        } else if (id === "weeklyGoose") {
            current = lifetimeStats.bestDailyStreak;
        } else if (id === "ghostHunter") {
            current = lifetimeStats.ghostWins;
        }
        var target = ACHIEVEMENT_META[id].target;
        var unlocked = isAchievementUnlocked(id);
        return {
            current: unlocked ? target : Math.min(target, Math.floor(current)),
            rawCurrent: current,
            target: target,
            unlocked: unlocked
        };
    }

    function evaluatePersistedAchievements(announce) {
        ACHIEVEMENT_ORDER.forEach(function (id) {
            var p = achievementProgress(id);
            if (p.rawCurrent >= p.target) {
                unlockAchievement(id, announce);
            }
        });
    }

    function updateRunLifetimeStats(g, persist) {
        if (!g) {
            return;
        }
        var neck = g.goose && g.goose.length ? g.goose.length : 1;
        lifetimeStats.longestNeck = Math.max(lifetimeStats.longestNeck, neck);
        if (g.mode === "classic" || g.mode === "daily") {
            lifetimeStats.classicDailyBestNeck = Math.max(lifetimeStats.classicDailyBestNeck, neck);
        }
        if (g.mode === "classic" || g.mode === "wrapped") {
            lifetimeStats.classicWrappedBestNeck = Math.max(lifetimeStats.classicWrappedBestNeck, neck);
        }
        lifetimeStats.bestRunScore = Math.max(lifetimeStats.bestRunScore, g.score || 0);
        lifetimeStats.flawlessBest = Math.max(lifetimeStats.flawlessBest, g.flawlessChain || 0);
        if (persist !== false) {
            saveLifetimeStats();
        }
    }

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
    var linkGhostMode = null;
    var linkGhostBeat = null;
    var linkGhostSession = false;
    var directLinkView = false;
    var lastHonkAtMs = -10000;
    var challengeTarget = null;
    var lastRunBeatTarget = false;
    var targetBeatAnnounced = false;
    var ghostOn = store.get("gooseGameGhost", "false") === "true";
    var padOn = store.get("gooseGamePad", "false") === "true";
    var gameOverShownAt = 0;
    var musicOn = store.get("applegeeseMusic", "false") === "true";
    var sfxOn = store.get("applegeeseSfx", "true") === "true";
    var lastTouchInputAt = -100000000;
    var statsModalOpen = false;
    var lbModalOpen = false;
    var lbSelectedMode = "daily";
    var lbDayOffset = 0;
    var lbWeekOffset = 0;
    var pendingRaceId = null;
    var pendingReviewId = null;
    var reviewSession = false;
    var currentRunTicket = null;
    var currentRunTicketPromise = null;
    var runTicketFailed = false;
    var runTicketEligibleForRun = false;
    var ticketFetchSeq = 0;
    var pendingReportId = null;
    var initialSessionDim = null;
    var activeRaceSource = null;
    var analyticsMap = new Map();
    var analyticsRunsFinished = 0;
    var activeRaceSeedDay = null;
    var screen = "opening";

    (function readChallengeParams() {
        try {
            var pathMatch = window.location.pathname.match(/^\/r\/([A-Z2-7]{8})\/?$/);
            var params = new URLSearchParams(window.location.search);
            var reviewParam = params.get("review");
            if (reviewParam && /^[A-Z2-7]{8}$/.test(reviewParam)) {
                pendingReviewId = reviewParam;
                directLinkView = true;
                return;
            }
            var raceParam = params.get("race");
            if (pathMatch) {
                pendingRaceId = pathMatch[1];
                initialSessionDim = "r-link";
                activeRaceSource = "r-link";
            } else if (raceParam && /^[A-Z2-7]{8}$/.test(raceParam)) {
                pendingRaceId = raceParam;
                initialSessionDim = "ghost-link";
                activeRaceSource = "ghost-link";
            }
            if (pendingRaceId) {
                directLinkView = true;
                if (pathMatch) {
                    try {
                        window.history.replaceState(null, "", "/");
                    } catch (historyError) {
                        // replaceState is best-effort; race still runs from captured id.
                    }
                }
                return;
            }
            var m = params.get("mode");
            var rawDay = params.get("day");
            var hasValidDay = rawDay !== null && isValidDayString(rawDay);
            var hasDirectModeParam = Boolean(m && Object.prototype.hasOwnProperty.call(MODES, m));
            if (hasValidDay) {
                dailyDay = rawDay;
            }
            if (hasDirectModeParam) {
                mode = m;
                directLinkView = true;
            } else if (hasValidDay) {
                mode = "daily";
            }
            var rawBeat = params.get("beat");
            if (rawBeat !== null) {
                if (mode === "sprint" && /^\d+(?:\.\d+)?$/.test(rawBeat)) {
                    var sprintBeat = Number(rawBeat);
                    if (isFinite(sprintBeat) && sprintBeat > 0 && sprintBeat <= 86400) {
                        challengeTarget = Math.round(sprintBeat * 10) / 10;
                        directLinkView = true;
                    }
                } else if (/^\d+$/.test(rawBeat)) {
                    var parsedBeat = Number(rawBeat);
                    if (
                        isFinite(parsedBeat) &&
                        Math.floor(parsedBeat) === parsedBeat &&
                        parsedBeat > 0 &&
                        parsedBeat <= 9007199254740991
                    ) {
                        challengeTarget = parsedBeat;
                        directLinkView = true;
                    }
                }
            }
            if (hasDirectModeParam && challengeTarget !== null) {
                unlockMode(mode, false);
            }
            var rawGhost = params.get("ghost");
            if (rawGhost) {
                var decodedGhost = decodeGhostToken(rawGhost);
                if (isDecodedGhostUsable(decodedGhost)) {
                    linkGhostData = decodedGhost;
                    linkGhostDay = mode === "daily" ? dailyDay : null;
                    linkGhostMode = mode;
                    linkGhostBeat = challengeTarget;
                    linkGhostSession = true;
                    if (!initialSessionDim) initialSessionDim = "ghost-link";
                    if (!activeRaceSource) activeRaceSource = "rival";
                    // Session-only challenge ghost: never overwrite the saved ghost preference.
                    directLinkView = true;
                }
            }
        } catch (error) {
            // Ignore malformed query strings.
        }
    })();

    evaluateModeUnlocks(false);
    evaluatePersistedAchievements(false);

    function isGhostSessionActive() {
        return Boolean(
            linkGhostSession &&
            linkGhostData &&
            isDecodedGhostUsable(linkGhostData) &&
            linkGhostMode === mode &&
            (linkGhostMode !== "daily" || linkGhostDay === dailyDay)
        );
    }

    function isGhostEnabled() {
        return Boolean(ghostOn || isGhostSessionActive());
    }

    function noteTouchInput() {
        lastTouchInputAt = performance.now();
    }

    function currentTurnGraceMs() {
        if (coarsePointerQuery.matches) {
            return TURN_GRACE_MS;
        }
        return performance.now() - lastTouchInputAt < TOUCH_GRACE_WINDOW_MS
            ? TURN_GRACE_MS
            : 0;
    }

    var colors = {};
    var highScores = {
        classic: 0,
        wrapped: 0,
        timed: 0,
        daily: 0,
        sprint: 0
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
        return '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + inner + "</svg>";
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

    var MODE_ICONS = {
        classic: '<rect x="2.5" y="2.5" width="11" height="11"/><path d="M8 2.5v11M2.5 8h11"/>',
        daily: '<rect x="2.5" y="3.5" width="11" height="10"/><path d="M2.5 7h11"/><path d="M5 2v3M11 2v3"/>',
        wrapped: '<path d="M5 2.5H2.5v11H5"/><path d="M11 2.5h2.5v11H11"/><path d="M5.5 8h5"/><path d="M8.5 5.5 11 8l-2.5 2.5"/>',
        timed: '<rect x="2.5" y="4.5" width="11" height="9"/><path d="M5.5 4.5v-2h5v2"/><path d="M8 7v3l2 1"/>',
        sprint: '<path d="M9 2 4.5 9H8l-1 5 4.5-7H8z"/>'
    };

    function modeIconSvg(id) {
        return '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">' +
            (MODE_ICONS[id] || MODE_ICONS.classic) +
            "</svg>";
    }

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
        applyMusicMood();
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

            var textWrap = document.createElement("span");
            textWrap.className = "scheme-option-text";

            var label = document.createElement("span");
            label.className = "scheme-option-label";
            label.textContent = SCHEME_SHORT[id];

            var moodEl = document.createElement("small");
            moodEl.className = "scheme-mood";
            moodEl.textContent = MOODS[id].moodName;

            textWrap.appendChild(label);
            textWrap.appendChild(moodEl);

            var check = document.createElement("span");
            check.className = "scheme-check";
            check.setAttribute("aria-hidden", "true");
            check.textContent = id === scheme ? "✓" : "";

            btn.appendChild(sw);
            btn.appendChild(textWrap);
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
        var menuW = menuEl.offsetWidth || 198;
        var menuH = menuEl.offsetHeight || 350;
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
        closeStatsModal(false);
        closeLeaderboardModal(false);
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
        recordRunNotice("style", "style unlocked · " + STYLE_META[id].label);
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
        var menuW = menuEl.offsetWidth || 250;
        var menuH = menuEl.offsetHeight || 240;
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
        closeStatsModal(false);
        closeLeaderboardModal(false);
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

    function anyOverlayOpen() {
        return anyDropdownOpen() || statsModalOpen || lbModalOpen;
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

    var MOODS = {
        blood: {
            moodName: "a harmonic minor",
            root: 45,
            leadRoot: 69,
            scale: [0, 2, 3, 5, 7, 8, 11],
            bassType: "triangle",
            leadType: "square",
            bassCutoff: 680,
            bassQ: 0.9,
            leadCutoff: 1700,
            leadQ: 1.1,
            bassGain: 0.2,
            leadGain: 0.064,
            bassAttack: 0.008,
            leadAttack: 0.006,
            bassDur: 1.6,
            leadDur: 1.2,
            hatCutoff: 7600,
            bassBarDegrees: [0, 5, 6, 4],
            bassSteps: { 0: 0, 3: 0, 6: 4, 8: 0, 11: 2, 14: 0 },
            motif: [0, null, 2, null, 4, null, 6, 4, 0, null, 3, null, 6, null, 4, null]
        },
        rosepine: {
            moodName: "d minor pentatonic",
            root: 38,
            leadRoot: 62,
            scale: [0, 3, 5, 7, 10],
            bassType: "triangle",
            leadType: "triangle",
            bassCutoff: 480,
            bassQ: 0.7,
            leadCutoff: 980,
            leadQ: 0.7,
            bassGain: 0.17,
            leadGain: 0.05,
            bassAttack: 0.022,
            leadAttack: 0.024,
            bassDur: 1.9,
            leadDur: 2.1,
            hatCutoff: 5400,
            bassBarDegrees: [0, 4, 2, 3],
            bassSteps: { 0: 0, 6: 0, 8: 3, 10: 2, 14: 1 },
            motif: [0, null, 1, null, 2, null, 1, null, 3, null, 2, 1, 0, null, null, null]
        },
        dawn: {
            moodName: "lydian major-7",
            root: 48,
            leadRoot: 72,
            scale: [0, 2, 4, 6, 7, 11],
            bassType: "sine",
            leadType: "sine",
            bassCutoff: 1100,
            bassQ: 0.5,
            leadCutoff: 3600,
            leadQ: 0.5,
            bassGain: 0.18,
            leadGain: 0.048,
            bassAttack: 0.03,
            leadAttack: 0.008,
            bassDur: 2.6,
            leadDur: 2.8,
            hatCutoff: 8200,
            bell: true,
            bassBarDegrees: [0, 4, 1, 5],
            bassSteps: { 0: 0, 8: 0, 11: 4, 14: 0 },
            motif: [0, null, 3, null, 4, null, 5, null, 3, null, 2, null, 1, null, 4, null]
        },
        paper: {
            moodName: "c minor chiptune",
            root: 36,
            leadRoot: 60,
            scale: [0, 2, 3, 5, 7, 8, 10],
            bassType: "square",
            leadType: "square",
            bassCutoff: 1900,
            bassQ: 0.8,
            leadCutoff: 4600,
            leadQ: 0.7,
            bassGain: 0.1,
            leadGain: 0.048,
            bassAttack: 0.002,
            leadAttack: 0.002,
            bassDur: 0.75,
            leadDur: 0.8,
            hatCutoff: 8800,
            arp: true,
            arpOffsets: [0, 2, 4, 7, 0, 2, 4, 2, 0, 2, 4, 7, 4, 2, 1, 2],
            bassBarDegrees: [0, 5, 3, 4],
            bassSteps: { 0: 0, 3: 0, 6: 2, 8: 0, 11: 4, 14: 2 },
            motif: [0, null, 4, null, 7, null, 4, null, 5, null, 2, null, 4, null, 2, null]
        },
        catppuccin: {
            moodName: "dreamy minor 9",
            root: 38,
            leadRoot: 62,
            scale: [0, 3, 7, 10, 14],
            bassType: "triangle",
            leadType: "sawtooth",
            bassCutoff: 420,
            bassQ: 0.9,
            leadCutoff: 880,
            leadQ: 1.2,
            bassGain: 0.18,
            leadGain: 0.04,
            bassAttack: 0.025,
            leadAttack: 0.038,
            bassDur: 2.2,
            leadDur: 2.9,
            hatCutoff: 4800,
            bassBarDegrees: [0, 3, 1, 2],
            bassSteps: { 0: 0, 8: 0, 11: 2, 14: 1 },
            motif: [0, null, 2, null, 4, null, 3, null, 1, null, 3, null, 2, null, 1, null]
        },
        gruvbox: {
            moodName: "e dorian",
            root: 40,
            leadRoot: 64,
            scale: [0, 2, 3, 5, 7, 9, 10],
            bassType: "sawtooth",
            leadType: "square",
            bassCutoff: 480,
            bassQ: 1.3,
            leadCutoff: 1120,
            leadQ: 1.4,
            bassGain: 0.15,
            leadGain: 0.05,
            bassAttack: 0.01,
            leadAttack: 0.01,
            bassDur: 1.25,
            leadDur: 1.35,
            hatCutoff: 6800,
            bassBarDegrees: [0, 3, 4, 2],
            bassSteps: { 0: 0, 3: 0, 6: 2, 10: 4, 11: 0, 14: 3 },
            motif: [0, null, 2, 3, null, 4, null, 2, 0, null, 5, null, 4, 3, 2, null]
        },
        tokyonight: {
            moodName: "f# minor synthwave",
            root: 42,
            leadRoot: 66,
            scale: [0, 2, 3, 5, 7, 8, 10],
            bassType: "sawtooth",
            leadType: "sawtooth",
            bassCutoff: 760,
            bassQ: 1.5,
            leadCutoff: 2900,
            leadQ: 1.6,
            bassGain: 0.13,
            leadGain: 0.056,
            bassAttack: 0.004,
            leadAttack: 0.008,
            bassDur: 0.85,
            leadDur: 1.5,
            hatCutoff: 8200,
            octaveBass: true,
            bassBarDegrees: [0, 5, 4, 6],
            bassSteps: { 0: 0, 6: 0, 8: 0, 14: 0 },
            motif: [0, 4, 2, 4, 0, 4, 5, 4, 2, null, 4, null, 6, 5, 4, 2]
        }
    };

    function degreeNote(tonic, scale, degree) {
        var len = scale.length;
        var oct = Math.floor(degree / len);
        var idx = ((degree % len) + len) % len;
        return tonic + 12 * oct + scale[idx];
    }

    Object.keys(MOODS).forEach(function (id) {
        var m = MOODS[id];
        m.lead = [];
        for (var bar = 0; bar < 4; bar++) {
            var shift = bar === 1 ? 0 : (bar === 2 ? 2 : (bar === 3 ? -1 : 0));
            for (var i = 0; i < 16; i++) {
                var deg = m.motif[i];
                m.lead.push(deg === null ? 0 : degreeNote(m.leadRoot, m.scale, deg + (i % 3 === 0 ? 0 : shift)));
            }
        }
    });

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
                applyMusicMood();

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

    function applyMusicMood() {
        if (!audioCtx) {
            return;
        }
        try {
            var mood = MOODS[scheme] || MOODS.blood;
            var now = audioCtx.currentTime;
            if (bassFilterBus) {
                bassFilterBus.type = "lowpass";
                bassFilterBus.Q.setTargetAtTime(mood.bassQ, now, 0.02);
                bassFilterBus.frequency.setTargetAtTime(mood.bassCutoff, now, 0.02);
            }
            if (leadFilterBus) {
                leadFilterBus.type = "lowpass";
                leadFilterBus.Q.setTargetAtTime(mood.leadQ, now, 0.02);
                leadFilterBus.frequency.setTargetAtTime(mood.leadCutoff, now, 0.02);
            }
            if (hatFilterNode) {
                hatFilterNode.frequency.setTargetAtTime(mood.hatCutoff || 7600, now, 0.03);
            }
        } catch (error) {
            // Filter automation is best-effort across browsers.
        }
    }

    function seqBass(when, note, dur, gainVal, mood) {
        mood = mood || MOODS[scheme] || MOODS.blood;
        synthTone(bassFilterBus || musicBus, when, {
            freq: midiHz(note),
            dur: dur,
            type: mood.bassType,
            gain: gainVal || mood.bassGain,
            attack: mood.bassAttack
        });
    }

    function seqLead(when, note, dur, mood) {
        mood = mood || MOODS[scheme] || MOODS.blood;
        synthTone(leadFilterBus || musicBus, when, {
            freq: midiHz(note),
            dur: dur * (mood.leadDur || 1),
            type: mood.leadType,
            gain: mood.leadGain,
            attack: mood.leadAttack
        });
        if (mood.bell) {
            synthTone(leadFilterBus || musicBus, when, {
                freq: midiHz(note + 12),
                dur: dur * (mood.leadDur || 1.8) * 0.8,
                type: "sine",
                gain: mood.leadGain * 0.26,
                attack: 0.004
            });
        }
    }

    function openMusicBus() {
        if (!audioCtx || !musicBus || musicBusOpen) {
            return;
        }
        var now = audioCtx.currentTime;
        musicBusOpen = true;
        musicBus.gain.cancelScheduledValues(now);
        musicBus.gain.setTargetAtTime(1.15, now, 0.03);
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
        return mode === "timed" && game.timeLeftMs > 0 && game.timeLeftMs <= 10000;
    }

    function musicShouldSound() {
        if (!musicOn || document.hidden) {
            return false;
        }
        if (screen === "opening" && !leavingOpening) {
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
            // Read the live scheme per scheduled step so palette switches take effect next step.
            var mood = MOODS[scheme] || MOODS.blood;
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

            // Adaptive layers: kick+bass at neck 1-5, hats from neck 6, lead from neck 12 (or combo).
            if (doubleTime) {
                seqHat(ac, when, s16 % 2 === 1 ? 0.065 : 0.036, 0.03, mood.hatCutoff);
            } else if (neckLevel >= 6) {
                if (s16 % 4 === 2) {
                    seqHat(ac, when, 0.068, 0.05, mood.hatCutoff);
                } else if (s16 % 2 === 1) {
                    seqHat(ac, when, 0.026, 0.026, mood.hatCutoff);
                }
            }

            if (mood.octaveBass) {
                // Driving synthwave octave saw bass on 8th notes (plus a 16th pickup on bar ends).
                if (s16 % 2 === 0 || s16 === 15) {
                    var octJump = s16 % 4 === 2 ? mood.scale.length : 0;
                    var octDeg = mood.bassBarDegrees[bar] + octJump;
                    seqBass(
                        when,
                        degreeNote(mood.root, mood.scale, octDeg),
                        STEP_SEC * mood.bassDur,
                        mood.bassGain * (s16 % 4 === 2 ? 0.85 : 1),
                        mood
                    );
                }
            } else {
                var hasBassStep = Object.prototype.hasOwnProperty.call(mood.bassSteps, String(s16));
                if (hasBassStep) {
                    var bassDeg = mood.bassBarDegrees[bar] + mood.bassSteps[s16];
                    seqBass(
                        when,
                        degreeNote(mood.root, mood.scale, bassDeg),
                        STEP_SEC * mood.bassDur * (doubleTime ? 0.7 : 1),
                        mood.bassGain,
                        mood
                    );
                } else if (doubleTime && s16 % 2 === 0) {
                    seqBass(
                        when,
                        degreeNote(mood.root, mood.scale, mood.bassBarDegrees[bar] + mood.scale.length),
                        STEP_SEC * 0.8,
                        mood.bassGain * 0.6,
                        mood
                    );
                }
            }

            var leadActive = neckLevel >= 12 || (doubleTime && neckLevel >= 6);
            if (leadActive && mood.arp) {
                if (doubleTime || s16 % 2 === 0) {
                    var arpDeg = mood.bassBarDegrees[bar] + mood.arpOffsets[s16];
                    seqLead(
                        when,
                        degreeNote(mood.leadRoot, mood.scale, arpDeg),
                        STEP_SEC * (doubleTime ? 0.55 : 0.8),
                        mood
                    );
                }
            } else if (leadActive && mood.lead[s64]) {
                seqLead(when, mood.lead[s64], STEP_SEC * (doubleTime ? 0.65 : 1.15), mood);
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

        lifetimeStats.honks += 1;
        saveLifetimeStats();
        addBloomForElement(btn, 1.2);
        playHonkSound(Number(btn.getAttribute("data-goose")) || 0);

        musicOn = true;
        store.set("applegeeseMusic", "true");
        syncToggles();
        syncMusic();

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
        closeStatsModal(false);
        closeLeaderboardModal(false);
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

        if (name !== "over") {
            cancelPostFlow();
        }

        syncPadUI();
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

    function quantizeSprintMs(ms) {
        return Math.round(Math.max(0, Number(ms) || 0) / 100) * 100;
    }

    function formatSprintSeconds(ms) {
        return (Math.max(0, Math.round(Number(ms) || 0)) / 1000).toFixed(1);
    }

    function formatSprintTime(ms) {
        return formatSprintSeconds(ms) + "s";
    }

    function formatLiveSprintTime(ms) {
        return (Math.max(0, Number(ms) || 0) / 1000).toFixed(1) + "s";
    }

    function buildModeDots() {
        var dotsEl = $("modeDots");
        if (!dotsEl || dotsEl.childElementCount === MODE_ORDER.length) {
            return;
        }
        dotsEl.replaceChildren();
        MODE_ORDER.forEach(function (id) {
            var dot = document.createElement("button");
            dot.type = "button";
            dot.className = "mode-dot";
            dot.id = "modeDot-" + id;
            dot.setAttribute("data-mode-dot", id);
            dot.addEventListener("click", function () {
                selectMenuMode(id);
            });
            dotsEl.appendChild(dot);
        });
    }

    function syncStepperUI() {
        buildModeDots();
        var unlocked = isModeUnlocked(mode);
        setText($("modeName"), mode);
        var modeIconEl = $("modeIcon");
        if (modeIconEl) {
            var nextIconMarkup = modeIconSvg(mode);
            if (modeIconEl.innerHTML !== nextIconMarkup) {
                modeIconEl.innerHTML = nextIconMarkup;
            }
        }
        $("modeStepLabel").classList.toggle("locked", !unlocked);
        $("modeLock").hidden = unlocked;

        var subtitle = $("modeSubtitle");
        var subtitleText = $("modeSubtitleText") || subtitle;
        if (unlocked) {
            setText(subtitleText, mode === "daily" ? dailySubtitleText(dailyDay) : MODES[mode].desc);
        } else {
            setText(subtitleText, MODES[mode].unlockHint || "locked");
        }
        subtitle.classList.toggle("locked", !unlocked);

        var playBtn = $("playBtn");
        playBtn.disabled = !unlocked;
        playBtn.setAttribute("aria-disabled", String(!unlocked));
        playBtn.title = unlocked ? "play" : (MODES[mode].unlockHint || "locked");

        $("modeDots").querySelectorAll(".mode-dot").forEach(function (dot) {
            var id = dot.getAttribute("data-mode-dot");
            var u = isModeUnlocked(id);
            var active = id === mode;
            dot.classList.toggle("active", active);
            dot.classList.toggle("unlocked", u);
            dot.classList.toggle("locked", !u);
            dot.setAttribute("aria-pressed", String(active));
            dot.setAttribute(
                "aria-label",
                id + (active ? ", selected" : "") + (u ? "" : ", locked")
            );
            dot.title = u ? id : id + " · " + (MODES[id].unlockHint || "locked");
        });
    }

    function selectMenuMode(nextMode) {
        if (!Object.prototype.hasOwnProperty.call(MODES, nextMode)) {
            return;
        }
        if (mode !== nextMode && challengeTarget !== null) {
            // A URL challenge belongs to its URL mode; don't leak beat targets into another mode.
            challengeTarget = null;
            lastRunBeatTarget = false;
        }
        mode = nextMode;
        refreshMenu();
    }

    function stepMenuMode(delta) {
        var idx = MODE_ORDER.indexOf(mode);
        if (idx < 0) {
            idx = 0;
        }
        var next = (idx + delta + MODE_ORDER.length) % MODE_ORDER.length;
        selectMenuMode(MODE_ORDER[next]);
    }

    function renderWeekSquares(map) {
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
    }

    function refreshMenu() {
        var isDaily = mode === "daily";
        var isSprint = mode === "sprint";
        var week = $("week");
        var dailyStrip = $("dailyStrip");

        // Fixed-height streak slot: both strips occupy the exact same grid cell.
        week.hidden = false;
        dailyStrip.hidden = false;
        week.classList.toggle("slot-hidden", isDaily);
        dailyStrip.classList.toggle("slot-hidden", !isDaily);
        week.setAttribute("aria-hidden", String(isDaily));
        dailyStrip.setAttribute("aria-hidden", String(!isDaily));

        if (isDaily) {
            refreshHighScores();
            var todayUtc = utcDayKey(0);
            var info = dailyStreakInfo();
            setText($("bestVal"), readNumber(dailyBestKey(dailyDay)));
            setText($("todayVal"), readNumber(dailyBestKey(todayUtc)));
            setText($("streakVal"), info.count);
            setText($("hint"), MODES.daily.hint);
            renderDailyStrip();
        } else if (isSprint) {
            refreshHighScores();
            var sprintBest = lifetimeStats.bestSprintMs || highScores.sprint;
            setText($("bestVal"), sprintBest ? formatSprintTime(sprintBest) : "—");
            setText($("todayVal"), "—");
            setText($("streakVal"), "—");
            setText($("hint"), MODES.sprint.hint);
            renderWeekSquares(daysFromRecord(readRecord(mode)));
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

            renderWeekSquares(map);
        }

        syncStepperUI();
        syncStyleMenu();
        updateTargetPills();
        updateMenuTopRow();
        syncToggles();
    }

    function updateTargetPills() {
        var menuPill = $("menuTarget");
        var hudPill = $("hudTarget");
        menuPill.hidden = false;
        if (challengeTarget === null) {
            menuPill.classList.add("slot-hidden");
            hudPill.hidden = true;
            syncStatusStackVisibility();
            return;
        }
        menuPill.classList.remove("slot-hidden");
        hudPill.hidden = false;
        var targetLabel = mode === "sprint" ? challengeTarget.toFixed(1) + "s" : String(challengeTarget);
        var label = "beat " + targetLabel;
        var beatenLabel = "✓ " + label;
        var hudBeaten = Boolean(
            game &&
            !runOver &&
            screen === "play" &&
            mode !== "sprint" &&
            game.score > challengeTarget
        );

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
        stack.hidden =
            $("hudTarget").hidden &&
            $("ghostStatus").hidden;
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
                    grid: GRID,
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
                    grid: GRID,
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
        var ghostActive = isGhostEnabled();
        ghostBtn.innerHTML = ICON.ghost + '<span class="toggle-text">ghost</span><i class="toggle-dot" aria-hidden="true"></i>';
        ghostBtn.setAttribute("aria-pressed", String(ghostActive));
        ghostBtn.setAttribute("aria-label", "Ghost " + (ghostActive ? "on" : "off"));
        ghostBtn.setAttribute(
            "title",
            isGhostSessionActive() && !ghostOn ? "Ghost on (challenge session)" : "Ghost " + (ghostActive ? "on" : "off")
        );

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
                btn.innerHTML = icon + '<span class="toggle-text">' + kind + '</span><i class="toggle-dot" aria-hidden="true"></i>';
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
        var show = Boolean(padOn && screen === "play" && game && !runOver && !game.over);
        $("dpad").hidden = !show;
        if (!show && typeof resetPadPointer === "function") {
            resetPadPointer();
        }
    }

    function syncPadToggle() {
        var btn = $("padToggle");
        if (!btn) {
            return;
        }
        var icon = '<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="2" width="4" height="12"/><rect x="2" y="6" width="12" height="4"/></svg>';
        btn.innerHTML = icon + '<span class="toggle-text">pad</span><i class="toggle-dot" aria-hidden="true"></i>';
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

    /* ---------- ghost track reconstruction (token codecs live in sim.js) ---------- */

    // Reconstruct exact cumulative step timestamps times[i] from stepIntervalMs segments.
    function buildGhostTrack(decoded, wrapMode, targetScore, runMode, targetTimeMs) {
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
        var appleTrack = [0];
        var body = [{ x: startX, y: startY }];
        var curDir = "right";
        var turnIdx = 0;
        var appleIdx = 0;
        var spdIdx = 0;
        var intervalMs = Math.max(20, Math.min(1000, decoded.initialIntervalMs || 100));
        var ghostScore = 0;
        var applesCount = 0;
        var endTime = 0;
        var died = false;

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
                died = true;
                break;
            }

            while (appleIdx < apples.length && apples[appleIdx].tick < k) {
                appleIdx++;
            }
            var ate = false;
            body.unshift({ x: nx, y: ny });
            if (appleIdx < apples.length && apples[appleIdx].tick === k) {
                ate = true;
                applesCount += 1;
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
            appleTrack.push(applesCount);
        }

        if (!endTime) {
            endTime = times[times.length - 1] || 0;
        }

        var ghostTargetTime = Number(targetTimeMs) || 0;
        if (runMode === "sprint" && ghostTargetTime > 0 && !died) {
            // Scale replay step timestamps to the recorded finish time so playback follows g.elapsedMs exactly.
            var lastTickTime = times[times.length - 1] || 0;
            if (lastTickTime > 0) {
                for (var ti = 0; ti < times.length; ti++) {
                    times[ti] = (times[ti] / lastTickTime) * ghostTargetTime;
                }
            }
            endTime = ghostTargetTime;
        }

        return {
            path: path,
            lengths: lengths,
            times: times,
            dirs: dirs,
            scoreTrack: scoreTrack,
            appleTrack: appleTrack,
            cursor: 0,
            endTime: endTime,
            targetTimeMs: ghostTargetTime,
            finished: !died && endTick > 0,
            died: died,
            apples: 0,
            score: 0,
            finalScore: Number(targetScore) > 0 ? Number(targetScore) : ghostScore,
            targetScore: Number(targetScore) || 0,
            out: false
        };
    }


    function pointsFitGrid(points) {
        if (!Array.isArray(points)) {
            return true;
        }
        for (var i = 0; i < points.length; i++) {
            var p = points[i];
            if (
                !p ||
                typeof p.x !== "number" ||
                typeof p.y !== "number" ||
                p.x < 0 ||
                p.y < 0 ||
                p.x >= GRID ||
                p.y >= GRID
            ) {
                return false;
            }
        }
        return true;
    }

    function isDecodedGhostUsable(decoded) {
        if (!decoded || typeof decoded !== "object" || decoded.grid !== GRID) {
            return false;
        }
        return pointsFitGrid(decoded.path);
    }

    function isSavedGhostUsable(saved) {
        if (!saved || typeof saved !== "object" || saved.grid !== GRID) {
            return false;
        }
        return pointsFitGrid(saved.path);
    }

    function selectGhostTokenForRun() {
        if (!isGhostEnabled()) {
            return null;
        }
        if (isGhostSessionActive()) {
            return {
                decoded: linkGhostData,
                score: mode === "sprint" ? 0 : (linkGhostBeat || challengeTarget || 0),
                timeMs: mode === "sprint" && linkGhostBeat ? Math.round(linkGhostBeat * 1000) : 0,
                shared: true
            };
        }
        if (mode === "daily") {
            try {
                var rawD = store.get(DAILY_GHOST_PREFIX + dailyDay, "");
                if (!rawD) {
                    return null;
                }
                var parsedD = JSON.parse(rawD);
                if (!isSavedGhostUsable(parsedD)) {
                    return null;
                }
                var decD = decodeGhostToken(parsedD.token);
                return isDecodedGhostUsable(decD)
                    ? { decoded: decD, score: Number(parsedD.score) || 0 }
                    : null;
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
            if (!isSavedGhostUsable(parsed)) {
                return null;
            }
            var dec = decodeGhostToken(parsed.token);
            return isDecodedGhostUsable(dec)
                ? {
                    decoded: dec,
                    score: Number(parsed.score) || 0,
                    timeMs: Number(parsed.timeMs) || 0,
                    shared: false
                }
                : null;
        } catch (error) {
            return null;
        }
    }

    function makeGhostReplayState(pick, runMode) {
        if (!pick || !isDecodedGhostUsable(pick.decoded)) {
            return null;
        }
        var track = buildGhostTrack(
            pick.decoded,
            runMode === "wrapped",
            pick.score,
            runMode,
            pick.timeMs || 0
        );
        if (!track || !pointsFitGrid(track.path)) {
            return null;
        }
        track.shared = Boolean(pick.shared);
        return track;
    }

    // Unified elapsed-time playback path for local personal-best, Sprint PB and URL ghosts.
    function getGhostSegments(g) {
        if (!g || !isGhostEnabled()) {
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
        if (ghost.appleTrack && ghost.appleTrack[cursor] !== undefined) {
            ghost.apples = ghost.appleTrack[cursor];
        }

        if (ghost.times.length > 1 && g.elapsedMs >= ghost.endTime) {
            ghost.out = true;
            ghost.apples = ghost.appleTrack ? (ghost.appleTrack[ghost.appleTrack.length - 1] || ghost.apples) : ghost.apples;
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
        var seedDay = activeRaceSeedDay || (mode === "daily" ? dailyDay : utcDayKey(0));
        var g = createSim({ mode: mode, day: seedDay });
        // Client-only presentation / profile fields (never read by sim.js stepSim).
        g.honkFlashMs = 0;
        g.shieldFlashMs = 0;
        g.particles = [];
        g.shockwaves = [];
        g.newUnlocks = [];
        g.unlockNotices = [];
        g.noticesFinalized = false;
        g.sharedGhostRun = false;
        g.sharedChallengeRecorded = false;
        g.ghostReplay = makeGhostReplayState(selectGhostTokenForRun(), mode);
        g.sharedGhostRun = Boolean(g.ghostReplay && g.ghostReplay.shared);
        return g;
    }

    function wouldLethallyCollide(g, dirName) {
        return wouldCollide(g, dirName);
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

        // Client-side turn grace only delays tick processing; input is logged inside stepSim.
        if (uiGrace && uiGrace.active) {
            if (isSafeGraceTurn(game, directionName)) {
                uiDirQueue = [directionName];
                uiGrace = null;
                tickAccMs = game.stepIntervalMs;
            }
            return;
        }

        var last = uiDirQueue.length
            ? uiDirQueue[uiDirQueue.length - 1]
            : game.dir;
        var a = DIRS[last];
        var b = DIRS[directionName];
        var same = a.x === b.x && a.y === b.y;
        var reverse = a.x === -b.x && a.y === -b.y;

        if (same || reverse || uiDirQueue.length >= DIR_QUEUE_MAX) {
            return;
        }
        uiDirQueue.push(directionName);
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

    function presentSimEffects(g) {
        var fx = g.fx || [];
        for (var i = 0; i < fx.length; i++) {
            var ev = fx[i];
            if (ev.type === "eat") {
                spawnBurst(g, ev.x + 0.5, ev.y + 0.5, ev.golden ? "golden" : "apple", 10, {
                    life: 0.6,
                    speedMin: 2.2,
                    speedRand: 4.4,
                    jitter: 0.2,
                    sizeRatio: 0.14,
                    spread: 0.7
                });
                playSfx(ev.golden ? "golden" : "eat");
                buzzEat();
            } else if (ev.type === "power") {
                spawnBurst(g, ev.x + 0.5, ev.y + 0.5, "accent", 16);
                playSfx("power");
            } else if (ev.type === "shield") {
                g.shieldFlashMs = 500;
                playSfx("shield");
            }
        }
    }

    function runOneSimTick(nextInput) {
        var g = game;
        if (!g || runOver) {
            return;
        }
        var applesBefore = g.applesEaten || 0;
        stepSim(g, nextInput);
        presentSimEffects(g);

        if (g.applesEaten > applesBefore) {
            var ateCount = g.applesEaten - applesBefore;
            lifetimeStats.apples += ateCount;
            if (g.mode === "classic" || g.mode === "daily") {
                lifetimeStats.classicDailyApples += ateCount;
            }
            updateRunLifetimeStats(g, true);
            evaluateModeUnlocks(true);
        } else {
            updateRunLifetimeStats(g, false);
        }
        checkRunMilestones();

        if (g.over) {
            endRun(g.reason || "crash");
        }
    }

    // Frame dt only schedules ticks and client grace feel; sim.js advances simTimeMs per tick.
    function updatePlaying(rawDt) {
        var g = game;
        if (!g || g.over || runOver || paused || anyOverlayOpen()) {
            return;
        }

        var dt = Math.min(Math.max(0, rawDt), 250);

        if (g.shieldFlashMs > 0) {
            g.shieldFlashMs = Math.max(0, g.shieldFlashMs - dt);
        }

        if (uiGrace && uiGrace.active) {
            uiGrace.remainingMs -= dt;
            tickAccMs = 0;
            if (uiGrace.remainingMs <= 0) {
                uiGrace = null;
                runOneSimTick(null);
            }
            updateParticles(g, dt / 1000);
            return;
        }

        tickAccMs += dt;
        var steps = 0;
        while (tickAccMs >= g.stepIntervalMs && steps < 8 && !g.over && !runOver) {
            var nextInput = uiDirQueue.length ? uiDirQueue[0] : null;
            var nextDir = nextInput || g.dir;
            if (wouldLethallyCollide(g, nextDir)) {
                var graceMs = currentTurnGraceMs();
                if (graceMs > 0 && uiLastGraceTick !== g.ticks) {
                    uiLastGraceTick = g.ticks;
                    uiGrace = { active: true, remainingMs: graceMs };
                    tickAccMs = 0;
                    uiDirQueue = [];
                    break;
                }
            }
            if (nextInput) {
                uiDirQueue.shift();
            }
            var intervalBefore = g.stepIntervalMs;
            tickAccMs = Math.max(0, tickAccMs - intervalBefore);
            runOneSimTick(nextInput);
            steps++;
        }
        if (!g.over && tickAccMs > g.stepIntervalMs * 4) {
            tickAccMs = g.stepIntervalMs;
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
        // Leave room for the 1px border (and minimal kick room on portrait phones).
        var portraitPhone = window.innerWidth <= 560 && window.innerHeight >= window.innerWidth;
        var reserve = portraitPhone ? 2 : 4;
        var size = Math.max(96, Math.floor(Math.min(availW, availH)) - reserve);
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
        var inset = Math.max(1, Math.round(s * 0.11));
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
        var glitchPhase = game && !reduceMotion
            ? Math.floor(game.elapsedMs / 180) % 2
            : 0;
        var tailStart = Math.max(1, segs.length - 7);

        for (var i = segs.length - 1; i >= 0; i--) {
            var head = i === 0;
            var inset = head
                ? Math.max(1, Math.round(s * 0.08))
                : Math.max(1, Math.round(s * 0.14));
            var px = Math.round(segs[i].x * s + inset);
            var py = Math.round(segs[i].y * s + inset);
            var size = Math.max(2, Math.round(s - inset * 2));

            var segColor;
            if (style === "gold" && !isGhost) {
                segColor = "#f4c44e";
            } else if (isGhost) {
                segColor = colors.goose;
            } else if (
                rainbowActive &&
                style !== "hollow" &&
                style !== "glitch"
            ) {
                segColor = colors.rainbow[(i + phase) % colors.rainbow.length];
            } else {
                segColor = colors.goose;
            }

            if (style === "gold" && !isGhost) {
                boardCtx.fillStyle = "#f4c44e";
                boardCtx.fillRect(px, py, size, size);
                boardCtx.strokeStyle = "#ffe08a";
                boardCtx.lineWidth = 1;
                boardCtx.strokeRect(px + 0.5, py + 0.5, Math.max(1, size - 1), Math.max(1, size - 1));
            } else if (style === "hollow" && !head) {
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
            } else if (style === "glitch" && !head && i >= tailStart) {
                // Subtle alternating accent / hollow tail flicker.
                if ((i + glitchPhase) % 2 === 0) {
                    boardCtx.fillStyle = withAlpha(colors.accent, 0.78);
                    boardCtx.fillRect(px, py, size, size);
                } else {
                    boardCtx.strokeStyle = withAlpha(colors.accent, 0.85);
                    boardCtx.lineWidth = Math.max(1, Math.round(s * 0.07));
                    boardCtx.strokeRect(px + 1, py + 1, Math.max(1, size - 2), Math.max(1, size - 2));
                }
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
        var goldStyle = !isGhost && style === "gold";

        boardCtx.translate(hx, hy);
        boardCtx.rotate(v.angle);

        // High-contrast square beak (never a triangle) with a crisp separating edge.
        var beakW = Math.max(4, Math.round(s * 0.3));
        var beakH = Math.max(4, Math.round(s * 0.32));
        var beakX = Math.round(s * 0.22);
        var beakY = -Math.round(beakH / 2);
        boardCtx.fillStyle = goldStyle ? "#141414" : colors.beak;
        boardCtx.fillRect(beakX, beakY, beakW, beakH);
        boardCtx.strokeStyle = goldStyle ? "#141414" : colors.ground;
        boardCtx.lineWidth = 1;
        boardCtx.strokeRect(beakX + 0.5, beakY + 0.5, Math.max(1, beakW - 1), Math.max(1, beakH - 1));

        var eye = Math.max(2, Math.round(s * 0.14));
        var eyeX = Math.round(-s * 0.08 - eye / 2);
        var eyeOffset = Math.round(s * 0.2);
        boardCtx.fillStyle = goldStyle ? "#141414" : colors.eye;
        boardCtx.fillRect(eyeX, Math.round(-eyeOffset - eye / 2), eye, eye);
        boardCtx.fillRect(eyeX, Math.round(eyeOffset - eye / 2), eye, eye);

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
                var ghostBeakW = Math.max(2, Math.round(s * 0.25));
                var ghostBeakH = Math.max(2, Math.round(s * 0.28));
                boardCtx.fillRect(
                    Math.round(s * 0.22),
                    -Math.round(ghostBeakH / 2),
                    ghostBeakW,
                    ghostBeakH
                );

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

        // Subtle alternating ~3% contrast tiles for lanes (works on dark and light schemes).
        boardCtx.save();
        boardCtx.fillStyle = colors.text || colors.muted;
        boardCtx.globalAlpha = 0.03;
        for (var ty = 0; ty < GRID; ty++) {
            for (var tx = 0; tx < GRID; tx++) {
                if ((tx + ty) % 2 === 1) {
                    var tileX = Math.round(tx * s);
                    var tileY = Math.round(ty * s);
                    var tileW = Math.max(1, Math.round((tx + 1) * s) - tileX);
                    var tileH = Math.max(1, Math.round((ty + 1) * s) - tileY);
                    boardCtx.fillRect(tileX, tileY, tileW, tileH);
                }
            }
        }
        boardCtx.restore();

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

        var ghostDraw = (!runOver && !game.over && isGhostEnabled()) ? getGhostSegments(game) : null;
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
    var uiDirQueue = [];
    var uiGrace = null;
    var uiLastGraceTick = -1;
    var tickAccMs = 0;
    var result = { score: 0, neck: 1, golden: 0, red: 0, mode: "classic" };
    var overParticlesCleaned = false;
    var lastFrame = 0;
    var kickCount = 0;
    var visualBeatNext = 0;
    var visualBeatFromAudio = false;
    var shareNoteTimer = 0;
    var traceBtnTimer = 0;

    function sprintTargetMs() {
        return challengeTarget === null ? 0 : Math.round(challengeTarget * 1000);
    }

    function updateHud() {
        if (!game) {
            return;
        }
        var isSprint = mode === "sprint";
        $("scoreMetric").hidden = isSprint;
        $("bestMetric").hidden = isSprint;
        $("sprintProgressMetric").hidden = !isSprint;
        setText($("scoreVal"), game.score);
        setText($("hudBest"), Math.max(highScores[mode] || 0, game.score));
        setText($("neckVal"), game.goose.length);
        $("timeMetric").hidden = !(mode === "timed" || isSprint);
        setText(
            $("timeVal"),
            isSprint ? formatLiveSprintTime(game.simTimeMs) : Math.max(0, Math.ceil(game.timeLeftMs / 1000))
        );
        setText(
            $("sprintProgressVal"),
            Math.min(SPRINT_APPLES, game.applesEaten || 0) + "/" + SPRINT_APPLES
        );

        var showCombo = game.combo > 1 && game.comboTimerMs > 0 && !runOver;
        $("comboVal").hidden = !showCombo;
        if (showCombo) {
            setText($("comboVal"), "×" + game.combo);
        }

        if (
            challengeTarget !== null &&
            mode !== "sprint" &&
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
        if (!st || !isGhostEnabled() || runOver || !game || game.over) {
            el.hidden = true;
        } else {
            getGhostSegments(game); // syncs cursor, score, apple count and out state against g.elapsedMs
            el.hidden = false;
            if (mode === "sprint") {
                var appleNow = Math.min(SPRINT_APPLES, st.apples || 0);
                setText(el, st.out && appleNow < SPRINT_APPLES ? "ghost out" : "ghost · " + appleNow + "/25");
            } else {
                setText(el, st.out ? "ghost out" : "ghost · " + Math.round(st.score));
            }
            el.classList.toggle("ghost-out", Boolean(st.out));
        }
        syncStatusStackVisibility();
    }

    function ghostReplayBeaten(g, requireShared, timeMsOverride) {
        if (!g || !g.ghostReplay) {
            return false;
        }
        var st = g.ghostReplay;
        if (requireShared && !st.shared) {
            return false;
        }
        if (g.mode === "sprint") {
            if (!g.sprintCompleted) {
                return false;
            }
            var targetMs = st.targetTimeMs || st.endTime || 0;
            var playerTime = timeMsOverride !== undefined
                ? timeMsOverride
                : Math.round(g.simTimeMs);
            return Boolean(st.died || !st.finished || (targetMs > 0 && playerTime < targetMs));
        }
        var score = st.targetScore > 0 ? st.targetScore : (st.finalScore || 0);
        return score > 0 && g.score > score;
    }

    function challengeTargetBeatenNow(g, completed, timeMs) {
        if (!g || challengeTarget === null) {
            return false;
        }
        if (g.mode === "sprint") {
            return Boolean(completed && timeMs < sprintTargetMs());
        }
        return g.score > challengeTarget;
    }

    function checkRunMilestones() {
        if (!game) {
            return;
        }
        if (game.goose.length >= 20) {
            unlockStyle("hollow");
        }
        if (game.combo >= 4 && game.comboTimerMs > 0) {
            unlockStyle("stripe");
        }
        if (challengeTargetBeatenNow(game, game.sprintCompleted, Math.round(game.simTimeMs))) {
            unlockStyle("crown");
        }
        if (ghostReplayBeaten(game, false, Math.round(game.simTimeMs))) {
            unlockStyle("crown");
        }
        if (game.goose.length >= 40) {
            unlockStyle("glitch");
        }
        if (game.score >= 500) {
            lifetimeStats.bestRunScore = Math.max(lifetimeStats.bestRunScore, game.score);
            unlockAchievement("survivor");
        }
        if ((game.mode === "classic" || game.mode === "wrapped") && game.goose.length >= 100) {
            lifetimeStats.classicWrappedBestNeck = Math.max(lifetimeStats.classicWrappedBestNeck, game.goose.length);
            unlockAchievement("century");
        }
        if (game.flawlessChain >= 5) {
            lifetimeStats.flawlessBest = Math.max(lifetimeStats.flawlessBest, game.flawlessChain);
            unlockAchievement("flawlessChain");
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

    function commitSprintRun(g, completed, timeMs) {
        var beforeBest = lifetimeStats.bestSprintMs || readNumber(SPRINT_BEST_KEY);
        var isNewBest = Boolean(completed && (beforeBest <= 0 || timeMs < beforeBest));
        if (isNewBest) {
            lifetimeStats.bestSprintMs = timeMs;
            saveLifetimeStats();
            store.set(BEST_GHOST_PREFIX + "sprint", JSON.stringify({
                grid: GRID,
                timeMs: timeMs,
                score: g.score,
                token: encodeGhostToken(g)
            }));
        }
        var best = lifetimeStats.bestSprintMs || beforeBest || 0;
        highScores.sprint = best;
        return { best: best, bestTimeMs: best, isNewHigh: isNewBest, isNewBestTime: isNewBest };
    }

    function startRun() {
        if (!isModeUnlocked(mode)) {
            if (screen === "menu") {
                refreshMenu();
            }
            return;
        }
        closeStatsModal(false);
        closeSchemeMenu(false);
        closeStyleMenu(false);
        refreshHighScores();
        game = makeGame();
        setupRunTicket();
        track("run_start", mode);
        if (activeRaceSource || isGhostSessionActive()) {
            track("race_start", activeRaceSource || "ghost-link");
        }
        activeRaceSeedDay = null;
        uiDirQueue = [];
        uiGrace = null;
        uiLastGraceTick = -1;
        tickAccMs = 0;
        paused = false;
        runOver = false;
        swipe = null;
        resetPadPointer();
        targetBeatAnnounced = false;
        lastRunBeatTarget = false;
        overParticlesCleaned = false;
        $("hudTarget").classList.remove("pulse");
        $("overUnlock").hidden = true;
        $("overUnlock").replaceChildren();
        $("paused").hidden = true;
        cancelPostFlow();
        lastPostedRun = null;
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

    function verifyLiveReplay(g, res) {
        if (!g || !Array.isArray(g.inputs)) {
            return;
        }
        var check = replay({ mode: g.mode, day: g.seedDay, inputs: g.inputs });
        if (
            !check.ok ||
            check.score !== res.score ||
            check.neck !== res.neck ||
            check.ticks !== g.ticks ||
            check.simTimeMs !== g.simTimeMs
        ) {
            console.warn("sim replay mismatch", {
                live: { score: res.score, neck: res.neck, ticks: g.ticks, simTimeMs: g.simTimeMs },
                replay: check
            });
        }
    }

    function endRun(reason) {
        if (runOver || !game) {
            return;
        }
        closeSchemeMenu(false);
        closeStyleMenu(false);
        closeStatsModal(false);
        checkRunMilestones();

        var g = game;
        var sprintCompleted = g.mode === "sprint" &&
            (Boolean(g.sprintCompleted) || (reason === "sprint" && g.applesEaten >= SPRINT_APPLES));
        var timeMs = Math.round(g.simTimeMs);

        runOver = true;
        g.over = true;
        uiDirQueue = [];
        uiGrace = null;
        tickAccMs = 0;
        paused = false;
        swipe = null;
        resetPadPointer();
        syncPauseButton();
        syncPadUI();

        result = {
            score: g.score,
            neck: g.goose.length,
            golden: g.goldenEaten || 0,
            red: g.redEaten || 0,
            applesEaten: g.applesEaten || 0,
            mode: g.mode || mode,
            day: (g.mode || mode) === "daily" ? (g.seedDay || dailyDay) : null,
            runDay: g.seedDay || (g.mode === "daily" ? dailyDay : utcDayKey(0)),
            timeMs: timeMs,
            sprintCompleted: sprintCompleted,
            bestTimeMs: 0,
            ghostToken: encodeGhostToken(g),
            inputs: g.inputs,
            trace: (g.trace || []).map(function (p) { return { x: p.x, y: p.y }; }),
            traceApples: (g.traceApples || []).map(function (p) {
                return { x: p.x, y: p.y, golden: Boolean(p.golden) };
            })
        };

        if (g.mode === "classic") {
            lifetimeStats.classicRuns += 1;
        }
        if (g.mode === "daily") {
            lifetimeStats.dailyRuns += 1;
        }
        updateRunLifetimeStats(g, false);

        var targetBeaten = challengeTargetBeatenNow(g, sprintCompleted, timeMs);
        var sharedGhostBeaten = ghostReplayBeaten(g, true, timeMs);
        lastRunBeatTarget = targetBeaten;
        var sharedWon = Boolean(targetBeaten || sharedGhostBeaten);

        if (g.mode === "sprint") {
            var sprintSummary = commitSprintRun(g, sprintCompleted, timeMs);
            result.bestTimeMs = sprintSummary.bestTimeMs;
            if (sprintCompleted && timeMs < GOLD_SPRINT_MS) {
                unlockStyle("gold");
            }
        } else {
            var summary = commitRun(result.score, g);
            highScores[g.mode] = summary.best;
            if (g.mode === "daily") {
                lifetimeStats.bestDailyStreak = Math.max(
                    lifetimeStats.bestDailyStreak,
                    summary.streak || 0,
                    longestDailyStreakInMap(readDailyCompleted())
                );
            }
        }

        if (sharedWon || ghostReplayBeaten(g, false, timeMs)) {
            unlockStyle("crown");
        }
        if (g.sharedGhostRun && !g.sharedChallengeRecorded) {
            g.sharedChallengeRecorded = true;
            var ghostChallengeWon = Boolean(sharedGhostBeaten || (g.sharedGhostRun && targetBeaten));
            if (ghostChallengeWon) {
                lifetimeStats.ghostWins += 1;
            } else {
                lifetimeStats.ghostLosses += 1;
            }
        }
        saveLifetimeStats();
        evaluateModeUnlocks(true);
        evaluatePersistedAchievements(true);

        overParticlesCleaned = false;

        setText(
            $("overLabel"),
            sprintCompleted ? "sprint complete" : (reason === "time" ? "time's up" : "game over")
        );

        var challengeEl = $("overChallenge");
        if (challengeTarget !== null) {
            challengeEl.hidden = false;
            challengeEl.classList.toggle("beaten", targetBeaten);
            if (g.mode === "sprint") {
                var tLabel = challengeTarget.toFixed(1) + "s";
                if (targetBeaten) {
                    setText(challengeEl, "✓ beat " + tLabel + " — target beaten");
                } else if (sprintCompleted) {
                    setText(
                        challengeEl,
                        "target " + tLabel + " · +" + ((timeMs - sprintTargetMs()) / 1000).toFixed(1) + "s"
                    );
                } else {
                    setText(
                        challengeEl,
                        "target " + tLabel + " · finished " + result.applesEaten + "/" + SPRINT_APPLES
                    );
                }
            } else {
                setText(
                    challengeEl,
                    targetBeaten
                        ? "✓ beat " + challengeTarget + " — target beaten"
                        : "fell short of " + challengeTarget + " by " + Math.max(0, challengeTarget - result.score)
                );
            }
        } else {
            challengeEl.hidden = true;
            challengeEl.classList.remove("beaten");
        }

        setText($("shareCardHead"), shareCardHeadText());
        setText($("shareCardStats"), shareCardStatsBaseText());

        var notices = (g.unlockNotices || []).slice();
        if (!notices.length && g.newUnlocks && g.newUnlocks.length) {
            notices = g.newUnlocks.map(function (id) {
                return { kind: "style", text: "style unlocked · " + STYLE_META[id].label };
            });
        }
        var unlockEl = $("overUnlock");
        unlockEl.replaceChildren();
        unlockEl.hidden = notices.length === 0;
        notices.forEach(function (item) {
            var line = document.createElement("div");
            line.className = "unlock-line " + (item.kind || "style");
            line.textContent = item.text;
            unlockEl.appendChild(line);
        });
        g.noticesFinalized = true;

        // Never render raw challenge links or ghost tokens as visible text.
        $("shareUrl").hidden = true;
        setText($("shareUrl"), "");
        $("shareCard").setAttribute(
            "aria-label",
            g.mode === "sprint"
                ? "Sprint summary: time " + formatSprintTime(result.timeMs) +
                    ", best " + (result.bestTimeMs ? formatSprintTime(result.bestTimeMs) : "none")
                : "Run summary: score " + result.score + ", neck " + result.neck +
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
        updateHud();
        updateTargetPills();
        syncPadUI();

        // Only today/yesterday seeds are submittable; older days are unranked practice (no post bar).
        var runDay = result.runDay || (result.mode === "daily" ? result.day : utcDayKey(0));
        var dayPostable = runDay === utcDayKey(0) || runDay === utcDayKey(-1);
        var canPost = dayPostable && ((result.mode === "daily") || Boolean(result.sprintCompleted)) && !reviewSession;
        var ticketBlocked = canPost && runTicketEligibleForRun && runTicketFailed;
        if (ticketBlocked) {
            canPost = false;
        }
        var postBar = $("postBar");
        if (postBar) {
            postBar.hidden = !canPost;
            postInFlight = false;
            postAttemptSeq++;
            lastPostedRun = null;
            var pbBtn = $("postScoreBtn");
            pbBtn.disabled = false;
            pbBtn.textContent = "post";
            $("postActions").hidden = true;
            resetTagPicker();
            setText($("postStatus"), "");
            if (ticketBlocked) {
                setText($("shareNote"), "offline run · can't rank");
            }
        }
        track("run_end", result.mode || mode);
        if (sprintCompleted) {
            track("sprint_complete");
        }
        analyticsRunsFinished += 1;
        if (analyticsRunsFinished % 10 === 0 || analyticsMap.size >= 40) {
            flushAnalyticsBeacon();
        }

        verifyLiveReplay(g, result);
        spawnGooseExplosion(g);
        drawBoard();
        playSfx(sprintCompleted ? "golden" : "over");
        showView("over");
        syncPadUI();
        gameOverShownAt = performance.now();

        if (canPost) {
            // Pre-run invisible Turnstile in the background; never blocks play again or menu.
            prefetchTurnstile();
            try {
                tagSlotElement(0).focus({ preventScroll: true });
            } catch (focusErr) {
                // Focus is best-effort.
            }
        } else {
            cleanupTurnstileWidget();
            try {
                $("againBtn").focus({ preventScroll: true });
            } catch (error) {
                // Focus is a progressive enhancement.
            }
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
            coarsePointerQuery.matches || performance.now() - lastTouchInputAt < TOUCH_GRACE_WINDOW_MS
                ? "tap the board to resume"
                : "space to resume"
        );
        uiDirQueue = [];
        uiGrace = null;
        tickAccMs = 0;
        swipe = null;
        resetPadPointer();
        syncPauseButton();
        if (paused && !automatic) {
            playSfx("pause");
        }
        syncMusic();
    }

    /* ---------- sharing ---------- */

    function challengeShareUrl() {
        var m = result.mode || mode;
        if (m === "sprint") {
            if (!result.sprintCompleted) {
                return "";
            }
            return SHARE_ORIGIN + "?mode=sprint&beat=" + formatSprintSeconds(result.timeMs);
        }
        if (m === "daily") {
            return SHARE_ORIGIN + "?mode=daily&day=" + (result.day || dailyDay) +
                "&beat=" + Math.max(0, Math.round(result.score || 0)) +
                "&ghost=" + (result.ghostToken || "");
        }
        return SHARE_ORIGIN + "?mode=" + encodeURIComponent(m) +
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
        var m = result.mode || mode;
        if (m === "sprint") {
            return "applegeese · sprint · " + formatSprintSeconds(result.timeMs) + "s";
        }
        if (m === "daily") {
            return "applegeese · daily #" + dailyNumberForDay(result.day || dailyDay);
        }
        return "applegeese · " + m;
    }

    function shareCardStatsBaseText() {
        if ((result.mode || mode) === "sprint") {
            var best = result.bestTimeMs || lifetimeStats.bestSprintMs;
            var bestLabel = best ? formatSprintTime(best) : "—";
            return "time " + formatSprintTime(result.timeMs) +
                " · best " + bestLabel +
                " · " + Math.min(SPRINT_APPLES, result.applesEaten || 0) + "/" + SPRINT_APPLES;
        }
        return "score " + result.score + " · neck " + result.neck + " · golden " + result.golden;
    }

    function shareCardStatsText() {
        return shareCardStatsBaseText();
    }

    function shareTextBody() {
        return [shareCardHeadText(), shareCardStatsText()].concat(buildShareGridLines()).join("\n");
    }

    function fullShareText() {
        var url = challengeShareUrl();
        return !url
            ? shareTextBody()
            : shareTextBody() + "\n" + url;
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
        window.clearTimeout(traceBtnTimer);
        var btn = $("copyResultBtn");
        btn.textContent = "copy result";
        btn.classList.remove("copied");
        var traceBtn = $("saveTraceBtn");
        if (traceBtn) {
            traceBtn.textContent = "save trace";
            traceBtn.classList.remove("copied");
        }
        $("shareNote").textContent = "";
    }

    function copyResult() {
        track("share", "result-text");
        if (lastPostedRun && lastPostedRun.id) {
            return copyPostedWordleResult($("copyResultBtn"));
        }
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
        if (lastPostedRun && lastPostedRun.id) {
            var pText = postedShareText();
            var pUrl = postedShareUrl();
            if (navigator.share) {
                track("share", "native");
                navigator.share({ text: pText, url: pUrl }).catch(function (error) {
                    if (!error || error.name !== "AbortError") {
                        copyTextAsync(pText + "\n" + pUrl).then(function (ok) {
                            flashShareNote(ok ? "copied" : "could not copy");
                        });
                    }
                });
            } else {
                copyPostedWordleResult($("shareBtn"));
            }
            return;
        }
        if (navigator.share) {
            var shareData = {
                title: shareCardHeadText(),
                text: shareTextBody()
            };
            var url = challengeShareUrl();
            if (url) {
                shareData.url = url;
            }
            track("share", "native");
            navigator.share(shareData).catch(function (error) {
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
        track("share", "x");
        openShareIntent(
            "https://twitter.com/intent/tweet?text=" + encodeURIComponent(fullShareText())
        );
    }

    function shareToBluesky() {
        track("share", "bluesky");
        openShareIntent(
            "https://bsky.app/intent/compose?text=" + encodeURIComponent(fullShareText())
        );
    }

    /* ---------- stats & achievements sheet ---------- */

    var lastStatsTrigger = null;

    function renderStatsModal() {
        var info = dailyStreakInfo();
        var bestStreak = Math.max(
            lifetimeStats.bestDailyStreak,
            info.count,
            longestDailyStreakInMap(info.map)
        );
        if (bestStreak !== lifetimeStats.bestDailyStreak) {
            lifetimeStats.bestDailyStreak = bestStreak;
            saveLifetimeStats();
        }

        setText($("statApples"), lifetimeStats.apples);
        setText($("statNeck"), lifetimeStats.longestNeck);
        setText($("statHonks"), lifetimeStats.honks);
        setText($("statStreak"), lifetimeStats.bestDailyStreak + "d");
        setText(
            $("statSprint"),
            lifetimeStats.bestSprintMs ? formatSprintTime(lifetimeStats.bestSprintMs) : "—"
        );
        setText(
            $("statGhostRecord"),
            lifetimeStats.ghostWins + "–" + lifetimeStats.ghostLosses
        );

        var listEl = $("achievementList");
        listEl.replaceChildren();
        ACHIEVEMENT_ORDER.forEach(function (id) {
            var meta = ACHIEVEMENT_META[id];
            var p = achievementProgress(id);
            if (!p.unlocked && p.rawCurrent >= p.target) {
                unlockAchievement(id, false);
                p = achievementProgress(id);
            }

            var row = document.createElement("div");
            row.className = "achievement-row" + (p.unlocked ? " unlocked" : "");
            row.setAttribute("data-achievement", id);
            row.setAttribute("data-unlocked", p.unlocked ? "true" : "false");
            row.setAttribute(
                "aria-label",
                meta.name + (p.unlocked ? ", unlocked, " : ", locked, ") +
                    p.current + " of " + p.target + ": " + meta.condition
            );

            var pip = document.createElement("span");
            pip.className = "achievement-pip";
            pip.setAttribute("aria-hidden", "true");

            var body = document.createElement("span");
            body.className = "achievement-body";
            var nameEl = document.createElement("span");
            nameEl.className = "achievement-name";
            nameEl.textContent = meta.name;
            var condEl = document.createElement("span");
            condEl.className = "achievement-cond";
            condEl.textContent = meta.condition;
            body.appendChild(nameEl);
            body.appendChild(condEl);

            var progress = document.createElement("span");
            progress.className = "achievement-progress";
            progress.textContent = p.current + "/" + p.target;

            row.appendChild(pip);
            row.appendChild(body);
            row.appendChild(progress);
            listEl.appendChild(row);
        });
    }

    function openStatsModal(trigger) {
        if (statsModalOpen) {
            return;
        }
        closeSchemeMenu(false);
        closeStyleMenu(false);
        closeLeaderboardModal(false);
        lastStatsTrigger = trigger || $("menuStatsBtn");
        statsModalOpen = true;
        renderStatsModal();
        $("statsBackdrop").hidden = false;
        $("menuStatsBtn").setAttribute("aria-expanded", "true");
        try {
            $("statsCloseBtn").focus({ preventScroll: true });
        } catch (error) {
            $("statsCloseBtn").focus();
        }
    }

    function closeStatsModal(restoreFocus) {
        var wasOpen = statsModalOpen;
        statsModalOpen = false;
        var backdrop = $("statsBackdrop");
        if (backdrop) {
            backdrop.hidden = true;
        }
        var triggerBtn = $("menuStatsBtn");
        if (triggerBtn) {
            triggerBtn.setAttribute("aria-expanded", "false");
        }
        if (restoreFocus && wasOpen && lastStatsTrigger) {
            try {
                lastStatsTrigger.focus({ preventScroll: true });
            } catch (error) {
                lastStatsTrigger.focus();
            }
        }
    }

    function trapStatsModalFocus(e) {
        var modal = $("statsModal");
        var focusables = Array.prototype.slice.call(
            modal.querySelectorAll("button, [href], [tabindex]:not([tabindex='-1'])")
        ).filter(function (el) { return !el.disabled; });
        if (!focusables.length) {
            e.preventDefault();
            return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
            e.preventDefault();
            first.focus();
        }
    }

    /* ---------- player id, leaderboards, Turnstile & tag picker ---------- */

    var LB_IDS_KEY = "gooseGameLbIds";
    var TAG_STORE_KEY = "gooseGameTag";
    var PLAYER_ID_KEY = "gooseGamePlayerId";
    var LB_CACHE_TTL = 30000;
    var lbRowsCache = Object.create(null);
    var lastLbTrigger = null;
    var lbLastRows = [];
    var menuTopSeq = 0;
    var turnstileScriptPromise = null;
    var turnstileWidgetId = null;
    var tsActiveAttempt = null;
    var tsReadyToken = null;
    var tsTokenAt = 0;
    var tsPrefetchInflight = null;
    var tsQueue = Promise.resolve();
    var tsCancelEpoch = 0;
    var TS_TOKEN_TTL_MS = 270000; // use tokens well within Cloudflare's 300s expiry
    var TURNSTILE_POST_WAIT_MS = 15000;
    var postInFlight = false;
    var postAttemptSeq = 0;
    var lastPostedRun = null;

    var TAG_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    var tagChars = ["A", "A", "A"];
    var tagSlotIndex = 0;
    var tagPickerDisabled = false;
    var tagSwipeState = null;

    var B64_URL_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

    // 128-bit random id -> 22-char base64url, persisted per browser in localStorage.
    function generatePlayerId() {
        var bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        var out = "";
        for (var i = 0; i < 16; i += 3) {
            var b0 = bytes[i];
            var b1 = i + 1 < 16 ? bytes[i + 1] : 0;
            var b2 = i + 2 < 16 ? bytes[i + 2] : 0;
            out += B64_URL_CHARS[b0 >> 2];
            out += B64_URL_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
            if (i + 1 < 16) out += B64_URL_CHARS[((b1 & 15) << 2) | (b2 >> 6)];
            if (i + 2 < 16) out += B64_URL_CHARS[b2 & 63];
        }
        return out;
    }

    var cachedPlayerId = null;
    function getPlayerId() {
        if (cachedPlayerId && /^[A-Za-z0-9_-]{22}$/.test(cachedPlayerId)) {
            return cachedPlayerId;
        }
        var stored = store.get(PLAYER_ID_KEY, "");
        if (typeof stored === "string" && /^[A-Za-z0-9_-]{22}$/.test(stored)) {
            cachedPlayerId = stored;
            return cachedPlayerId;
        }
        cachedPlayerId = generatePlayerId();
        store.set(PLAYER_ID_KEY, cachedPlayerId);
        return cachedPlayerId;
    }

    function lbTodayDay() {
        return utcDayKey(0);
    }

    function lbSelectedDay() {
        return utcDayKey(lbDayOffset);
    }

    function shiftDayKeyClient(day, offsetDays) {
        var d = new Date(day + "T00:00:00Z");
        return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (offsetDays || 0)))
            .toISOString()
            .slice(0, 10);
    }

    function mondayForDayClient(day) {
        var d = new Date(day + "T00:00:00Z");
        var offset = (d.getUTCDay() + 6) % 7;
        return shiftDayKeyClient(day, -offset);
    }

    function lbSelectedMonday() {
        return mondayForDayClient(utcDayKey(lbWeekOffset));
    }

    function readLbOwnIds() {
        try {
            var raw = JSON.parse(store.get(LB_IDS_KEY, "{}"));
            return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
        } catch (e) {
            return {};
        }
    }

    function saveLbOwnId(m, day, id) {
        if (!id) {
            return;
        }
        var map = readLbOwnIds();
        map[m + ":" + day] = String(id);
        var keys = Object.keys(map);
        if (keys.length > 40) {
            keys.sort();
            while (keys.length > 40) {
                delete map[keys.shift()];
            }
        }
        store.set(LB_IDS_KEY, JSON.stringify(map));
    }

    function invalidateLbCache(m, day) {
        delete lbRowsCache[m + ":" + day];
    }

    function fetchLeaderboardRows(m, day, force) {
        if (m !== "daily" && m !== "sprint") {
            return Promise.resolve([]);
        }
        var key = m + ":" + day;
        var hit = lbRowsCache[key];
        var today = lbTodayDay();
        var ttl = day === today ? LB_CACHE_TTL : (day === utcDayKey(-1) ? 60000 : 3600000);
        if (!force && hit && performance.now() - hit.t < ttl) {
            return Promise.resolve(hit.rows);
        }
        return fetch(
            "/api/leaderboard?mode=" + encodeURIComponent(m) + "&day=" + encodeURIComponent(day),
            { credentials: "same-origin", headers: { "Accept": "application/json" } }
        ).then(function (res) {
            if (!res.ok) {
                throw new Error("leaderboard http " + res.status);
            }
            return res.json();
        }).then(function (data) {
            var raw = Array.isArray(data)
                ? data
                : (data && Array.isArray(data.rows) ? data.rows : (data && Array.isArray(data.runs) ? data.runs : null));
            if (!raw) {
                throw new Error("leaderboard shape");
            }
            var rows = raw.slice(0, 10).map(function (r, i) {
                return {
                    rank: Number(r.rank) || (i + 1),
                    tag: String(r.tag || "").toUpperCase().slice(0, 3),
                    score: Number(r.score) || 0,
                    timeMs: Number(r.timeMs) || 0,
                    neck: Number(r.neck) || 0,
                    id: String(r.id || ""),
                    v: Number(r.v) || 0
                };
            });
            lbRowsCache[key] = { t: performance.now(), rows: rows };
            return rows;
        });
    }

    function fetchWeeklyRows(weekMonday, force) {
        var key = "weekly:" + weekMonday;
        var hit = lbRowsCache[key];
        if (!force && hit && performance.now() - hit.t < 300000) {
            return Promise.resolve(hit.rows);
        }
        return fetch(
            "/api/weekly?week=" + encodeURIComponent(weekMonday),
            { credentials: "same-origin", cache: "no-cache", headers: { "Accept": "application/json" } }
        ).then(function (res) {
            if (!res.ok) {
                throw new Error("weekly http " + res.status);
            }
            return res.json();
        }).then(function (data) {
            var raw = Array.isArray(data) ? data : (data && Array.isArray(data.rows) ? data.rows : null);
            if (!raw) {
                throw new Error("weekly shape");
            }
            var rows = raw.slice(0, 10).map(function (r, i) {
                return {
                    rank: Number(r.rank) || (i + 1),
                    tag: String(r.tag || "").toUpperCase().slice(0, 3),
                    total: Number(r.total) || 0,
                    days: Number(r.days) || 0
                };
            });
            lbRowsCache[key] = { t: performance.now(), rows: rows };
            return rows;
        });
    }

    function fetchMeRows(day) {
        return fetch("/api/post/me", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ player: getPlayerId(), day: day })
        }).then(function (res) {
            if (!res.ok) {
                return null;
            }
            return res.json().catch(function () { return null; });
        }).then(function (data) {
            return data && typeof data === "object" ? data : null;
        }).catch(function () {
            return null;
        });
    }

    function updateMenuTopRow() {
        var el = $("menuTopRow");
        if (!el) {
            return;
        }
        var seq = ++menuTopSeq;
        if ((mode !== "daily" && mode !== "sprint") || !isModeUnlocked(mode)) {
            el.textContent = "";
            el.classList.add("slot-hidden");
            return;
        }
        var day = lbTodayDay();
        fetchLeaderboardRows(mode, day, false).then(function (rows) {
            if (seq !== menuTopSeq) {
                return;
            }
            if (!rows || !rows.length) {
                el.textContent = "";
                el.classList.add("slot-hidden");
                return;
            }
            var parts = rows.slice(0, 3).map(function (r) {
                var metric = mode === "sprint" ? formatSprintTime(r.timeMs) : String(r.score);
                return r.rank + " " + r.tag + " " + metric;
            });
            el.textContent = parts.join("  ·  ");
            el.title = mode + " top 3 today";
            el.classList.remove("slot-hidden");
        }).catch(function () {
            if (seq === menuTopSeq) {
                el.textContent = "";
                el.classList.add("slot-hidden");
            }
        });
    }

    function renderLbTabs() {
        [["lbTabDaily", "daily"], ["lbTabSprint", "sprint"], ["lbTabWeekly", "weekly"]].forEach(function (row) {
            var el = $(row[0]);
            if (!el) return;
            var active = lbSelectedMode === row[1];
            el.setAttribute("aria-selected", String(active));
            el.classList.toggle("active", active);
        });

        var isWeekly = lbSelectedMode === "weekly";
        var daySwitch = $("lbDaySwitch");
        var weekSwitch = $("lbWeekSwitch");
        if (daySwitch) daySwitch.hidden = isWeekly;
        if (weekSwitch) weekSwitch.hidden = !isWeekly;

        document.querySelectorAll("[data-lb-day]").forEach(function (btn) {
            var offset = btn.getAttribute("data-lb-day") === "yesterday" ? -1 : 0;
            var on = lbDayOffset === offset;
            btn.classList.toggle("active", on);
            btn.setAttribute("aria-pressed", String(on));
        });
        document.querySelectorAll("[data-lb-week]").forEach(function (btn) {
            var offset = btn.getAttribute("data-lb-week") === "last" ? -7 : 0;
            var on = lbWeekOffset === offset;
            btn.classList.toggle("active", on);
            btn.setAttribute("aria-pressed", String(on));
        });
    }

    function appendLbRaceCell(tr, row, m, isOwn) {
        var tdRace = document.createElement("td");
        if (m !== "weekly" && row.id) {
            var wrapBtns = document.createElement("div");
            wrapBtns.className = "lb-row-btns";
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "race-btn";
            btn.textContent = "race";
            btn.setAttribute("data-race-id", row.id);
            btn.setAttribute("data-race-v", String(row.v || ""));
            btn.setAttribute("aria-label", "Race ghost " + row.tag + " rank " + row.rank);
            btn.addEventListener("click", function () {
                raceFromLeaderboard(row, btn);
            });
            wrapBtns.appendChild(btn);

            if (!isOwn) {
                var repBtn = document.createElement("button");
                repBtn.type = "button";
                repBtn.className = "report-link";
                repBtn.textContent = "report";
                repBtn.setAttribute("aria-label", "Report run by " + row.tag + " rank " + row.rank);
                repBtn.addEventListener("click", function () {
                    openReportPicker(row.id, row.tag);
                });
                wrapBtns.appendChild(repBtn);
            }
            tdRace.appendChild(wrapBtns);
        }
        tr.appendChild(tdRace);
    }

    function renderLbTable(rows, m, failed, meData) {
        renderLbTabs();
        var isWeekly = m === "weekly";
        var isSprint = m === "sprint";
        var selectedDay = isWeekly ? lbSelectedMonday() : lbSelectedDay();

        setText($("lbScoreHead"), isWeekly ? "total" : (isSprint ? "time" : "score"));
        setText($("lbNeckHead"), isWeekly ? "days" : "neck");
        setText($("lbNote"), "");

        var subhead = $("lbSubhead");
        if (isWeekly) {
            subhead.textContent = lbWeekOffset === 0 ? "this week · utc" : "last week · utc";
            subhead.title = selectedDay + " – " + shiftDayKeyClient(selectedDay, 6);
        } else if (lbDayOffset === -1) {
            subhead.textContent = "yesterday · final";
            subhead.title = selectedDay + " · final top 10 (UTC)";
        } else {
            subhead.textContent = "today · utc";
            subhead.title = selectedDay;
        }

        var tbody = $("lbTableBody");
        tbody.replaceChildren();

        if (failed) {
            lbLastRows = [];
            $("lbTableWrap").hidden = true;
            $("lbEmpty").hidden = true;
            setText($("lbNote"), "offline");
            return;
        }

        var meEntry = null;
        if (meData) {
            meEntry = isWeekly ? meData.weekly : (isSprint ? meData.sprint : meData.daily);
            if (!meEntry || typeof meEntry !== "object") {
                meEntry = null;
            }
        }

        lbLastRows = rows || [];
        var ownIds = readLbOwnIds();
        var ownKey = m + ":" + selectedDay;
        var meMatchedInTop = false;
        var shownCount = 0;

        lbLastRows.forEach(function (row) {
            var tr = document.createElement("tr");
            var isReviewMe = Boolean(meEntry && meEntry.status === "review");
            var matchesMe = Boolean(meEntry && !isReviewMe && (
                (row.rank && Number(meEntry.rank) === Number(row.rank)) ||
                (meEntry.id && row.id && String(meEntry.id) === row.id)
            ));
            if (matchesMe) {
                meMatchedInTop = true;
            }
            var classes = [];
            if (matchesMe || (row.id && ownIds[ownKey] === row.id)) {
                classes.push("mine");
            }
            if (!isWeekly && lbDayOffset === -1 && Number(row.rank) === 1) {
                classes.push("winner");
                tr.title = "winner";
            }
            tr.className = classes.join(" ");

            var tdRank = document.createElement("td");
            tdRank.textContent = String(row.rank);
            var tdTag = document.createElement("td");
            tdTag.textContent = row.tag;
            var tdScore = document.createElement("td");
            tdScore.textContent = isWeekly
                ? String(row.total)
                : (isSprint ? formatSprintTime(row.timeMs) : String(row.score));
            var tdNeck = document.createElement("td");
            tdNeck.textContent = isWeekly ? (String(row.days) + "/5") : String(row.neck);

            tr.appendChild(tdRank);
            tr.appendChild(tdTag);
            tr.appendChild(tdScore);
            tr.appendChild(tdNeck);
            appendLbRaceCell(tr, row, m, matchesMe || Boolean(row.id && ownIds[ownKey] === row.id));
            tbody.appendChild(tr);
            shownCount++;
        });

        if (meEntry && !meMatchedInTop && (meEntry.rank || meEntry.status === "review")) {
            var sep = document.createElement("tr");
            sep.className = "lb-sep";
            sep.setAttribute("aria-hidden", "true");
            var sepTd = document.createElement("td");
            sepTd.colSpan = 5;
            sep.appendChild(sepTd);
            tbody.appendChild(sep);

            var meRow = document.createElement("tr");
            meRow.className = "mine lb-me-row";
            var meTd = document.createElement("td");
            meTd.colSpan = 5;
            var meTag = String(meEntry.tag || store.get(TAG_STORE_KEY, "") || "YOU").toUpperCase().slice(0, 3);
            var meVal = isWeekly
                ? String(meEntry.total)
                : (isSprint ? formatSprintTime(meEntry.timeMs) : String(meEntry.score));
            meTd.textContent = meEntry.status === "review"
                ? ("you · under review · " + meTag + " · " + meVal)
                : ("you · #" + meEntry.rank + " · " + meTag + " · " + meVal);
            meRow.appendChild(meTd);
            tbody.appendChild(meRow);
            shownCount++;
        }

        if (!shownCount) {
            $("lbTableWrap").hidden = true;
            $("lbEmpty").hidden = false;
            var emptyText = isWeekly
                ? (lbWeekOffset === 0 ? "no runs this week" : "no runs last week")
                : (lbDayOffset === -1 ? "no runs yesterday" : "no runs yet today");
            setText($("lbEmpty"), emptyText);
            return;
        }

        $("lbEmpty").hidden = true;
        $("lbTableWrap").hidden = false;
    }

    function loadLeaderboardModal(force) {
        closeReportPicker();
        var m = lbSelectedMode;
        var day = m === "weekly" ? lbSelectedMonday() : lbSelectedDay();
        var rowsPromise = m === "weekly" ? fetchWeeklyRows(day, Boolean(force)) : fetchLeaderboardRows(m, day, Boolean(force));
        var mePromise = fetchMeRows(day);
        renderLbTabs();
        setText($("lbScoreHead"), m === "weekly" ? "total" : (m === "sprint" ? "time" : "score"));
        setText($("lbNeckHead"), m === "weekly" ? "days" : "neck");

        return Promise.all([rowsPromise, mePromise]).then(function (out) {
            if (!lbModalOpen || lbSelectedMode !== m) {
                return;
            }
            var nowDay = m === "weekly" ? lbSelectedMonday() : lbSelectedDay();
            if (nowDay !== day) {
                return;
            }
            renderLbTable(out[0], m, false, out[1]);
        }).catch(function () {
            if (!lbModalOpen || lbSelectedMode !== m) {
                return;
            }
            renderLbTable([], m, true, null);
        });
    }

    function openLeaderboardModal(initialMode, trigger) {
        closeSchemeMenu(false);
        closeStyleMenu(false);
        closeStatsModal(false);
        lbSelectedMode = (initialMode === "sprint" || initialMode === "weekly") ? initialMode : "daily";
        track("lb_open", lbSelectedMode);
        lbDayOffset = 0;
        lbWeekOffset = 0;
        lastLbTrigger = trigger || $("menuLeaderboardBtn");
        lbModalOpen = true;
        $("leaderboardBackdrop").hidden = false;
        $("menuLeaderboardBtn").setAttribute("aria-expanded", "true");
        $("lbEmpty").hidden = true;
        $("lbTableWrap").hidden = true;
        renderLbTabs();
        loadLeaderboardModal(false);
        try {
            $("lbCloseBtn").focus({ preventScroll: true });
        } catch (e) {
            $("lbCloseBtn").focus();
        }
    }

    function closeLeaderboardModal(restoreFocus) {
        closeReportPicker();
        var wasOpen = lbModalOpen;
        lbModalOpen = false;
        var bd = $("leaderboardBackdrop");
        if (bd) {
            bd.hidden = true;
        }
        var triggerBtn = $("menuLeaderboardBtn");
        if (triggerBtn) {
            triggerBtn.setAttribute("aria-expanded", "false");
        }
        if (restoreFocus && wasOpen && lastLbTrigger && lastLbTrigger.getClientRects().length > 0) {
            try {
                lastLbTrigger.focus({ preventScroll: true });
            } catch (e) {
                lastLbTrigger.focus();
            }
        }
    }

    function trapLbModalFocus(e) {
        var modal = $("leaderboardModal");
        var focusables = Array.prototype.slice.call(
            modal.querySelectorAll("button, input, [href], [tabindex]:not([tabindex='-1'])")
        ).filter(function (el) { return !el.disabled && !el.closest("[hidden]"); });
        if (!focusables.length) {
            e.preventDefault();
            return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
            e.preventDefault();
            first.focus();
        }
    }

    function beginGhostRace(data, source) {
        var decoded = decodeGhostToken(data.ghost);
        if (!isDecodedGhostUsable(decoded)) {
            throw new Error("ghost grid mismatch");
        }
        if (source) activeRaceSource = source;
        closeLeaderboardModal(false);
        // Direct ghost race: allow this board even if locally locked.
        unlockMode(data.mode, false);
        mode = data.mode;
        if (data.mode === "daily") {
            dailyDay = data.day;
        }
        activeRaceSeedDay = data.day;
        challengeTarget = null;
        lastRunBeatTarget = false;

        linkGhostData = decoded;
        linkGhostMode = data.mode;
        linkGhostDay = data.mode === "daily" ? data.day : null;
        linkGhostBeat = null;
        linkGhostSession = true;
        syncToggles();
        refreshMenu();
        startRun();
    }

    function raceFromLeaderboard(row, btn) {
        if (!row || !row.id) {
            return;
        }
        if (btn) {
            btn.disabled = true;
        }
        setText($("lbNote"), "loading ghost…");
        var url = "/api/ghost/" + encodeURIComponent(row.id) + (row.v ? "?v=" + encodeURIComponent(String(row.v)) : "");
        fetch(url, {
            credentials: "same-origin",
            headers: { "Accept": "application/json" }
        }).then(function (res) {
            if (!res.ok) {
                throw new Error("ghost http " + res.status);
            }
            return res.json();
        }).then(function (data) {
            if (!data || (data.mode !== "daily" && data.mode !== "sprint") || typeof data.ghost !== "string") {
                throw new Error("ghost shape");
            }
            beginGhostRace(data, "leaderboard");
        }).catch(function () {
            if (btn) {
                btn.disabled = false;
            }
            setText($("lbNote"), "ghost unavailable");
        });
    }

    function startRaceLinkLoad(raceId) {
        if (!raceId || !/^[A-Z2-7]{8}$/.test(raceId)) {
            return;
        }
        fetch("/api/ghost/" + encodeURIComponent(raceId), {
            credentials: "same-origin",
            cache: "no-store",
            headers: { "Accept": "application/json" }
        }).then(function (res) {
            if (!res.ok) {
                throw new Error("race ghost http " + res.status);
            }
            return res.json();
        }).then(function (data) {
            if (!data || (data.mode !== "daily" && data.mode !== "sprint") || !isValidDayString(data.day)) {
                throw new Error("race ghost shape");
            }
            beginGhostRace(data, activeRaceSource || "r-link");
        }).catch(function () {
            // Invalid/unavailable ghost link: land on menu cleanly with default mode.
            refreshMenu();
        });
    }

    /* ---------- invisible Turnstile (execution: "execute", pre-run prefetch) ---------- */

    function turnstileSitekey() {
        var host = String(window.location.hostname || "").toLowerCase();
        if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]" || /\.localhost$/.test(host)) {
            return "1x00000000000000000000AA";
        }
        return "0x4AAAAAAHGmCadGYXrbFDvo";
    }

    function makeTurnstileError(msg) {
        var err = new Error(msg || "turnstile error");
        err.isTurnstile = true;
        return err;
    }

    function withTimeout(promise, ms) {
        return new Promise(function (resolve, reject) {
            var timer = window.setTimeout(function () {
                reject(makeTurnstileError("turnstile timeout"));
            }, ms);
            promise.then(function (value) {
                window.clearTimeout(timer);
                resolve(value);
            }, function (err) {
                window.clearTimeout(timer);
                reject(err);
            });
        });
    }

    function safeResetTurnstile() {
        if (window.turnstile && turnstileWidgetId !== null) {
            try {
                window.turnstile.reset(turnstileWidgetId);
            } catch (e) {
                // Ignore reset failures.
            }
        }
    }

    function loadTurnstileScript() {
        if (window.turnstile && typeof window.turnstile.render === "function") {
            return Promise.resolve();
        }
        if (turnstileScriptPromise) {
            return turnstileScriptPromise;
        }
        turnstileScriptPromise = new Promise(function (resolve, reject) {
            var existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
            if (existing) {
                var checkExisting = window.setInterval(function () {
                    if (window.turnstile && typeof window.turnstile.render === "function") {
                        window.clearInterval(checkExisting);
                        resolve();
                    }
                }, 100);
                window.setTimeout(function () {
                    window.clearInterval(checkExisting);
                    if (window.turnstile && typeof window.turnstile.render === "function") {
                        resolve();
                    } else {
                        turnstileScriptPromise = null;
                        reject(makeTurnstileError("turnstile load timeout"));
                    }
                }, 12000);
                return;
            }
            var s = document.createElement("script");
            s.addEventListener("load", function () {
                if (window.turnstile && typeof window.turnstile.render === "function") {
                    resolve();
                } else {
                    turnstileScriptPromise = null;
                    reject(makeTurnstileError("turnstile missing"));
                }
            }, { once: true });
            s.addEventListener("error", function () {
                turnstileScriptPromise = null;
                reject(makeTurnstileError("turnstile load failed"));
            }, { once: true });
            s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
            s.async = true;
            s.defer = true;
            document.head.appendChild(s);
        });
        return turnstileScriptPromise;
    }

    function ensureTurnstileWidget() {
        return loadTurnstileScript().then(function () {
            var box = $("turnstileBox");
            if (!box || !window.turnstile || typeof window.turnstile.render !== "function") {
                throw makeTurnstileError("turnstile unavailable");
            }
            if (turnstileWidgetId !== null && box.hasChildNodes()) {
                return turnstileWidgetId;
            }
            if (turnstileWidgetId !== null) {
                try { window.turnstile.remove(turnstileWidgetId); } catch (e) {}
                turnstileWidgetId = null;
            }
            box.replaceChildren();
            turnstileWidgetId = window.turnstile.render(box, {
                sitekey: turnstileSitekey(),
                action: "leaderboard",
                execution: "execute",
                appearance: "interaction-only",
                callback: function (token) {
                    if (tsActiveAttempt) {
                        tsActiveAttempt.succeed(String(token || ""));
                    }
                },
                "error-callback": function () {
                    if (tsActiveAttempt) {
                        tsActiveAttempt.fail("turnstile error");
                    }
                },
                "expired-callback": function () {
                    tsReadyToken = null;
                    tsTokenAt = 0;
                    if (tsActiveAttempt) {
                        tsActiveAttempt.fail("turnstile expired");
                    }
                }
            });
            return turnstileWidgetId;
        });
    }

    function mintTurnstileOnce(epoch) {
        if (epoch !== tsCancelEpoch) {
            return Promise.reject(makeTurnstileError("turnstile cancelled"));
        }
        return ensureTurnstileWidget().then(function () {
            if (epoch !== tsCancelEpoch) {
                throw makeTurnstileError("turnstile cancelled");
            }
            return new Promise(function (resolve, reject) {
                var settled = false;
                var timer = window.setTimeout(function () {
                    if (settled) return;
                    settled = true;
                    tsActiveAttempt = null;
                    safeResetTurnstile();
                    reject(makeTurnstileError("turnstile timeout"));
                }, 14000);

                var attempt = {
                    succeed: function (token) {
                        if (settled) return;
                        settled = true;
                        window.clearTimeout(timer);
                        tsActiveAttempt = null;
                        if (!token) {
                            reject(makeTurnstileError("empty token"));
                        } else {
                            resolve(token);
                        }
                    },
                    fail: function (msg) {
                        if (settled) return;
                        settled = true;
                        window.clearTimeout(timer);
                        tsActiveAttempt = null;
                        safeResetTurnstile();
                        reject(makeTurnstileError(msg));
                    }
                };
                tsActiveAttempt = attempt;
                try {
                    // execution: "execute" requires an explicit execute() call.
                    window.turnstile.execute(turnstileWidgetId);
                } catch (e) {
                    attempt.fail("turnstile execute failed");
                }
            });
        });
    }

    function enqueueTurnstileMint(epoch) {
        var run = tsQueue.then(function () {
            return mintTurnstileOnce(epoch);
        });
        tsQueue = run.catch(function () {});
        return run;
    }

    function mintTurnstileWithRetry() {
        var epoch = tsCancelEpoch;
        return enqueueTurnstileMint(epoch).catch(function (firstErr) {
            if (epoch !== tsCancelEpoch) {
                throw firstErr;
            }
            safeResetTurnstile();
            return enqueueTurnstileMint(epoch);
        });
    }

    // Pre-run background token warm-up on Game Over; errors swallowed so console stays clean.
    function prefetchTurnstile() {
        if (tsReadyToken && Date.now() - tsTokenAt < TS_TOKEN_TTL_MS) {
            return;
        }
        tsReadyToken = null;
        tsTokenAt = 0;
        if (tsPrefetchInflight) {
            return;
        }
        var pending = mintTurnstileWithRetry().then(function (tok) {
            if (tsPrefetchInflight === pending) {
                tsPrefetchInflight = null;
            }
            if (tok && screen === "over") {
                tsReadyToken = tok;
                tsTokenAt = Date.now();
            }
            return tok || null;
        }, function () {
            if (tsPrefetchInflight === pending) {
                tsPrefetchInflight = null;
            }
            return null;
        });
        tsPrefetchInflight = pending;
    }

    function resetTurnstileForRetry() {
        tsReadyToken = null;
        tsTokenAt = 0;
        safeResetTurnstile();
    }

    function cleanupTurnstileWidget() {
        tsReadyToken = null;
        tsTokenAt = 0;
        tsCancelEpoch++;
        if (tsActiveAttempt) {
            var active = tsActiveAttempt;
            tsActiveAttempt = null;
            active.fail("turnstile cleaned up");
        }
        if (window.turnstile && turnstileWidgetId !== null) {
            try {
                window.turnstile.remove(turnstileWidgetId);
            } catch (e) {
                // Widget may already be gone.
            }
        }
        turnstileWidgetId = null;
        var box = $("turnstileBox");
        if (box) {
            box.replaceChildren();
        }
    }

    function cancelPostFlow() {
        postInFlight = false;
        postAttemptSeq++;
        cleanupTurnstileWidget();
    }

    function acquireTokenForPost(forceFresh) {
        if (!forceFresh && tsReadyToken && Date.now() - tsTokenAt < TS_TOKEN_TTL_MS) {
            var ready = tsReadyToken;
            tsReadyToken = null;
            tsTokenAt = 0;
            return Promise.resolve(ready);
        }
        tsReadyToken = null;
        tsTokenAt = 0;
        var p;
        if (!forceFresh && tsPrefetchInflight) {
            p = tsPrefetchInflight.then(function (tok) {
                tsReadyToken = null;
                tsTokenAt = 0;
                return tok || mintTurnstileWithRetry();
            });
        } else {
            p = mintTurnstileWithRetry();
        }
        return withTimeout(p, TURNSTILE_POST_WAIT_MS);
    }

    /* ---------- arcade tag picker (3 slots, no text <input>) ---------- */

    function tagSlotElement(i) {
        var slots = $("tagPicker") ? $("tagPicker").querySelectorAll(".tag-slot") : [];
        return slots[i] || $("tagScoreFallback") || document.body;
    }

    function currentTagString() {
        return tagChars.join("");
    }

    function renderTagPicker() {
        var picker = $("tagPicker");
        if (!picker) return;
        var slots = picker.querySelectorAll(".tag-slot");
        slots.forEach(function (el, i) {
            var ch = tagChars[i] || "A";
            el.textContent = ch;
            el.disabled = tagPickerDisabled;
            var selected = i === tagSlotIndex;
            el.classList.toggle("selected", selected);
            el.setAttribute("aria-pressed", String(selected));
            el.setAttribute(
                "aria-label",
                "Tag slot " + (i + 1) + ": " + ch + (selected ? ", selected" : "")
            );
        });
        var upBtn = $("tagStepUpBtn");
        var downBtn = $("tagStepDownBtn");
        if (upBtn) upBtn.disabled = tagPickerDisabled;
        if (downBtn) downBtn.disabled = tagPickerDisabled;
    }

    function resetTagPicker() {
        var saved = String(store.get(TAG_STORE_KEY, "") || "").toUpperCase();
        if (!/^[A-Z0-9]{3}$/.test(saved)) {
            saved = "AAA";
        }
        tagChars = [saved[0], saved[1], saved[2]];
        tagSlotIndex = 0;
        tagPickerDisabled = false;
        tagSwipeState = null;
        renderTagPicker();

        ["postShareBtn", "postCopyBtn", "copyResultBtn"].forEach(function (id) {
            var b = $(id);
            if (b && b.__copyTimer) {
                window.clearTimeout(b.__copyTimer);
                b.__copyTimer = 0;
            }
            if (b && id !== "copyResultBtn") {
                b.textContent = id === "postShareBtn" ? "share" : "copy result";
                b.classList.remove("copied");
            }
        });
    }

    function setTagPickerDisabled(disabled) {
        tagPickerDisabled = Boolean(disabled);
        renderTagPicker();
    }

    function selectTagSlot(index, moveFocus) {
        if (tagPickerDisabled) return;
        tagSlotIndex = Math.max(0, Math.min(2, index));
        renderTagPicker();
        if (moveFocus) {
            var el = tagSlotElement(tagSlotIndex);
            if (el && typeof el.focus === "function") {
                try { el.focus({ preventScroll: true }); } catch (e) {}
            }
        }
    }

    function stepTagSlot(delta) {
        if (tagPickerDisabled) return;
        var pos = TAG_CHARS.indexOf(tagChars[tagSlotIndex]);
        if (pos < 0) pos = 0;
        var next = (pos + delta) % TAG_CHARS.length;
        if (next < 0) next += TAG_CHARS.length;
        tagChars[tagSlotIndex] = TAG_CHARS[next];
        renderTagPicker();
    }

    function typeIntoTagPicker(ch) {
        if (tagPickerDisabled) return;
        var upper = String(ch || "").toUpperCase();
        if (!/^[A-Z0-9]$/.test(upper)) return;
        tagChars[tagSlotIndex] = upper;
        tagSlotIndex = Math.min(2, tagSlotIndex + 1);
        renderTagPicker();
    }

    function isPostUiFocused() {
        var bar = $("postBar");
        var active = document.activeElement;
        return Boolean(bar && !bar.hidden && active && bar.contains(active));
    }

    function handlePostBarKeydown(e) {
        if (e.metaKey || e.ctrlKey || e.altKey) {
            return;
        }
        if (e.key === "Tab") {
            return; // allow normal focus traversal out of the post bar
        }
        var key = e.key;
        // Stop all game keyboard shortcuts (H, R, Space, steering arrows) while post UI has focus.
        e.stopPropagation();

        if (/^[a-zA-Z0-9]$/.test(key)) {
            e.preventDefault();
            if (!e.repeat && !tagPickerDisabled) {
                typeIntoTagPicker(key);
            }
            return;
        }
        if (key === "Backspace") {
            e.preventDefault();
            if (!tagPickerDisabled) {
                tagSlotIndex = Math.max(0, tagSlotIndex - 1);
                renderTagPicker();
            }
            return;
        }
        if (key === "ArrowUp" || key === "ArrowRight") {
            e.preventDefault();
            if (!e.repeat) stepTagSlot(1);
            return;
        }
        if (key === "ArrowDown" || key === "ArrowLeft") {
            e.preventDefault();
            if (!e.repeat) stepTagSlot(-1);
            return;
        }
        if (key === "Enter") {
            e.preventDefault();
            if (!e.repeat && !tagPickerDisabled) {
                postCurrentScore();
            }
            return;
        }
        if (key === " " || e.code === "Space") {
            e.preventDefault();
        }
    }

    function wireTagPicker() {
        resetTagPicker();
        var picker = $("tagPicker");
        if (!picker) return;

        picker.querySelectorAll(".tag-slot").forEach(function (el) {
            var idx = Number(el.getAttribute("data-slot")) || 0;

            el.addEventListener("pointerdown", function (e) {
                if (tagPickerDisabled) return;
                selectTagSlot(idx, false);
                tagSwipeState = { slot: idx, startY: e.clientY, lastY: e.clientY, swiped: false };
                try { el.setPointerCapture(e.pointerId); } catch (captureErr) {}
            });
            el.addEventListener("pointermove", function (e) {
                if (!tagSwipeState || tagSwipeState.slot !== idx || tagPickerDisabled) return;
                var totalDy = e.clientY - tagSwipeState.startY;
                if (Math.abs(totalDy) >= 24) {
                    tagSwipeState.swiped = true;
                    tagSwipeState.startY = e.clientY;
                    stepTagSlot(totalDy < 0 ? 1 : -1);
                }
            });
            ["pointerup", "pointercancel"].forEach(function (type) {
                el.addEventListener(type, function () {
                    tagSwipeState = null;
                });
            });
            el.addEventListener("click", function () {
                if (tagPickerDisabled) return;
                selectTagSlot(idx, false);
            });
            el.addEventListener("touchstart", function (e) {
                e.stopPropagation();
            }, { passive: true });
        });

        $("tagStepUpBtn").addEventListener("click", function () {
            stepTagSlot(1);
        });
        $("tagStepDownBtn").addEventListener("click", function () {
            stepTagSlot(-1);
        });

        $("postBar").addEventListener("keydown", handlePostBarKeydown);
        $("postBar").addEventListener("keyup", function (e) {
            if (e.key === " " || e.code === "Space" || e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
            }
        });
        // Prevent touch swipe trackers elsewhere from acting on picker gestures.
        $("postBar").addEventListener("touchmove", function (e) {
            e.stopPropagation();
        }, { passive: true });
    }

    /* ---------- post score & /r/ share actions ---------- */

    function formatSprintShareTime(ms) {
        return (Math.max(0, Math.round(Number(ms) || 0)) / 1000).toFixed(2) + "s";
    }

    function postedShareUrl() {
        return lastPostedRun && lastPostedRun.id
            ? SHARE_ORIGIN + "r/" + encodeURIComponent(lastPostedRun.id)
            : "";
    }

    function postedShareText() {
        if (!lastPostedRun) return "";
        var r = lastPostedRun;
        if (r.mode === "sprint") {
            return "#" + r.rank + " on applegeese sprint · " + formatSprintShareTime(r.timeMs) + " · race my ghost";
        }
        return "#" + r.rank + " on applegeese daily #" + dailyNumberForDay(r.day) + " · " + r.score + " · race my ghost";
    }

    function buildTraceEmojiGrid(trace) {
        var cells = [];
        for (var k = 0; k < 64; k++) cells.push(0);
        if (Array.isArray(trace) && trace.length) {
            for (var i = 0; i < trace.length; i++) {
                var p = trace[i];
                if (!p || typeof p.x !== "number" || typeof p.y !== "number") continue;
                var gx = Math.floor(p.x / 2);
                var gy = Math.floor(p.y / 2);
                if (gx < 0 || gy < 0 || gx > 7 || gy > 7) continue;
                cells[gy * 8 + gx] = 1;
            }
            var last = trace[trace.length - 1];
            var hx = Math.max(0, Math.min(7, Math.floor(last.x / 2)));
            var hy = Math.max(0, Math.min(7, Math.floor(last.y / 2)));
            cells[hy * 8 + hx] = 2;
        }
        var lines = [];
        for (var y = 0; y < 8; y++) {
            var row = "";
            for (var x = 0; x < 8; x++) {
                var v = cells[y * 8 + x];
                row += v === 2 ? "🟥" : (v === 1 ? "⬜" : "⬛");
            }
            lines.push(row);
        }
        return lines.join("\n");
    }

    function flashActionCopied(btn, restoreLabel) {
        if (!btn) return;
        if (btn.__copyTimer) window.clearTimeout(btn.__copyTimer);
        btn.textContent = "copied";
        btn.classList.add("copied");
        btn.__copyTimer = window.setTimeout(function () {
            btn.textContent = restoreLabel;
            btn.classList.remove("copied");
            btn.__copyTimer = 0;
        }, 1600);
    }

    function sharePostedRun() {
        if (!lastPostedRun || !lastPostedRun.id) return;
        recordRunShare(lastPostedRun.id);
        var text = postedShareText();
        var url = postedShareUrl();
        if (navigator.share) {
            track("share", "native");
            navigator.share({ text: text, url: url }).catch(function (err) {
                if (!err || err.name !== "AbortError") {
                    copyTextAsync(text + "\n" + url).then(function (ok) {
                        if (ok) {
                            track("share", "copy");
                            flashActionCopied($("postShareBtn"), "share");
                        }
                    });
                }
            });
            return;
        }
        copyTextAsync(text + "\n" + url).then(function (ok) {
            if (ok) {
                track("share", "copy");
                flashActionCopied($("postShareBtn"), "share");
            } else {
                setText($("postStatus"), "copy failed");
            }
        });
    }

    function copyPostedWordleResult(btn) {
        if (!lastPostedRun || !lastPostedRun.id) {
            return Promise.resolve();
        }
        recordRunShare(lastPostedRun.id);
        var r = lastPostedRun;
        var line1 = r.mode === "sprint"
            ? "applegeese sprint · " + formatSprintShareTime(r.timeMs) + " · #" + r.rank
            : "applegeese daily #" + dailyNumberForDay(r.day) + " · " + r.score + " · #" + r.rank;
        var text = line1 + "\n" + buildTraceEmojiGrid(r.trace) + "\n" + postedShareUrl();
        var restoreLabel = btn && btn.id !== "postCopyBtn" && btn.id !== "copyResultBtn" ? btn.textContent : "copy result";
        return copyTextAsync(text).then(function (ok) {
            if (ok) {
                if (btn && btn.id === "postCopyBtn") {
                    track("share", "copy");
                }
                flashActionCopied(btn, restoreLabel);
                if (btn === $("copyResultBtn")) {
                    setText($("shareNote"), "copied");
                }
            } else {
                flashShareNote("select card text to copy");
            }
        });
    }

    /* ---------- run tickets, player reports & post score ---------- */

    function hidePostBarOffline() {
        var bar = $("postBar");
        if (bar) bar.hidden = true;
        setText($("shareNote"), "offline run · can't rank");
        cleanupTurnstileWidget();
    }

    function setupRunTicket() {
        var seedDay = game && game.seedDay
            ? game.seedDay
            : (mode === "daily" ? dailyDay : utcDayKey(0));
        runTicketEligibleForRun = Boolean(
            !reviewSession &&
            (mode === "daily" || mode === "sprint") &&
            (seedDay === utcDayKey(0) || seedDay === utcDayKey(-1))
        );
        currentRunTicket = null;
        currentRunTicketPromise = null;
        runTicketFailed = false;
        var seq = ++ticketFetchSeq;

        if (!runTicketEligibleForRun) {
            return;
        }

        // Non-blocking ticket request at run start; gameplay never waits on it.
        currentRunTicketPromise = fetch("/api/post/start", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: mode, day: seedDay, player: getPlayerId() })
        }).then(function (res) {
            if (!res.ok) return null;
            return res.json().catch(function () { return null; });
        }).then(function (data) {
            var t = data && typeof data.ticket === "string" ? data.ticket : null;
            if (seq !== ticketFetchSeq) return t;
            currentRunTicket = t;
            if (!t) {
                runTicketFailed = true;
                if (screen === "over" && runTicketEligibleForRun && !lastPostedRun) {
                    hidePostBarOffline();
                }
            }
            return t;
        }).catch(function () {
            if (seq !== ticketFetchSeq) return null;
            runTicketFailed = true;
            currentRunTicket = null;
            if (screen === "over" && runTicketEligibleForRun && !lastPostedRun) {
                hidePostBarOffline();
            }
            return null;
        });
    }

    function getTicketForRunStart() {
        if (currentRunTicket) return Promise.resolve(currentRunTicket);
        if (currentRunTicketPromise) {
            return withTimeout(currentRunTicketPromise, 6000).then(function (t) {
                return t || currentRunTicket || null;
            }).catch(function () { return null; });
        }
        return Promise.resolve(null);
    }

    function openReportPicker(runId, tag) {
        if (!runId || !lbModalOpen) return;
        pendingReportId = String(runId);
        setText($("lbReportLabel"), "report " + (tag || "run") + "?");
        $("lbReportBar").hidden = false;
        $("lbReportBar").querySelectorAll("[data-report-reason]").forEach(function (b) {
            b.disabled = false;
        });
    }

    function closeReportPicker() {
        pendingReportId = null;
        var bar = $("lbReportBar");
        if (bar) bar.hidden = true;
    }

    function submitReport(reason, btn) {
        var id = pendingReportId;
        if (!id || lbModalOpen === false) return;
        $("lbReportBar").querySelectorAll("[data-report-reason]").forEach(function (b) {
            b.disabled = true;
        });
        fetch("/api/post/report", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: id, reason: reason, player: getPlayerId() })
        }).then(function (res) {
            return res.json().catch(function () { return null; }).then(function (data) {
                return { ok: res.ok && Boolean(data && data.ok), data: data };
            });
        }).then(function (out) {
            closeReportPicker();
            if (out.ok) {
                setText($("lbNote"), "reported");
                window.setTimeout(function () {
                    if (!lbModalOpen) return;
                    loadLeaderboardModal(true).then(function () {
                        if (lbModalOpen) setText($("lbNote"), "reported");
                    });
                }, 700);
            } else {
                setText($("lbNote"), out.data && out.data.error === "rate limited" ? "rate limited" : "could not report");
            }
        }).catch(function () {
            closeReportPicker();
            setText($("lbNote"), "could not report");
        });
    }

    function recordRunShare(runId) {
        try {
            if (!runId) return;
            fetch("/api/post/share", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: runId, player: getPlayerId() })
            }).catch(function () {});
        } catch (e) {}
    }

    function startReviewLinkLoad(reviewId) {
        if (!reviewId || !/^[A-Z2-7]{8}$/.test(reviewId)) {
            showView("menu");
            return;
        }
        // Admin-only watch: sends bearer token from localStorage; non-admins get 404 and menu.
        var adminTok = store.get("gooseAdminToken", "");
        var reviewHeaders = { "Accept": "application/json" };
        if (adminTok) {
            reviewHeaders["Authorization"] = "Bearer " + adminTok;
        }
        fetch("/api/admin/ghost/" + encodeURIComponent(reviewId), {
            credentials: "same-origin",
            cache: "no-store",
            headers: reviewHeaders
        }).then(function (res) {
            if (!res.ok) {
                throw new Error("admin ghost http " + res.status);
            }
            return res.json();
        }).then(function (data) {
            if (!data || (data.mode !== "daily" && data.mode !== "sprint") || !isValidDayString(data.day)) {
                throw new Error("review shape");
            }
            reviewSession = true;
            beginGhostRace(data, null);
        }).catch(function () {
            reviewSession = false;
            showView("menu");
            refreshMenu();
        });
    }

    function postCurrentScore() {
        if (postInFlight || !game || !result || $("postBar").hidden || reviewSession) {
            return;
        }
        var runMode = result.mode || mode;
        var isDaily = runMode === "daily";
        var isDoneSprint = runMode === "sprint" && Boolean(result.sprintCompleted);
        if (!isDaily && !isDoneSprint) {
            return;
        }

        var tag = currentTagString().toUpperCase();
        if (!/^[A-Z0-9]{3}$/.test(tag)) {
            setText($("postStatus"), "3 letters or digits");
            tagSlotElement(tagSlotIndex).focus({ preventScroll: true });
            return;
        }
        store.set(TAG_STORE_KEY, tag);

        var postDay = result.runDay || (isDaily ? (result.day || utcDayKey(0)) : utcDayKey(0));
        var inputs = Array.isArray(result.inputs) ? result.inputs : (game.inputs || []);

        postInFlight = true;
        var attemptId = ++postAttemptSeq;
        var btn = $("postScoreBtn");
        btn.disabled = true;
        btn.textContent = "posting";
        setTagPickerDisabled(true);
        $("postActions").hidden = true;
        setText($("postStatus"), "verifying…");

        function sendWithTicket(forceFreshToken) {
            var ticketP = forceFreshToken ? Promise.resolve(currentRunTicket) : getTicketForRunStart();
            return Promise.all([ticketP, acquireTokenForPost(forceFreshToken)]).then(function (vals) {
                var ticketVal = vals[0];
                var tsToken = vals[1];
                if (attemptId !== postAttemptSeq) {
                    return { stale: true };
                }
                if (!ticketVal) {
                    var tfErr = new Error("ticket unavailable");
                    tfErr.isTicketFailure = true;
                    throw tfErr;
                }
                setText($("postStatus"), "sending…");
                return fetch("/api/post/score", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        mode: runMode,
                        day: postDay,
                        tag: tag,
                        player: getPlayerId(),
                        ticket: ticketVal,
                        inputs: inputs,
                        turnstile: tsToken
                    })
                }).then(function (res) {
                    return res.json().catch(function () { return null; }).then(function (data) {
                        var ok = Boolean(res.ok && data && data.ok);
                        var errCode = data && typeof data.error === "string" ? data.error : "";
                        return {
                            ok: ok,
                            stale: false,
                            data: data,
                            verifyFailed: !ok && (errCode === "verification failed"),
                            ticketFailed: !ok && (errCode.indexOf("ticket") !== -1 || errCode === "too fast")
                        };
                    });
                });
            });
        }

        sendWithTicket(false).then(function (out) {
            if (out && (out.stale || out.ok || !out.verifyFailed || !currentRunTicket)) return out;
            // Turnstile token rejected by server: reset and retry once (ticket not consumed on Turnstile 403).
            resetTurnstileForRetry();
            setText($("postStatus"), "verifying…");
            return sendWithTicket(true);
        }, function (err) {
            if (attemptId !== postAttemptSeq) return { stale: true };
            if (err && err.isTicketFailure) {
                var tfe = new Error("ticket failure");
                tfe.isTicketFailure = true;
                throw tfe;
            }
            if (err && err.isTurnstile) {
                resetTurnstileForRetry();
                setText($("postStatus"), "verifying…");
                return sendWithTicket(true);
            }
            throw err;
        }).then(function (out) {
            if (attemptId !== postAttemptSeq || !out || out.stale) {
                return;
            }
            if (out.ok) {
                var d = out.data;
                currentRunTicket = null;
                postInFlight = false;
                saveLbOwnId(runMode, postDay, d.id);
                invalidateLbCache(runMode, postDay);
                cleanupTurnstileWidget();
                setTagPickerDisabled(true);
                btn.disabled = true;
                btn.textContent = "posted";

                if (d.status === "review") {
                    // Flagged run: show "under review" instead of a rank.
                    lastPostedRun = null;
                    $("postActions").hidden = true;
                    setText($("postStatus"), "under review");
                    track("post", runMode);
                    return;
                }

                var dayPhrase = postDay === utcDayKey(0)
                    ? "today's "
                    : (postDay === utcDayKey(-1) ? "yesterday's " : "");
                var rankNum = Number(d.rank) || 1;
                var msg;
                if (typeof d.score === "number") {
                    msg = "posted · #" + rankNum + " on " + dayPhrase + "daily · " + d.score;
                } else {
                    var timeVal = typeof d.timeMs === "number" ? d.timeMs : result.timeMs;
                    msg = "posted · #" + rankNum + " on " + dayPhrase + "sprint · " + formatSprintShareTime(timeVal);
                }
                setText($("postStatus"), msg);

                lastPostedRun = {
                    rank: rankNum,
                    id: String(d.id || ""),
                    mode: runMode,
                    score: typeof d.score === "number" ? d.score : result.score,
                    timeMs: typeof d.timeMs === "number" ? d.timeMs : result.timeMs,
                    day: postDay,
                    tag: tag,
                    trace: Array.isArray(result.trace) ? result.trace : []
                };
                $("postActions").hidden = !lastPostedRun.id;
                track("post", runMode);
                updateMenuTopRow();
                return;
            }

            if (out.ticketFailed) {
                hidePostBarOffline();
                postInFlight = false;
                track("post_fail", "other");
                return;
            }

            var errMsg = "couldn’t verify · try again";
            var failReason = out.verifyFailed ? "verification" : "other";
            if (out.data && typeof out.data.error === "string" && out.data.error && !out.verifyFailed) {
                var rawErr = out.data.error;
                failReason = rawErr === "rate limited" ? "rate limited" : (rawErr === "tag not allowed" ? "bad request" : "other");
                errMsg = rawErr === "tag not allowed" ? "tag not allowed" : rawErr.slice(0, 32);
            }
            track("post_fail", failReason);
            resetTurnstileForRetry();
            setText($("postStatus"), errMsg);
            btn.disabled = false;
            btn.textContent = "post";
            setTagPickerDisabled(false);
            postInFlight = false;
            prefetchTurnstile();
        }).catch(function (err) {
            if (attemptId !== postAttemptSeq) {
                return;
            }
            if (err && err.isTicketFailure) {
                hidePostBarOffline();
                postInFlight = false;
                track("post_fail", "other");
                return;
            }
            resetTurnstileForRetry();
            track("post_fail", err && err.isTurnstile ? "turnstile" : "offline");
            setText($("postStatus"), err && err.isTurnstile ? "couldn’t verify · try again" : "offline");
            btn.disabled = false;
            btn.textContent = "post";
            setTagPickerDisabled(false);
            postInFlight = false;
            prefetchTurnstile();
        });
    }

    /* ---------- run trace PNG ---------- */

    function parseRgbTuple(color) {
        if (typeof color !== "string") {
            return null;
        }
        var c = color.trim();
        if (c.charAt(0) === "#") {
            var hex = c.slice(1);
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) +
                    hex.charAt(1) + hex.charAt(1) +
                    hex.charAt(2) + hex.charAt(2);
            }
            var num = parseInt(hex.slice(0, 6), 16);
            if (!isNaN(num)) {
                return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
            }
        }
        var m = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
        if (m) {
            return [Number(m[1]), Number(m[2]), Number(m[3])];
        }
        return null;
    }

    function mixRgb(a, b, t) {
        var k = Math.max(0, Math.min(1, t));
        var r = Math.round(a[0] + (b[0] - a[0]) * k);
        var g = Math.round(a[1] + (b[1] - a[1]) * k);
        var bl = Math.round(a[2] + (b[2] - a[2]) * k);
        return "rgb(" + r + "," + g + "," + bl + ")";
    }

    function drawTraceCanvas(runResult) {
        var c = document.createElement("canvas");
        c.width = 1080;
        c.height = 1080;
        var ctx = c.getContext("2d");
        if (!ctx) {
            return null;
        }

        refreshColors();
        var fromRgb = parseRgbTuple(colors.muted) || [138, 138, 138];
        var toRgb = parseRgbTuple(colors.accent) || [220, 31, 58];

        ctx.fillStyle = colors.ground;
        ctx.fillRect(0, 0, 1080, 1080);

        var bx = 100;
        var by = 72;
        var bs = 880;
        var cell = bs / GRID;

        ctx.strokeStyle = colors.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (var i = 1; i < GRID; i++) {
            var gp = bx + Math.round(i * cell) + 0.5;
            var gpY = by + Math.round(i * cell) + 0.5;
            ctx.moveTo(gp, by);
            ctx.lineTo(gp, by + bs);
            ctx.moveTo(bx, gpY);
            ctx.lineTo(bx + bs, gpY);
        }
        ctx.stroke();

        ctx.strokeStyle = colors.line;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, bs - 1, bs - 1);

        var trace = runResult.trace && runResult.trace.length
            ? runResult.trace
            : [{ x: 0, y: 0 }];
        var denom = Math.max(1, trace.length - 1);
        var nodeSize = Math.max(4, Math.round(cell * 0.4));

        ctx.lineCap = "square";
        for (var s = 1; s < trace.length; s++) {
            var p0 = trace[s - 1];
            var p1 = trace[s];
            var dist = Math.abs(p0.x - p1.x) + Math.abs(p0.y - p1.y);
            var t = s / denom;
            if (dist === 1) {
                ctx.globalAlpha = 0.26 + 0.74 * t;
                ctx.strokeStyle = mixRgb(fromRgb, toRgb, t);
                ctx.lineWidth = nodeSize;
                ctx.beginPath();
                ctx.moveTo(bx + (p0.x + 0.5) * cell, by + (p0.y + 0.5) * cell);
                ctx.lineTo(bx + (p1.x + 0.5) * cell, by + (p1.y + 0.5) * cell);
                ctx.stroke();
            }
        }

        // Square joint markers keep turns crisp and make repeated cells read clearly.
        for (var j = 0; j < trace.length; j++) {
            var pt = trace[j];
            var jt = j / denom;
            ctx.globalAlpha = 0.26 + 0.74 * jt;
            ctx.fillStyle = mixRgb(fromRgb, toRgb, jt);
            ctx.fillRect(
                Math.round(bx + (pt.x + 0.5) * cell - nodeSize / 2),
                Math.round(by + (pt.y + 0.5) * cell - nodeSize / 2),
                nodeSize,
                nodeSize
            );
        }

        var apples = runResult.traceApples || [];
        var markerSize = Math.round(cell * 0.64);
        apples.forEach(function (a) {
            var mx = Math.round(bx + (a.x + 0.5) * cell - markerSize / 2);
            var my = Math.round(by + (a.y + 0.5) * cell - markerSize / 2);
            ctx.globalAlpha = 1;
            ctx.fillStyle = a.golden ? colors.golden : colors.apple;
            ctx.fillRect(mx, my, markerSize, markerSize);
            ctx.strokeStyle = colors.ground;
            ctx.lineWidth = 2;
            ctx.strokeRect(mx + 1, my + 1, markerSize - 2, markerSize - 2);
            var shine = Math.max(3, Math.round(markerSize * 0.24));
            ctx.fillStyle = a.golden ? colors.goldenShine : colors.appleShine;
            ctx.fillRect(mx + 4, my + 4, shine, shine);
        });

        var last = trace[trace.length - 1];
        var endSide = Math.round(cell * 0.84);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 3;
        ctx.strokeRect(
            Math.round(bx + (last.x + 0.5) * cell - endSide / 2) + 0.5,
            Math.round(by + (last.y + 0.5) * cell - endSide / 2) + 0.5,
            endSide - 1,
            endSide - 1
        );

        var m = runResult.mode || "classic";
        var metric = m === "sprint" ? formatSprintTime(runResult.timeMs) : String(runResult.score || 0);
        var footer = "applegeese · " + m + " · " + metric + " · neck " + (runResult.neck || 1);
        ctx.fillStyle = colors.text;
        ctx.font = '26px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(footer, 540, 1012);

        return c;
    }

    function downloadTraceCanvas(canvas) {
        return new Promise(function (resolve) {
            function viaDataUrl() {
                try {
                    var a = document.createElement("a");
                    a.href = canvas.toDataURL("image/png");
                    a.download = "applegeese-trace.png";
                    a.rel = "noopener";
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    resolve(true);
                } catch (error) {
                    resolve(false);
                }
            }

            try {
                if (canvas.toBlob) {
                    canvas.toBlob(function (blob) {
                        if (!blob) {
                            viaDataUrl();
                            return;
                        }
                        try {
                            var url = URL.createObjectURL(blob);
                            var a = document.createElement("a");
                            a.href = url;
                            a.download = "applegeese-trace.png";
                            a.rel = "noopener";
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            window.setTimeout(function () {
                                URL.revokeObjectURL(url);
                            }, 5000);
                            resolve(true);
                        } catch (error) {
                            viaDataUrl();
                        }
                    }, "image/png");
                    return;
                }
            } catch (error) {
                // Fall through to data URL.
            }
            viaDataUrl();
        });
    }

    function saveTracePng() {
        var btn = $("saveTraceBtn");
        var canvas = drawTraceCanvas(result);
        if (!canvas) {
            flashShareNote("trace unavailable");
            return Promise.resolve(false);
        }
        return downloadTraceCanvas(canvas).then(function (ok) {
            if (!ok) {
                flashShareNote("trace unavailable");
                return false;
            }
            window.clearTimeout(traceBtnTimer);
            btn.textContent = "saved";
            btn.classList.add("copied");
            track("trace_save");
            flashShareNote("trace saved");
            traceBtnTimer = window.setTimeout(function () {
                btn.textContent = "save trace";
                btn.classList.remove("copied");
            }, 1600);
            return true;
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
        lifetimeStats.honks += 1;
        saveLifetimeStats();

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

        // Honk stays audio/visual only so tick-based input replays never diverge.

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
    var touchZone = $("touchZone") || $("boardWrap");
    var dpadEl = $("dpad");
    var padPointer = null;

    function beginSwipe(pointerId, touchId, x, y, isTouch, targetEl) {
        if (isTouch) {
            noteTouchInput();
        }
        if (swipe) {
            if (isTouch) {
                swipe.isTouch = true;
                if (swipe.touchId === null && touchId !== null) {
                    swipe.touchId = touchId;
                }
            }
            return;
        }
        if (screen !== "play" || anyOverlayOpen()) {
            return;
        }
        swipe = {
            id: pointerId,
            touchId: touchId,
            originX: x,
            originY: y,
            startX: x,
            startY: y,
            lastX: x,
            lastY: y,
            startedAt: performance.now(),
            steered: false,
            isTouch: Boolean(isTouch),
            startedOnBoard: Boolean(
                targetEl &&
                targetEl.closest &&
                targetEl.closest("#boardBox")
            )
        };
    }

    function moveSwipe(pointerId, touchId, x, y, isTouch) {
        if (!swipe) {
            return;
        }
        if (touchId !== null && touchId !== undefined) {
            if (swipe.touchId !== null && swipe.touchId !== touchId) {
                return;
            }
            if (swipe.touchId === null) {
                swipe.touchId = touchId;
            }
        } else if (pointerId !== null && swipe.id !== pointerId) {
            return;
        }
        if (isTouch) {
            noteTouchInput();
        }
        swipe.lastX = x;
        swipe.lastY = y;
        var dx = x - swipe.originX;
        var dy = y - swipe.originY;
        if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) {
            return;
        }
        if (!paused && !runOver && screen === "play" && !anyOverlayOpen()) {
            turn(Math.abs(dx) >= Math.abs(dy)
                ? (dx > 0 ? "right" : "left")
                : (dy > 0 ? "down" : "up"));
        }
        // Re-anchor to the finger so tight chained U-turns work without lifting.
        swipe.originX = x;
        swipe.originY = y;
        swipe.steered = true;
    }

    function endSwipe(pointerId, touchId, x, y, cancelled) {
        if (!swipe) {
            return;
        }
        if (touchId !== null && touchId !== undefined) {
            if (swipe.touchId !== null && swipe.touchId !== touchId) {
                return;
            }
        } else if (pointerId !== null && swipe.id !== pointerId) {
            return;
        }

        var current = swipe;
        swipe = null;
        if (pointerId !== null && pointerId !== undefined) {
            try {
                touchZone.releasePointerCapture(pointerId);
            } catch (error) {
                // Already released.
            }
        }
        if (cancelled || current.steered || !current.startedOnBoard) {
            return;
        }
        var endX = typeof x === "number" ? x : current.lastX;
        var endY = typeof y === "number" ? y : current.lastY;
        var travelled = Math.hypot(endX - current.startX, endY - current.startY);
        var elapsed = performance.now() - current.startedAt;
        if (
            travelled < TAP_MAX_DISTANCE &&
            elapsed < TAP_MAX_DURATION &&
            !runOver &&
            screen === "play" &&
            !anyOverlayOpen()
        ) {
            setPaused(!paused);
        }
    }

    function findChangedTouch(list, wantedId) {
        if (!list) {
            return null;
        }
        for (var i = 0; i < list.length; i++) {
            var t = list[i];
            if (wantedId === null || wantedId === undefined || t.identifier === wantedId) {
                return t;
            }
        }
        return null;
    }

    touchZone.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) {
            return;
        }
        if (
            (e.target && e.target.closest && e.target.closest("#dpad")) ||
            swipe ||
            anyOverlayOpen() ||
            screen !== "play"
        ) {
            return;
        }
        var isTouch = e.pointerType !== "mouse";
        beginSwipe(e.pointerId, null, e.clientX, e.clientY, isTouch, e.target);
        try {
            touchZone.setPointerCapture(e.pointerId);
        } catch (error) {
            // Pointer capture is optional.
        }
    });

    touchZone.addEventListener("touchstart", function (e) {
        if (e.target && e.target.closest && e.target.closest("#dpad")) {
            return;
        }
        var t = findChangedTouch(e.changedTouches, null);
        if (!t) {
            return;
        }
        beginSwipe(null, t.identifier, t.clientX, t.clientY, true, e.target);
    }, { passive: true });

    window.addEventListener("pointermove", function (e) {
        if (!swipe || swipe.id === null || e.pointerId !== swipe.id) {
            return;
        }
        moveSwipe(e.pointerId, null, e.clientX, e.clientY, e.pointerType !== "mouse");
    });

    window.addEventListener("touchmove", function (e) {
        if (!swipe) {
            return;
        }
        var t = findChangedTouch(e.changedTouches, swipe.touchId);
        if (!t && e.touches && e.touches.length) {
            t = e.touches[0];
        }
        if (!t) {
            return;
        }
        if (e.cancelable && screen === "play") {
            e.preventDefault();
        }
        moveSwipe(null, t.identifier, t.clientX, t.clientY, true);
    }, { passive: false });

    window.addEventListener("pointerup", function (e) {
        endSwipe(e.pointerId, null, e.clientX, e.clientY, false);
    });

    window.addEventListener("pointercancel", function (e) {
        endSwipe(e.pointerId, null, e.clientX, e.clientY, true);
    });

    window.addEventListener("touchend", function (e) {
        if (!swipe) {
            return;
        }
        var t = findChangedTouch(e.changedTouches, swipe.touchId) ||
            findChangedTouch(e.changedTouches, null);
        endSwipe(
            null,
            t ? t.identifier : swipe.touchId,
            t ? t.clientX : undefined,
            t ? t.clientY : undefined,
            false
        );
    });

    window.addEventListener("touchcancel", function (e) {
        if (!swipe) {
            return;
        }
        var t = findChangedTouch(e.changedTouches, swipe.touchId);
        endSwipe(null, t ? t.identifier : swipe.touchId, undefined, undefined, true);
    });

    /* ---------- D-pad with slide hit-testing & zero gaps ---------- */

    function resetPadPointer() {
        padPointer = null;
        if (dpadEl) {
            dpadEl.querySelectorAll(".pressed").forEach(function (btn) {
                btn.classList.remove("pressed");
            });
        }
    }

    function activatePadDir(dirName) {
        if (!dirName || !DIRS[dirName]) {
            return;
        }
        if (dpadEl) {
            dpadEl.querySelectorAll("[data-pad-dir]").forEach(function (btn) {
                btn.classList.toggle("pressed", btn.getAttribute("data-pad-dir") === dirName);
            });
        }
        turn(dirName);
    }

    function padDirFromPoint(x, y, eventTarget) {
        var hit = null;
        try {
            hit = document.elementFromPoint(x, y);
        } catch (error) {
            hit = null;
        }
        var btn = hit && hit.closest ? hit.closest("[data-pad-dir]") : null;
        if (!btn && (x === 0 && y === 0) && eventTarget && eventTarget.closest) {
            btn = eventTarget.closest("[data-pad-dir]");
        }
        if (btn && dpadEl.contains(btn)) {
            return btn.getAttribute("data-pad-dir");
        }

        var r = dpadEl.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom || r.width <= 0) {
            return null;
        }
        // Bridge the centre tile and corner seams so a sliding thumb never hits a dead gap.
        var dx = x - (r.left + r.width / 2);
        var dy = y - (r.top + r.height / 2);
        var cell = r.width / 3;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < cell * 0.24) {
            return padPointer ? padPointer.lastDir : null;
        }
        return Math.abs(dx) >= Math.abs(dy)
            ? (dx > 0 ? "right" : "left")
            : (dy > 0 ? "down" : "up");
    }

    dpadEl.addEventListener("pointerdown", function (e) {
        if (e.pointerType === "mouse" && e.button !== 0) {
            return;
        }
        if (anyOverlayOpen()) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (e.pointerType !== "mouse") {
            noteTouchInput();
        }
        padPointer = { id: e.pointerId, lastDir: null };
        try {
            dpadEl.setPointerCapture(e.pointerId);
        } catch (error) {
            // Capture is optional; window listeners still track.
        }
        var dirName = padDirFromPoint(e.clientX, e.clientY, e.target);
        if (dirName) {
            padPointer.lastDir = dirName;
            activatePadDir(dirName);
        }
    });

    window.addEventListener("pointermove", function (e) {
        if (!padPointer || e.pointerId !== padPointer.id) {
            return;
        }
        if (e.pointerType !== "mouse") {
            noteTouchInput();
        }
        var dirName = padDirFromPoint(e.clientX, e.clientY, e.target);
        if (dirName && dirName !== padPointer.lastDir) {
            padPointer.lastDir = dirName;
            activatePadDir(dirName);
        }
    });

    ["pointerup", "pointercancel"].forEach(function (type) {
        window.addEventListener(type, function (e) {
            if (!padPointer || e.pointerId !== padPointer.id) {
                return;
            }
            try {
                dpadEl.releasePointerCapture(e.pointerId);
            } catch (error) {
                // Already released.
            }
            resetPadPointer();
        });
    });

    dpadEl.addEventListener("touchstart", function (e) {
        // Keep touches that start on the D-pad out of the touchZone swipe tracker.
        e.stopPropagation();
    }, { passive: true });

    dpadEl.querySelectorAll("[data-pad-dir]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
            // Pointer input already fired on pointerdown / slide; handle keyboard & synthetic .click().
            if (e.detail === 0 && !padPointer) {
                turn(btn.getAttribute("data-pad-dir"));
            }
        });
    });

    window.addEventListener("keydown", function (e) {
        if (e.metaKey || e.ctrlKey || e.altKey) {
            return;
        }
        if (isPostUiFocused()) {
            return;
        }
        var key = e.key;

        if (lbModalOpen) {
            if (key === "Escape") {
                e.preventDefault();
                closeLeaderboardModal(true);
            } else if (key === "Tab") {
                trapLbModalFocus(e);
            }
            return;
        }

        if (statsModalOpen) {
            if (key === "Escape") {
                e.preventDefault();
                closeStatsModal(true);
            } else if (key === "Tab") {
                trapStatsModalFocus(e);
            }
            return;
        }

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

        if (screen === "menu" && (key === "ArrowLeft" || key === "ArrowRight")) {
            e.preventDefault();
            stepMenuMode(key === "ArrowLeft" ? -1 : 1);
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
                // Desktop keyboard steering is crisp and unforgiving (0ms turn grace).
                lastTouchInputAt = -100000000;
                if (!paused) {
                    turn(map[key] || map[lower]);
                }
            }
            return;
        }

        if (screen === "over") {
            var overTag = e.target && e.target.tagName;
            var overInteractive = overTag === "BUTTON" || overTag === "A" || overTag === "INPUT" || overTag === "TEXTAREA";
            // Typing a tag right after Game Over also works when focus starts on Play again / body.
            if (
                !$("postBar").hidden &&
                !tagPickerDisabled &&
                !e.repeat &&
                /^[a-zA-Z0-9]$/.test(key) &&
                (e.target === document.body || (e.target && e.target.id === "againBtn"))
            ) {
                e.preventDefault();
                typeIntoTagPicker(key);
                tagSlotElement(tagSlotIndex).focus({ preventScroll: true });
                return;
            }
            if (!overInteractive && (lower === "r" || key === " " || e.code === "Space" || key === "Enter")) {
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
        window.visualViewport.addEventListener("resize", function () {
            // Ignore viewport resizes on Game Over so that screen never reflows.
            if (screen === "over" && !$("over").hidden) {
                return;
            }
            queueResize();
        });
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
            if (!paused && !runOver && !document.hidden && !anyOverlayOpen()) {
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

    /* ---------- lightweight anonymous analytics (batched sendBeacon) ---------- */

    var ANALYTICS_URL = "/api/post/event";
    var ANALYTICS_MAX_ENTRIES = 40;
    var ANALYTICS_MAX_BYTES = 4096;

    function track(event, dim) {
        try {
            if (reviewSession || !analyticsMap) return;
            var e = String(event || "").slice(0, 32);
            if (!e) return;
            var d = dim === undefined || dim === null ? "" : String(dim).slice(0, 32);
            var key = e + "\u0000" + d;
            var entry = analyticsMap.get(key);
            if (entry) {
                entry.count = Math.min(500, entry.count + 1);
            } else if (analyticsMap.size < 120) {
                analyticsMap.set(key, { e: e, d: d, count: 1 });
            }
        } catch (err) {
            // Analytics never affect gameplay.
        }
    }

    function analyticsDevice() {
        return (coarsePointerQuery.matches || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0))
            ? "touch"
            : "desktop";
    }

    function analyticsStandalone() {
        return Boolean(
            (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
            window.navigator.standalone === true
        );
    }

    function flushAnalyticsBeacon() {
        try {
            if (!analyticsMap || !analyticsMap.size || typeof navigator.sendBeacon !== "function") {
                return;
            }
            var entries = Array.from(analyticsMap.values()).slice(0, ANALYTICS_MAX_ENTRIES);
            var rows = entries.map(function (item) {
                return [item.e, item.d, item.count];
            });
            var json = "";
            for (;;) {
                json = JSON.stringify({
                    player: getPlayerId(),
                    events: rows,
                    device: analyticsDevice(),
                    standalone: analyticsStandalone()
                });
                var byteLen = new TextEncoder().encode(json).length;
                if (byteLen <= ANALYTICS_MAX_BYTES || rows.length <= 1) {
                    break;
                }
                rows.pop();
            }
            // Remove only the entries we are flushing (leave any overflow beyond 40 queued).
            entries.forEach(function (item) {
                analyticsMap.delete(item.e + "\u0000" + item.d);
            });
            var blob = new Blob([json], { type: "application/json" });
            navigator.sendBeacon(ANALYTICS_URL, blob);
        } catch (err) {
            // Never show errors or block lifecycle transitions.
        }
    }

    function initAnalytics() {
        try {
            var sessionDim = initialSessionDim || (
                analyticsStandalone() ? "pwa" : (directLinkView ? "ghost-link" : "direct")
            );
            track("session", sessionDim);
            track("theme", scheme);
        } catch (e) {}

        document.addEventListener("visibilitychange", function () {
            if (document.hidden) {
                flushAnalyticsBeacon();
            }
        });
        window.addEventListener("pagehide", function () {
            flushAnalyticsBeacon();
        });
        window.addEventListener("appinstalled", function () {
            track("pwa_install");
            flushAnalyticsBeacon();
        });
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

    var suppressStepperClickUntil = 0;
    $("modePrevBtn").addEventListener("click", function (e) {
        if (performance.now() < suppressStepperClickUntil) {
            e.preventDefault();
            return;
        }
        stepMenuMode(-1);
    });
    $("modeNextBtn").addEventListener("click", function (e) {
        if (performance.now() < suppressStepperClickUntil) {
            e.preventDefault();
            return;
        }
        stepMenuMode(1);
    });

    (function wireStepperSwipe() {
        var stepper = $("modeStepper");
        var active = null;
        var lastPointerAt = -10000;

        function checkMove(x, y) {
            if (!active || active.fired) {
                return;
            }
            var dx = x - active.x;
            var dy = y - active.y;
            if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(dy)) {
                active.fired = true;
                suppressStepperClickUntil = performance.now() + 450;
                stepMenuMode(dx < 0 ? 1 : -1);
            }
        }

        stepper.addEventListener("pointerdown", function (e) {
            if (e.pointerType === "mouse" && e.button !== 0) {
                return;
            }
            lastPointerAt = performance.now();
            active = { id: e.pointerId, x: e.clientX, y: e.clientY, fired: false, pointer: true };
        });
        window.addEventListener("pointermove", function (e) {
            if (active && active.pointer && e.pointerId === active.id) {
                checkMove(e.clientX, e.clientY);
            }
        });
        ["pointerup", "pointercancel"].forEach(function (type) {
            window.addEventListener(type, function (e) {
                if (active && active.pointer && e.pointerId === active.id) {
                    active = null;
                }
            });
        });

        stepper.addEventListener("touchstart", function (e) {
            if (performance.now() - lastPointerAt < 500 || !e.changedTouches.length) {
                return;
            }
            var t = e.changedTouches[0];
            active = { id: t.identifier, x: t.clientX, y: t.clientY, fired: false, pointer: false };
        }, { passive: true });
        stepper.addEventListener("touchmove", function (e) {
            if (!active || active.pointer || !e.changedTouches.length) {
                return;
            }
            var t = e.changedTouches[0];
            checkMove(t.clientX, t.clientY);
            if (active.fired && e.cancelable) {
                e.preventDefault();
            }
        }, { passive: false });
        ["touchend", "touchcancel"].forEach(function (type) {
            stepper.addEventListener(type, function () {
                if (active && !active.pointer) {
                    active = null;
                }
            });
        });
    })();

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
        if (isGhostEnabled()) {
            if (linkGhostSession) {
                linkGhostSession = false;
            }
            if (ghostOn) {
                ghostOn = false;
                store.set("gooseGameGhost", "false");
            }
        } else if (linkGhostData && linkGhostMode === mode) {
            linkGhostSession = true;
        } else {
            ghostOn = true;
            store.set("gooseGameGhost", "true");
        }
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

    $("menuStatsBtn").addEventListener("click", function () {
        if (statsModalOpen) {
            closeStatsModal(true);
        } else {
            openStatsModal(this);
        }
    });
    $("statsCloseBtn").addEventListener("click", function () {
        closeStatsModal(true);
    });
    document.addEventListener("click", function (e) {
        if (!statsModalOpen) {
            return;
        }
        var t = e.target;
        if ($("statsModal").contains(t) || (t && t.closest && t.closest("#menuStatsBtn"))) {
            return;
        }
        closeStatsModal(true);
    });

    $("menuLeaderboardBtn").addEventListener("click", function () {
        if (lbModalOpen) {
            closeLeaderboardModal(true);
        } else {
            openLeaderboardModal(mode === "sprint" ? "sprint" : "daily", this);
        }
    });
    $("lbCloseBtn").addEventListener("click", function () {
        closeLeaderboardModal(true);
    });
    document.querySelectorAll("[data-lb-mode]").forEach(function (tab) {
        tab.addEventListener("click", function () {
            var nextMode = tab.getAttribute("data-lb-mode");
            if (nextMode !== "daily" && nextMode !== "sprint" && nextMode !== "weekly") {
                return;
            }
            lbSelectedMode = nextMode;
            renderLbTabs();
            loadLeaderboardModal(false);
        });
    });
    document.querySelectorAll("[data-lb-day]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var nextOffset = btn.getAttribute("data-lb-day") === "yesterday" ? -1 : 0;
            if (lbDayOffset === nextOffset) {
                return;
            }
            lbDayOffset = nextOffset;
            renderLbTabs();
            loadLeaderboardModal(false);
        });
    });
    document.querySelectorAll("[data-lb-week]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            var nextOffset = btn.getAttribute("data-lb-week") === "last" ? -7 : 0;
            if (lbWeekOffset === nextOffset) {
                return;
            }
            lbWeekOffset = nextOffset;
            renderLbTabs();
            loadLeaderboardModal(false);
        });
    });
    document.addEventListener("click", function (e) {
        if (!lbModalOpen) {
            return;
        }
        var t = e.target;
        if ($("leaderboardModal").contains(t) || (t && t.closest && t.closest("#menuLeaderboardBtn"))) {
            return;
        }
        closeLeaderboardModal(false);
    });

    document.querySelectorAll("[data-report-reason]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            submitReport(btn.getAttribute("data-report-reason"), btn);
        });
    });
    $("lbReportCancel").addEventListener("click", closeReportPicker);
    wireTagPicker();
    $("postScoreBtn").addEventListener("click", postCurrentScore);
    $("postShareBtn").addEventListener("click", sharePostedRun);
    $("postCopyBtn").addEventListener("click", function () {
        copyPostedWordleResult($("postCopyBtn"));
    });

    $("play").addEventListener("touchmove", function (e) {
        if (e.cancelable) {
            e.preventDefault();
        }
    }, { passive: false });

    $("copyResultBtn").addEventListener("click", copyResult);
    $("saveTraceBtn").addEventListener("click", saveTracePng);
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
    buildModeDots();
    syncStyleMenu();
    syncStepperUI();
    syncPadToggle();
    refreshHighScores();
    fitInk();
    applyScheme(scheme);
    syncToggles();
    installAudioUnlock();
    getPlayerId();
    initAnalytics();
    var tsBoxEl = $("turnstileBox");
    if (tsBoxEl) {
        tsBoxEl.setAttribute("data-sitekey", turnstileSitekey());
    }
    showView(directLinkView ? "menu" : "opening");
    if (pendingReviewId) {
        startReviewLinkLoad(pendingReviewId);
    } else if (pendingRaceId) {
        startRaceLinkLoad(pendingRaceId);
    }
    paintInk(performance.now());
    registerServiceWorker();
    window.requestAnimationFrame(frame);
})();
