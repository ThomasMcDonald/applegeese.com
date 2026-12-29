import { json, parseJsonPost, isRealDayString, utcDay, isValidPlayerId } from "../../_lib/http.js";
import { createTicket } from "../../_lib/tickets.js";
import { rulesVersionForBoardDay } from "../../../assets/goose/sim.js";

export async function onRequest(context) {
    const { request, env } = context;

    const parsed = await parseJsonPost(request, env, 4096);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (body.mode !== "daily" && body.mode !== "sprint") {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!isRealDayString(body.day)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    const boardRulesVersion = rulesVersionForBoardDay(body.mode, body.day);
    const dayAllowed = body.day === utcDay(0) || body.day === utcDay(-1) || (body.day === utcDay(1) && boardRulesVersion === 2);
    if (!dayAllowed) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (body.rulesVersion !== undefined && body.rulesVersion !== null &&
        (body.rulesVersion !== 1 && body.rulesVersion !== 2 || body.rulesVersion !== boardRulesVersion)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if ((body.rulesVersion === undefined || body.rulesVersion === null) && boardRulesVersion !== 1) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!isValidPlayerId(body.player)) {
        return json({ ok: false, error: "bad request" }, 400);
    }
    if (!env.TICKET_SECRET) {
        return json({ ok: false, error: "unavailable" }, 503);
    }

    try {
        const nowMs = Date.now();
        const ticket = await createTicket(env, body.mode, body.day, nowMs);
        return json({ ok: true, ticket: ticket, issuedAt: nowMs }, 200);
    } catch (e) {
        return json({ ok: false, error: "server error" }, 500);
    }
}
