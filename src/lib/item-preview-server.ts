import { itemOrigin, parseItemPreview, validItemId } from "./item-preview-data";

export const previewCache = "public, max-age=30, s-maxage=30";
export const previewError = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function loadItemPreview(request: Request, id: string) {
  const locale = new URL(request.url).searchParams.get("locale");
  if (!validItemId(id) || (locale !== "es" && locale !== "en")) return previewError(400);
  try {
    const upstream = await fetch(`${itemOrigin}/api/references/item/${id}?locale=${locale}`, {
      next: { revalidate: 30 }, redirect: "error", signal: AbortSignal.timeout(4000),
    });
    if (upstream.status === 404) return previewError(404);
    if (!upstream.ok) return previewError(502);
    const item = parseItemPreview(await upstream.json(), id);
    return item ?? previewError(404);
  } catch {
    return previewError(502);
  }
}
