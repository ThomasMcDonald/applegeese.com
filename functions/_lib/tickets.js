const keyCache = new Map();

function getHmacKey(secret) {
    if (keyCache.has(secret)) return keyCache.get(secret);
    const p = crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
    );
    keyCache.set(secret, p);
    return p;
}

function bytesToBase64Url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(str) {
    const b64 = String(str).replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

function randomHex(bytesCount) {
    const b = new Uint8Array(bytesCount);
    crypto.getRandomValues(b);
    return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Ticket = base64url(JSON { mode, day, nonce, issuedAt }) + "." + base64url(HMAC-SHA256(payloadB64)).
export async function createTicket(env, mode, day, nowMs = Date.now()) {
    if (!env || !env.TICKET_SECRET) throw new Error("missing TICKET_SECRET");
    const payload = {
        mode: mode,
        day: day,
        nonce: randomHex(16),
        issuedAt: nowMs
    };
    const bodyB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
    const key = await getHmacKey(env.TICKET_SECRET);
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(bodyB64));
    return bodyB64 + "." + bytesToBase64Url(new Uint8Array(sig));
}

export async function verifyTicket(env, ticket, expectedMode, expectedDay, nowMs = Date.now()) {
    if (!env || !env.TICKET_SECRET) return { ok: false, error: "unavailable" };
    if (typeof ticket !== "string" || ticket.length < 20 || ticket.length > 1024) {
        return { ok: false, error: "bad ticket" };
    }
    const dot = ticket.indexOf(".");
    if (dot <= 0 || ticket.indexOf(".", dot + 1) !== -1) {
        return { ok: false, error: "bad ticket" };
    }
    const bodyB64 = ticket.slice(0, dot);
    const sigB64 = ticket.slice(dot + 1);

    try {
        const key = await getHmacKey(env.TICKET_SECRET);
        const sigBytes = base64UrlToBytes(sigB64);
        if (!sigBytes.length || sigBytes.length > 64) return { ok: false, error: "bad ticket" };
        const validSig = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(bodyB64));
        if (!validSig) return { ok: false, error: "bad ticket" };

        const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(bodyB64)));
        if (!payload || typeof payload !== "object") return { ok: false, error: "bad ticket" };
        if (payload.mode !== expectedMode || payload.day !== expectedDay) {
            return { ok: false, error: "ticket mismatch" };
        }
        if (typeof payload.nonce !== "string" || !/^[0-9a-f]{16,64}$/.test(payload.nonce)) {
            return { ok: false, error: "bad ticket" };
        }
        const issuedAt = Number(payload.issuedAt);
        if (!isFinite(issuedAt) || issuedAt <= 0) return { ok: false, error: "bad ticket" };
        if (issuedAt > nowMs + 60000) return { ok: false, error: "bad ticket" };
        if (nowMs - issuedAt > 2 * 3600 * 1000) {
            return { ok: false, error: "expired ticket" };
        }
        return { ok: true, nonce: payload.nonce, issuedAt: issuedAt, mode: payload.mode, day: payload.day };
    } catch (e) {
        return { ok: false, error: "bad ticket" };
    }
}
