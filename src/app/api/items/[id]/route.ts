import { loadItemPreview, previewCache } from "@/lib/item-preview-server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await loadItemPreview(request, id);
  if (item instanceof Response) return item;
  const { images, ...details } = item;
  return Response.json({ ...details, hasImage: images.length > 0 }, { headers: { "Cache-Control": previewCache } });
}
