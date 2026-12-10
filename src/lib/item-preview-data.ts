export const itemOrigin = "https://rolatools.com";

export function validItemId(id: string) {
  return /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647;
}

function assetPath(value: unknown) {
  return typeof value === "string" && /^\/assets\/images\/[a-f0-9]{2}\/[a-f0-9]{64}\.(?:webp|png|gif|jpe?g)$/.test(value)
    ? value
    : null;
}

export function parseItemPreview(value: unknown, id: string) {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (item.kind !== "item" || item.id !== Number(id) || typeof item.name !== "string" ||
      !item.name.trim() || item.name === `item#${id}` ||
      !Array.isArray(item.description) || !item.description.every(line => typeof line === "string")) return null;
  return {
    id: item.id,
    name: item.name,
    description: item.description as string[],
    descriptionLocale: item.descriptionLocale === "es" || item.descriptionLocale === "en" || item.descriptionLocale === "pt"
      ? item.descriptionLocale : null,
    images: [...new Set([assetPath(item.illustrationUrl), assetPath(item.iconUrl)].filter(path => path !== null))],
  };
}

export function descriptionLines(lines: string[]) {
  let color: string | undefined;
  return lines.map(line => {
    if (/^\s*-{3,}\s*$/.test(line)) return null;
    const parts = line.split(/\^([\da-f]{6})/gi);
    const segments = parts[0] ? [{ text: parts[0], color }] : [];
    for (let index = 1; index < parts.length; index += 2) {
      const code = parts[index].toLowerCase();
      color = code === "000000" ? undefined : `#${code}`;
      if (parts[index + 1]) segments.push({ text: parts[index + 1], color });
    }
    return segments;
  });
}
