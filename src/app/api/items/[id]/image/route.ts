import { itemOrigin } from "@/lib/item-preview-data";
import { loadItemPreview, previewCache, previewError } from "@/lib/item-preview-server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await loadItemPreview(request, id);
  if (item instanceof Response) return item;
  if (!item.images.length) return previewError(404);
  for (const path of item.images) {
    try {
      const image = await fetch(itemOrigin + path, {
        next: { revalidate: 86400 }, redirect: "error", signal: AbortSignal.timeout(4000),
      });
      const type = image.headers.get("content-type");
      if (image.ok && image.body && type && /^image\/(?:webp|png|gif|jpeg)$/.test(type)) {
        return new Response(image.body, { headers: {
          "Content-Type": type, "Cache-Control": previewCache, "X-Content-Type-Options": "nosniff",
        } });
      }
      await image.body?.cancel();
    } catch {
      // An unavailable illustration can still have a usable inventory icon.
    }
  }
  return previewError(502);
}
