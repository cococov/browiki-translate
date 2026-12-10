import { isIP } from "node:net";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const pagePath = /^\/(?:es|en|pt)(?:\/index|\/wiki\/[^/\s]+)?\/?$/;
const responseHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
export const wikiOrigin = new URL("https://wiki.rolatools.com");

export function umamiConfig() {
  const websiteId = process.env.UMAMI_WEBSITE_ID?.trim().toLowerCase();
  if (!websiteId || !uuid.test(websiteId)) return null;
  const origin = URL.parse(process.env.UMAMI_INTERNAL_URL ?? "");
  if (!origin || !["http:", "https:"].includes(origin.protocol) || origin.href !== `${origin.origin}/`) return null;
  const previousId = process.env.UMAMI_PREVIOUS_WEBSITE_ID?.trim().toLowerCase();
  return {
    origin: origin.origin,
    websiteId,
    previousWebsiteId: previousId && uuid.test(previousId) ? previousId : undefined,
  };
}

export function optsOut(request: Request) {
  const { headers } = request;
  return ["1", "yes"].includes(headers.get("DNT") ?? "") || headers.get("Sec-GPC") === "1";
}

export function umamiResponse(status: number, body?: { cache?: string }) {
  return body ? Response.json(body, { status, headers: responseHeaders }) : new Response(null, { status, headers: responseHeaders });
}

export async function readEvent(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(4096);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(new TextDecoder().decode(buffer.subarray(0, size))) as unknown;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, size);
      size += value.length;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function wikiVisit(value: unknown, origin: URL, { websiteId, previousWebsiteId }: {
  websiteId: string; previousWebsiteId?: string;
}) {
  if (typeof value !== "object" || !value || !("type" in value) || value.type !== "event" || !("payload" in value)) return null;
  const payload = value.payload;
  if (typeof payload !== "object" || !payload || !("website" in payload) || typeof payload.website !== "string" ||
      (payload.website !== websiteId && payload.website !== previousWebsiteId) ||
      "name" in payload || !("url" in payload) || typeof payload.url !== "string") return null;

  const page = URL.parse(payload.url);
  if (!page || page.origin !== origin.origin || page.pathname.length > 512 || !pagePath.test(page.pathname)) return null;
  const referrer = "referrer" in payload && typeof payload.referrer === "string" ? URL.parse(payload.referrer) : null;
  return {
    website: websiteId,
    hostname: origin.hostname,
    url: page.pathname,
    referrer: referrer && ["https:", "http:"].includes(referrer.protocol) && referrer.origin !== origin.origin ? referrer.origin : undefined,
    screen: "screen" in payload && typeof payload.screen === "string" && /^\d{1,5}x\d{1,5}$/.test(payload.screen) ? payload.screen : undefined,
    language: "language" in payload && typeof payload.language === "string" && /^[a-z]{2,3}(?:-[a-z\d]{2,8}){0,3}$/i.test(payload.language) ? payload.language : undefined,
  };
}

export function collectionHeaders(request: Request) {
  const headers = new Headers({
    "Content-Type": "application/json",
    "User-Agent": (request.headers.get("User-Agent") ?? "").slice(0, 512),
  });
  const session = request.headers.get("X-Umami-Cache");
  if (session && /^[a-z0-9._-]{1,2048}$/i.test(session)) headers.set("X-Umami-Cache", session);
  if (process.env.TRUSTED_PROXY_IP_HEADER === "cf-connecting-ip") {
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip && isIP(ip)) headers.set("X-Real-IP", ip);
    const country = request.headers.get("CF-IPCountry");
    if (country && /^[A-Z]{2}$/.test(country)) headers.set("CF-IPCountry", country);
  }
  return headers;
}
