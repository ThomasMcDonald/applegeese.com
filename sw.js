const CACHE_PREFIX = "applegeese-";
const CACHE_NAME = CACHE_PREFIX + "shell-v16";
const SHELL = [
    "/",
    "/index.html",
    "/favicon.svg",
    "/manifest.webmanifest",
    "/assets/goose/app.css?v=aa6b3fe4ac",
    "/assets/goose/app.js?v=cc1067b452",
    "/assets/goose/sim.js"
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

    if (isHtml) {
        event.respondWith(
            fetch(request).then((response) => {
                if (response && response.ok) {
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
