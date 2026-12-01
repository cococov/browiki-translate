export const headingSlug = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

export function findHeadingFragment(hash: string) {
  if (!hash) return null;
  let id: string;
  try { id = decodeURIComponent(hash.slice(1)); } catch { return null; }
  const slug = headingSlug(id.replace(/^user-content-/, "")).replace(/^the-emperium-war-/, "war-of-emperium-");
  return document.getElementById(id) || document.getElementById(`user-content-${id}`)
    || [...document.querySelectorAll<HTMLElement>("[data-heading]")].find(el => el.dataset.heading === slug)
    || [...document.querySelectorAll<HTMLElement>("[data-heading][id], [data-heading] [id]")]
      .find(el => headingSlug(el.id.replace(/^user-content-/, "")) === slug)
    || null;
}
