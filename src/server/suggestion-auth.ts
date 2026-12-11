import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { fingerprint } from "../lib/suggestion-edition.ts";
import { database, Failure, limit, transaction } from "./suggestion-db.ts";

export const origin = () => new URL(process.env.WIKI_ORIGIN || "https://wiki.rolatools.com");
const redirectUri = () => new URL("/api/suggestions/callback", origin()).href;
export const nonce = () => randomBytes(32).toString("hex");

export function cookie(req: Request, key: string) {
  const prefix = `__Host-wiki-${key}=`;
  return req.headers.get("cookie")?.split(";").map(s => s.trim())
    .find(s => s.startsWith(prefix))?.slice(prefix.length) ?? "";
}

export function setCookie(response: Response, key: string, value: string, seconds: number) {
  response.headers.append("Set-Cookie", `__Host-wiki-${key}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`);
}

export function verifyRequest(req: Request) {
  const csrf = cookie(req, "csrf");
  if (req.headers.get("origin") !== origin().origin || req.headers.get("sec-fetch-site") === "cross-site"
    || !csrf || csrf !== req.headers.get("x-csrf-token")) throw new Failure(403, "csrf");
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") throw new Failure(400, "invalid");
}

export function threshold(key: string, fallback: number) {
  const n = Number(process.env[key]);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

export async function throttle(req: Request) {
  // Only trust a single IP header overwritten by the configured ingress.
  const ip = req.headers.get(process.env.WIKI_IP_HEADER || "cf-connecting-ip") || "";
  await limit("ip:" + fingerprint(isIP(ip) ? ip : "unknown"), threshold("WIKI_IP_PER_MINUTE", 30), 60);
}

export async function verifyToken(token: unknown, action: "login" | "submit") {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) throw new Failure(503, "unavailable");
  if (typeof token !== "string" || !token || token.length > 2048) throw new Failure(403, "challenge");
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(8000),
    });
    const data = await response.json();
    if (!response.ok || data.success !== true || data.action !== action || data.hostname !== origin().hostname)
      throw new Error();
  } catch {
    throw new Failure(403, "challenge");
  }
  // Reject races even if both requests reached different Siteverify replicas.
  const saved = await database().query(`INSERT INTO wiki_challenges(digest,expires_at)
    VALUES ($1, now()+interval '6 minutes') ON CONFLICT DO NOTHING`, [fingerprint("captcha:" + token)]);
  if (!saved.rowCount) throw new Failure(403, "challenge");
}

export async function login(returnTo: unknown) {
  if (typeof returnTo !== "string" || returnTo.length > 2048 || !/^\/(es|en)\/(wiki\/|suggestions\b)/.test(returnTo)
      || new URL(returnTo, origin()).origin !== origin().origin) throw new Failure(400, "invalid");
  const client = process.env.DISCORD_CLIENT_ID;
  if (!client || !process.env.DISCORD_CLIENT_SECRET) throw new Failure(503, "unavailable");
  const state = nonce();
  await database().query(`INSERT INTO wiki_challenges VALUES ($1,$2,now()+interval '10 minutes')`,
    [fingerprint(state), returnTo]);
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({ client_id: client, response_type: "code",
    scope: "identify", redirect_uri: redirectUri(), state }).toString();
  const response = Response.json({ url });
  setCookie(response, "state", state, 600);
  return response;
}

async function identify(code: string) {
  const token = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST", signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri(),
      client_id: process.env.DISCORD_CLIENT_ID!, client_secret: process.env.DISCORD_CLIENT_SECRET! }),
  });
  if (!token.ok) throw new Error();
  const { access_token } = await token.json();
  if (!access_token) throw new Error();
  const profile = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(8000),
  });
  if (!profile.ok) throw new Error();
  const { id, username } = await profile.json();
  if (typeof id !== "string" || !/^\d{1,20}$/.test(id) || typeof username !== "string") throw new Error();
  return { id, username };
}

export async function callback(req: Request) {
  const params = new URL(req.url).searchParams;
  const state = params.get("state");
  if (!state || state !== cookie(req, "state")) throw new Failure(403, "csrf");
  const { rows: [row] } = await database().query(`
    DELETE FROM wiki_challenges WHERE digest=$1 AND expires_at>now() AND return_to IS NOT NULL RETURNING return_to`,
    [fingerprint(state)]);
  if (!row) throw new Failure(403, "csrf");
  const target = new URL(row.return_to, origin());
  if (target.origin !== origin().origin) throw new Failure(403, "csrf");
  const response = new Response(null, { status: 303, headers: { "Referrer-Policy": "no-referrer" } });
  setCookie(response, "state", "", 0);
  try {
    const code = params.get("code");
    if (!code) throw new Error();
    const { id, username } = await identify(code);
    const session = nonce();
    await transaction(async db => {
      await db.query(`INSERT INTO wiki_accounts(id,name) VALUES ($1,$2)
        ON CONFLICT (id) DO UPDATE SET name=excluded.name`, [id, username]);
      await db.query("DELETE FROM wiki_sessions WHERE digest=$1", [fingerprint(cookie(req, "session"))]);
      await db.query("INSERT INTO wiki_sessions VALUES ($1,$2,now()+interval '7 days')", [fingerprint(session), id]);
    });
    setCookie(response, "session", session, 7 * 86400);
    setCookie(response, "csrf", nonce(), 7 * 86400);
  } catch {
    target.searchParams.set("authError", "1");
  }
  response.headers.set("Location", target.href);
  return response;
}
