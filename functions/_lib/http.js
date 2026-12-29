export function json(data, status = 200, headers = {}) {
    const h = new Headers(headers || {});
    h.set("Content-Type", "application/json");
    if (!h.has("Cache-Control")) {
        h.set("Cache-Control", "no-store");
    }
    return new Response(JSON.stringify(data), { status: status || 200, headers: h });
}

export async function ipHash(request, env, day) {
    const ip = request.headers.get("CF-Connecting-IP") || "";
    const raw = `${ip}|${day}|${env.IP_SALT || ""}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    return hex.slice(0, 32);
}
