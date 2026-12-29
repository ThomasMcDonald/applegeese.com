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
    rulesVersionForBoardDay,
    RULES_VERSION,
    wouldCollide,
    encodeGhostToken,
    decodeGhostToken
} from "./sim.js";
import { createMusicEngine, MOODS } from "./music.js";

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
    var KICK_INTERVAL_MS = 400; // 150 BPM base sixteenth-locked quarter for visual fallback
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

    var MODE_ORDER = ["classic", "daily", "wrapped", "timed", "sprint", "chaos"];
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
        },
        chaos: {
            hint: "every apple curses the run",
            desc: "every apple curses the run",
            unlockHint: "die 25 times to unlock",
            highKey: "gooseGameHighScoreChaos",
            todayKey: "gooseGameTodayScoreChaos"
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

    var STYLE_ORDER = ["classic", "hollow", "stripe", "crown", "glitch", "gold", "saber"];
    var STYLE_META = {
        classic: { label: "classic", kind: "style", condition: "" },
        hollow: { label: "hollow", kind: "style", condition: "neck 20" },
        stripe: { label: "stripe", kind: "style", condition: "×4 combo" },
        crown: { label: "crown", kind: "style", condition: "beat challenge/ghost" },
        glitch: { label: "glitch", kind: "style", condition: "neck 40" },
        gold: { label: "gold", kind: "style", condition: "sprint < 25.0s" },
        saber: { label: "saber", kind: "takeover", condition: "16 on-beat apples" }
    };

    // Takeover styles override palette, music and board scene purely by data.
    var TAKEOVER_DEFS = {
        saber: {
            label: "saber",
            scene: "saber",
            themeColor: "#05050a",
            colorScheme: "dark",
            ink: {
                plumes: [
                    "255, 42, 85",
                    "42, 139, 255",
                    "180, 24, 64",
                    "28, 90, 200",
                    "255, 42, 85"
                ],
                glow: "255, 42, 85",
                ring: "42, 139, 255",
                base: 0.14,
                pulse: 0.12
            },
            palette: {
                "--ground": "#05050a",
                "--bg": "#05050a",
                "--surface": "#0b0b14",
                "--hairline": "#1c1c2e",
                "--line": "#1c1c2e",
                "--text": "#f2f2f2",
                "--ink": "#f2f2f2",
                "--muted": "#787896",
                "--accent": "#ff2a55",
                "--accent-ink": "#ffffff",
                "--accent-deep": "#2a8bff",
                "--goose": "#ff2a55",
                "--goose-edge": "#ff8aa0",
                "--beak": "#f2f2f2",
                "--eye": "#05050a",
                "--apple": "#ff2a55",
                "--apple-shine": "#ffd2dc",
                "--golden": "#ffd24a",
                "--golden-shine": "#fff3b8",
                "--grid": "#1c1c2e",
                "--wrap": "rgba(42, 139, 255, 0.8)",
                "--wash": "rgba(5, 5, 10, 0.78)",
                "--pause-wash": "rgba(5, 5, 10, 0.88)",
                "--pw-speed": "#ff2a55",
                "--pw-shield": "#2a8bff",
                "--pw-rainbow": "#2a8bff",
                "--rb-0": "#ff2a55",
                "--rb-1": "#2a8bff",
                "--rb-2": "#f2f2f2",
                "--rb-3": "#ffd24a"
            }
        }
    };

    var ACHIEVEMENT_ORDER = [
        "century",
        "survivor",
        "flawlessChain",
        "weeklyGoose",
        "ghostHunter",
        "onBeat"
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
        },
        onBeat: {
            name: "on beat",
            target: 16,
            condition: "16 on-beat apples in one run"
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
            dailyRuns: cleanStatNumber(raw.dailyRuns, 0),
            deaths: cleanStatNumber(raw.deaths, 0),
            bestOnBeatRun: cleanStatNumber(raw.bestOnBeatRun, 0)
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
        if ((lifetimeStats.deaths || 0) >= 25) {
            unlockMode("chaos", announce);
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
            var aText = "achievement unlocked · " + ACHIEVEMENT_META[id].name;
            recordRunNotice("achievement", aText);
            if (typeof showTransientHudNotice === "function") showTransientHudNotice(aText);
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
        } else if (id === "onBeat") {
            current = Math.max(lifetimeStats.bestOnBeatRun || 0, (game && game.onBeatEats) || 0);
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
        if (g.onBeatEats) {
            lifetimeStats.bestOnBeatRun = Math.max(lifetimeStats.bestOnBeatRun || 0, g.onBeatEats);
        }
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
                    var linkBoardDay = mode === "daily" ? dailyDay : utcDayKey(0);
                    var linkRunRv = (mode === "daily" || mode === "sprint") ? rulesVersionForBoardDay(mode, linkBoardDay) : RULES_VERSION;
                    linkGhostSession = decodedGhost.rulesVersion === linkRunRv;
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
        sprint: 0,
        chaos: 0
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
        colors.saberRed = "#ff2a55";
        colors.saberBlue = "#2a8bff";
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
        palette: svg('<rect x="2.5" y="2.5" width="8" height="8"/><rect x="5.5" y="5.5" width="8" height="8"/>'),
        look: svg('<rect x="2.5" y="2.5" width="8" height="8"/><rect x="5.5" y="5.5" width="8" height="8"/>')
    };

    var LOOK_LOCK_SVG = '<svg width="9" height="9" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M4.5 7.5v-4h7v4"/><rect x="3" y="7.5" width="10" height="6.5"/></svg>';

    var MODE_ICONS = {
        classic: '<rect x="2.5" y="2.5" width="11" height="11"/><path d="M8 2.5v11M2.5 8h11"/>',
        daily: '<rect x="2.5" y="3.5" width="11" height="10"/><path d="M2.5 7h11"/><path d="M5 2v3M11 2v3"/>',
        wrapped: '<path d="M5 2.5H2.5v11H5"/><path d="M11 2.5h2.5v11H11"/><path d="M5.5 8h5"/><path d="M8.5 5.5 11 8l-2.5 2.5"/>',
        timed: '<rect x="2.5" y="4.5" width="11" height="9"/><path d="M5.5 4.5v-2h5v2"/><path d="M8 7v3l2 1"/>',
        sprint: '<path d="M9 2 4.5 9H8l-1 5 4.5-7H8z"/>',
        chaos: '<rect x="2.5" y="2.5" width="11" height="11"/><path d="M6 2.5 8.5 6 6.5 8.5 10 11.5 9.2 13.5"/>'
    };

    function modeIconSvg(id) {
        return '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">' +
            (MODE_ICONS[id] || MODE_ICONS.classic) +
            "</svg>";
    }

    /* ---------- colour schemes, look menu & takeovers ---------- */

    function isTakeoverActive() {
        return Boolean(STYLE_META[selectedStyle] && STYLE_META[selectedStyle].kind === "takeover");
    }

    function activeTakeoverId() {
        return isTakeoverActive() ? selectedStyle : null;
    }

    function activeTakeoverDef() {
        var id = activeTakeoverId();
        return id && TAKEOVER_DEFS[id] ? TAKEOVER_DEFS[id] : null;
    }

    var TAKEOVER_VAR_NAMES = Object.keys(TAKEOVER_DEFS.saber.palette);

    function syncLookTrigger() {
        document.querySelectorAll("[data-look-trigger]").forEach(function (btn) {
            if (!btn.querySelector("svg")) {
                btn.innerHTML = ICON.look;
            }
            var label = isTakeoverActive()
                ? "Look: " + activeTakeoverId() + " is driving"
                : "Look: theme " + SCHEME_SHORT[scheme] + ", goose " + STYLE_META[selectedStyle].label;
            btn.setAttribute("aria-label", label);
            btn.setAttribute("title", isTakeoverActive() ? "look · " + activeTakeoverId() + " is driving" : "look");
        });
    }

    function applyLookPalette() {
        var root = document.documentElement;
        var tk = activeTakeoverDef();
        var metaTheme = document.querySelector('meta[name="theme-color"]');
        var metaColorScheme = document.querySelector('meta[name="color-scheme"]');

        if (tk) {
            root.setAttribute("data-takeover", activeTakeoverId());
            appEl.setAttribute("data-takeover", activeTakeoverId());
            for (var i = 0; i < TAKEOVER_VAR_NAMES.length; i++) {
                var key = TAKEOVER_VAR_NAMES[i];
                if (Object.prototype.hasOwnProperty.call(tk.palette, key)) {
                    root.style.setProperty(key, tk.palette[key]);
                }
            }
            if (metaTheme) metaTheme.setAttribute("content", tk.themeColor || "#05050a");
            if (metaColorScheme) metaColorScheme.setAttribute("content", tk.colorScheme || "dark");
        } else {
            root.removeAttribute("data-takeover");
            appEl.removeAttribute("data-takeover");
            for (var j = 0; j < TAKEOVER_VAR_NAMES.length; j++) {
                root.style.removeProperty(TAKEOVER_VAR_NAMES[j]);
            }
            if (metaTheme) metaTheme.setAttribute("content", SCHEME_GROUND[scheme]);
            if (metaColorScheme) metaColorScheme.setAttribute("content", scheme === "dawn" || scheme === "paper" ? "light" : "dark");
        }

        var boardBoxEl = $("boardBox");
        var scoreMetricEl = $("scoreMetric");
        if (boardBoxEl) boardBoxEl.classList.remove("kick-a", "kick-b");
        if (scoreMetricEl) scoreMetricEl.classList.remove("kick-a", "kick-b");

        refreshColors();
        if (musicEngine) {
            musicEngine.setStyle(selectedStyle);
            applyMusicMood();
        }
        syncLookTrigger();
        syncLookMenu();
        inkDirty = true;
        paintInk(performance.now());
        stageNeedsClear = true;
        if (game) {
            drawBoard();
        }
    }

    function applyScheme(id) {
        scheme = normalizeScheme(id);
        document.documentElement.setAttribute("data-scheme", scheme);
        store.set("applegeeseScheme", scheme);
        applyLookPalette();
    }

    /* ---------- goose style unlock model ---------- */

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
        var sText = "style unlocked · " + STYLE_META[id].label;
        recordRunNotice("style", sText);
        showTransientHudNotice(sText);
        syncLookMenu();
        return true;
    }

    /* ---------- merged look dropdown (theme + goose style rows) ---------- */

    var lookMenuOpen = false;
    var lastLookTrigger = null;
    var lookRoving = { theme: 0, goose: 0 };

    function showLookCondition(text) {
        var el = $("lookCondition");
        if (el) setText(el, text || "");
    }

    function showStyleCondition(id) {
        var meta = STYLE_META[id];
        if (!meta) return;
        if (!isStyleUnlocked(id)) {
            showLookCondition(meta.label + " · " + meta.condition);
        } else if (meta.kind === "takeover") {
            showLookCondition(meta.label + " · takeover · " + meta.condition);
        } else {
            showLookCondition(meta.label + " style");
        }
    }

    function buildLookMenu() {
        var themeRow = $("lookThemeRow");
        var gooseRow = $("lookGooseRow");
        if (!themeRow || !gooseRow) return;
        themeRow.replaceChildren();
        gooseRow.replaceChildren();

        SCHEME_ORDER.forEach(function (id, idx) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "look-swatch theme-swatch sw-" + id;
            btn.id = "lookTheme-" + id;
            btn.setAttribute("data-look-theme", id);
            btn.setAttribute("aria-pressed", id === scheme ? "true" : "false");
            btn.setAttribute("aria-label", "theme: " + SCHEME_LABEL[id]);
            btn.title = SCHEME_LABEL[id];
            btn.tabIndex = idx === SCHEME_ORDER.indexOf(scheme) ? 0 : -1;

            btn.addEventListener("click", function () {
                if (isTakeoverActive()) return;
                lookRoving.theme = SCHEME_ORDER.indexOf(id);
                applyScheme(id);
                syncLookMenuTabStops();
            });
            btn.addEventListener("mouseenter", function () {
                showLookCondition(SCHEME_SHORT[id] + " · " + MOODS[id].moodName);
            });
            btn.addEventListener("focus", function () {
                lookRoving.theme = idx;
                syncLookMenuTabStops();
                showLookCondition(SCHEME_SHORT[id] + " · " + MOODS[id].moodName);
            });
            themeRow.appendChild(btn);
        });

        STYLE_ORDER.forEach(function (id) {
            var meta = STYLE_META[id];
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "look-swatch goose-swatch";
            btn.id = "lookStyle-" + id;
            btn.setAttribute("data-look-style", id);
            btn.setAttribute("data-style-id", id);
            btn.setAttribute("data-kind", meta.kind || "style");
            btn.setAttribute("data-condition", meta.condition || "");
            btn.setAttribute("aria-pressed", selectedStyle === id ? "true" : "false");

            var mini = document.createElement("span");
            mini.className = "style-mini style-preview-" + id;
            mini.setAttribute("aria-hidden", "true");

            var lock = document.createElement("span");
            lock.className = "look-lock";
            lock.setAttribute("aria-hidden", "true");
            lock.innerHTML = LOOK_LOCK_SVG;
            lock.hidden = isStyleUnlocked(id);

            btn.appendChild(mini);
            btn.appendChild(lock);

            btn.addEventListener("click", function () {
                if (!isStyleUnlocked(id)) {
                    showStyleCondition(id);
                    return;
                }
                lookRoving.goose = STYLE_ORDER.indexOf(id);
                selectGooseStyle(id);
            });
            btn.addEventListener("mouseenter", function () {
                showStyleCondition(id);
            });
            btn.addEventListener("focus", function () {
                lookRoving.goose = STYLE_ORDER.indexOf(id);
                syncLookMenuTabStops();
                showStyleCondition(id);
            });
            btn.addEventListener("pointerdown", function () {
                showStyleCondition(id);
            });
            btn.addEventListener("touchstart", function () {
                showStyleCondition(id);
            }, { passive: true });

            gooseRow.appendChild(btn);
        });

        $("lookMenu").addEventListener("keydown", handleLookMenuKeydown);
        syncLookMenu();
    }

    function selectGooseStyle(id) {
        if (STYLE_ORDER.indexOf(id) < 0 || !isStyleUnlocked(id)) return;
        selectedStyle = id;
        saveStyles();
        applyLookPalette();
        if (musicEngine) {
            musicEngine.setStyle(id);
            applyMusicMood();
        }
        syncMusic();
        syncLookMenu();
        syncToggles();
        if (game) drawBoard();
    }

    function syncLookMenuTabStops() {
        var themeBtns = $("lookThemeRow").querySelectorAll(".look-swatch");
        var gooseBtns = $("lookGooseRow").querySelectorAll(".look-swatch");
        themeBtns.forEach(function (btn, i) {
            btn.tabIndex = (!isTakeoverActive() && i === lookRoving.theme) ? 0 : -1;
        });
        gooseBtns.forEach(function (btn, i) {
            btn.tabIndex = i === lookRoving.goose ? 0 : -1;
        });
    }

    function syncLookMenu() {
        var menuEl = $("lookMenu");
        if (!menuEl || !$("lookThemeRow")) return;
        var driving = isTakeoverActive();
        var themeRow = $("lookThemeRow");

        themeRow.classList.toggle("takeover-disabled", driving);
        setText($("lookThemeCurrent"), SCHEME_SHORT[scheme]);
        setText($("lookGooseCurrent"), STYLE_META[selectedStyle].label);
        var drivingEl = $("lookDriving");
        drivingEl.hidden = !driving;
        setText(drivingEl, driving ? activeTakeoverId() + " is driving" : "");

        themeRow.querySelectorAll(".look-swatch").forEach(function (btn) {
            var id = btn.getAttribute("data-look-theme");
            btn.disabled = driving;
            btn.setAttribute("aria-disabled", driving ? "true" : "false");
            btn.setAttribute("aria-pressed", id === scheme ? "true" : "false");
            btn.classList.toggle("active", id === scheme);
        });

        $("lookGooseRow").querySelectorAll(".look-swatch").forEach(function (btn) {
            var id = btn.getAttribute("data-look-style");
            var unlocked = isStyleUnlocked(id);
            var selected = selectedStyle === id;
            btn.setAttribute("aria-pressed", selected ? "true" : "false");
            btn.setAttribute("aria-disabled", unlocked ? "false" : "true");
            btn.classList.toggle("locked", !unlocked);
            btn.classList.toggle("active", selected);
            btn.classList.toggle("takeover-badge", STYLE_META[id].kind === "takeover");
            btn.title = unlocked ? STYLE_META[id].label : STYLE_META[id].label + " · " + STYLE_META[id].condition;
            btn.setAttribute(
                "aria-label",
                "goose style: " + STYLE_META[id].label + (unlocked ? "" : ", locked: " + STYLE_META[id].condition) +
                    (STYLE_META[id].kind === "takeover" ? ", takeover" : "")
            );
            var lock = btn.querySelector(".look-lock");
            if (lock) lock.hidden = unlocked;
        });

        syncLookMenuTabStops();
        syncLookTrigger();
    }

    function positionLookMenu(trigger) {
        var menuEl = $("lookMenu");
        var appRect = appEl.getBoundingClientRect();
        var rect = trigger.getBoundingClientRect();
        var menuW = menuEl.offsetWidth || 332;
        var menuH = menuEl.offsetHeight || 220;
        var left = Math.round(rect.right - appRect.left - menuW);
        left = Math.max(8, Math.min(appEl.clientWidth - menuW - 8, left));
        var top = Math.round(rect.bottom - appRect.top + 6);
        if (top + menuH > appEl.clientHeight - 8) {
            top = Math.max(8, Math.round(rect.top - appRect.top - menuH - 6));
        }
        if (top + menuH > appEl.clientHeight - 8) {
            top = Math.max(8, appEl.clientHeight - menuH - 8);
        }
        menuEl.style.left = left + "px";
        menuEl.style.top = top + "px";
    }

    function openLookMenu(trigger) {
        var menuEl = $("lookMenu");
        closeStatsModal(false);
        closeLeaderboardModal(false);
        lastLookTrigger = trigger;
        lookRoving.theme = Math.max(0, SCHEME_ORDER.indexOf(scheme));
        lookRoving.goose = Math.max(0, STYLE_ORDER.indexOf(selectedStyle));
        syncLookMenu();
        lookMenuOpen = true;
        menuEl.hidden = false;
        positionLookMenu(trigger);

        document.querySelectorAll("[data-look-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-expanded", btn === trigger ? "true" : "false");
        });

        if (screen === "play" && game && !paused && !runOver) {
            setPaused(true);
        }

        var firstLocked = null;
        for (var i = 0; i < STYLE_ORDER.length; i++) {
            if (!isStyleUnlocked(STYLE_ORDER[i])) { firstLocked = STYLE_ORDER[i]; break; }
        }
        var target = $("lookGooseRow").querySelectorAll(".look-swatch")[lookRoving.goose];
        if (target) {
            try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
        }
        showLookCondition(firstLocked ? STYLE_META[firstLocked].label + " · " + STYLE_META[firstLocked].condition : STYLE_META[selectedStyle].label + " selected");
    }

    function closeLookMenu(restoreFocus) {
        var menuEl = $("lookMenu");
        var wasOpen = lookMenuOpen;
        lookMenuOpen = false;
        if (menuEl) menuEl.hidden = true;
        document.querySelectorAll("[data-look-trigger]").forEach(function (btn) {
            btn.setAttribute("aria-expanded", "false");
        });
        if (restoreFocus && wasOpen && lastLookTrigger && lastLookTrigger.getClientRects().length > 0) {
            try { lastLookTrigger.focus({ preventScroll: true }); } catch (error) { lastLookTrigger.focus(); }
        }
    }

    function toggleLookMenu(trigger) {
        if (lookMenuOpen && lastLookTrigger === trigger) {
            closeLookMenu(true);
        } else {
            openLookMenu(trigger);
        }
    }

    function moveLookRoving(rowName, nextIdx) {
        var rowEl = rowName === "theme" ? $("lookThemeRow") : $("lookGooseRow");
        if (rowName === "theme" && isTakeoverActive()) return;
        var btns = rowEl.querySelectorAll(".look-swatch");
        if (!btns.length) return;
        var n = btns.length;
        var idx = ((nextIdx % n) + n) % n;
        lookRoving[rowName] = idx;
        syncLookMenuTabStops();
        var target = btns[idx];
        try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
    }

    function handleLookMenuKeydown(e) {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        var key = e.key;
        var active = document.activeElement;
        var inTheme = $("lookThemeRow").contains(active);
        var inGoose = $("lookGooseRow").contains(active);
        var rowName = inTheme ? "theme" : (inGoose ? "goose" : "goose");
        var cur = lookRoving[rowName];

        if (key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            closeLookMenu(true);
            return;
        }
        if (key === " " || e.code === "Space") {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat && active && active.classList && active.classList.contains("look-swatch")) {
                active.click();
            }
            return;
        }
        if (key === "Enter") {
            e.stopPropagation();
            return;
        }
        if (key === "Tab") {
            e.stopPropagation();
            return;
        }
        if (key === "ArrowLeft") {
            e.preventDefault();
            e.stopPropagation();
            moveLookRoving(rowName, cur - 1);
        } else if (key === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            moveLookRoving(rowName, cur + 1);
        } else if (key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            if (rowName === "theme") {
                moveLookRoving("goose", lookRoving.goose);
            } else if (!isTakeoverActive()) {
                moveLookRoving("theme", lookRoving.theme);
            } else {
                moveLookRoving("goose", cur + 1);
            }
        } else if (key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            if (rowName === "goose" && !isTakeoverActive()) {
                moveLookRoving("theme", lookRoving.theme);
            } else {
                moveLookRoving(rowName, cur - 1);
            }
        } else if (key === "Home") {
            e.preventDefault();
            e.stopPropagation();
            moveLookRoving(rowName, 0);
        } else if (key === "End") {
            e.preventDefault();
            e.stopPropagation();
            var len = (rowName === "theme" ? SCHEME_ORDER.length : STYLE_ORDER.length) - 1;
            moveLookRoving(rowName, len);
        } else {
            e.stopPropagation();
        }
    }

    function anyDropdownOpen() {
        return lookMenuOpen;
    }

    function anyOverlayOpen() {
        return anyDropdownOpen() || statsModalOpen || lbModalOpen;
    }

    function activeDropdownEl() {
        return lookMenuOpen ? $("lookMenu") : null;
    }

    function focusDropdownOption(offset, menuEl) {
        if (!menuEl) return;
        moveLookRoving("goose", lookRoving.goose + (typeof offset === "number" ? offset : 1));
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
        fitStageCanvas();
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
        var tkInk = activeTakeoverDef();
        var pal = (tkInk && tkInk.ink) ? tkInk.ink : INK_PALETTES[scheme];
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

    /* ---------- Web Audio buses & reactive music engine ---------- */

    var audioCtx = null;
    var sfxBus = null;
    var musicBus = null;
    var limiterNode = null;
    var masterGainNode = null;
    var beat = { kickTimes: [] };

    function getAudio() {
        try {
            if (!audioCtx) {
                var Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) {
                    return null;
                }
                try {
                    // iOS anti-crackle: playback latency hint + shared limiter + smooth gain ramps.
                    audioCtx = new Ctx({ latencyHint: "playback" });
                } catch (optError) {
                    audioCtx = new Ctx();
                }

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

                audioCtx.addEventListener("statechange", function () {
                    if (audioCtx && audioCtx.state === "running" && musicShouldSound()) {
                        syncMusic();
                    }
                });
            }
            if (audioCtx.state === "suspended" && !document.hidden) {
                audioCtx.resume().catch(function () {});
            }
            return audioCtx;
        } catch (error) {
            return null;
        }
    }

    function musicShouldSound() {
        if (!musicOn || document.hidden) {
            return false;
        }
        if (screen === "opening" && !leavingOpening) {
            return false;
        }
        if (game && game.mode === "chaos" && (runOver || game.over)) {
            return false;
        }
        return !(screen === "play" && (paused || runOver));
    }

    function applyMusicMood() {
        if (musicEngine) {
            musicEngine.setTheme(scheme);
        }
    }

    var musicEngine = createMusicEngine({
        getAudio: getAudio,
        getBuses: function () {
            return { musicBus: musicBus, sfxBus: sfxBus };
        },
        getState: function () {
            return {
                screen: screen,
                paused: paused,
                runOver: runOver,
                intervalMs: game ? game.stepIntervalMs : 100,
                ticks: game ? game.completedTicks : 0,
                neck: game && game.goose ? game.goose.length : 1,
                combo: game ? game.combo : 1,
                comboTimerMs: game ? game.comboTimerMs : 0,
                timeLeftMs: game ? game.timeLeftMs : 60000,
                mode: game ? game.mode : mode,
                theme: scheme,
                style: selectedStyle,
                musicOn: musicOn,
                sfxOn: sfxOn,
                cursesActive: game && game.mode === "chaos" ? (game.cursesActive || 0) : 0
            };
        },
        shouldSound: function () {
            return musicShouldSound();
        },
        kickTimes: beat.kickTimes
    });

    // Read-only handle for diagnostics / automated verification of music engine state.
    window.__gooseMusic = musicEngine;
    window.__gooseGameState = function () { return game; };
    window.__gooseVisualState = function () {
        var g = game;
        return {
            style: selectedStyle,
            scheme: scheme,
            takeover: activeTakeoverId(),
            mirror: Boolean(g && g.chaosMirror),
            rotationAngle: chaosDrawAngle,
            rotationSpeedRadPerSec: (Math.PI * 2) / 12,
            rawBreatheZoom: chaosTf.rawZoom,
            mirrorX: chaosTf.mirrorX,
            scale: chaosTf.scale,
            strobeActive: saberVis.goldenStrobeEndStep > saberVis.stepFloat && !reduceMotion,
            shakeMs: reduceMotion ? 0 : saberVis.shakeMs,
            laneFlashesTotal: saberVis.laneFlashesTotal,
            halvesSpawnedTotal: saberVis.halvesSpawnedTotal,
            slashesSpawnedTotal: saberVis.slashesSpawnedTotal,
            sparksSpawnedTotal: saberVis.sparksSpawnedTotal,
            shakesTotal: saberVis.shakesTotal,
            slicesTotal: saberVis.slicesTotal,
            cursesActive: g ? (g.cursesActive || 0) : 0,
            onBeatEats: g ? (g.onBeatEats || 0) : 0,
            perfTier: perfDropTier,
            slowFrames: slowFrameCount,
            lastRawDt: rawDtProbe,
            lastFrameCostMs: lastFrameCostMs,
            fxActive: fxActive,
            halvesActive: halvesActive,
            slashActive: slashActive,
            laneActive: laneActive,
            turnActive: turnActive,
            chaosPhase: chaosDeath.active ? chaosDeath.phase : "",
            saberDeathActive: saberDeath.active,
            stageHasContent: stageHadContent
        };
    };
    window.__gooseMapScreenDir = function (d) { return mapScreenDirToWorld(d); };
    window.__gooseAudio = function () {
        return { ctx: audioCtx, musicBus: musicBus, sfxBus: sfxBus, limiter: limiterNode, master: masterGainNode };
    };

    function syncMusic() {
        musicEngine.sync();
    }

    function stopSequencer(fadeSec) {
        musicEngine.stopSequencer(fadeSec);
    }

    function musicIsAudible() {
        return musicEngine.isAudible();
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

            osc.type = opts.type || "sine";
            osc.frequency.setValueAtTime(opts.freq, t0);
            if (opts.to) {
                osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
            }

            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.linearRampToValueAtTime(opts.gain || 0.05, t0 + attack);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            gain.gain.linearRampToValueAtTime(0, t0 + dur + 0.015);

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

            gain.connect(dest);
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
        if (kind === "power") {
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
        if (name === "menu" || name === "opening") {
            cancelDeathReveal();
        }
        screen = name;
        closeLookMenu(false);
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
        syncLookMenu();
        updateTargetPills();
        updateMenuTopRow();
        syncToggles();
    }

    function updateTargetPills() {
        var menuPill = $("menuTarget");
        var hudPill = $("hudTarget");
        menuPill.hidden = false;
        if (challengeTarget === null || mode === "chaos") {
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
            $("ghostStatus").hidden &&
            ($("tempoStatus") ? $("tempoStatus").hidden : true) &&
            $("curseStatus").hidden &&
            $("unlockStatus").hidden;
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
                    rulesVersion: g.rulesVersion || RULES_VERSION,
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
                    rulesVersion: g.rulesVersion || RULES_VERSION,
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
            playBlip();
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

    function selectGhostTokenForRun(runRulesVersion) {
        var wantRv = runRulesVersion || RULES_VERSION;
        if (!isGhostEnabled()) {
            return null;
        }
        if (isGhostSessionActive()) {
            if (!linkGhostData || linkGhostData.rulesVersion !== wantRv) {
                return null; // Ghost version differs from run: fall back to no ghost
            }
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
                if (parsedD.rulesVersion !== undefined && parsedD.rulesVersion !== wantRv) return null;
                return isDecodedGhostUsable(decD) && decD.rulesVersion === wantRv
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
            if (parsed.rulesVersion !== undefined && parsed.rulesVersion !== wantRv) return null;
            return isDecodedGhostUsable(dec) && dec.rulesVersion === wantRv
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

    function makeGhostReplayState(pick, runMode, runRulesVersion) {
        if (!pick || !isDecodedGhostUsable(pick.decoded)) {
            return null;
        }
        if (runRulesVersion && pick.decoded.rulesVersion !== runRulesVersion) {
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
        var runRulesVersion = (mode === "daily" || mode === "sprint") ? rulesVersionForBoardDay(mode, seedDay) : RULES_VERSION;
        var g = createSim({ mode: mode, day: seedDay, rulesVersion: runRulesVersion });
        // Client-only presentation / profile fields (never read by sim.js stepSim).
        g.honkFlashMs = 0;
        g.shieldFlashMs = 0;
        g.onBeatEats = 0;
        g.tempoUpCount = 0;
        g.particles = [];
        g.shockwaves = [];
        g.newUnlocks = [];
        g.unlockNotices = [];
        g.noticesFinalized = false;
        g.sharedGhostRun = false;
        g.sharedChallengeRecorded = false;
        g.ghostReplay = mode === "chaos" ? null : makeGhostReplayState(selectGhostTokenForRun(runRulesVersion), mode, runRulesVersion);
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

    function mapScreenDirToWorld(screenDir) {
        if (!game || game.mode !== "chaos" || runOver || game.over) return screenDir;
        var v = DIRS[screenDir];
        if (!v) return screenDir;
        var dx = v.x, dy = v.y;
        var ang = chaosDrawAngle || 0;
        if (ang) {
            // Inverse of canvas transform T(c) -> rotate(ang) -> scale(mirror,1):
            // apply R(-ang) first to screen vector, then mirror S(m)^-1.
            var c = Math.cos(ang), sn = Math.sin(ang);
            var rx = dx * c + dy * sn;
            var ry = -dx * sn + dy * c;
            dx = rx; dy = ry;
        }
        if (game.chaosMirror) dx = -dx;
        return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "right" : "left") : (dy >= 0 ? "down" : "up");
    }

    function turn(directionName) {
        if (!game || paused || runOver || screen !== "play" || !DIRS[directionName]) {
            return;
        }
        directionName = mapScreenDirToWorld(directionName);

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
        for (var i = 0; i < amount && g.particles.length < FX_MAX; i++) {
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
        var arr = g.particles;
        var w = 0;
        for (var i = 0; i < arr.length; i++) {
            var p = arr[i];
            var dragFactor = Math.exp(-(p.drag !== undefined ? p.drag : 2.4) * dtSec);
            p.vx *= dragFactor;
            p.vy *= dragFactor;
            p.x += p.vx * dtSec;
            p.y += p.vy * dtSec;
            p.life -= dtSec;
            if (p.life > 0) arr[w++] = p;
        }
        arr.length = w;
    }

    function buzzEat() {
        if (reduceMotion || typeof navigator.vibrate !== "function") {
            return;
        }
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
            return;
        }
        try {
            navigator.vibrate(10);
        } catch (error) {
            // Haptics are optional.
        }
    }

    function triggerEatHudKick() {
        var sEl = $("scoreVal"), nEl = $("neckVal");
        if (!sEl || !nEl) return;
        sEl.classList.remove("saber-kick");
        nEl.classList.remove("saber-kick");
        void sEl.offsetWidth;
        sEl.classList.add("saber-kick");
        nEl.classList.add("saber-kick");
    }

    function spawnConfettiBurst(x, y, count) {
        for (var i = 0; i < count; i++) {
            var a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
            var sp = 2.4 + Math.random() * 4.5;
            spawnFx(x + 0.5, y + 0.5, Math.cos(a) * sp, Math.sin(a) * sp - 3.0, 15, 1.3, 0.16, CONFETTI_COLS[i % CONFETTI_COLS.length], 0.7, (Math.random() - 0.5) * 10);
        }
    }

    function presentSimEffects(g) {
        var fx = g.fx || [];
        var isSaber = isSaberScene();
        var isChaos = g.mode === "chaos";
        for (var i = 0; i < fx.length; i++) {
            var ev = fx[i];
            if (ev.type === "eat") {
                // Music engine on-beat definition: tickIdx = completedTicks - 1, tickIdx % 4 === 0.
                var tickIdx = Math.max(0, (g.completedTicks || 0) - 1);
                var onBeat = (tickIdx % 4) === 0;
                g.onBeatEats = (g.onBeatEats || 0) + (onBeat ? 1 : 0);

                if (isSaber) {
                    spawnSaberEat(g, ev, onBeat);
                } else {
                    spawnBurst(g, ev.x + 0.5, ev.y + 0.5, ev.golden ? "golden" : "apple", 10, {
                        life: 0.6,
                        speedMin: 2.2,
                        speedRand: 4.4,
                        jitter: 0.2,
                        sizeRatio: 0.14,
                        spread: 0.7
                    });
                }
                // Apple eat shockwave still fires on the eat tick.
                if (!reduceMotion) {
                    g.shockwaves.push({
                        x: ev.x + 0.5,
                        y: ev.y + 0.5,
                        lifeMs: 380,
                        maxMs: 380,
                        colorKey: ev.golden ? "golden" : "accent"
                    });
                    if (g.shockwaves.length > 6) {
                        g.shockwaves.shift();
                    }
                }
                if (isChaos) {
                    if (hasChaosCurse(g, "plusOne")) spawnPlusOne(ev.x, ev.y);
                    if (hasChaosCurse(g, "confetti")) spawnConfettiBurst(ev.x, ev.y, 12);
                }
                musicEngine.onEat({
                    golden: Boolean(ev.golden),
                    x: ev.x,
                    y: ev.y,
                    ticks: g.completedTicks,
                    sprintCompleted: Boolean(g.mode === "sprint" && g.sprintCompleted)
                });
                if (isTakeoverActive()) triggerEatHudKick();
                buzzEat();
            } else if (ev.type === "curse") {
                musicEngine.onCurse({ curseId: ev.curseId, curses: ev.curses });
                showCursePop(ev.label);
                spawnChaosCurseExtras(g, ev);
            } else if (ev.type === "bait") {
                spawnBurst(g, ev.x + 0.5, ev.y + 0.5, "muted", 8, {
                    life: 0.42,
                    speedMin: 1.4,
                    speedRand: 2.4,
                    sizeRatio: 0.14
                });
                playBaitCrunch();
                showCursePop("rotten bait · -3 neck");
            } else if (ev.type === "tempoUp") {
                g.tempoUpCount = (g.tempoUpCount || 0) + 1;
                var tStatus = $("tempoStatus");
                if (tStatus) {
                    window.clearTimeout(tempoTickTimer);
                    setText(tStatus, "tempo up");
                    tStatus.setAttribute("data-tier", String(ev.tier));
                    setHidden(tStatus, false);
                    syncStatusStackVisibility();
                    tempoTickTimer = window.setTimeout(function () {
                        setHidden(tStatus, true);
                        syncStatusStackVisibility();
                    }, 1200);
                }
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
        var prevDir = g.dir;
        stepSim(g, nextInput);
        presentSimEffects(g);
        if (g.dir !== prevDir && isSaberScene()) {
            var traceIdx = g.trace.length - 2;
            var cornerPos = traceIdx >= 0 ? g.trace[traceIdx] : g.goose[0];
            spawnTurnBracket(cornerPos.x, cornerPos.y, SABER_CORE);
            saberVis.edgeFlareMs = 120;
        }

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
            updateSceneFx(dt / 1000);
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
        updateSceneFx(dt / 1000);
    }

    /* ---------- saber takeover & chaos scene engine (pooled, allocation-free hot path) ---------- */

    var SABER_RED = "#ff2a55";
    var SABER_BLUE = "#2a8bff";
    var SABER_CORE = "#ffffff";
    var SABER_GOLD = "#ffd24a";
    var SABER_GOLD_HI = "#fff3b8";
    var SABER_FLOOR = "#0b0b14";
    var SABER_BG = "#05050a";
    var SABER_LINE = "#1c1c2e";
    var SABER_GHOST = "#7e849c";
    var BAIT_GREY = "#8a8a96";
    var BAIT_DARK = "#3d3d48";

    var FX_MAX = 200; // global pooled fx particle cap
    var fxPool = [];
    for (var fxInitI = 0; fxInitI < FX_MAX; fxInitI++) {
        fxPool.push({ x: 0, y: 0, vx: 0, vy: 0, grav: 0, drag: 0, size: 0.2, col: SABER_CORE, life: 0, maxLife: 1, rot: 0, vrot: 0 });
    }
    var fxActive = 0;

    var SLICE_MAX = 96;
    var halvesPool = [];
    for (var hInitI = 0; hInitI < SLICE_MAX; hInitI++) {
        halvesPool.push({ x: 0, y: 0, vx: 0, vy: 0, rot: 0, vrot: 0, col: SABER_RED, life: 0, maxLife: 0.4, side: 1 });
    }
    var halvesActive = 0;

    var SLASH_MAX = 32;
    var slashPool = [];
    for (var slInitI = 0; slInitI < SLASH_MAX; slInitI++) {
        slashPool.push({ x: 0, y: 0, angle: 0, col: SABER_RED, life: 0, maxLife: 0.15 });
    }
    var slashActive = 0;

    var TURN_MAX = 24;
    var turnPool = [];
    for (var tInitI = 0; tInitI < TURN_MAX; tInitI++) {
        turnPool.push({ x: 0, y: 0, col: SABER_CORE, life: 0, maxLife: 0.18 });
    }
    var turnActive = 0;

    var LANE_MAX = 10;
    var lanePool = [];
    for (var lInitI = 0; lInitI < LANE_MAX; lInitI++) {
        lanePool.push({ x: 0, y: 0, col: SABER_BLUE, life: 0, maxLife: 0.24 });
    }
    var laneActive = 0;

    var POP_MAX = 16;
    var popPool = [];
    for (var pInitI = 0; pInitI < POP_MAX; pInitI++) {
        popPool.push({ x: 0, y: 0, life: 0, maxLife: 0.65 });
    }
    var popActive = 0;

    var CONFETTI_COLS = ["#ff2a55", "#2a8bff", "#ffd24a", "#3ddc84", "#c4a7e7", "#ffffff"];

    function hslToHex(h, s, l) {
        var sn = s / 100, ln = l / 100;
        var c = (1 - Math.abs(2 * ln - 1)) * sn;
        var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
        var m = ln - c / 2;
        var r = 0, g = 0, b = 0;
        if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
        else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
        else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
        var toHex = function (v) {
            var n = Math.round((v + m) * 255).toString(16);
            return n.length === 1 ? "0" + n : n;
        };
        return "#" + toHex(r) + toHex(g) + toHex(b);
    }

    // Precomputed hue-cycling tables (goose/apples/grid use distinct offsets).
    var HUE_GOOSE_TABLE = [];
    var HUE_APPLE_TABLE = [];
    var HUE_GRID_TABLE = [];
    for (var hueI = 0; hueI < 24; hueI++) {
        HUE_GOOSE_TABLE.push(hslToHex(hueI * 15, 88, 60));
        HUE_APPLE_TABLE.push(hslToHex(hueI * 15 + 120, 88, 58));
        HUE_GRID_TABLE.push(hslToHex(hueI * 15 + 240, 75, 55));
    }

    var FLOOR_BANDS = [
        "rgba(255, 42, 85, 0.20)", "rgba(255, 42, 85, 0.15)", "rgba(42, 139, 255, 0.12)",
        "rgba(255, 42, 85, 0.10)", "rgba(42, 139, 255, 0.08)", "rgba(255, 42, 85, 0.06)",
        "rgba(42, 139, 255, 0.05)", "rgba(255, 42, 85, 0.03)"
    ];

    var stageCanvas = $("stageCanvas");
    var stageCtx = stageCanvas ? stageCanvas.getContext("2d") : null;
    var stageDpr = 1;
    var stageW = 0;
    var stageH = 0;
    var stageNeedsClear = true;
    var stageHadContent = false;

    function fitStageCanvas() {
        if (!stageCanvas || !stageCtx) return;
        var w = appEl.clientWidth || window.innerWidth;
        var h = appEl.clientHeight || window.innerHeight;
        var dpr = Math.min(1.5, window.devicePixelRatio || 1);
        stageW = w;
        stageH = h;
        stageDpr = dpr;
        var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
        if (stageCanvas.width !== pw || stageCanvas.height !== ph) {
            stageCanvas.width = pw;
            stageCanvas.height = ph;
            stageNeedsClear = true;
        }
    }

    var perfDropTier = 0;
    var slowFrameCount = 0;

    var saberVis = {
        stepFloat: 0,
        kickPulse: 0,
        lastBeatIdx: -1,
        lastEighthIdx: -1,
        goldenStrobeEndStep: -1,
        eatFlare: 0,
        shakeMs: 0,
        edgeFlareMs: 0,
        laneFlashesTotal: 0,
        halvesSpawnedTotal: 0,
        slashesSpawnedTotal: 0,
        sparksSpawnedTotal: 0,
        shakesTotal: 0,
        slicesTotal: 0
    };

    var chaosVisualSec = 0;
    var chaosDrawAngle = 0;
    var chaosTf = { angle: 0, scale: 1, mirrorX: 1, shakeX: 0, shakeY: 0, rawZoom: 1 };

    var flashStamps = [-5000, -3000, -1000];
    function allowFullFlash(nowMs) {
        if (reduceMotion) return false;
        var oldest = Math.min(flashStamps[0], flashStamps[1], flashStamps[2]);
        if (nowMs - oldest < 1000) return false;
        flashStamps[0] = flashStamps[1];
        flashStamps[1] = flashStamps[2];
        flashStamps[2] = nowMs;
        return true;
    }

    var chaosDeath = { active: false, phase: "", t0: 0 };
    var saberDeath = { active: false, t0: 0 };
    var overRevealSeq = 0;
    var overRevealTimer = 0;
    var cursePopTimer = 0;
    var tempoTickTimer = 0;
    var hudNoticeTimer = 0;
    var lastMultSegs = -1;

    function setHidden(el, hiddenVal) {
        if (el && el.hidden !== hiddenVal) el.hidden = hiddenVal;
    }

    function isSaberScene() {
        var tk = activeTakeoverDef();
        return Boolean(tk && tk.scene === "saber");
    }

    function hasChaosCurse(g, id) {
        return Boolean(g && g.mode === "chaos" && g.curseStacks && g.curseStacks[id] > 0);
    }

    function resetScenePools() {
        fxActive = 0;
        halvesActive = 0;
        slashActive = 0;
        turnActive = 0;
        laneActive = 0;
        popActive = 0;
        saberVis.kickPulse = 0;
        saberVis.eatFlare = 0;
        saberVis.shakeMs = 0;
        saberVis.edgeFlareMs = 0;
        saberVis.goldenStrobeEndStep = -1;
        saberVis.lastBeatIdx = -1;
        saberVis.lastEighthIdx = -1;
        saberVis.stepFloat = 0;
        chaosVisualSec = 0;
        chaosDrawAngle = 0;
        stageNeedsClear = true;
    }

    function cancelDeathReveal() {
        overRevealSeq++;
        if (overRevealTimer) {
            window.clearTimeout(overRevealTimer);
            overRevealTimer = 0;
        }
        chaosDeath.active = false;
        chaosDeath.phase = "";
        saberDeath.active = false;
        appEl.classList.remove("chaos-still");
        setHidden($("peaceLabel"), true);
        setHidden($("cursePop"), true);
        setHidden($("crtOverlay"), true);
    }

    var hudNoticeQueue = [];
    function showTransientHudNotice(text) {
        var el = $("unlockStatus");
        if (!el) return;
        window.clearTimeout(hudNoticeTimer);
        hudNoticeQueue = hudNoticeQueue.filter(function (item) { return item !== text; });
        hudNoticeQueue.push(text);
        if (hudNoticeQueue.length > 2) hudNoticeQueue.shift();
        setText(el, hudNoticeQueue.join(" · "));
        setHidden(el, false);
        syncStatusStackVisibility();
        hudNoticeTimer = window.setTimeout(function () {
            hudNoticeQueue.length = 0;
            el.textContent = "";
            setHidden(el, true);
            syncStatusStackVisibility();
        }, 2800);
    }

    function showCursePop(text) {
        var el = $("cursePop");
        if (!el) return;
        window.clearTimeout(cursePopTimer);
        setText(el, text);
        setHidden(el, false);
        cursePopTimer = window.setTimeout(function () {
            setHidden(el, true);
        }, 1450);
    }

    /* ---------- beat / bar clock (music engine events when on, tick clock when off) ---------- */

    var sceneClockObj = { source: "wall", stepFloat: 0, stepSec: 0.1, barCount: 0, stepInBar: 0 };
    function getSceneClock(nowMs) {
        if (musicEngine && musicEngine.getBeatClock) {
            var mc = musicEngine.getBeatClock();
            if (mc && typeof mc.stepFloat === "number") {
                sceneClockObj.source = "audio";
                sceneClockObj.stepFloat = mc.stepFloat;
                sceneClockObj.stepSec = mc.stepSec;
                sceneClockObj.barCount = Math.floor(mc.stepFloat / 16);
                sceneClockObj.stepInBar = ((mc.stepFloat % 16) + 16) % 16;
                return sceneClockObj;
            }
        }
        if (game && screen === "play") {
            var stepMs = game.stepIntervalMs || 100;
            var frac = (!paused && !runOver) ? Math.min(1, Math.max(0, tickAccMs / stepMs)) : 0;
            var sf = (game.completedTicks || 0) + frac;
            sceneClockObj.source = "tick";
            sceneClockObj.stepFloat = sf;
            sceneClockObj.stepSec = stepMs / 1000;
            sceneClockObj.barCount = Math.floor(sf / 16);
            sceneClockObj.stepInBar = ((sf % 16) + 16) % 16;
            return sceneClockObj;
        }
        var wall = reduceMotion ? 0 : nowMs / 100;
        sceneClockObj.source = "wall";
        sceneClockObj.stepFloat = wall;
        sceneClockObj.stepSec = 0.1;
        sceneClockObj.barCount = Math.floor(wall / 16);
        sceneClockObj.stepInBar = ((wall % 16) + 16) % 16;
        return sceneClockObj;
    }

    function updateSceneBeatState(nowMs, rawDt) {
        var clk = getSceneClock(nowMs);
        saberVis.stepFloat = clk.stepFloat;
        var beatIdx = Math.floor(clk.stepFloat / 4);
        if (beatIdx !== saberVis.lastBeatIdx) {
            saberVis.lastBeatIdx = beatIdx;
            saberVis.kickPulse = 1;
        } else if (!reduceMotion) {
            saberVis.kickPulse = Math.max(0, saberVis.kickPulse - rawDt / 210);
        } else {
            saberVis.kickPulse = 0;
        }

        if (saberVis.eatFlare > 0) saberVis.eatFlare = Math.max(0, saberVis.eatFlare - rawDt / 230);
        if (saberVis.shakeMs > 0) saberVis.shakeMs = Math.max(0, saberVis.shakeMs - rawDt);
        if (saberVis.edgeFlareMs > 0) saberVis.edgeFlareMs = Math.max(0, saberVis.edgeFlareMs - rawDt);
    }

    /* ---------- pooled spawn helpers ---------- */

    function spawnFx(x, y, vx, vy, grav, drag, size, col, life, vrot) {
        if (fxActive >= FX_MAX) return;
        var p = fxPool[fxActive++];
        p.x = x; p.y = y;
        p.vx = reduceMotion ? 0 : vx;
        p.vy = reduceMotion ? 0 : vy;
        p.grav = reduceMotion ? 0 : grav;
        p.drag = drag;
        p.size = size;
        p.col = col;
        p.life = life; p.maxLife = life;
        p.vrot = reduceMotion ? 0 : (vrot || 0);
        p.rot = p.vrot ? (Math.random() * 0.9 - 0.45) : 0;
    }

    function spawnHalf(x, y, vx, vy, col, side, angle, spin, life) {
        if (halvesActive >= SLICE_MAX) return;
        var p = halvesPool[halvesActive++];
        p.x = x; p.y = y;
        p.vx = reduceMotion ? 0 : vx;
        p.vy = reduceMotion ? 0 : vy;
        p.rot = reduceMotion ? angle : angle + (Math.random() - 0.5) * 0.4;
        p.vrot = reduceMotion ? 0 : spin;
        p.col = col;
        p.side = side;
        p.life = life; p.maxLife = life;
    }

    function spawnSlash(x, y, angle, col, life) {
        if (slashActive >= SLASH_MAX) return;
        var p = slashPool[slashActive++];
        p.x = x; p.y = y; p.angle = angle; p.col = col;
        p.life = life; p.maxLife = life;
    }

    function spawnTurnBracket(x, y, col) {
        if (turnActive >= TURN_MAX) return;
        var p = turnPool[turnActive++];
        p.x = x; p.y = y; p.col = col;
        p.life = 0.18; p.maxLife = 0.18;
    }

    function spawnLaneFlash(x, y, col) {
        if (laneActive >= LANE_MAX) return;
        var p = lanePool[laneActive++];
        p.x = x; p.y = y; p.col = col;
        p.life = 0.24; p.maxLife = 0.24;
    }

    function spawnPlusOne(x, y) {
        if (popActive >= POP_MAX) return;
        var p = popPool[popActive++];
        p.x = x + 0.5;
        p.y = y - 0.15;
        p.life = 0.65; p.maxLife = 0.65;
    }

    function spawnSaberEat(g, ev, onBeat) {
        var cx = ev.x + 0.5, cy = ev.y + 0.5;
        var v = DIRS[g.dir] || DIRS.right;
        var travelAngle = Math.atan2(v.y, v.x);
        var cutAngle = travelAngle + Math.PI / 2; // perpendicular cut / halves fly sideways out of lane
        var nx = Math.cos(cutAngle), ny = Math.sin(cutAngle);
        // Apple alternating red/blue by index for matching slash edge colour.
        var cubeIdx = (ev.x + ev.y) % 2;
        var baseCol = ev.golden ? SABER_GOLD : (cubeIdx % 2 === 0 ? SABER_RED : SABER_BLUE);

        // Two halves fly sideways perpendicular to travel, spin, fall & fade ~400ms.
        var burstSpeed = 2.6;
        var hbBefore = halvesActive;
        spawnHalf(cx, cy, nx * burstSpeed - v.x * 0.6, ny * burstSpeed - v.y * 0.6 - 0.8, baseCol, -1, travelAngle, -5.5, 0.4);
        spawnHalf(cx, cy, -nx * burstSpeed + v.x * 0.6, -ny * burstSpeed + v.y * 0.6 - 0.8, baseCol, 1, travelAngle, 5.5, 0.4);
        saberVis.halvesSpawnedTotal += Math.max(0, halvesActive - hbBefore);

        // Slash streak through cell (white core, coloured edges, ~150ms), 2-3 cells along travel.
        spawnSlash(cx, cy, travelAngle, baseCol, 0.15);

        // 10-16 square sparks along the cut line with gravity.
        saberVis.slicesTotal++;
        saberVis.slashesSpawnedTotal++;
        var sparkCount = ev.golden ? 16 : 12;
        saberVis.sparksSpawnedTotal += sparkCount;
        for (var i = 0; i < sparkCount; i++) {
            var spread = (i / Math.max(1, sparkCount - 1) - 0.5) * 2; // -1..1 along cut line
            var vel = 3.2 + Math.random() * 4.2;
            var svx = nx * spread * vel + (Math.random() - 0.5) * 1.6;
            var svy = ny * spread * vel - 1.4 - Math.random() * 1.8;
            var col = i % 3 === 0 ? SABER_CORE : (i % 2 === 0 ? baseCol : SABER_RED);
            spawnFx(cx + nx * spread * 0.25, cy + ny * spread * 0.25, svx, svy, 18, 1.8, 0.15 + Math.random() * 0.08, col, 0.38 + Math.random() * 0.14, 0);
        }

        if (onBeat) {
            spawnLaneFlash(ev.x, ev.y, ((ev.x + ev.y) % 2 === 0) ? SABER_RED : SABER_BLUE);
            saberVis.laneFlashesTotal++;
            if (!reduceMotion) {
                saberVis.shakeMs = 120; // 1-2px shake
                saberVis.shakesTotal++;
            }
        }

        saberVis.eatFlare = 1;
        if (ev.golden) {
            var clk = getSceneClock(performance.now());
            saberVis.goldenStrobeEndStep = clk.stepFloat + 32; // strobe lasers on 8ths for 2 bars
        }
    }

    function spawnSaberDeathShards(g) {
        g.particles.length = 0;
        g.shockwaves.length = 0;
        if (!g.goose.length) return;
        var piecesPerCell = g.goose.length > 20 ? 2 : 4;
        for (var i = 0; i < g.goose.length; i++) {
            var seg = g.goose[i];
            var cx = seg.x + 0.5, cy = seg.y + 0.5;
            for (var k = 0; k < piecesPerCell; k++) {
                var ang = (Math.PI * 2 * k) / piecesPerCell + Math.random() * 0.6;
                var spd = 2.2 + Math.random() * 5.0;
                spawnFx(cx + (k % 2 ? 0.16 : -0.16), cy + (k > 1 ? 0.16 : -0.16), Math.cos(ang) * spd, Math.sin(ang) * spd - 2.2, 22, 1.4, 0.28, i === 0 ? SABER_CORE : (i % 2 ? SABER_RED : "#ff6b8b"), 0.7, (Math.random() - 0.5) * 12);
            }
        }
        for (var s = 0; s < 24; s++) {
            var a2 = Math.random() * Math.PI * 2;
            var v2 = 4 + Math.random() * 6;
            var head = g.goose[0];
            spawnFx(head.x + 0.5, head.y + 0.5, Math.cos(a2) * v2, Math.sin(a2) * v2 - 1.5, 16, 1.6, 0.13, s % 2 ? SABER_BLUE : SABER_CORE, 0.6, 0);
        }
    }

    function playBaitCrunch() {
        if (!sfxOn || document.hidden) return;
        var ac = getAudio();
        if (!ac || !sfxBus) return;
        synthTone(sfxBus, ac.currentTime, { freq: 190, to: 72, dur: 0.16, type: "triangle", gain: 0.09 });
        synthTone(sfxBus, ac.currentTime + 0.01, { freq: 95, to: 48, dur: 0.18, type: "sine", gain: 0.1 });
    }

    function spawnChaosCurseExtras(g, ev) {
        if (hasChaosCurse(g, "confetti")) {
            for (var i = 0; i < 16; i++) {
                var a = Math.random() * Math.PI * 2;
                var sp = 2.5 + Math.random() * 5.5;
                spawnFx(ev.x + 0.5, ev.y + 0.5, Math.cos(a) * sp, Math.sin(a) * sp - 3.5, 15, 1.2, 0.16, CONFETTI_COLS[i % CONFETTI_COLS.length], 0.7, (Math.random() - 0.5) * 10);
            }
        }
        // Brief non-flashing border pop via eat flare (no full-screen flashes).
        saberVis.eatFlare = Math.max(saberVis.eatFlare, 0.6);
    }

    /* ---------- pooled fx update (zero allocation, compaction in place) ---------- */

    function updateSceneFx(dtSec) {
        var dt = Math.min(0.08, Math.max(0, dtSec));
        for (var i = fxActive - 1; i >= 0; i--) {
            var p = fxPool[i];
            p.life -= dt;
            if (p.life <= 0) {
                var last = fxPool[fxActive - 1];
                fxPool[fxActive - 1] = p;
                fxPool[i] = last;
                fxActive--;
                continue;
            }
            var dragF = Math.exp(-p.drag * dt);
            p.vx = p.vx * dragF;
            p.vy = p.vy * dragF + p.grav * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.vrot * dt;
        }
        for (var h = halvesActive - 1; h >= 0; h--) {
            var hp = halvesPool[h];
            hp.life -= dt;
            if (hp.life <= 0) {
                var hl = halvesPool[halvesActive - 1];
                halvesPool[halvesActive - 1] = hp;
                halvesPool[h] = hl;
                halvesActive--;
                continue;
            }
            if (!reduceMotion) {
                hp.vy += 12 * dt;
                hp.x += hp.vx * dt;
                hp.y += hp.vy * dt;
                hp.rot += hp.vrot * dt;
            }
        }
        for (var s = slashActive - 1; s >= 0; s--) {
            slashPool[s].life -= dt;
            if (slashPool[s].life <= 0) {
                var sl = slashPool[slashActive - 1];
                slashPool[slashActive - 1] = slashPool[s];
                slashPool[s] = sl;
                slashActive--;
            }
        }
        for (var t = turnActive - 1; t >= 0; t--) {
            turnPool[t].life -= dt;
            if (turnPool[t].life <= 0) {
                var tl = turnPool[turnActive - 1];
                turnPool[turnActive - 1] = turnPool[t];
                turnPool[t] = tl;
                turnActive--;
            }
        }
        for (var l = laneActive - 1; l >= 0; l--) {
            lanePool[l].life -= dt;
            if (lanePool[l].life <= 0) {
                var ll = lanePool[laneActive - 1];
                lanePool[laneActive - 1] = lanePool[l];
                lanePool[l] = ll;
                laneActive--;
            }
        }
        for (var pp = popActive - 1; pp >= 0; pp--) {
            var pop = popPool[pp];
            pop.life -= dt;
            if (pop.life <= 0) {
                var pl = popPool[popActive - 1];
                popPool[popActive - 1] = pop;
                popPool[pp] = pl;
                popActive--;
                continue;
            }
            if (!reduceMotion) pop.y -= 1.1 * dt;
        }
    }

    /* ---------- pooled fx drawing (under entities) ---------- */

    function drawSceneUnderlayFx(ctx, s) {
        var i, p, alpha;
        // Lane flashes (row + column) — on-beat saber eats only
        for (i = 0; i < laneActive; i++) {
            p = lanePool[i];
            alpha = Math.max(0, p.life / p.maxLife);
            ctx.globalAlpha = 0.17 * alpha;
            ctx.fillStyle = p.col;
            ctx.fillRect(0, p.y * s, GRID * s, s);
            ctx.fillRect(p.x * s, 0, s, GRID * s);
        }

        // Slash streaks: coloured outer edges + white core (~2.5 cells)
        ctx.lineCap = "butt";
        for (i = 0; i < slashActive; i++) {
            p = slashPool[i];
            alpha = Math.max(0, p.life / p.maxLife);
            var len = s * 2.5;
            ctx.save();
            ctx.translate(p.x * s, p.y * s);
            ctx.rotate(p.angle);
            ctx.fillStyle = p.col;
            ctx.globalAlpha = alpha * 0.9;
            var edgeOff = s * 0.14;
            ctx.fillRect(-len / 2, -edgeOff - 2, len, 2);
            ctx.fillRect(-len / 2, edgeOff, len, 2);
            ctx.fillStyle = SABER_CORE;
            ctx.globalAlpha = alpha;
            ctx.fillRect(-len / 2, -1.5, len, 3);
            ctx.restore();
        }

        // Turn corner slash brackets
        for (i = 0; i < turnActive; i++) {
            p = turnPool[i];
            alpha = Math.max(0, p.life / p.maxLife);
            var x0 = p.x * s + 2, y0 = p.y * s + 2, sz = s - 4;
            var b = Math.max(3, s * 0.34);
            ctx.fillStyle = p.col;
            ctx.globalAlpha = alpha;
            ctx.fillRect(x0, y0, b, 2);
            ctx.fillRect(x0, y0, 2, b);
            ctx.fillRect(x0 + sz - b, y0, b, 2);
            ctx.fillRect(x0 + sz - 2, y0, 2, b);
            ctx.fillRect(x0, y0 + sz - 2, b, 2);
            ctx.fillRect(x0, y0 + sz - b, 2, b);
            ctx.fillRect(x0 + sz - b, y0 + sz - 2, b, 2);
            ctx.fillRect(x0 + sz - 2, y0 + sz - b, 2, b);
        }

        // Sliced apple halves (square half-rects tumbling)
        for (i = 0; i < halvesActive; i++) {
            p = halvesPool[i];
            alpha = Math.max(0, p.life / p.maxLife);
            var szH = s * 0.76;
            ctx.save();
            ctx.translate(p.x * s, p.y * s);
            ctx.rotate(p.rot);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.col;
            ctx.fillRect(p.side * szH * 0.25 - szH * 0.25, -szH / 2, szH * 0.5, szH);
            ctx.globalAlpha = alpha * 0.65;
            ctx.fillStyle = SABER_CORE;
            ctx.fillRect(p.side * szH * 0.25 - 1.5, -szH / 2, 2, szH); // bright cut face
            ctx.restore();
        }

        // Pooled sparks / confetti / shatter shards
        for (i = 0; i < fxActive; i++) {
            p = fxPool[i];
            alpha = Math.max(0, p.life / p.maxLife);
            var ps = Math.max(2, Math.round(p.size * s));
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.col;
            if (p.rot) {
                ctx.save();
                ctx.translate(p.x * s, p.y * s);
                ctx.rotate(p.rot);
                ctx.fillRect(-ps / 2, -ps / 2, ps, ps);
                ctx.restore();
            } else {
                ctx.fillRect(Math.round(p.x * s - ps / 2), Math.round(p.y * s - ps / 2), ps, ps);
            }
        }

        ctx.globalAlpha = 1;
    }

    function drawScenePops(ctx, s) {
        if (!popActive) return;
        ctx.save();
        ctx.font = '700 ' + Math.max(10, Math.round(s * 0.52)) + 'px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (var i = 0; i < popActive; i++) {
            var p = popPool[i];
            var alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
            var cx = p.x * s, cy = p.y * s;
            ctx.globalAlpha = alpha * 0.85;
            ctx.fillStyle = colors.surface || "#111";
            ctx.fillRect(Math.round(cx - s * 0.58), Math.round(cy - s * 0.36), Math.round(s * 1.16), Math.round(s * 0.72));
            ctx.globalAlpha = alpha;
            ctx.fillStyle = colors.accent;
            ctx.fillText("+1", cx, cy);
        }
        ctx.restore();
    }

    /* ---------- saber scene drawing helpers ---------- */

    function drawSaberGridAndBorder(ctx, s, bw, bh, nowMs, clockStep) {
        var kickPulse = reduceMotion ? 0 : saberVis.kickPulse;

        // Bar light ripple travelling down the grid (16 ticks = 1 bar).
        if (!reduceMotion) {
            var barPhase = ((clockStep % 16) + 16) % 16 / 16;
            var rippleY = barPhase * GRID;
            ctx.fillStyle = SABER_BLUE;
            for (var k = -2; k <= 2; k++) {
                var ry = rippleY + k * 0.7;
                if (ry < 0 || ry >= GRID) continue;
                ctx.globalAlpha = 0.11 * (1 - Math.abs(k) * 0.32);
                ctx.fillRect(0, ry * s, bw, Math.max(1, s * 0.8));
            }
        }

        // Hairlines (#1c1c2e) with kick pulse glow + chaos hue offset if active
        var gridCol = SABER_LINE;
        var cs = game && game.mode === "chaos" ? (game.curseStacks || {}) : null;
        if (cs && cs.hue) {
            var hIdx = reduceMotion ? 4 : Math.floor(chaosVisualSec * 6) % 24;
            gridCol = HUE_GRID_TABLE[hIdx];
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = gridCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (var i = 1; i < GRID; i++) {
            var pos = Math.round(i * s) + 0.5;
            ctx.moveTo(pos, 0); ctx.lineTo(pos, bh);
            ctx.moveTo(0, pos); ctx.lineTo(bw, pos);
        }
        ctx.stroke();

        if (kickPulse > 0.02) {
            ctx.strokeStyle = SABER_RED;
            ctx.globalAlpha = Math.min(0.5, kickPulse * 0.42);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (var j = 4; j < GRID; j += 4) {
                var p2 = Math.round(j * s) + 0.5;
                ctx.moveTo(p2, 0); ctx.lineTo(p2, bh);
                ctx.moveTo(0, p2); ctx.lineTo(bw, p2);
            }
            ctx.stroke();
        }

        // Neon border pulse on kick (red + blue corner accents)
        ctx.globalAlpha = 0.55 + 0.45 * kickPulse;
        ctx.strokeStyle = SABER_RED;
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, bw - 2, bh - 2);
        ctx.globalAlpha = 0.35 + 0.45 * kickPulse;
        ctx.strokeStyle = SABER_BLUE;
        ctx.lineWidth = 1;
        ctx.strokeRect(4, 4, bw - 8, bh - 8);
        ctx.globalAlpha = 1;
    }

    function drawBaitAt(ctx, ax, ay, s) {
        var inset = Math.max(2, Math.round(s * 0.16));
        var size = Math.max(3, Math.round(s - inset * 2));
        var ix = Math.round(ax + inset), iy = Math.round(ay + inset);
        ctx.globalAlpha = 1;
        ctx.fillStyle = BAIT_DARK;
        ctx.fillRect(ix - 1, iy - 1, size + 2, size + 2);
        ctx.fillStyle = BAIT_GREY;
        ctx.fillRect(ix, iy, size, size);
        // Small dark square core so decoy reads rotten at a glance.
        ctx.fillStyle = BAIT_DARK;
        ctx.fillRect(ix + Math.round(size * 0.3), iy + Math.round(size * 0.3), Math.max(2, Math.round(size * 0.4)), Math.max(2, Math.round(size * 0.4)));
    }

    function drawSaberApples(ctx, s, g) {
        var kickPulse = reduceMotion ? 0 : saberVis.kickPulse;
        var head = g.goose[0];
        ctx.lineCap = "butt";
        for (var i = 0; i < g.apples.length; i++) {
            var a = g.apples[i];
            if (a.bait) {
                drawBaitAt(ctx, a.x * s, a.y * s, s);
                continue;
            }
            var col = a.golden ? SABER_GOLD : ((a.x + a.y) % 2 === 0 ? SABER_RED : SABER_BLUE);
            var pulseScale = reduceMotion ? 1 : (1 + 0.09 * kickPulse);
            var size = s * 0.74 * pulseScale;
            var cx = (a.x + 0.5) * s, cy = (a.y + 0.5) * s;
            var half = size / 2;

            // Fake glow rect behind cube
            ctx.globalAlpha = a.golden ? 0.28 + 0.12 * kickPulse : 0.16 + 0.12 * kickPulse;
            ctx.fillStyle = col;
            ctx.fillRect(Math.round(cx - half - s * 0.12), Math.round(cy - half - s * 0.12), Math.round(size + s * 0.24), Math.round(size + s * 0.24));

            // Cube body
            ctx.globalAlpha = 1;
            ctx.fillStyle = a.golden ? SABER_GOLD_HI : col;
            var ix = Math.round(cx - half), iy = Math.round(cy - half);
            ctx.fillRect(ix, iy, Math.round(size), Math.round(size));
            ctx.fillStyle = col;
            ctx.fillRect(ix + Math.round(size * 0.18), iy + Math.round(size * 0.18), Math.round(size * 0.64), Math.round(size * 0.64));

            if (a.golden) {
                ctx.strokeStyle = SABER_GOLD;
                ctx.lineWidth = 2;
                ctx.strokeRect(ix + 0.5, iy + 0.5, Math.round(size) - 1, Math.round(size) - 1);
            }

            // Small chevron on cube pointing from head's approach direction toward apple
            if (head) {
                var ang = Math.atan2(a.y - head.y, a.x - head.x);
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(ang);
                ctx.strokeStyle = a.golden ? "#3a2a00" : SABER_CORE;
                ctx.globalAlpha = a.golden ? 0.8 : 0.92;
                ctx.lineWidth = Math.max(1.5, s * 0.09);
                var u = s * 0.11;
                ctx.beginPath();
                ctx.moveTo(-u * 0.4, -u * 1.4);
                ctx.lineTo(u * 1.1, 0);
                ctx.lineTo(-u * 0.4, u * 1.4);
                ctx.stroke();
                ctx.restore();
            }
        }
        ctx.globalAlpha = 1;
    }

    function drawSaberGoose(ctx, segs, dir, s, g) {
        if (!segs || !segs.length) return;
        var kickPulse = reduceMotion ? 0 : saberVis.kickPulse;
        var comboGlow = Math.min(1, ((g.combo || 1) - 1) / 4);
        var flare = saberVis.eatFlare;
        var glowAlpha = Math.min(0.5, 0.14 + comboGlow * 0.2 + flare * 0.2 + kickPulse * 0.06);

        // 2-3 cell head motion trail (from sim trace; skip wrap jumps)
        if (!reduceMotion && g.trace && g.trace.length > 1) {
            var tn = g.trace.length;
            for (var t = 1; t <= 3; t++) {
                var idx = tn - 1 - t;
                if (idx < 0) break;
                var pt = g.trace[idx], nxt = g.trace[idx + 1];
                if (Math.abs(pt.x - nxt.x) + Math.abs(pt.y - nxt.y) > 1.5) continue;
                var tSize = s * (0.78 - t * 0.14);
                ctx.globalAlpha = 0.24 - t * 0.06;
                ctx.fillStyle = SABER_RED;
                ctx.fillRect(Math.round((pt.x + 0.5) * s - tSize / 2), Math.round((pt.y + 0.5) * s - tSize / 2), Math.round(tSize), Math.round(tSize));
            }
        }

        for (var i = segs.length - 1; i >= 0; i--) {
            var head = i === 0;
            var cellX = segs[i].x * s, cellY = segs[i].y * s;
            var pad = s * (0.11 + 0.07 * comboGlow + 0.07 * flare);
            // Fake bloom: larger low-alpha rect (no shadowBlur / canvas filters)
            ctx.globalAlpha = glowAlpha * (head ? 1.2 : 0.85);
            ctx.fillStyle = SABER_RED;
            ctx.fillRect(Math.round(cellX - pad), Math.round(cellY - pad), Math.round(s + pad * 2), Math.round(s + pad * 2));

            // Red saber body with coloured edges
            var inset = Math.max(1, Math.round(s * (head ? 0.08 : 0.12)));
            var bx = Math.round(cellX + inset), by = Math.round(cellY + inset);
            var bsize = Math.max(3, Math.round(s - inset * 2));
            ctx.globalAlpha = 1;
            ctx.fillStyle = SABER_RED;
            ctx.fillRect(bx, by, bsize, bsize);

            // Bright core
            var coreFrac = head ? 0.52 : (0.34 + comboGlow * 0.14 + flare * 0.08);
            var csz = Math.max(2, Math.round(bsize * coreFrac));
            ctx.fillStyle = SABER_CORE;
            ctx.fillRect(Math.round(bx + (bsize - csz) / 2), Math.round(by + (bsize - csz) / 2), csz, csz);
        }

        // Square beak accent on head
        var hx = segs[0].x * s + s / 2, hy = segs[0].y * s + s / 2;
        var v = DIRS[dir] || DIRS.right;
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(v.angle);
        ctx.globalAlpha = 1;
        ctx.fillStyle = SABER_CORE;
        var bw2 = Math.max(3, Math.round(s * 0.22)), bh2 = Math.max(3, Math.round(s * 0.2));
        ctx.fillRect(Math.round(s * 0.24), -Math.round(bh2 / 2), bw2, bh2);
        ctx.restore();

        if (g.active && g.active.shield > 0) {
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = SABER_BLUE;
            ctx.lineWidth = 2;
            ctx.strokeRect(segs[0].x * s + 1, segs[0].y * s + 1, s - 2, s - 2);
        }
        ctx.globalAlpha = 1;
    }

    function drawSaberGhost(ctx, st, s) {
        if (!st || !st.segs || !st.segs.length) return;
        ctx.save();
        ctx.lineWidth = Math.max(1, Math.round(s * 0.07));
        ctx.strokeStyle = SABER_GHOST; // dim desaturated outline, no bloom
        for (var i = st.segs.length - 1; i >= 0; i--) {
            var inset = Math.max(2, Math.round(s * 0.2));
            ctx.globalAlpha = i === 0 ? 0.38 : 0.24;
            ctx.strokeRect(st.segs[i].x * s + inset + 0.5, st.segs[i].y * s + inset + 0.5, Math.max(2, Math.round(s - inset * 2) - 1), Math.max(2, Math.round(s - inset * 2) - 1));
        }
        ctx.restore();
    }

    /* ---------- chaos visual layers (behind/under entities, static when reduced motion) ---------- */

    function drawChaosRainbowTrail(ctx, g, s) {
        if (!g.trace || g.trace.length < 2) return;
        var n = g.trace.length;
        for (var t = 1; t <= 10; t++) {
            var idx = n - 1 - t;
            if (idx < 0) break;
            var pt = g.trace[idx], nxt = g.trace[idx + 1];
            if (Math.abs(pt.x - nxt.x) + Math.abs(pt.y - nxt.y) > 1.5) continue;
            var sz = s * (0.8 - t * 0.05);
            ctx.globalAlpha = Math.max(0.06, 0.34 - t * 0.03);
            ctx.fillStyle = colors.rainbow[(idx + (reduceMotion ? 0 : Math.floor(chaosVisualSec * 8))) % colors.rainbow.length];
            ctx.fillRect(Math.round((pt.x + 0.5) * s - sz / 2), Math.round((pt.y + 0.5) * s - sz / 2), Math.round(sz), Math.round(sz));
        }
        ctx.globalAlpha = 1;
    }

    function drawChaosOrbitGoose(ctx, g, s) {
        if (!g.goose || !g.goose.length) return;
        var h = g.goose[0];
        var ang = reduceMotion ? 0.7 : chaosVisualSec * 2.3;
        var ox = (h.x + 0.5) * s + Math.cos(ang) * s * 1.35;
        var oy = (h.y + 0.5) * s + Math.sin(ang) * s * 1.35;
        var u = Math.max(2, Math.round(s * 0.14));
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = colors.goose;
        ctx.fillRect(Math.round(ox - u), Math.round(oy - u * 0.5), u * 2, u);
        ctx.fillRect(Math.round(ox + u * 0.4), Math.round(oy - u * 1.1), u * 1.2, u * 1.2);
        ctx.fillStyle = colors.beak;
        ctx.fillRect(Math.round(ox + u * 1.4), Math.round(oy - u * 0.9), Math.max(2, Math.round(u * 0.6)), Math.max(2, Math.round(u * 0.6)));
        ctx.globalAlpha = 1;
    }

    function drawChaosRgbSplit(ctx, g, s, saber) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#ff2a55";
        for (var i = 0; i < g.goose.length; i++) {
            var seg = g.goose[i];
            ctx.fillRect(Math.round(seg.x * s + s * 0.14 - 3), Math.round(seg.y * s + s * 0.14), Math.round(s * 0.72), Math.round(s * 0.72));
        }
        ctx.fillStyle = "#00d5ff";
        for (var j = 0; j < g.goose.length; j++) {
            var seg2 = g.goose[j];
            ctx.fillRect(Math.round(seg2.x * s + s * 0.14 + 3), Math.round(seg2.y * s + s * 0.14), Math.round(s * 0.72), Math.round(s * 0.72));
        }
        for (var a = 0; a < g.apples.length; a++) {
            var ap = g.apples[a];
            ctx.fillStyle = "#ff2a55";
            ctx.fillRect(Math.round(ap.x * s + s * 0.14 - 3), Math.round(ap.y * s + s * 0.14), Math.round(s * 0.72), Math.round(s * 0.72));
            ctx.fillStyle = "#00d5ff";
            ctx.fillRect(Math.round(ap.x * s + s * 0.14 + 3), Math.round(ap.y * s + s * 0.14), Math.round(s * 0.72), Math.round(s * 0.72));
        }
        ctx.restore();
    }

    function mapChaosGridPoint(x, y, w, h, fisheye, wobble, phase) {
        // Write into preallocated pair to avoid allocations
        var nx = (x - w / 2) / (w / 2);
        var ny = (y - h / 2) / (h / 2);
        if (fisheye) {
            var r2 = nx * nx + ny * ny;
            var f = Math.max(0.72, 1.18 - 0.26 * r2);
            x = w / 2 + (x - w / 2) * f;
            y = h / 2 + (y - h / 2) * f;
        }
        if (wobble) {
            x += Math.sin(y * 0.06 / (w / 300) + phase) * (w * 0.009);
            y += Math.cos(x * 0.06 / (h / 300) + phase * 1.2) * (h * 0.009);
        }
        chaosPt[0] = x; chaosPt[1] = y;
    }
    var chaosPt = [0, 0];

    function drawChaosOrSaberGrid(ctx, s, w, h, saber, cs, plainBoard, nowMs) {
        if (!cs || plainBoard || (!cs.wobble && !cs.fisheye)) {
            if (saber) {
                drawSaberGridAndBorder(ctx, s, w, h, nowMs, saberVis.stepFloat);
            } else {
                ctx.globalAlpha = 1;
                ctx.strokeStyle = colors.grid;
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (var i = 1; i < GRID; i++) {
                    var pos = Math.round(i * s) + 0.5;
                    ctx.moveTo(pos, 0); ctx.lineTo(pos, h);
                    ctx.moveTo(0, pos); ctx.lineTo(w, pos);
                }
                ctx.stroke();
            }
            return;
        }

        var fisheye = Boolean(cs.fisheye) && perfDropTier < 1;
        var wobble = Boolean(cs.wobble) && perfDropTier < 1;
        var phase = reduceMotion ? 1.5 : chaosVisualSec * 3.2;
        ctx.globalAlpha = cs.hue ? 0.45 : 0.75;
        ctx.strokeStyle = cs.hue ? HUE_GRID_TABLE[reduceMotion ? 4 : Math.floor(chaosVisualSec * 6) % 24] : colors.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        var segs = (fisheye || wobble) ? 8 : 1;
        for (var gi = 1; gi < GRID; gi++) {
            var lineP = gi * s;
            // Vertical line
            mapChaosGridPoint(lineP, 0, w, h, fisheye, wobble, phase);
            ctx.moveTo(chaosPt[0], chaosPt[1]);
            for (var k = 1; k <= segs; k++) {
                mapChaosGridPoint(lineP, (h * k) / segs, w, h, fisheye, wobble, phase + k * 0.25);
                ctx.lineTo(chaosPt[0], chaosPt[1]);
            }
            // Horizontal line
            mapChaosGridPoint(0, lineP, w, h, fisheye, wobble, phase + gi * 0.3);
            ctx.moveTo(chaosPt[0], chaosPt[1]);
            for (var m = 1; m <= segs; m++) {
                mapChaosGridPoint((w * m) / segs, lineP, w, h, fisheye, wobble, phase + m * 0.25);
                ctx.lineTo(chaosPt[0], chaosPt[1]);
            }
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
    }

    /* ---------- backdrop stage canvas (#stageCanvas behind board) ---------- */

    function drawLaserBeam(ctx, x0, y0, angle, length, col, alpha) {
        var x1 = x0 + Math.cos(angle) * length;
        var y1 = y0 + Math.sin(angle) * length;
        ctx.lineCap = "butt";
        ctx.strokeStyle = col;
        ctx.globalAlpha = alpha * 0.14;
        ctx.lineWidth = 11;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = alpha * 0.38;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.strokeStyle = SABER_CORE;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = 1;
    }

    function drawSaberStageBackdrop(ctx, nowMs, targetRect, clockStep) {
        var W = stageW, H = stageH;
        var left = targetRect.left, right = targetRect.right, bottom = targetRect.bottom, top = targetRect.top;
        var bw = targetRect.width || 300;

        // Perspective floor glow below board (stacked precomputed bands + converging rays, no gradients per frame)
        if (perfDropTier < 1 && bottom < H) {
            var bandH = (H - bottom) / 8;
            for (var b = 0; b < 8; b++) {
                ctx.globalAlpha = 1;
                ctx.fillStyle = FLOOR_BANDS[b];
                ctx.fillRect(0, bottom + b * bandH, W, bandH + 1);
            }
            ctx.strokeStyle = SABER_BLUE;
            ctx.globalAlpha = 0.18;
            ctx.lineWidth = 1;
            ctx.beginPath();
            var vanX = (left + right) / 2;
            for (var r = -5; r <= 5; r++) {
                ctx.moveTo(vanX + r * (bw / 12), bottom);
                ctx.lineTo(vanX + r * (W / 5), H);
            }
            for (var lineY = 1; lineY <= 6; lineY++) {
                var frac = (lineY / 6) * (lineY / 6);
                var yy = bottom + frac * (H - bottom);
                ctx.moveTo(0, yy); ctx.lineTo(W, yy);
            }
            ctx.stroke();
        }

        // Thin side light strips along board edges (left red, right blue) + turn edge flare
        var flare = saberVis.edgeFlareMs > 0 ? (saberVis.edgeFlareMs / 120) : 0;
        ctx.globalAlpha = 1;
        ctx.fillStyle = SABER_RED;
        ctx.globalAlpha = 0.18 + 0.2 * flare;
        ctx.fillRect(left - 8, top, 7, bottom - top);
        ctx.fillStyle = SABER_RED;
        ctx.globalAlpha = 0.85 + 0.15 * flare;
        ctx.fillRect(left - 5, top, 2, bottom - top);
        ctx.fillStyle = SABER_BLUE;
        ctx.globalAlpha = 0.18 + 0.2 * flare;
        ctx.fillRect(right + 1, top, 7, bottom - top);
        ctx.fillStyle = SABER_BLUE;
        ctx.globalAlpha = 0.85 + 0.15 * flare;
        ctx.fillRect(right + 3, top, 2, bottom - top);
        ctx.globalAlpha = 1;

        // Two lasers sweeping from bottom corners on each downbeat; pattern changes every 8 bars.
        // Reduced motion: static faint beams, no sweep, no strobe. Auto-drop tier 2 skips lasers.
        if (perfDropTier < 2 || reduceMotion) {
            var barCount = Math.floor(clockStep / 16);
            var pattern = Math.floor(Math.max(0, barCount) / 8) % 4;
            var beatPhase = reduceMotion ? 0.5 : ((clockStep / 4) % 1 + 1) % 1;
            var sweep = reduceMotion ? 0 : Math.sin(beatPhase * Math.PI * 2) * 0.42;
            var lAng = -Math.PI / 2, rAng = -Math.PI / 2;
            if (pattern === 0) {
                lAng = -Math.PI / 2 + 0.35 + sweep;
                rAng = -Math.PI / 2 - 0.35 - sweep;
            } else if (pattern === 1) {
                lAng = -Math.PI / 2 - 0.45 + sweep * 0.8;
                rAng = -Math.PI / 2 + 0.45 - sweep * 0.8;
            } else if (pattern === 2) {
                lAng = -Math.PI / 2 + 0.62 + sweep * 0.5;
                rAng = -Math.PI / 2 + 0.62 - sweep * 0.5;
            } else {
                lAng = -Math.PI / 2 + 0.12 + sweep * 1.3;
                rAng = -Math.PI / 2 + 0.28 + sweep * 1.3;
            }

            var beamAlpha = 0.55;
            if (clockStep < saberVis.goldenStrobeEndStep && !reduceMotion) {
                // Golden apple: strobe lasers on every 8th for 2 bars.
                var eighth = Math.floor(clockStep * 2);
                beamAlpha = (eighth % 2 === 0) ? 0.95 : 0.12;
                lAng += (eighth % 4 === 0 ? 0.22 : -0.22);
                rAng -= (eighth % 4 === 0 ? 0.22 : -0.22);
            } else if (reduceMotion) {
                beamAlpha = 0.24;
            }

            var diag = Math.hypot(W, H);
            drawLaserBeam(ctx, W * 0.05, H, lAng, diag, SABER_RED, beamAlpha);
            drawLaserBeam(ctx, W * 0.95, H, rAng, diag, SABER_BLUE, beamAlpha);
        }
    }

    function drawChaosBackdropExtras(ctx, nowMs, rect, cs) {
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;

        // 4-way kaleidoscope background (low alpha, symmetric, static in reduced motion; auto-drop tier 1)
        if (cs.kaleido && perfDropTier < 1) {
            var baseA = reduceMotion ? 0.6 : chaosVisualSec * 0.45;
            var rad = Math.max(rect.width, rect.height) * 0.62;
            ctx.save();
            ctx.fillStyle = SABER_BLUE;
            for (var i = 0; i < 12; i++) {
                var a = baseA + i * (Math.PI / 6);
                var rr = rad * (0.55 + ((i * 7) % 5) * 0.12);
                var dx = Math.cos(a) * rr, dy = Math.sin(a) * rr * 0.72;
                var sz = 8 + (i % 3) * 5;
                ctx.globalAlpha = 0.2;
                ctx.fillStyle = i % 2 === 0 ? SABER_RED : SABER_BLUE;
                ctx.fillRect(cx + dx - sz / 2, cy + dy - sz / 2, sz, sz);
                ctx.fillRect(cx - dx - sz / 2, cy + dy - sz / 2, sz, sz);
                ctx.fillRect(cx + dx - sz / 2, cy - dy - sz / 2, sz, sz);
                ctx.fillRect(cx - dx - sz / 2, cy - dy - sz / 2, sz, sz);
            }
            ctx.restore();
        }

        // Ghost board copy at 25% rotating opposite (behind real board; auto-drop tier 1)
        if (cs.ghostBoard && perfDropTier < 1 && game && game.goose) {
            ctx.save();
            ctx.globalAlpha = 0.25;
            ctx.translate(cx, cy);
            var gAngle = reduceMotion ? -0.5 : (-chaosDrawAngle * 2 - chaosVisualSec * 0.32);
            ctx.rotate(gAngle);
            ctx.scale(1.12, 1.12);
            var gs = rect.width / GRID;
            ctx.strokeStyle = colors.accent;
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (var g = 1; g < GRID; g += 2) {
                var p = -rect.width / 2 + g * gs;
                ctx.moveTo(p, -rect.height / 2); ctx.lineTo(p, rect.height / 2);
                ctx.moveTo(-rect.width / 2, p); ctx.lineTo(rect.width / 2, p);
            }
            ctx.stroke();
            for (var k = 0; k < game.goose.length; k++) {
                var seg = game.goose[k];
                ctx.strokeRect(-rect.width / 2 + seg.x * gs + 1, -rect.height / 2 + seg.y * gs + 1, gs - 2, gs - 2);
            }
            ctx.restore();
        }
        ctx.globalAlpha = 1;
    }

    var stageRectObj = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    function drawStageBackdrop(nowMs, clockStep) {
        if (!stageCtx) return;
        if (!stageW || !stageH || stageCanvas.width !== Math.round(stageW * stageDpr)) {
            fitStageCanvas();
        }
        stageCtx.setTransform(stageDpr, 0, 0, stageDpr, 0, 0);

        var isChaosRun = Boolean(game && game.mode === "chaos" && (screen === "play" || screen === "over"));
        var plainChaos = isChaosRun && (game.over || chaosDeath.active);
        var saber = isSaberScene() && !plainChaos && screen !== "opening";
        var cs = (isChaosRun && !plainChaos) ? (game.curseStacks || {}) : null;
        var wantKaleido = Boolean(cs && cs.kaleido && perfDropTier < 1);
        var wantGhost = Boolean(cs && cs.ghostBoard && perfDropTier < 1);

        if (!saber && !wantKaleido && !wantGhost) {
            if (stageHadContent || stageNeedsClear) {
                stageCtx.clearRect(0, 0, stageW, stageH);
                stageHadContent = false;
                stageNeedsClear = false;
            }
            return;
        }

        stageCtx.clearRect(0, 0, stageW, stageH);
        stageHadContent = true;

        // Target rect on screen relative to #app
        var appRect = appEl.getBoundingClientRect();
        var rect = stageRectObj;
        if (screen === "play" || screen === "over") {
            var br = boardBox.getBoundingClientRect();
            rect.left = br.left - appRect.left;
            rect.top = br.top - appRect.top;
            rect.right = br.right - appRect.left;
            rect.bottom = br.bottom - appRect.top;
            rect.width = br.width;
            rect.height = br.height;
        } else {
            // Menu preview stage uses the menu column frame
            var col = $("menu") && !$("menu").hidden ? $("menu").querySelector(".menu-col") : null;
            var cr = col ? col.getBoundingClientRect() : null;
            if (cr && cr.width) {
                rect.left = cr.left - appRect.left - 12;
                rect.top = cr.top - appRect.top - 8;
                rect.right = cr.right - appRect.left + 12;
                rect.bottom = cr.bottom - appRect.top + 8;
                rect.width = cr.width + 24;
                rect.height = cr.height + 16;
            } else {
                var side = Math.min(stageW, stageH) * 0.6;
                rect.left = (stageW - side) / 2;
                rect.top = (stageH - side) / 2;
                rect.right = (stageW + side) / 2;
                rect.bottom = (stageH + side) / 2;
                rect.width = side;
                rect.height = side;
            }
        }

        if (saber) {
            drawSaberStageBackdrop(stageCtx, nowMs, rect, clockStep);
        }
        if (cs) {
            drawChaosBackdropExtras(stageCtx, nowMs, rect, cs);
        }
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

    function drawAppleAt(ax, ay, s, golden, tintColor) {
        var inset = Math.max(1, Math.round(s * 0.11));
        var size = Math.max(2, Math.round(s - inset * 2));
        var ix = Math.round(ax + inset);
        var iy = Math.round(ay + inset);

        boardCtx.fillStyle = tintColor || (golden ? colors.golden : colors.apple);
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

    function drawGooseShape(segs, dir, s, alpha, isGhost, rainbowActive, tintColor) {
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
            if (tintColor) {
                segColor = tintColor;
            } else if (style === "gold" && !isGhost) {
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

            if (tintColor) {
                boardCtx.fillStyle = segColor;
                boardCtx.fillRect(px, py, size, size);
                boardCtx.strokeStyle = colors.gooseEdge;
                boardCtx.lineWidth = 1;
                boardCtx.strokeRect(px + 0.5, py + 0.5, Math.max(1, size - 1), Math.max(1, size - 1));
            } else if (style === "gold" && !isGhost) {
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
        boardCtx.lineWidth = 1;
        g.shockwaves.forEach(function (w) {
            boardCtx.strokeStyle = w.colorKey ? (colors[w.colorKey] || colors.accent) : colors.accent;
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

    var dashWrapPattern = [6, 6];

    function drawPlainClassicBoard(bw, bh, s) {
        boardCtx.fillStyle = colors.surface;
        boardCtx.fillRect(0, 0, bw, bh);
        boardCtx.globalAlpha = 1;
        boardCtx.strokeStyle = colors.grid;
        boardCtx.lineWidth = 1;
        boardCtx.beginPath();
        for (var i = 1; i < GRID; i++) {
            var pos = Math.round(i * s) + 0.5;
            boardCtx.moveTo(pos, 0); boardCtx.lineTo(pos, bh);
            boardCtx.moveTo(0, pos); boardCtx.lineTo(bw, pos);
        }
        boardCtx.stroke();

        for (var a = 0; a < game.apples.length; a++) {
            var ap = game.apples[a];
            if (!ap.bait) drawAppleAt(ap.x * s, ap.y * s, s, ap.golden);
        }
        boardCtx.globalAlpha = 1;
        for (var g = game.goose.length - 1; g >= 0; g--) {
            var seg = game.goose[g];
            var inset = Math.max(1, Math.round(s * (g === 0 ? 0.1 : 0.15)));
            boardCtx.fillStyle = colors.goose;
            boardCtx.fillRect(Math.round(seg.x * s + inset), Math.round(seg.y * s + inset), Math.max(2, Math.round(s - inset * 2)), Math.max(2, Math.round(s - inset * 2)));
        }
    }

    function drawSaberDeathFrame(bw, bh, s, nowMs) {
        var elapsed = nowMs - saberDeath.t0;
        var blackout = elapsed < 150;
        var appBlackout = appEl.classList.contains("saber-blackout");
        if (appBlackout !== blackout) appEl.classList.toggle("saber-blackout", blackout);

        if (blackout) {
            boardCtx.globalAlpha = 1;
            boardCtx.fillStyle = "#000000";
            boardCtx.fillRect(0, 0, bw, bh);
            setHidden($("crtOverlay"), true);
            return;
        }

        // Shards stage (after 150ms black cut + single 70ms red flash)
        boardCtx.globalAlpha = 1;
        boardCtx.fillStyle = SABER_FLOOR;
        boardCtx.fillRect(0, 0, bw, bh);
        boardCtx.strokeStyle = SABER_LINE;
        boardCtx.lineWidth = 1;
        boardCtx.beginPath();
        for (var i = 1; i < GRID; i++) {
            var pos = Math.round(i * s) + 0.5;
            boardCtx.moveTo(pos, 0); boardCtx.lineTo(pos, bh);
            boardCtx.moveTo(0, pos); boardCtx.lineTo(bw, pos);
        }
        boardCtx.stroke();

        drawSceneUnderlayFx(boardCtx, s);

        if (elapsed < 220) {
            boardCtx.globalAlpha = 0.36; // one red flash under 40% overlay cap
            boardCtx.fillStyle = SABER_RED;
            boardCtx.fillRect(0, 0, bw, bh);
            boardCtx.globalAlpha = 1;
        }
        setHidden($("crtOverlay"), true);
    }

    function drawBoard() {
        if (!game || !boardCssSize) {
            return;
        }
        var dpr = boardDpr || 1;
        var w = boardCanvas.width / dpr;
        var h = boardCanvas.height / dpr;
        var s = w / GRID;
        var nowMs = performance.now();

        boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

        var isChaos = game.mode === "chaos";
        var saber = isSaberScene();

        if (saberDeath.active && saber) {
            drawSaberDeathFrame(w, h, s, nowMs);
            return;
        }

        var plainChaos = isChaos && (game.over || runOver);
        if (plainChaos) {
            setHidden($("crtOverlay"), true);
            boardBox.classList.remove("wrap-open");
            drawPlainClassicBoard(w, h, s);
            return;
        }
        setHidden($("crtOverlay"), !(isChaos && Boolean(game.curseStacks && game.curseStacks.crt)));

        var cs = isChaos ? (game.curseStacks || {}) : null;

        // Standard path for classic/hollow/stripe/crown/glitch/gold outside chaos: untouched visuals.
        if (!saber && !isChaos) {
            boardCtx.fillStyle = colors.surface;
            boardCtx.fillRect(0, 0, w, h);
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
                boardCtx.setLineDash(dashWrapPattern);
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
                drawGooseShape(game.goose, game.dir, s, 1, false, game.active.rainbow > 0);
                drawActivePowerupIndicators(game);
            }
            drawHonkShockwaves(game, s);
            drawParticles(game, s);
            return;
        }

        // Saber takeover or chaos (or chaos stacked on saber) path.
        var rotActive = Boolean(cs && cs.rotate && !reduceMotion);
        var breatheActive = Boolean(cs && cs.breathe && !reduceMotion);
        var angle = rotActive ? ((chaosVisualSec * (Math.PI * 2 / 12)) % (Math.PI * 2)) : 0;
        chaosDrawAngle = angle;

        var rawZoom = 1;
        var bScale = 1;
        if (breatheActive) {
            var clk = getSceneClock(nowMs);
            var p2 = ((clk.stepFloat / 32) % 1 + 1) % 1;
            var breathNorm = (Math.sin(p2 * Math.PI * 2 - Math.PI / 2) + 1) / 2;
            rawZoom = 0.92 + 0.16 * breathNorm; // 0.92..1.08 per 2 bars
            bScale = rawZoom / 1.08; // keep max scaled board inside canvas so entities never clip
        }
        chaosTf.rawZoom = rawZoom;
        chaosTf.angle = angle;
        chaosTf.scale = (rotActive ? 0.68 : 1) * bScale;
        chaosTf.mirrorX = (isChaos && game.chaosMirror) ? -1 : 1;
        chaosTf.shakeX = 0;
        chaosTf.shakeY = 0;
        if (saber && saberVis.shakeMs > 0 && !reduceMotion) {
            var sh = 1.6 * (saberVis.shakeMs / 120);
            chaosTf.shakeX = Math.sin(nowMs * 0.14) * sh;
            chaosTf.shakeY = Math.cos(nowMs * 0.17) * sh;
        }

        // Outer canvas background
        boardCtx.globalAlpha = 1;
        boardCtx.fillStyle = saber ? SABER_BG : colors.ground;
        boardCtx.fillRect(0, 0, w, h);

        boardCtx.save();
        boardCtx.translate(w / 2 + chaosTf.shakeX, h / 2 + chaosTf.shakeY);
        if (chaosTf.angle) boardCtx.rotate(chaosTf.angle);
        if (chaosTf.scale !== 1 || chaosTf.mirrorX !== 1) {
            boardCtx.scale(chaosTf.scale * chaosTf.mirrorX, chaosTf.scale);
        }
        boardCtx.translate(-w / 2, -h / 2);

        // Board floor
        boardCtx.globalAlpha = 1;
        boardCtx.fillStyle = saber ? SABER_FLOOR : colors.surface;
        boardCtx.fillRect(0, 0, w, h);

        if (!saber) {
            boardCtx.save();
            boardCtx.fillStyle = colors.text || colors.muted;
            boardCtx.globalAlpha = 0.03;
            for (var ty2 = 0; ty2 < GRID; ty2++) {
                for (var tx2 = 0; tx2 < GRID; tx2++) {
                    if ((tx2 + ty2) % 2 === 1) {
                        boardCtx.fillRect(tx2 * s, ty2 * s, Math.ceil(s), Math.ceil(s));
                    }
                }
            }
            boardCtx.restore();
        }

        drawChaosOrSaberGrid(boardCtx, s, w, h, saber, cs, false, nowMs);

        // Wall / wrap border (clear change on wrap flip curse)
        if (mode === "wrapped" || (isChaos && game.chaosWrap)) {
            boardCtx.save();
            boardCtx.strokeStyle = colors.wrap;
            boardCtx.lineWidth = 2;
            boardCtx.setLineDash(dashWrapPattern);
            boardCtx.strokeRect(3, 3, w - 6, h - 6);
            boardCtx.restore();
        } else if (isChaos) {
            boardCtx.save();
            boardCtx.globalAlpha = 0.85;
            boardCtx.strokeStyle = saber ? SABER_RED : colors.accent;
            boardCtx.lineWidth = 2;
            boardCtx.strokeRect(1.5, 1.5, w - 3, h - 3);
            boardCtx.restore();
        }
        var wrapOpenClass = Boolean(isChaos && game.chaosWrap);
        if (boardBox.classList.contains("wrap-open") !== wrapOpenClass) {
            boardBox.classList.toggle("wrap-open", wrapOpenClass);
        }

        // All effects / particles / shockwaves UNDER entities so head & apples stay 100% readable.
        drawSceneUnderlayFx(boardCtx, s);
        if (game.shockwaves && game.shockwaves.length) drawHonkShockwaves(game, s);
        if (game.particles && game.particles.length) drawParticles(game, s);
        drawScenePops(boardCtx, s);

        if (cs && cs.rainbow) drawChaosRainbowTrail(boardCtx, game, s);
        if (cs && cs.orbit) drawChaosOrbitGoose(boardCtx, game, s);
        if (cs && cs.rgb && perfDropTier < 2) drawChaosRgbSplit(boardCtx, game, s, saber);

        var ghostDraw2 = (!runOver && !game.over && isGhostEnabled()) ? getGhostSegments(game) : null;
        if (ghostDraw2) {
            if (saber) drawSaberGhost(boardCtx, ghostDraw2, s);
            else drawGhostReplayOutline(ghostDraw2, s);
        }

        drawPowerups(game, s);

        var hueIdx = cs && cs.hue ? (reduceMotion ? 3 : Math.floor(chaosVisualSec * 6) % 24) : -1;
        if (saber) {
            drawSaberApples(boardCtx, s, game);
        } else {
            for (var ai = 0; ai < game.apples.length; ai++) {
                var ap = game.apples[ai];
                if (ap.bait) {
                    drawBaitAt(boardCtx, ap.x * s, ap.y * s, s);
                } else {
                    drawAppleAt(ap.x * s, ap.y * s, s, ap.golden, hueIdx >= 0 ? HUE_APPLE_TABLE[hueIdx] : null);
                }
            }
        }

        if (!runOver && !game.over) {
            if (saber) {
                drawSaberGoose(boardCtx, game.goose, game.dir, s, game);
            } else {
                drawGooseShape(
                    game.goose,
                    game.dir,
                    s,
                    1,
                    false,
                    game.active.rainbow > 0 || Boolean(cs && cs.rainbow),
                    hueIdx >= 0 ? HUE_GOOSE_TABLE[hueIdx] : null
                );
            }
        }

        boardCtx.restore();

        if (!runOver && !game.over) {
            drawActivePowerupIndicators(game);
        }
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

        var isChaosHud = mode === "chaos" && game.mode === "chaos";
        var showMult = Boolean(game && screen === "play" && !runOver && (isTakeoverActive() || isChaosHud));
        var showCombo = game.combo > 1 && game.comboTimerMs > 0 && !runOver;
        $("comboVal").hidden = !showCombo || showMult;
        if (showCombo && !showMult) {
            setText($("comboVal"), "×" + game.combo);
        }

        var showCurseHud = Boolean(isChaosHud && screen === "play" && !runOver);
        setHidden($("curseStatus"), !showCurseHud);
        if (showCurseHud) setText($("curseStatus"), "curses " + (game.cursesActive || 0));
        setHidden($("multWrap"), !showMult);
        if (showMult) {
            var cb = game.combo || 1;
            var segs = cb >= 5 ? 4 : (cb >= 4 ? 3 : (cb >= 2 ? 2 : 1));
            if (segs !== lastMultSegs) {
                lastMultSegs = segs;
                var labels = ["x1", "x2", "x4", "x8"];
                setText($("multLabel"), labels[segs - 1]);
                var bars = $("multMeter").querySelectorAll("i");
                bars.forEach(function (bar, bi) { bar.classList.toggle("on", bi < segs); });
            }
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
        if (!g || challengeTarget === null || g.mode === "chaos") {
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
        if ((game.onBeatEats || 0) >= 16) {
            unlockStyle("saber");
            lifetimeStats.bestOnBeatRun = Math.max(lifetimeStats.bestOnBeatRun || 0, game.onBeatEats);
            unlockAchievement("onBeat");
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
        if (isTakeoverActive()) {
            saberVis.kickPulse = 1;
            return;
        }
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

        var beatQuarterMs = (game && game.stepIntervalMs ? game.stepIntervalMs : 100) * 4;
        var guard = 0;
        while (now >= visualBeatNext && guard < 2) {
            triggerBeatPulse();
            visualBeatNext += beatQuarterMs;
            guard++;
        }
        if (now - visualBeatNext > beatQuarterMs) {
            visualBeatNext = now + beatQuarterMs;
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
                rulesVersion: g.rulesVersion || RULES_VERSION,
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
        closeLookMenu(false);
        cancelDeathReveal();
        resetScenePools();
        lastMultSegs = -1;
        window.clearTimeout(cursePopTimer);
        window.clearTimeout(hudNoticeTimer);
        window.clearTimeout(tempoTickTimer);
        setHidden($("tempoStatus"), true);
        hudNoticeQueue.length = 0;
        setHidden($("unlockStatus"), true);
        appEl.classList.remove("saber-blackout");
        $("scoreVal").classList.remove("saber-kick");
        $("neckVal").classList.remove("saber-kick");
        if (mode === "chaos") {
            challengeTarget = null;
        }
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
        fitStageCanvas();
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
        musicEngine.resetRun();
        syncMusic();
    }

    function verifyLiveReplay(g, res) {
        if (!g || !Array.isArray(g.inputs)) {
            return;
        }
        var check = replay({ mode: g.mode, day: g.seedDay, inputs: g.inputs, rulesVersion: g.rulesVersion });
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
        closeLookMenu(false);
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
            rulesVersion: g.rulesVersion === 1 ? 1 : (g.rulesVersion === 2 ? 2 : RULES_VERSION),
            day: (g.mode || mode) === "daily" ? (g.seedDay || dailyDay) : null,
            runDay: g.seedDay || (g.mode === "daily" ? dailyDay : utcDayKey(0)),
            timeMs: timeMs,
            sprintCompleted: sprintCompleted,
            curses: g.cursesActive || 0,
            best: 0,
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
        if (!sprintCompleted) {
            lifetimeStats.deaths = (lifetimeStats.deaths || 0) + 1;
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
            result.best = summary.best;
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
            g.mode === "chaos" ? "the goose is at peace" : (sprintCompleted ? "sprint complete" : (reason === "time" ? "time's up" : "game over"))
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
                : (g.mode === "chaos"
                    ? "Chaos summary: the goose is at peace, score " + result.score + ", " + result.curses +
                        " curses survived, local best " + result.best
                    : "Run summary: score " + result.score + ", neck " + result.neck +
                        ", " + result.golden + " golden apples")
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
        var runBoardRv = rulesVersionForBoardDay(result.mode, runDay);
        var dayPostable = runDay === utcDayKey(0) || runDay === utcDayKey(-1) || (runBoardRv === 2 && runDay === utcDayKey(1));
        var canPost = result.mode !== "chaos" && dayPostable && ((result.mode === "daily") || Boolean(result.sprintCompleted)) && !reviewSession;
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
            } else if (canPost) {
                setText($("shareNote"), "post to share your card");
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

        if (g.mode === "chaos") {
            // Chaos death: snap to still, silent, plain classic board -> peace -> Game Over.
            musicEngine.silenceImmediately();
            resetScenePools();
            g.particles.length = 0;
            g.shockwaves.length = 0;
            setHidden($("cursePop"), true);
            setHidden($("crtOverlay"), true);
            setHidden($("peaceLabel"), true);
            chaosDeath.active = true;
            chaosDeath.phase = "still";
            chaosDeath.t0 = performance.now();
            appEl.classList.add("chaos-still");
            drawBoard();
            var cSeq = ++overRevealSeq;
            overRevealTimer = window.setTimeout(function () {
                if (cSeq !== overRevealSeq || game !== g || !runOver) return;
                chaosDeath.phase = "peace";
                setHidden($("peaceLabel"), false);
                drawBoard();
            }, 500);
            window.setTimeout(function () {
                if (cSeq !== overRevealSeq || game !== g || !runOver) return;
                finishDelayedGameOver(g, sprintCompleted, canPost);
            }, 1450);
        } else if (isSaberScene()) {
            // Saber death: shatter into sliced cell shards + sparks (replaces explode for this style).
            musicEngine.stopSequencer(0.03);
            fxActive = 0; halvesActive = 0; slashActive = 0; laneActive = 0; turnActive = 0; popActive = 0;
            saberDeath.active = true;
            saberDeath.t0 = performance.now();
            spawnSaberDeathShards(g);
            var sSeq = ++overRevealSeq;
            drawBoard();
            window.setTimeout(function () {
                if (sSeq !== overRevealSeq || game !== g || !runOver) return;
                finishDelayedGameOver(g, sprintCompleted, canPost);
            }, 560);
        } else {
            spawnGooseExplosion(g);
            drawBoard();
            musicEngine.onRunEnd(Boolean(sprintCompleted));
            if (!sprintCompleted) {
                playSfx("over");
            }
            presentGameOverScreen(sprintCompleted, canPost);
        }
    }

    function finishDelayedGameOver(g, sprintCompleted, canPost) {
        if (game !== g || !runOver) return;
        overRevealTimer = 0;
        chaosDeath.active = false;
        chaosDeath.phase = "";
        saberDeath.active = false;
        fxActive = 0;
        halvesActive = 0;
        appEl.classList.remove("chaos-still", "saber-blackout");
        setHidden($("peaceLabel"), true);
        if (g.mode !== "chaos") {
            musicEngine.onRunEnd(Boolean(sprintCompleted));
        }
        drawBoard();
        if (g.mode !== "chaos" && !sprintCompleted) {
            playSfx("over");
        } else if (g.mode === "chaos") {
            playBlip();
        }
        presentGameOverScreen(sprintCompleted, canPost);
    }

    function presentGameOverScreen(sprintCompleted, canPost) {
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
        if (m === "chaos") {
            return SHARE_ORIGIN;
        }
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
        if (m === "chaos") {
            return "applegeese · chaos";
        }
        if (m === "sprint") {
            return "applegeese · sprint · " + formatSprintSeconds(result.timeMs) + "s";
        }
        if (m === "daily") {
            return "applegeese · daily #" + dailyNumberForDay(result.day || dailyDay);
        }
        return "applegeese · " + m;
    }

    function shareCardStatsBaseText() {
        if ((result.mode || mode) === "chaos") {
            return "score " + result.score + " · " + (result.curses || 0) + " curses survived · best " + (result.best || 0);
        }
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
        if ((result.mode || mode) === "chaos") {
            return "applegeese chaos · " + Math.round(result.score || 0) + " · " + (result.curses || 0) + " curses survived";
        }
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

    function socialShareText() {
        if (lastPostedRun && lastPostedRun.id) {
            return postedShareText() + "\n" + postedShareUrl();
        }
        return fullShareText();
    }

    function shareToX() {
        track("share", "x");
        if (lastPostedRun && lastPostedRun.id) {
            recordRunShare(lastPostedRun.id);
            openShareIntent(
                "https://twitter.com/intent/tweet?text=" + encodeURIComponent(postedShareText()) +
                "&url=" + encodeURIComponent(postedShareUrl())
            );
            return;
        }
        openShareIntent(
            "https://twitter.com/intent/tweet?text=" + encodeURIComponent(socialShareText())
        );
    }

    function shareToBluesky() {
        track("share", "bluesky");
        if (lastPostedRun && lastPostedRun.id) {
            recordRunShare(lastPostedRun.id);
        }
        openShareIntent(
            "https://bsky.app/intent/compose?text=" + encodeURIComponent(socialShareText())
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
        closeLookMenu(false);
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
        closeLookMenu(false);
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

        var raceRunRv = (data.mode === "daily" || data.mode === "sprint") ? rulesVersionForBoardDay(data.mode, data.day) : RULES_VERSION;
        var ghostVersionMatches = Boolean(decoded && decoded.rulesVersion === raceRunRv);
        linkGhostData = ghostVersionMatches ? decoded : null;
        linkGhostMode = data.mode;
        linkGhostDay = data.mode === "daily" ? data.day : null;
        linkGhostBeat = null;
        linkGhostSession = ghostVersionMatches;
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
        var ticketBoardRv = rulesVersionForBoardDay(mode, seedDay);
        runTicketEligibleForRun = Boolean(
            !reviewSession &&
            mode !== "chaos" &&
            (mode === "daily" || mode === "sprint") &&
            (seedDay === utcDayKey(0) || seedDay === utcDayKey(-1) || (ticketBoardRv === 2 && seedDay === utcDayKey(1)))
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
            body: JSON.stringify({ mode: mode, day: seedDay, rulesVersion: rulesVersionForBoardDay(mode, seedDay), player: getPlayerId() })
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
                        rulesVersion: result.rulesVersion || 1,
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
                setText($("shareNote"), "");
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

        if (lookMenuOpen) {
            if (key === "Escape") {
                e.preventDefault();
                closeLookMenu(true);
                return;
            }
            return;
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

    var lastFrameCostMs = 0;
    var rawDtProbe = 0;
    function frame(now) {
        var frameStartMs = performance.now();
        var rawDt = lastFrame ? Math.min(1000, Math.max(0, now - lastFrame)) : 16.7;
        lastFrame = now;
        rawDtProbe = rawDt;

        var heavyMode = isTakeoverActive() || (game && game.mode === "chaos");

        if (chaosDeath.active || appEl.classList.contains("saber-blackout")) {
            // Keep board/ink still during peace/blackout snap.
        } else if (reduceMotion) {
            if (inkDirty || blooms.length) {
                var active = paintInk(now);
                inkDirty = active;
            }
        } else {
            var inkInterval = heavyMode ? 120 : 30;
            if (inkDirty || now - lastInkPaint >= inkInterval) {
                paintInk(now);
                inkDirty = false;
            }
        }

        updateVisualBeat(now);
        if (!paused && !document.hidden) {
            updateSceneBeatState(now, rawDt);
        }

        if (screen === "play" && game) {
            updateHonkEffects(rawDt);
            if (saberDeath.active) {
                updateSceneFx(Math.min(rawDt, 80) / 1000);
                drawBoard();
            } else if (chaosDeath.active) {
                // Board drawn on phase transitions only (strictly still).
            } else if (!paused && !runOver && !document.hidden && !anyOverlayOpen()) {
                if (game.mode === "chaos") {
                    chaosVisualSec += Math.min(rawDt, 100) / 1000;
                }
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

        var stClock = getSceneClock(now);
        drawStageBackdrop(now, stClock.stepFloat);

        lastFrameCostMs = performance.now() - frameStartMs;
        // Auto-drop heaviest visual layers if frame interval or render work exceeds 20ms for 30 consecutive frames.
        if (heavyMode && screen === "play" && !paused && !runOver) {
            if ((rawDt > 20 && rawDt < 250) || lastFrameCostMs > 20) {
                slowFrameCount = Math.min(120, slowFrameCount + 1);
            } else {
                slowFrameCount = Math.max(0, slowFrameCount - 0.5);
            }
            if (slowFrameCount >= 30) {
                perfDropTier = Math.min(2, perfDropTier + 1);
                slowFrameCount = 0;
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
            if (game && game.mode === "chaos" && (screen === "play" || (screen === "over" && result && result.mode === "chaos"))) return;
            var e = String(event || "").slice(0, 32);
            if (!e) return;
            var d = dim === undefined || dim === null ? "" : String(dim).slice(0, 32);
            if (d === "chaos") return;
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
            if (game && game.mode === "chaos" && (screen === "play" || (screen === "over" && result && result.mode === "chaos"))) {
                return;
            }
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

    document.querySelectorAll("[data-look-trigger]").forEach(function (btn) {
        btn.addEventListener("click", function () {
            toggleLookMenu(btn);
        });
    });

    document.addEventListener("pointerdown", function (e) {
        var target = e.target;
        if (lookMenuOpen) {
            var menuEl = $("lookMenu");
            if (
                menuEl &&
                !menuEl.contains(target) &&
                !(target.closest && target.closest("[data-look-trigger]"))
            ) {
                closeLookMenu(false);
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

    buildLookMenu();
    buildModeDots();
    syncLookMenu();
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
