import { collectionHeaders, optsOut, readEvent, umamiConfig, umamiResponse, wikiOrigin, wikiVisit } from "@/lib/umami";

export async function POST(request: Request) {
  const config = umamiConfig();
  if (!config || optsOut(request)) return umamiResponse(204);
  if (request.headers.get("Origin") !== wikiOrigin.origin) return umamiResponse(403);
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") return umamiResponse(415);

  const payload = wikiVisit(await readEvent(request), wikiOrigin, config.websiteId);
  if (!payload) return umamiResponse(400);

  try {
    const response = await fetch(`${config.origin}/api/pulse`, {
      method: "POST", headers: collectionHeaders(request), body: JSON.stringify({ type: "event", payload }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return umamiResponse(response.status === 429 ? 429 : 502);
    }
    const result = await response.json();
    return umamiResponse(200, typeof result?.cache === "string" ? { cache: result.cache } : {});
  } catch {
    return umamiResponse(503);
  }
}
