const CACHE_PREFIX = "applegeese-";
const CACHE_NAME = CACHE_PREFIX + "shell-v26";
const SHELL = [
    "/",
    "/index.html",
    "/favicon.svg",
    "/manifest.webmanifest",
    "/assets/goose/app.css?v=23ec0e1613",
    "/assets/goose/app.js?v=68e352e510",
    "/assets/goose/sim.js",
    "/assets/goose/music.js"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) =>
            Promise.all(
                SHELL.map((path) =>
                    fetch(new Request(path, { cache: "reload" })).then((response) => {
                        if (response && response.ok && response.status !== 206) {
                            return cache.put(path, response).catch(() => undefined);
                        }
                        return undefined;
                    })
                )
            )
        ).then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    let hadLegacyCache = false;
    const activated = caches.keys()
        .then((keys) =>
            Promise.all(
                keys.map((key) => {
                    if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) {
                        hadLegacyCache = true;
                        return caches.delete(key);
                    }
                    return undefined;
                })
            )
        )
        .then(() => self.clients.claim())
        .then(() => hadLegacyCache);

    event.waitUntil(activated);

    // Never await client.navigate inside activate's waitUntil (navigation can wait on activation).
    // Read hadLegacyCache only after caches.keys() has resolved.
    activated.then((shouldReload) => {
        if (!shouldReload) {
            return;
        }
        setTimeout(() => {
            self.clients.matchAll({ type: "window" }).then((clients) => {
                clients.forEach((client) => {
                    try {
                        if (new URL(client.url).origin === self.location.origin) {
                            client.navigate(client.url).catch(() => undefined);
                        }
                    } catch (error) {
                        // Ignore clients that closed before reload.
                    }
                });
            }).catch(() => undefined);
        }, 120);
    }).catch(() => undefined);
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
        return;
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        // Never intercept or cache API requests (leaderboards, posts, ghosts).
        return;
    }

    const accept = request.headers.get("accept") || "";
    const isHtml =
        request.mode === "navigate" ||
        accept.indexOf("text/html") !== -1 ||
        url.pathname === "/" ||
        url.pathname.endsWith("/") ||
        url.pathname.endsWith(".html");

    // Share links (/r/<id>) always serve index.html so the client can boot straight into the race.
    // Never cache the server-rewritten social-card HTML under "/" or "/index.html".
    if (request.mode === "navigate" && url.pathname.indexOf("/r/") === 0) {
        event.respondWith(
            fetch(new URL("/index.html", self.location.origin).href, { credentials: "same-origin" })
                .then((resp) => {
                    if (!resp || !resp.ok) {
                        return caches.match("/index.html").then((hit) => hit || caches.match("/"));
                    }
                    // Fresh Response has no url: keeps browser location.pathname at /r/<id>.
                    // Strip encoding/length headers since fetch() already decoded the body.
                    const headers = new Headers();
                    resp.headers.forEach((value, key) => {
                        const k = key.toLowerCase();
                        if (k !== "content-encoding" && k !== "content-length" && k !== "transfer-encoding") {
                            headers.set(key, value);
                        }
                    });
                    return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });
                })
                .catch(() =>
                    caches.match("/index.html").then((hit) =>
                        hit || caches.match("/").then((rootHit) =>
                            rootHit || new Response("Offline", { status: 503 })
                        )
                    )
                )
        );
        return;
    }

    if (isHtml) {
        const isRootDoc = url.pathname === "/" || url.pathname === "/index.html";
        event.respondWith(
            fetch(request).then((response) => {
                if (isRootDoc && response && response.ok) {
                    const copy = response.clone();
                    const canonicalPath = url.pathname === "/index.html" ? "/index.html" : "/";
                    caches.open(CACHE_NAME).then((cache) =>
                        cache.put(canonicalPath, copy).catch(() => undefined)
                    ).catch(() => undefined);
                }
                return response;
            }).catch(() =>
                caches.match(url.pathname === "/index.html" ? "/index.html" : "/").then((hit) =>
                    hit || caches.match("/index.html")
                )
            )
        );
        return;
    }

    // Stale-while-revalidate for static assets and icons.
    event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
            cache.match(request).then((cached) => {
                const network = fetch(request).then((response) => {
                    if (response && response.ok && response.status !== 206 && response.type !== "opaque") {
                        cache.put(request, response.clone()).catch(() => undefined);
                    }
                    return response;
                }).catch(() => null);

                if (cached) {
                    return cached;
                }
                return network.then((response) => response || Response.error());
            })
        )
    );
});
