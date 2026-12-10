import { optsOut, umamiConfig, umamiResponse, wikiOrigin } from "@/lib/umami";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const config = umamiConfig();
  if (!config || optsOut(request)) return umamiResponse(204);

  try {
    const script = await fetch(`${config.origin}/resources.js`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (!script.ok || !script.headers.get("Content-Type")?.includes("javascript")) {
      await script.body?.cancel();
      return umamiResponse(502);
    }
    // Inject runtime config here so pregenerated wiki pages can use the same image in any environment.
    const settings = JSON.stringify({
      websiteId: config.websiteId,
      hostUrl: wikiOrigin.origin,
      domains: [wikiOrigin.hostname],
      excludeSearch: true,
      excludeHash: true,
      doNotTrack: true,
    });
    return new Response(`window.umamiConfig = ${settings};\n${await script.text()}`, { headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "private, max-age=600",
      "Vary": "DNT, Sec-GPC",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    } });
  } catch {
    return umamiResponse(503);
  }
}

export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
