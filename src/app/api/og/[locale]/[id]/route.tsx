import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { articleImageSource } from "@/lib/article-images";
import { isLocale } from "@/lib/locales";
import { getSocialCard, socialImageSize } from "@/lib/social-cards";

export const runtime = "nodejs";

const maxBytes = 4 * 1024 * 1024;
const publicPath = join(process.cwd(), "public");
let assets: Promise<[Buffer, Buffer]> | undefined;

async function loadImage(raw: string, signal: AbortSignal) {
  const source = articleImageSource(raw);
  if (!source) return;
  if (source.startsWith("/media/")) {
    const path = join(publicPath, source);
    if ((await stat(path)).size <= maxBytes) return readFile(path);
    return;
  }

  const response = await fetch(source, { redirect: "error", signal });
  const reader = response.body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (!response.ok || Number(response.headers.get("content-length")) > maxBytes) return;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return Buffer.concat(chunks, size);
      size += chunk.value.length;
      if (size > maxBytes) return;
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel();
  }
}

async function illustration(sources: string[]) {
  const deadline = AbortSignal.timeout(3500);
  for (const source of sources) {
    if (deadline.aborted) break;
    try {
      const bytes = await loadImage(source, AbortSignal.any([deadline, AbortSignal.timeout(1600)]));
      if (!bytes) continue;
      const image = sharp(bytes, { limitInputPixels: 8_000_000 });
      const { format, width = 0, height = 0 } = await image.metadata();
      if (!format || !["jpeg", "png", "gif", "webp"].includes(format) || !width || !height) continue;
      const sprite = Math.max(width, height) <= 128;
      const scale = sprite ? Math.max(1, Math.min(5, Math.floor(312 / Math.max(width, height)))) : 1;
      const { data, info } = await image
        .resize(sprite ? { width: width * scale, kernel: "nearest" } : { width: 394, height: 414, fit: "inside" })
        .png().toBuffer({ resolveWithObject: true });
      return { src: `data:image/png;base64,${data.toString("base64")}`, width: info.width, height: info.height };
    } catch {
      // Try the next illustration when the source is unavailable or cannot be decoded.
    }
  }
}

export async function GET(request: Request, context: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await context.params;
  const card = isLocale(locale) && await getSocialCard(locale, id);
  if (!card) return new Response(null, { status: 404 });

  assets ??= Promise.all([
    readFile(join(publicPath, "Barlow-ExtraBold.ttf")),
    sharp(join(publicPath, "brand-mark.svg")).resize(72).png().toBuffer(),
  ]);
  const [[font, logo], image] = await Promise.all([assets, illustration(card.images)]);
  const characters = Array.from(card.title);
  const title = characters.length > 130 ? `${characters.slice(0, 127).join("")}…` : card.title;
  const fontSize = Math.min(image ? 74 : 96, Math.max(38, Math.floor((image ? 620 : 950) / Math.sqrt(title.length * 2))));
  const versioned = new URL(request.url).searchParams.get("v") === card.version;
  const cache = versioned && (image || !card.images.length)
    ? "public, max-age=86400, s-maxage=604800"
    : "public, max-age=60, s-maxage=300";

  return new ImageResponse(
    <div style={{
      display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "space-between",
      backgroundImage: "linear-gradient(120deg, #1b1727 15%, #382955 100%)",
      color: "#faf6ff", padding: "76px", fontFamily: "Barlow",
    }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", width: image ? 590 : "100%" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, color: "#ded1f4", fontSize: 32 }}>
          <img src={`data:image/png;base64,${logo.toString("base64")}`} width={60} height={60} alt="" />
          ROLA Tools Wiki
        </div>
        <div style={{ display: "flex", fontSize, lineHeight: 1.04, overflowWrap: "break-word" }}>{title}</div>
        <div style={{ display: "flex", color: "#cbbce4", fontSize: 28 }}>wiki.rolatools.com</div>
      </div>
      {image && <div style={{
        display: "flex", justifyContent: "center", alignItems: "center", width: 414, height: 438,
        borderRadius: 24, backgroundColor: "#1c172b", border: "2px solid #64517e",
      }}>
        <img src={image.src} width={image.width} height={image.height} alt="" />
      </div>}
    </div>,
    { ...socialImageSize, fonts: [{ name: "Barlow", data: font, weight: 800 }], headers: { "Cache-Control": cache } },
  );
}
