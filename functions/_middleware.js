import { requireAdmin } from "./_lib/admin.js";

const HIDDEN_EXACT = new Set([
    "/wrangler.toml",
    "/migrations",
    "/.dev.vars",
    "/README.md"
]);

export async function onRequest(context) {
    const path = new URL(context.request.url).pathname;
    if (HIDDEN_EXACT.has(path) || path.startsWith("/migrations/")) {
        return new Response("Not found\n", {
            status: 404,
            headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "no-store"
            }
        });
    }
    if (path === "/api/admin" || path.startsWith("/api/admin/")) {
        const denied = await requireAdmin(context.request, context.env);
        if (denied) return denied;
    }
    // /admin static HTML/JS shell is public (contains no data); APIs are bearer-token protected.
    return context.next();
}
