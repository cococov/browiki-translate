import { fingerprint } from "../lib/suggestion-edition.ts";
import { account, database, Failure, limit, transaction } from "./suggestion-db.ts";
import { callback, cookie, login, nonce, setCookie, threshold, throttle, verifyRequest, verifyToken } from "./suggestion-auth.ts";
import { decide, list, sanction, submit } from "./suggestion-store.ts";
import { check } from "./suggestion-validation.ts";

async function readBody(req: Request) {
  const reader = req.body?.getReader();
  check(reader);
  let bytes = 0;
  const parts = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 65536) {
      await reader.cancel();
      throw new Failure(413, "too_large");
    }
    parts.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString());
    check(body && typeof body === "object" && !Array.isArray(body));
    return body;
  } catch { throw new Failure(400, "invalid"); }
}

async function dispatch(req: Request, action: string) {
  const session = cookie(req, "session");
  const digest = fingerprint(session);
  const write = req.method === "POST";
  if (!write && action === "session") {
    const csrf = cookie(req, "csrf") || nonce();
    const user = session ? await transaction(db => account(db, digest)) : null;
    const response = Response.json({ user, csrf, siteKey: process.env.TURNSTILE_SITE_KEY || "" });
    setCookie(response, "csrf", csrf, 7 * 86400);
    return response;
  }
  if (!write && action === "callback") return callback(req);
  if (write) {
    verifyRequest(req);
    await throttle(req);
    if (action === "logout") {
      await database().query("DELETE FROM wiki_sessions WHERE digest=$1", [digest]);
      const response = Response.json({});
      setCookie(response, "session", "", 0);
      setCookie(response, "csrf", "", 0);
      return response;
    }
    if (action === "login") {
      const input = await readBody(req);
      await verifyToken(input.token, "login");
      return login(input.returnTo);
    }
  }
  if (!session) throw new Failure(401, "unauthorized");
  const input = write ? await readBody(req) : null;
  if (write && action === "submit") {
    const user = await transaction(db => account(db, digest));
    if (!user) throw new Failure(401, "unauthorized");
    if (user.blockedUntil) throw new Failure(403, "blocked");
    await limit("author:" + user.id, threshold("WIKI_SUBMISSIONS_PER_HOUR", 10), 3600);
    await verifyToken(input.token, "submit");
  }
  const result = await transaction(async db => {
    const user = await account(db, digest, write);
    if (!user) throw new Failure(401, "unauthorized");
    const params = new URL(req.url).searchParams;
    if (!write && action === "mine") return list(db, user, action, params);
    if (user.blockedUntil) throw new Failure(403, "blocked");
    if (write && action === "submit") return submit(db, user, input);
    if (user.role === "author") throw new Failure(403, "forbidden");
    if (!write && ["queue", "history"].includes(action)) return list(db, user, action, params);
    if (write && action === "decision") return decide(db, user, input);
    if (write && action === "sanction" && user.role === "admin") return sanction(db, user, input);
    throw new Failure(403, "forbidden");
  });
  if (!result) throw new Failure(409, "conflict");
  return Response.json(result);
}

export async function handle(req: Request, action: string) {
  let response;
  try {
    response = await dispatch(req, action);
  } catch (error) {
    const failure = error instanceof Failure ? error : new Failure(503, "unavailable");
    response = Response.json(failure.details, { status: failure.status });
    if (failure.details.retryAfter) response.headers.set("Retry-After", String(failure.details.retryAfter));
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
