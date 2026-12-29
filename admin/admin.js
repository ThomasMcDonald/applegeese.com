const $ = (id) => document.getElementById(id);

const ADMIN_TOKEN_KEY = "gooseAdminToken";
let adminToken = null;
let activeAdminTab = "stats";
let lastStatsData = null;
let authGen = 0;

function readStoredToken() {
    try { return localStorage.getItem(ADMIN_TOKEN_KEY) || ""; } catch (e) { return ""; }
}
function writeStoredToken(t) {
    try { localStorage.setItem(ADMIN_TOKEN_KEY, t); } catch (e) {}
}
function clearStoredToken() {
    try { localStorage.removeItem(ADMIN_TOKEN_KEY); } catch (e) {}
}

function authHeaders(extra) {
    const h = Object.assign({}, extra || {});
    // Token is sent ONLY in the Authorization header, never in URLs.
    if (adminToken) h["Authorization"] = "Bearer " + adminToken;
    return h;
}

function fmtInt(n) {
    return Math.round(Number(n) || 0).toLocaleString("en-US");
}

function fmtPct(ratio) {
    if (ratio === null || ratio === undefined || !isFinite(Number(ratio))) return "—";
    return (Number(ratio) * 100).toFixed(1) + "%";
}

function shortDay(day) {
    return String(day || "").slice(5);
}

function clearEl(el) {
    if (el) el.replaceChildren();
}

function makeSimpleTable(headers, rows) {
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headTr = document.createElement("tr");
    headers.forEach((h) => {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = h;
        headTr.appendChild(th);
    });
    thead.appendChild(headTr);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    rows.forEach((r) => {
        const tr = document.createElement("tr");
        r.forEach((cell) => {
            const td = document.createElement("td");
            td.textContent = cell === null || cell === undefined ? "—" : String(cell);
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
}

function renderHeadline(days) {
    const wrap = $("headlineCards");
    clearEl(wrap);
    const todayRow = days[days.length - 1] || {};
    const prev7 = days.slice(Math.max(0, days.length - 8), days.length - 1);
    const pool = prev7.length ? prev7 : days.slice(-7);

    const avg = (fn) => pool.length
        ? pool.reduce((s, d) => s + fn(d), 0) / pool.length
        : 0;
    const sharesTotal = (d) => Object.values(d.sharesByChannel || {}).reduce((a, b) => a + (Number(b) || 0), 0);

    const cards = [
        { label: "DAU today", v: fmtInt(todayRow.dau), sub: "7d avg " + avg((d) => d.dau).toFixed(1) },
        { label: "new players", v: fmtInt(todayRow.newPlayers), sub: "7d avg " + avg((d) => d.newPlayers).toFixed(1) },
        { label: "runs today", v: fmtInt(todayRow.totalRuns), sub: "7d avg " + avg((d) => d.totalRuns).toFixed(1) },
        { label: "avg runs / player", v: (Number(todayRow.avgRunsPerPlayer) || 0).toFixed(2), sub: "7d avg " + avg((d) => d.avgRunsPerPlayer).toFixed(2) },
        { label: "posts today", v: fmtInt(todayRow.posts), sub: "7d avg " + avg((d) => d.posts).toFixed(1) },
        { label: "shares today", v: fmtInt(sharesTotal(todayRow)), sub: "7d avg " + avg(sharesTotal).toFixed(1) },
        { label: "returning today", v: fmtInt(todayRow.returningPlayers), sub: "D1 " + fmtPct(todayRow.d1Retention) }
    ];

    cards.forEach((c) => {
        const box = document.createElement("div");
        box.className = "card";
        const k = document.createElement("div");
        k.className = "k";
        k.textContent = c.label;
        const v = document.createElement("div");
        v.className = "v";
        v.textContent = c.v;
        const s = document.createElement("div");
        s.className = "sub";
        s.textContent = c.sub;
        box.appendChild(k);
        box.appendChild(v);
        box.appendChild(s);
        wrap.appendChild(box);
    });
}

function renderDauChart(days) {
    const chart = $("dauChart");
    const labels = $("dauLabels");
    clearEl(chart);
    clearEl(labels);

    const slice = days.slice(-14);
    const maxDau = Math.max(1, ...slice.map((d) => Number(d.dau) || 0));

    slice.forEach((d, i) => {
        const col = document.createElement("div");
        col.className = "bar-col" + (i === slice.length - 1 ? " today" : "");
        col.title = `${d.day}: ${d.dau || 0} DAU`;

        const val = document.createElement("div");
        val.className = "bar-val";
        val.textContent = String(d.dau || 0);

        const bar = document.createElement("div");
        bar.className = "bar";
        bar.style.height = Math.max(2, Math.round(((Number(d.dau) || 0) / maxDau) * 108)) + "px";

        col.appendChild(val);
        col.appendChild(bar);
        chart.appendChild(col);

        const lbl = document.createElement("span");
        lbl.textContent = shortDay(d.day);
        labels.appendChild(lbl);
    });
}

function renderAll(data) {
    const days = Array.isArray(data.days) ? data.days : [];
    if (!days.length) {
        throw new Error("empty stats");
    }

    renderHeadline(days);
    renderDauChart(days);

    const dailyRows = days.slice().reverse().map((d) => [
        d.day,
        fmtInt(d.dau),
        fmtInt(d.newPlayers),
        fmtInt(d.returningPlayers),
        fmtPct(d.d1Retention),
        fmtPct(d.d7Retention),
        fmtInt(d.totalRuns),
        (Number(d.avgRunsPerPlayer) || 0).toFixed(2),
        fmtInt(d.posts),
        `${fmtInt(d.devices && d.devices.touch)} / ${fmtInt(d.devices && d.devices.desktop)}`
    ]);
    clearEl($("dailyTableWrap"));
    $("dailyTableWrap").appendChild(
        makeSimpleTable(
            ["day", "DAU", "new", "ret.", "D1", "D7", "runs", "r/p", "posts", "touch/desk"],
            dailyRows
        )
    );

    const shareChannels = ["native", "copy", "x", "bluesky", "result-text"];
    const shareRows = shareChannels.map((k) => [
        k,
        fmtInt(days.reduce((s, d) => s + (Number((d.sharesByChannel || {})[k]) || 0), 0))
    ]);
    clearEl($("sharesTableWrap"));
    $("sharesTableWrap").appendChild(makeSimpleTable(["channel", "count"], shareRows));

    const raceSources = ["leaderboard", "r-link", "ghost-link", "rival"];
    const raceRows = raceSources.map((k) => [
        k,
        fmtInt(days.reduce((s, d) => s + (Number((d.raceStartsBySource || {})[k]) || 0), 0))
    ]);
    clearEl($("raceTableWrap"));
    $("raceTableWrap").appendChild(makeSimpleTable(["source", "count"], raceRows));

    const human = days.reduce((s, d) => s + (Number((d.rView || {}).human) || 0), 0);
    const crawler = days.reduce((s, d) => s + (Number((d.rView || {}).crawler) || 0), 0);
    const installs = days.reduce((s, d) => s + (Number(d.pwaInstalls) || 0), 0);
    clearEl($("rViewTableWrap"));
    $("rViewTableWrap").appendChild(
        makeSimpleTable(["metric", "count"], [
            ["human", fmtInt(human)],
            ["crawler", fmtInt(crawler)],
            ["pwa installs", fmtInt(installs)]
        ])
    );

    const countryTotals = new Map();
    days.forEach((d) => {
        (d.topCountries || []).forEach((c) => {
            countryTotals.set(c.country, (countryTotals.get(c.country) || 0) + (Number(c.count) || 0));
        });
    });
    const topCountries = Array.from(countryTotals.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 5);
    clearEl($("countriesTableWrap"));
    $("countriesTableWrap").appendChild(
        makeSimpleTable(
            ["country", "daily players"],
            topCountries.length ? topCountries.map(([c, n]) => [c, fmtInt(n)]) : [["—", "0"]]
        )
    );

    const themeTotals = new Map();
    days.forEach((d) => {
        (d.topThemes || []).forEach((t) => {
            themeTotals.set(t.theme, (themeTotals.get(t.theme) || 0) + (Number(t.count) || 0));
        });
    });
    const topThemes = Array.from(themeTotals.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 7);
    clearEl($("themesTableWrap"));
    $("themesTableWrap").appendChild(
        makeSimpleTable(
            ["theme", "count"],
            topThemes.length ? topThemes.map(([t, n]) => [t, fmtInt(n)]) : [["—", "0"]]
        )
    );

    $("content").hidden = activeAdminTab !== "stats";
}

function showAuth(message) {
    authGen++;
    adminToken = null;
    $("authPanel").hidden = false;
    $("adminTabs").hidden = true;
    $("content").hidden = true;
    $("reviewPanel").hidden = true;
    $("status").hidden = true;
    $("signOutLink").hidden = true;
    $("reloadBtn").hidden = true;
    const st = $("authStatus");
    st.textContent = message || "";
    st.classList.toggle("error", Boolean(message));
    const input = $("adminTokenInput");
    input.value = "";
    try { input.focus({ preventScroll: true }); } catch (e) {}
}

function showAuthedShell() {
    $("authPanel").hidden = true;
    $("adminTabs").hidden = false;
    $("signOutLink").hidden = false;
    $("reloadBtn").hidden = false;
    $("status").hidden = activeAdminTab !== "stats";
    if (activeAdminTab === "review") {
        $("content").hidden = true;
        $("reviewPanel").hidden = false;
    } else {
        $("reviewPanel").hidden = true;
        $("content").hidden = false;
    }
}

function handleAuth404(status) {
    if (status === 404) {
        clearStoredToken();
        showAuth("wrong token");
        return true;
    }
    return false;
}

async function loadStats() {
    if (!adminToken) {
        showAuth("");
        return;
    }
    const myGen = authGen;
    const status = $("status");
    const btn = $("reloadBtn");
    btn.disabled = true;
    status.className = "";
    status.textContent = "loading…";
    try {
        const res = await fetch("/api/admin/stats?days=14", {
            credentials: "same-origin",
            cache: "no-store",
            headers: authHeaders({ "Accept": "application/json" })
        });
        if (myGen !== authGen || !adminToken) return;
        if (handleAuth404(res.status)) return;
        if (!res.ok) {
            showAuthedShell();
            status.className = "error";
            status.textContent = "stats request failed (" + res.status + ")";
            $("content").hidden = true;
            return;
        }
        const data = await res.json();
        if (myGen !== authGen || !adminToken) return;
        lastStatsData = data;
        renderAll(data);
        showAuthedShell();
        status.textContent = `updated · ${data.startDay || ""} to ${data.endDay || ""} (UTC)`;
    } catch (err) {
        if (myGen !== authGen || !adminToken) return;
        showAuthedShell();
        status.className = "error";
        status.textContent = "offline · could not load stats";
    } finally {
        btn.disabled = false;
    }
}

function pctText(v) {
    return Math.round((Number(v) || 0) * 100) + "%";
}

function featurePhrases(f) {
    const eff = (f && f.pathEfficiency) || {};
    const out = [];
    out.push(`paths ${pctText(eff.share)} optimal`);
    out.push(`${pctText(eff.median)} median path efficiency`);
    out.push(`${pctText(f && f.lastChanceTurns)} last-chance turns`);
    out.push(`${pctText(f && f.oneTickTurnShare)} 1-tick turns`);
    out.push(`min turn gap ${f && f.minTurnGapTicks !== null && f.minTurnGapTicks !== undefined ? f.minTurnGapTicks : "—"} ticks`);
    out.push(`${f && f.ticksPerApple !== undefined ? f.ticksPerApple : "—"} ticks/apple · ${f && f.turns !== undefined ? f.turns : "—"} turns`);
    return out;
}

function fmtSprintMs(ms) {
    return (Math.max(0, Number(ms) || 0) / 1000).toFixed(2) + "s";
}

function setReviewStatus(text, isError) {
    const el = $("reviewStatus");
    el.textContent = text || "";
    el.classList.toggle("error", Boolean(isError));
}

async function postAdminAction(payload) {
    if (!adminToken) return false;
    const res = await fetch("/api/admin/action", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: authHeaders({ "Content-Type": "application/json", "Accept": "application/json" }),
        body: JSON.stringify(payload)
    });
    if (handleAuth404(res.status)) return false;
    const data = await res.json().catch(() => null);
    return Boolean(res.ok && data && data.ok);
}

async function runReviewAction(id, action, btn, extra = {}) {
    if (btn) btn.disabled = true;
    setReviewStatus(`${action}…`, false);
    const ok = await postAdminAction(Object.assign({ id, action }, extra)).catch(() => false);
    if (!adminToken) return;
    if (!ok) {
        setReviewStatus(`${action} failed`, true);
        if (btn) btn.disabled = false;
        return;
    }
    setReviewStatus(`${action} ✓`, false);
    await loadFlags();
}

function renderReviewCard(item) {
    const card = document.createElement("div");
    card.className = "review-card";
    card.setAttribute("data-run-id", item.id);

    const head = document.createElement("div");
    head.className = "review-head";
    const left = document.createElement("div");
    const tagSpan = document.createElement("span");
    tagSpan.className = "review-tag";
    tagSpan.textContent = item.tag || "???";
    const scoreSpan = document.createElement("span");
    scoreSpan.className = "review-score";
    scoreSpan.style.marginLeft = "10px";
    scoreSpan.textContent = item.mode === "sprint" ? fmtSprintMs(item.timeMs) : `${item.score} pts`;
    left.appendChild(tagSpan);
    left.appendChild(scoreSpan);

    const badge = document.createElement("span");
    badge.className = "susp-badge";
    badge.textContent = `suspicion ${item.suspicion}`;
    head.appendChild(left);
    head.appendChild(badge);
    card.appendChild(head);

    const meta = document.createElement("div");
    meta.className = "review-meta";
    const boardName = item.mode === "sprint" ? "sprint" : "daily";
    meta.textContent = `${boardName} · ${item.day} · would be #${item.wouldRank} · neck ${item.neck ?? "—"} · ${item.reports} reports (${item.tagReports} tag)`;
    card.appendChild(meta);

    const feats = document.createElement("div");
    feats.className = "review-feats";
    featurePhrases(item.features).forEach((phrase) => {
        const span = document.createElement("span");
        span.textContent = phrase;
        feats.appendChild(span);
    });
    card.appendChild(feats);

    const btns = document.createElement("div");
    btns.className = "review-btns";

    const watch = document.createElement("button");
    watch.type = "button";
    watch.textContent = "watch";
    watch.className = "watch-btn";
    watch.addEventListener("click", () => {
        window.open("/?review=" + encodeURIComponent(item.id), "_blank", "noopener");
    });
    btns.appendChild(watch);

    const actions = [
        ["approve", "approve", false],
        ["hide", "hide", true],
        ["ban-player", "ban-player", true],
        ["ban-ip", "ban-ip", true],
        ["trust-player", "trust-player", false],
        ["rename-tag", "rename-tag", false],
        ["block-tag", "block-tag", false]
    ];
    actions.forEach(([action, label, danger]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.setAttribute("data-action", action);
        if (danger) b.classList.add("danger");
        b.addEventListener("click", () => runReviewAction(item.id, action, b));
        btns.appendChild(b);
    });

    card.appendChild(btns);
    return card;
}

async function loadFlags() {
    if (!adminToken) return;
    setReviewStatus("loading…", false);
    try {
        const res = await fetch("/api/admin/flags", {
            credentials: "same-origin",
            cache: "no-store",
            headers: authHeaders({ "Accept": "application/json" })
        });
        if (handleAuth404(res.status)) return;
        if (!res.ok) {
            setReviewStatus(`flags failed (${res.status})`, true);
            return;
        }
        const data = await res.json();
        const list = $("reviewList");
        clearEl(list);
        const flags = Array.isArray(data.flags) ? data.flags : [];
        if (!flags.length) {
            const empty = document.createElement("div");
            empty.className = "review-meta";
            empty.style.padding = "18px 0";
            empty.textContent = "no flagged runs in queue";
            list.appendChild(empty);
        } else {
            flags.forEach((item) => list.appendChild(renderReviewCard(item)));
        }

        const box = $("blockedTagsBox");
        clearEl(box);
        const label = document.createElement("span");
        label.style.color = "var(--muted)";
        label.style.marginRight = "8px";
        label.textContent = "blocked tags:";
        box.appendChild(label);
        (data.blockedTags || []).forEach((t) => {
            const chip = document.createElement("span");
            chip.className = "blocked-chip";
            chip.textContent = t;
            box.appendChild(chip);
        });
        setReviewStatus(`${flags.length} flagged`, false);
    } catch (err) {
        setReviewStatus("offline · could not load flags", true);
    }
}

function switchAdminTab(which) {
    if (!adminToken) return;
    activeAdminTab = which === "review" ? "review" : "stats";
    const isReview = activeAdminTab === "review";
    $("tabStats").classList.toggle("active", !isReview);
    $("tabStats").setAttribute("aria-selected", String(!isReview));
    $("tabReview").classList.toggle("active", isReview);
    $("tabReview").setAttribute("aria-selected", String(isReview));
    $("status").hidden = isReview;
    $("reviewPanel").hidden = !isReview;
    if (isReview) {
        $("content").hidden = true;
        loadFlags();
    } else {
        if (lastStatsData) {
            renderAll(lastStatsData);
            $("content").hidden = false;
        } else {
            $("content").hidden = true;
            loadStats();
        }
    }
}

function signInFromInput() {
    const tok = String($("adminTokenInput").value || "").trim();
    if (!tok) { showAuth("wrong token"); return; }
    beginSignIn(tok);
}

function beginSignIn(tok) {
    authGen++;
    adminToken = tok;
    writeStoredToken(tok);
    loadStats();
}

$("signInBtn").addEventListener("click", signInFromInput);
$("adminTokenInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        signInFromInput();
    }
});
$("signOutLink").addEventListener("click", (e) => {
    e.preventDefault();
    clearStoredToken();
    lastStatsData = null;
    activeAdminTab = "stats";
    $("tabStats").classList.add("active");
    $("tabStats").setAttribute("aria-selected", "true");
    $("tabReview").classList.remove("active");
    $("tabReview").setAttribute("aria-selected", "false");
    showAuth("");
});

$("tabStats").addEventListener("click", () => switchAdminTab("stats"));
$("tabReview").addEventListener("click", () => switchAdminTab("review"));
$("reviewRefreshBtn").addEventListener("click", loadFlags);
$("blockTagBtn").addEventListener("click", async () => {
    const input = $("blockTagInput");
    const val = String(input.value || "").trim().toUpperCase();
    if (!val) {
        setReviewStatus("enter a tag to block", true);
        return;
    }
    const ok = await postAdminAction({ action: "block-tag", tag: val }).catch(() => false);
    if (!adminToken) return;
    if (ok) {
        input.value = "";
        await loadFlags();
        setReviewStatus(`blocked ${val} ✓`, false);
    } else {
        setReviewStatus("block tag failed", true);
    }
});

$("reloadBtn").addEventListener("click", () => {
    if (!adminToken) { showAuth(""); return; }
    if (activeAdminTab === "review") loadFlags();
    else loadStats();
});

// Boot: use stored token if present, otherwise show single password field + sign in button.
const storedAtBoot = readStoredToken();
if (storedAtBoot) {
    beginSignIn(storedAtBoot);
} else {
    showAuth("");
}
