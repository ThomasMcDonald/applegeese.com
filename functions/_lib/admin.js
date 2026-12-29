// Bearer-token admin authentication.
// Returns null when authorised, or a plain 404 Response on failure (indistinguishable from unknown routes).

function plain404() {
    return new Response("Not found\n", {
        status: 404,
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex"
        }
    });
}

function safeEqualDigests(aBuf, bBuf) {
    if (crypto.subtle && typeof crypto.subtle.timingSafeEqual === "function") {
        return crypto.subtle.timingSafeEqual(aBuf, bBuf);
    }
    // Constant-time XOR fallback for JS runtimes whose WebCrypto lacks timingSafeEqual.
    const a = new Uint8Array(aBuf);
    const b = new Uint8Array(bBuf);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}

function isLocalDevHost(hostname) {
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

export async function requireAdmin(request, env) {
    const url = new URL(request.url);
    const hostname = url.hostname.toLowerCase();

    // Local-only DEV_ADMIN=1 bypass (.dev.vars). Never honoured on applegeese.com or any public host.
    const devBypassAllowed =
        env &&
        env.DEV_ADMIN === "1" &&
        isLocalDevHost(hostname) &&
        hostname !== "applegeese.com";
    if (devBypassAllowed) {
        return null;
    }

    if (!env || typeof env.ADMIN_TOKEN !== "string" || env.ADMIN_TOKEN.length < 40) {
        return plain404();
    }

    const header = request.headers.get("Authorization") || "";
    const match = header.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) {
        return plain404();
    }
    const supplied = match[1];

    const enc = new TextEncoder();
    const [suppliedDigest, expectedDigest] = await Promise.all([
        crypto.subtle.digest("SHA-256", enc.encode(supplied)),
        crypto.subtle.digest("SHA-256", enc.encode(env.ADMIN_TOKEN))
    ]);

    // Compare equal-length 32-byte SHA-256 digests in constant time.
    const ok = safeEqualDigests(suppliedDigest, expectedDigest);
    return ok ? null : plain404();
}

// Shared headers for admin API responses (never cached by browsers, never indexed).
export function adminJsonHeaders() {
    return {
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex"
    };
}
